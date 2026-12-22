import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import Swal from 'sweetalert2';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { AlmacenService } from '../almacen/almacen.service';
import { Almacen } from '../almacen/interfaces/Almacen.interface';
import { ProductoService } from '../producto-list/producto.service';
import { Producto } from '../producto-list/interfaces/Producto.interface';
import { ProveedorService, ProveedorUI } from '../proveedores/proveedor.service';
import { ConciliacionEconomicaService } from './conciliacion-economica.service';
import { CompraImportadaTransferService } from './compra-importada-transfer.service';
import { Decimal, sum } from './decimal';
import { FacturaXmlParserService } from './factura-xml-parser.service';
import { HomologacionUnidadesService } from './homologacion-unidades.service';
import { ImportacionXmlService } from './importacion-xml.service';
import { CommercialRelation, CompraImportadaDraft, EconomicAudit, ImportSupplier, WorkLine, XmlInvoice, XmlLine } from './importacion.models';

@Component({
  selector: 'app-importacion-facturas', standalone: true,
  imports: [CommonModule, FormsModule, SharedModule],
  templateUrl: './importacion-facturas.component.html', styleUrls: ['./importacion-facturas.component.scss']
})
export class ImportacionFacturasComponent {
  private readonly router = inject(Router);
  private readonly parser = inject(FacturaXmlParserService);
  private readonly api = inject(ImportacionXmlService);
  private readonly units = inject(HomologacionUnidadesService);
  private readonly auditService = inject(ConciliacionEconomicaService);
  private readonly transfer = inject(CompraImportadaTransferService);
  private readonly suppliersApi = inject(ProveedorService);
  private readonly productsApi = inject(ProductoService);
  private readonly warehousesApi = inject(AlmacenService);
  private generation = 0;
  private relationGeneration = 0;
  private supplierGeneration = 0;
  private productGeneration = 0;
  private cachedAudit: EconomicAudit | null = null;
  private cachedInvoice: XmlInvoice | null = null;
  private cachedSignature = '';

  invoice: XmlInvoice | null = null;
  suppliers: ImportSupplier[] = [];
  supplier: ImportSupplier | null = null;
  warehouses: Almacen[] = [];
  warehouse = '';
  lines: WorkLine[] = [];
  search = '';
  onlyPending = false;
  supplierSearchOpen = false;
  supplierQuery = '';
  supplierResults: ProveedorUI[] = [];
  productSearchLine: WorkLine | null = null;
  productQuery = '';
  productResults: Producto[] = [];
  detailsOpen = false;
  busy = false;
  supplierBusy = false;
  relationBusy = false;
  supplierSearchBusy = false;
  productSearchBusy = false;
  dragging = false;
  error = '';
  supplierError = '';
  relationError = '';
  productError = '';
  prepared: CompraImportadaDraft | null = null;

  get filteredLines(): WorkLine[] {
    const term = this.search.trim().toLocaleLowerCase();
    return this.lines.filter(line => (!this.onlyPending || line.status === 'PENDIENTE') &&
      (!term || [line.source.number, ...line.source.commercialCodes, line.source.description, line.localCode, line.localName]
        .some(value => value.toLocaleLowerCase().includes(term))));
  }
  get readyCount(): number { return this.lines.filter(line => line.status === 'LISTO').length; }
  get pendingCount(): number { return this.lines.length - this.readyCount; }
  get exonerationTotal(): string { return sum(this.invoice?.lines.flatMap(line => line.taxes.map(tax => tax.exoneration || '0')) ?? []).toString(4); }
  get hasOtherCharges(): boolean { return !!this.invoice && Decimal.from(this.invoice.summary.other).raw !== 0n; }
  get economicAudit(): EconomicAudit {
    if (!this.invoice) return { difference: '0.0000', xmlIssues: [], compatibilityIssues: [] };
    const signature = this.lines.map(line => `${line.source.number}:${line.localQuantity}:${line.localUnitPrice}`).join('|');
    if (this.cachedAudit && this.cachedInvoice === this.invoice && this.cachedSignature === signature) return this.cachedAudit;
    this.cachedInvoice = this.invoice; this.cachedSignature = signature;
    this.cachedAudit = this.auditService.audit(this.invoice, this.lines);
    return this.cachedAudit;
  }
  get xmlConciliated(): boolean { return !this.economicAudit.xmlIssues.some(issue => issue.severity === 'BLOQUEANTE'); }
  get economicBlockers(): number { return [...this.economicAudit.xmlIssues, ...this.economicAudit.compatibilityIssues].filter(issue => issue.severity === 'BLOQUEANTE').length; }
  get blockers(): string[] {
    const messages: string[] = [];
    if (!this.invoice) messages.push('Cargue un XML válido.');
    if (!this.supplier) messages.push('Seleccione un proveedor local.');
    if (!this.warehouse || !this.warehouses.some(item => item.CAC05_CodAlmacen === this.warehouse)) messages.push('Seleccione un almacén.');
    if (this.pendingCount) messages.push(`Hay ${this.pendingCount} producto(s) pendientes de completar.`);
    if (!this.xmlConciliated) messages.push('El documento presenta diferencias en sus importes.');
    if (this.economicAudit.compatibilityIssues.some(issue => issue.severity === 'BLOQUEANTE')) messages.push('Los importes del XML requieren una adaptación del formulario de compras.');
    return messages;
  }
  get currencySymbol(): string { return this.invoice?.currency === 'CRC' ? '₡' : this.invoice?.currency === 'USD' ? '$' : this.invoice?.currency || '₡'; }
  get saleConditionLabel(): string {
    const code = this.invoice?.saleCondition || '';
    const label: Record<string, string> = { '01': 'Contado', '02': 'Crédito' };
    return `${label[code] || (code ? `Código ${code}` : 'No indicada')}${code === '02' && this.invoice?.creditDays ? ` · ${this.invoice.creditDays} días` : ''}`;
  }
  format(value: string | number | null | undefined, digits = 4, minimum = 0): string {
    if (value === null || value === undefined || value === '') return '—';
    const numeric = Number(value);
    return Number.isFinite(numeric) ? new Intl.NumberFormat('es-CR', { minimumFractionDigits: minimum, maximumFractionDigits: digits }).format(numeric) : String(value);
  }

  async onFileInput(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    if (input.files?.[0]) await this.loadFile(input.files[0]);
    input.value = '';
  }
  onDragOver(event: DragEvent): void { event.preventDefault(); this.dragging = true; }
  onDragLeave(event: DragEvent): void { event.preventDefault(); this.dragging = false; }
  async onDrop(event: DragEvent): Promise<void> { event.preventDefault(); this.dragging = false; if (event.dataTransfer?.files[0]) await this.loadFile(event.dataTransfer.files[0]); }
  async loadFile(file: File): Promise<void> {
    if (!(await this.confirmDiscard())) return;
    const token = ++this.generation;
    this.reset(); this.busy = true;
    try {
      const invoice = await this.parser.parse(file);
      if (token !== this.generation) return;
      this.invoice = invoice;
      this.lines = invoice.lines.map(source => this.emptyLine(source));
      await Promise.all([this.loadWarehouses(token), this.findSuppliers(token)]);
    } catch (error) { if (token === this.generation) this.error = this.message(error, 'No se pudo interpretar el XML.'); }
    finally { if (token === this.generation) this.busy = false; }
  }
  private reset(): void {
    this.relationGeneration++; this.supplierGeneration++; this.productGeneration++;
    this.supplierBusy = false; this.supplierSearchBusy = false; this.relationBusy = false; this.productSearchBusy = false;
    this.invoice = null; this.supplier = null; this.suppliers = []; this.warehouses = []; this.warehouse = ''; this.lines = []; this.prepared = null;
    this.productSearchLine = null; this.productResults = []; this.supplierResults = []; this.supplierSearchOpen = false;
    this.detailsOpen = false; this.error = ''; this.supplierError = ''; this.relationError = ''; this.productError = '';
    this.search = ''; this.onlyPending = false; this.cachedAudit = null;
  }
  private async loadWarehouses(token: number): Promise<void> {
    try {
      const items = await firstValueFrom(this.warehousesApi.getAlmacenes());
      if (token !== this.generation) return;
      this.warehouses = items;
      this.warehouse = items.find(item => item.CAC05_Principal === 1)?.CAC05_CodAlmacen ?? items[0]?.CAC05_CodAlmacen ?? '';
    } catch { if (token === this.generation) this.error = 'No se pudieron cargar los almacenes. Cambie el archivo para reintentar.'; }
  }
  async findSuppliers(token = this.generation): Promise<void> {
    if (!this.invoice) return;
    const request = ++this.supplierGeneration;
    this.supplierBusy = true; this.supplierError = '';
    try {
      const items = await firstValueFrom(this.api.suppliers(this.invoice.issuer.identification));
      if (token !== this.generation || request !== this.supplierGeneration) return;
      this.suppliers = items ?? [];
      if (this.suppliers.length === 1) await this.chooseSupplier(this.suppliers[0], false);
    } catch (error) { if (token === this.generation && request === this.supplierGeneration) this.supplierError = this.message(error, 'No se pudieron consultar proveedores.'); }
    finally { if (token === this.generation && request === this.supplierGeneration) this.supplierBusy = false; }
  }
  async searchSupplier(): Promise<void> {
    this.supplierSearchBusy = true; this.supplierError = '';
    try {
      const term = this.supplierQuery.trim(), numeric = /^\d+$/.test(term);
      this.supplierResults = (await firstValueFrom(this.suppliersApi.getProveedores(1, 25, numeric ? term : undefined, numeric ? undefined : term))).data;
    } catch (error) { this.supplierError = this.message(error, 'No se pudo buscar el proveedor.'); }
    finally { this.supplierSearchBusy = false; }
  }
  async chooseManualSupplier(item: ProveedorUI): Promise<void> {
    const chosen = { codProveedor: item.codigo, nombreProveedor: item.descripcion, tipoIdentificacion: item.tipCedula,
      identificacion: item.ruc, tipoProveedor: item.tipoProveedor, correo: item.email, limiteCredito: item.limiteCre };
    await this.chooseSupplier(chosen);
    if (this.supplier?.codProveedor === chosen.codProveedor && !this.suppliers.some(supplier => supplier.codProveedor === chosen.codProveedor)) this.suppliers = [...this.suppliers, chosen];
    this.supplierResults = [];
  }
  async chooseSupplierByCode(code: string): Promise<void> {
    if (!code) {
      if (!(await this.confirmDiscard())) return;
      this.relationGeneration++; this.relationBusy = false; this.supplier = null; this.prepared = null; this.relationError = '';
      this.lines = this.invoice?.lines.map(source => this.emptyLine(source)) ?? [];
      this.closeProductSearch();
      return;
    }
    const item = this.suppliers.find(candidate => candidate.codProveedor === code);
    if (item) await this.chooseSupplier(item);
  }
  async chooseSupplier(item: ImportSupplier, ask = true): Promise<void> {
    if (ask && this.supplier?.codProveedor !== item.codProveedor && !(await this.confirmDiscard())) return;
    this.supplierGeneration++; this.supplierBusy = false;
    const token = this.generation, request = ++this.relationGeneration;
    this.supplier = item; this.prepared = null; this.relationError = ''; this.relationBusy = true;
    this.lines = this.invoice?.lines.map(source => this.emptyLine(source)) ?? []; this.closeProductSearch();
    try {
      const relations = await firstValueFrom(this.api.relations(item.codProveedor));
      if (token !== this.generation || request !== this.relationGeneration) return;
      const index = new Map<string, CommercialRelation[]>();
      for (const relation of relations ?? []) {
        const code = relation.codProductoProveedor?.trim() ?? '';
        if (code) index.set(code, [...(index.get(code) ?? []), relation]);
      }
      this.lines = this.invoice?.lines.map(source => this.matchLine(source, index)) ?? [];
    } catch (error) { if (token === this.generation && request === this.relationGeneration) this.relationError = this.message(error, 'No se pudieron cargar las relaciones comerciales.'); }
    finally { if (token === this.generation && request === this.relationGeneration) this.relationBusy = false; }
  }
  async retryRelations(): Promise<void> { if (this.supplier) await this.chooseSupplier(this.supplier, false); }
  private emptyLine(source: XmlLine): WorkLine {
    return { source, candidates: [], localCode: '', localName: '', localUnit: '', factor: '', quantityInput: '',
      localQuantity: '', localUnitPrice: '', status: 'PENDIENTE', warnings: [], manual: false };
  }
  private matchLine(source: XmlLine, index: Map<string, CommercialRelation[]>): WorkLine {
    const line = this.emptyLine(source);
    line.candidates = [...new Set(source.commercialCodes.flatMap(code => index.get(code.trim()) ?? []))];
    if (line.candidates.length === 1) this.applyRelation(line, line.candidates[0]);
    else if (line.candidates.length > 1) line.warnings.push('Existen varias relaciones comerciales. Seleccione el producto local.');
    return line;
  }
  private applyRelation(line: WorkLine, relation: CommercialRelation): void {
    line.relation = relation; line.product = undefined;
    if (!relation.existeProducto || !this.active(relation.activo) || !relation.codProducto || !relation.unidadMedida) {
      line.warnings = ['La relación apunta a un producto inexistente, inactivo o sin unidad. Seleccione otro producto.'];
      return;
    }
    line.localCode = relation.codProducto; line.localName = relation.nombreProducto; line.localUnit = relation.unidadMedida;
    line.warnings = [];
    this.initializeQuantity(line);
  }
  private initializeQuantity(line: WorkLine): void {
    line.quantityInput = ''; line.localQuantity = ''; line.localUnitPrice = ''; line.factor = ''; line.status = 'PENDIENTE';
    if (!line.localCode || !line.localUnit) return;
    const proposal = this.units.propose(line.source, line.localUnit, line.localName, line.relation?.medida || line.product?.MAC02_Medida || '');
    if (proposal.confidence !== 'ALTA' || !proposal.factor) return;
    try {
      const quantity = Decimal.from(line.source.quantity).mul(Decimal.from(proposal.factor));
      if (quantity.raw <= 0n || quantity.round(4).raw !== quantity.raw) return;
      this.setQuantity(line, quantity.toString(4).replace(/\.?0+$/, ''), false);
    } catch { /* La cantidad queda pendiente para edición directa. */ }
  }
  openProductSearch(line: WorkLine): void {
    if (this.productSearchLine === line) { this.closeProductSearch(); return; }
    this.productSearchLine = line; this.productQuery = ''; this.productResults = []; this.productError = '';
  }
  closeProductSearch(): void { this.productGeneration++; this.productSearchLine = null; this.productResults = []; this.productQuery = ''; this.productError = ''; }
  async searchProduct(): Promise<void> {
    const line = this.productSearchLine, term = this.productQuery.trim();
    if (!line || !term) { this.productResults = []; return; }
    const request = ++this.productGeneration, token = this.generation;
    this.productSearchBusy = true; this.productError = '';
    try {
      const numeric = /^\d+$/.test(term);
      const result = await firstValueFrom(this.productsApi.getProductos({ nomProducto: numeric ? undefined : term,
        codProducto: numeric ? term : undefined, pageNumber: 1, pageSize: 25 }));
      if (token !== this.generation || request !== this.productGeneration || this.productSearchLine !== line) return;
      this.productResults = (result.datos ?? []).filter(product => this.active(product.MAC02_Activo) && !!product.MAC02_UnmProdu);
    } catch (error) { if (request === this.productGeneration) this.productError = this.message(error, 'No se pudieron buscar productos.'); }
    finally { if (request === this.productGeneration) this.productSearchBusy = false; }
  }
  chooseProduct(line: WorkLine, product: Producto): void {
    if (!this.active(product.MAC02_Activo) || !product.MAC02_UnmProdu) { this.productError = 'Seleccione un producto activo con unidad de inventario.'; return; }
    line.product = product; line.relation = undefined; line.localCode = product.MAC02_CodProducto;
    line.localName = product.MAC02_NomProducto; line.localUnit = product.MAC02_UnmProdu;
    line.warnings = []; line.manual = true; this.initializeQuantity(line); this.prepared = null; this.closeProductSearch();
  }
  clearProduct(line: WorkLine): void {
    line.product = undefined; line.relation = undefined; line.localCode = ''; line.localName = ''; line.localUnit = '';
    line.factor = ''; line.quantityInput = ''; line.localQuantity = ''; line.localUnitPrice = ''; line.status = 'PENDIENTE';
    line.manual = true; this.prepared = null; this.closeProductSearch(); this.openProductSearch(line);
  }
  editQuantity(line: WorkLine, input: string): void { this.setQuantity(line, input, true); }
  private setQuantity(line: WorkLine, input: string, manual: boolean): void {
    line.quantityInput = input;
    line.localQuantity = ''; line.localUnitPrice = ''; line.factor = ''; line.status = 'PENDIENTE';
    if (manual) { line.manual = true; this.prepared = null; }
    const normalized = input.trim().replace(',', '.');
    if (!/^\d+(?:\.\d{1,4})?$/.test(normalized) || !line.localCode || !line.localUnit) return;
    try {
      const quantity = Decimal.from(normalized);
      if (quantity.raw <= 0n || quantity.round(4).raw !== quantity.raw) return;
      const price = Decimal.from(line.source.gross).div(quantity);
      line.localQuantity = quantity.toString(4);
      line.localUnitPrice = price.toString(6);
      line.factor = quantity.div(Decimal.from(line.source.quantity)).toString(12);
      line.status = 'LISTO';
    } catch { /* Conservar el texto del usuario y marcar la línea pendiente. */ }
  }
  quantityError(line: WorkLine): string {
    if (!line.localCode) return 'Seleccione un producto local.';
    if (!line.localUnit) return 'El producto no tiene unidad local.';
    if (!line.quantityInput) return 'Ingrese la cantidad local.';
    return line.status === 'PENDIENTE' ? 'Ingrese un número positivo con hasta cuatro decimales.' : '';
  }
  async prepare(): Promise<void> {
    if (this.blockers.length || !this.invoice || !this.supplier) return;
    this.prepared = {
      source: this.invoice, supplier: this.supplier, warehouse: this.warehouse, preparedAt: new Date().toISOString(),
      header: { consecutive: this.invoice.consecutive, issuedAt: this.invoice.issuedAt, currency: this.invoice.currency,
        exchangeRate: this.invoice.exchangeRate, saleCondition: this.invoice.saleCondition, creditDays: this.invoice.creditDays },
      lines: this.lines.map((line, index) => ({ number: line.source.number, commercialCodes: [...line.source.commercialCodes],
        originalDescription: line.source.description, localCode: line.localCode, localName: line.localName,
        relationId: line.relation?.idRelacion ?? null, originalQuantity: line.source.quantity, originalUnit: line.source.unit,
        factor: line.factor, localQuantity: line.localQuantity, localUnit: line.localUnit, localUnitPrice: line.localUnitPrice,
        originalAmounts: line.source, warnings: [...line.warnings],
        purchaseMapping: {
          codProdu: line.localCode, producto: line.localName, almacen: this.warehouse,
          cantidad: Number(line.localQuantity), undMedida: line.localUnit,
          exento: (line.product?.MAC02_Grabado || line.relation?.gravado || '').trim().toUpperCase() === 'N' ? 1 : 0,
          ultCosto: Number(line.product?.MAC02_UltimoCto ?? line.relation?.ultimoCosto ?? 0),
          subTotal: Number(line.source.gross), unitSImp: Number(line.localUnitPrice),
          porDesc: Decimal.from(line.source.gross).raw > 0n ? sum(line.source.discounts.map(item => item.value)).div(Decimal.from(line.source.gross)).mul(Decimal.from(100)).round(4).toNumber() : 0,
          mtoDesc: sum(line.source.discounts.map(item => item.value)).toNumber(), mtoNeto: Number(line.source.net),
          mtoImpto: sum(line.source.taxes.map(item => item.value)).toNumber(),
          mtoExonera: sum(line.source.taxes.map(item => item.exoneration || '0')).toNumber(),
          porImpto: line.source.taxes[0]?.rate ? Number(line.source.taxes[0].rate) : 0,
          porExonera: line.source.taxes[0]?.exonerationRate ? Number(line.source.taxes[0].exonerationRate) : 0,
          total: Number(line.source.total), moneda: this.invoice.currency, tcambio: Number(this.invoice.exchangeRate),
          orden: index + 1, codProduProv: line.source.commercialCodes[0] || '', productoProv: line.source.description
        } })),
      reconciliation: { difference: this.economicAudit.difference,
        issues: [...this.economicAudit.xmlIssues, ...this.economicAudit.compatibilityIssues].filter(issue => issue.severity === 'BLOQUEANTE').map(issue => issue.message),
        audit: this.economicAudit },
      warnings: this.lines.flatMap(line => line.warnings)
    };
    const token = this.transfer.store(this.prepared);
    try {
      const navigated = await this.router.navigate(['/compras/recepcion-facturas/nueva-compra-articulos'], {
        state: { compraImportadaToken: token }
      });
      if (!navigated) this.transfer.clear();
    } catch (error) {
      this.transfer.clear();
      this.error = 'No se pudo abrir el formulario de compras. Intente nuevamente.';
      console.error('No se pudo trasladar la compra importada.', error);
    }
  }
  async cancel(): Promise<void> { if (await this.confirmDiscard()) await this.router.navigate(['/compras/recepcion-facturas']); }
  private active(value: string | number | boolean): boolean { return ['S', 'SI', '1', 'ACTIVO', 'TRUE'].includes(String(value ?? '').trim().toUpperCase()); }
  private async confirmDiscard(): Promise<boolean> {
    if (!this.lines.some(line => line.manual) && !this.prepared) return true;
    const result = await Swal.fire({ title: 'Descartar cambios', text: 'Se perderán los productos y cantidades modificados en este borrador.',
      icon: 'warning', showCancelButton: true, confirmButtonText: 'Descartar', cancelButtonText: 'Continuar trabajando' });
    return result.isConfirmed;
  }
  private message(error: unknown, fallback: string): string { return error instanceof Error && !('status' in error) ? error.message : fallback; }
}
