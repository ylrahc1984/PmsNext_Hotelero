import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormArray, FormControl, FormGroup, NonNullableFormBuilder, ValidatorFn, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { firstValueFrom, forkJoin, merge, of, Subject } from 'rxjs';
import { catchError, distinctUntilChanged, finalize, switchMap } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import Swal from 'sweetalert2';

import { SharedModule } from 'src/app/theme/shared/shared.module';
import { AuthService } from 'src/app/core/services/auth.service';
import { toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { ProveedorService, ProveedorUI } from 'src/app/demo/compras/proveedores/proveedor.service';
import { MonedaService, MonedaUI } from 'src/app/demo/administracion/monedas/moneda.service';
import { TipoCambioService } from 'src/app/demo/administracion/tipo-cambio/tipo-cambio.service';
import { FormaPagoService } from 'src/app/demo/administracion/forma-pago/forma-pago.service';
import { FormaPago } from 'src/app/demo/administracion/forma-pago/forma-pago.models';
import { ProductoService } from 'src/app/demo/compras/producto-list/producto.service';
import { Producto } from 'src/app/demo/compras/producto-list/interfaces/Producto.interface';
import { AlmacenService } from 'src/app/demo/compras/almacen/almacen.service';
import { Almacen } from 'src/app/demo/compras/almacen/interfaces/Almacen.interface';
import { ComprasService } from '../compras.service';
import { CompraArticuloRequest } from './interfaces/CompraArticuloRequest.interface';
import { CompraArticuloDetalle } from './interfaces/CompraArticuloDetalle.interface';
import { CompraArticuloDetalleFormModel } from './interfaces/CompraArticuloFormModel.interface';
import { environment } from 'src/environments/environment';
import { CompraArticuloDetalleData } from '../interfaces/compra-articulo-detalle.interface';
import { CompraImportadaDraft } from '../../importacion-facturas/importacion.models';
import { CompraImportadaTransferService } from '../../importacion-facturas/compra-importada-transfer.service';
import { Decimal, sum } from '../../importacion-facturas/decimal';
import { fechaTipoCambioCompra, valorTipoCambioCompraUsd } from '../compra-tipo-cambio';

type OrigenCompra = 'MANUAL' | 'XML';

interface CompraArticuloDetalleForm {
  codProdu: FormControl<string>;
  producto: FormControl<string>;
  almacen: FormControl<string>;
  cantidad: FormControl<number>;
  undMedida: FormControl<string>;
  exento: FormControl<boolean>;
  subTotal: FormControl<number>;
  unitSImp: FormControl<number>;
  porDesc: FormControl<number>;
  mtoDesc: FormControl<number>;
  mtoNeto: FormControl<number>;
  porImpto: FormControl<number>;
  mtoImpto: FormControl<number>;
  porExonera: FormControl<number>;
  mtoExonera: FormControl<number>;
  unitCImp: FormControl<number>;
  total: FormControl<number>;
  ultCosto: FormControl<number>;
  observaciones: FormControl<string>;
  imponible: FormControl<number>;
  fleteInd: FormControl<number>;
  fleteTot: FormControl<number>;
  moneda: FormControl<string>;
  tcambio: FormControl<number>;
  orden: FormControl<number>;
  codProduProv: FormControl<string>;
  productoProv: FormControl<string>;
}

interface DocumentoCompra {
  CA04_CodDocu: string;
  CA04_NomDocu: string;
  CA04_Serie?: number;
  CA04_Numero?: number;
  CA04_Visible?: number;
  CA04_Auto?: number;
  CA04_Compra?: number;
  CA04_Venta?: number;
  CA04_Docu?: number;
  CA04_NotaC?: number;
  CA04_NotaD?: number;
  CA04_Guia?: string;
  CA04_Observacion1?: string;
  CA04_Observacion2?: string;
  CA04_NFactElectronica?: number;
  CA404_TDocFE?: string;
  CA04_Operador?: string;
}

interface CompraArticuloForm {
  tipDocu: FormControl<string>;
  fechaIngreso: FormControl<string>;
  moneda: FormControl<string>;
  tCambio: FormControl<number>;
  codProve: FormControl<string>;
  rucProve: FormControl<string>;
  nomProve: FormControl<string>;
  tipDocProve: FormControl<string>;
  serie: FormControl<string>;
  numFactura: FormControl<string>;
  fechaFactura: FormControl<string>;
  fechaVenci: FormControl<string>;
  frmPago: FormControl<string>;
  numOrdenCmp: FormControl<string>;
  docFlete: FormControl<string>;
  montoFlete: FormControl<number>;
  docPercep: FormControl<string>;
  montoPercep: FormControl<number>;
  operador: FormControl<string>;
  totDeta: FormControl<number>;
  totNeto: FormControl<number>;
  exonera: FormControl<number>;
  subTotal: FormControl<number>;
  totImpu: FormControl<number>;
  totalDocu: FormControl<number>;
  totPago: FormControl<number>;
  detalle: FormArray<FormGroup<CompraArticuloDetalleForm>>;
}

@Component({
  selector: 'app-nueva-compra-articulos',
  imports: [CommonModule, SharedModule, RouterModule],
  templateUrl: './nueva-compra-articulos.component.html',
  styleUrls: ['./nueva-compra-articulos.component.scss']
})
export class NuevaCompraArticulosComponent implements OnInit {
  private static readonly TIPO_DOCUMENTO_COMPRA = 'COM';
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly proveedorService = inject(ProveedorService);
  private readonly monedaService = inject(MonedaService);
  private readonly tipoCambioService = inject(TipoCambioService);
  private readonly formaPagoService = inject(FormaPagoService);
  private readonly productoService = inject(ProductoService);
  private readonly almacenService = inject(AlmacenService);
  private readonly comprasService = inject(ComprasService);
  private readonly importTransfer = inject(CompraImportadaTransferService);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  readonly form: FormGroup<CompraArticuloForm> = this.fb.group(
    {
      tipDocu: this.fb.control(NuevaCompraArticulosComponent.TIPO_DOCUMENTO_COMPRA, { validators: [Validators.required] }),
      fechaIngreso: this.fb.control(this.todayIso()),
      moneda: this.fb.control('', { validators: [Validators.required] }),
      tCambio: this.fb.control(0, { validators: [Validators.required, Validators.min(0.0001)] }),
      codProve: this.fb.control('', { validators: [Validators.required] }),
      rucProve: this.fb.control(''),
      nomProve: this.fb.control('', { validators: [Validators.required] }),
      tipDocProve: this.fb.control(''),
      serie: this.fb.control('000', { validators: [Validators.required] }),
      numFactura: this.fb.control('', { validators: [Validators.required] }),
      fechaFactura: this.fb.control('', { validators: [Validators.required] }),
      fechaVenci: this.fb.control('', { validators: [Validators.required] }),
      frmPago: this.fb.control('', { validators: [Validators.required] }),
      numOrdenCmp: this.fb.control(''),
      docFlete: this.fb.control(''),
      montoFlete: this.fb.control(0, { validators: [Validators.min(0)] }),
      docPercep: this.fb.control(''),
      montoPercep: this.fb.control(0, { validators: [Validators.min(0)] }),
      operador: this.fb.control(''),
      totDeta: this.fb.control(0),
      totNeto: this.fb.control(0),
      exonera: this.fb.control(0),
      subTotal: this.fb.control(0),
      totImpu: this.fb.control(0),
      totalDocu: this.fb.control(0),
      totPago: this.fb.control(0),
      detalle: this.fb.array<FormGroup<CompraArticuloDetalleForm>>([], { validators: [this.minArrayLength(1)] })
    },
    { validators: [this.dateRangeValidator(), this.tipoCambioValidator()] }
  );

  readonly proveedorSearchForm: FormGroup<{ search: FormControl<string> }> = this.fb.group({
    search: this.fb.control('')
  });

  readonly productoSearchForm: FormGroup<{ search: FormControl<string> }> = this.fb.group({
    search: this.fb.control('')
  });

  readonly almacenSearchForm: FormGroup<{ search: FormControl<string> }> = this.fb.group({
    search: this.fb.control('')
  });

  monedas: MonedaUI[] = [];
  formasPago: FormaPago[] = [];
  almacenes: Almacen[] = [];
  almacenesFiltered: Almacen[] = [];
  documentosCompra: DocumentoCompra[] = [];
  proveedores: ProveedorUI[] = [];
  productos: Producto[] = [];

  monedasLoading = false;
  tipoCambioLoading = false;
  tipoCambioError = '';
  private readonly tipoCambioFecha$ = new Subject<{ fecha: string; forzar: boolean }>();
  private conservarTipoCambio = false;
  formasPagoLoading = false;
  almacenesLoading = false;
  proveedoresLoading = false;
  productosLoading = false;
  isSaving = false;
  documentosCompraLoading = false;
  loadingDocument = false;
  isEditMode = false;
  origenCompra: OrigenCompra = 'MANUAL';
  xmlEconomicChanged = false;
  private importedDraft: CompraImportadaDraft | null = null;
  private readonly importedLines = new WeakMap<FormGroup<CompraArticuloDetalleForm>, CompraImportadaDraft['lines'][number]>();
  editingTipDocu = '';
  editingNumDocu = '';

  errorMessage = '';

  showProveedorModal = false;
  showProductoModal = false;
  showAlmacenModal = false;
  selectedDetalleIndex: number | null = null;
  pendingProductoIndex: number | null = null;
  selectedAlmacenIndex: number | null = null;

  almacenPage = 1;
  almacenPageSize = 8;

  baseMoneda = 'CRC';
  private readonly documentoCompraUrl = `${environment.apiUrl}/documento/compra/1`;

  ngOnInit(): void {
    this.form.controls.operador.setValue(this.getOperador(), { emitEvent: false });
    this.editingTipDocu = this.sanitizeString(this.route.snapshot.paramMap.get('tipDocu'));
    this.editingNumDocu = this.sanitizeString(this.route.snapshot.paramMap.get('numDocu'));
    this.isEditMode = this.editingTipDocu === NuevaCompraArticulosComponent.TIPO_DOCUMENTO_COMPRA && !!this.editingNumDocu;
    this.loadCatalogs();
    this.loadDocumentosCompra();
    this.registerHeaderSubscriptions();
    if (this.isEditMode) {
      void this.loadCompraArticuloForEdit(this.editingTipDocu, this.editingNumDocu);
    } else {
      const token = history.state?.compraImportadaToken;
      const draft = typeof token === 'string' ? this.importTransfer.consume(token) : null;
      if (draft) this.applyImportedDraft(draft);
      this.cargarTipoCambio();
    }
  }

  get detalleArray(): FormArray<FormGroup<CompraArticuloDetalleForm>> {
    return this.form.controls.detalle;
  }

  get canSubmit(): boolean {
    return this.form.valid && this.detalleArray.length > 0 && !this.isSaving && !this.loadingDocument && !this.tipoCambioLoading;
  }

  get diasCreditoSeleccionado(): number | null {
    const forma = this.formasPago.find((item) => item.codigo === this.form.controls.frmPago.value);
    const dias = Number(forma?.nDias);
    return forma?.tipoPago === 'CR' && Number.isInteger(dias) && dias > 0 ? dias : null;
  }

  get pageTitle(): string {
    return this.isEditMode ? 'Editar compra de artículos' : 'Nueva compra de artículos';
  }

  get pageSubtitle(): string {
    return this.isEditMode ? 'Actualización de factura · COM' : 'Registro de facturas de proveedores · COM';
  }

  get submitLabel(): string {
    return this.isEditMode ? 'Actualizar compra' : 'Guardar compra';
  }

  openProveedorModal(): void {
    this.showProveedorModal = true;
    this.buscarProveedores();
  }

  closeProveedorModal(): void {
    this.showProveedorModal = false;
  }

  buscarProveedores(): void {
    this.proveedoresLoading = true;
    const term = this.normalizeValue(this.proveedorSearchForm.controls.search.value);
    this.proveedorService
      .getProveedores(1, 25, undefined, term)
      .pipe(
        catchError((error) => {
          console.error('Error al cargar proveedores', error);
          return of({ data: [], totalRegistros: 0, paginaActual: 1, pageSize: 25, totalPages: 1 });
        }),
        finalize(() => {
          this.proveedoresLoading = false;
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response) => {
        this.proveedores = response.data ?? [];
      });
  }

  limpiarBusquedaProveedores(): void {
    this.proveedorSearchForm.reset({ search: '' });
    this.buscarProveedores();
  }

  seleccionarProveedor(proveedor: ProveedorUI): void {
    this.form.patchValue(
      {
        codProve: proveedor.codigo,
        nomProve: proveedor.descripcion,
        rucProve: proveedor.ruc
      },
      { emitEvent: false }
    );
    this.closeProveedorModal();
  }

  limpiarProveedor(): void {
    this.form.patchValue(
      {
        codProve: '',
        nomProve: '',
        rucProve: '',
        tipDocProve: this.resolveTipoDocumentoCode(this.form.controls.tipDocu.value)
      },
      { emitEvent: false }
    );
  }

  openProductoModal(index: number, fromAdd = false): void {
    this.selectedDetalleIndex = index;
    this.pendingProductoIndex = fromAdd ? index : null;
    this.showProductoModal = true;
    this.buscarProductos();
  }

  openAlmacenModal(index: number): void {
    this.selectedAlmacenIndex = index;
    this.showAlmacenModal = true;
    this.buscarAlmacenes();
  }

  closeProductoModal(): void {
    if (this.pendingProductoIndex !== null) {
      const index = this.pendingProductoIndex;
      const group = this.detalleArray.at(index);
      const codProdu = group?.controls.codProdu.value;
      if (!codProdu) {
        this.detalleArray.removeAt(index);
        this.updateOrdenes();
        this.recalculateTotals();
      }
    }
    this.showProductoModal = false;
    this.selectedDetalleIndex = null;
    this.pendingProductoIndex = null;
  }

  closeAlmacenModal(): void {
    this.showAlmacenModal = false;
    this.selectedAlmacenIndex = null;
  }

  buscarProductos(): void {
    this.productosLoading = true;
    const term = this.normalizeValue(this.productoSearchForm.controls.search.value);
    this.productoService
      .getProductos({
        nomProducto: term,
        linea: undefined,
        categoria: undefined,
        codigoBarra: undefined,
        pageNumber: 1,
        pageSize: 25
      })
      .pipe(
        catchError((error) => {
          console.error('Error al cargar productos', error);
          return of({ datos: [], paginacion: [] });
        }),
        finalize(() => {
          this.productosLoading = false;
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response) => {
        this.productos = response?.datos ?? [];
      });
  }

  limpiarBusquedaProductos(): void {
    this.productoSearchForm.reset({ search: '' });
    this.buscarProductos();
  }

  seleccionarProducto(producto: Producto): void {
    if (this.selectedDetalleIndex === null) {
      return;
    }
    const group = this.detalleArray.at(this.selectedDetalleIndex);
    const grabado = (producto.MAC02_Grabado || '').trim().toUpperCase();
    const exento = grabado === 'N';
    group.patchValue(
      {
        codProdu: producto.MAC02_CodProducto,
        producto: producto.MAC02_NomProducto,
        undMedida: producto.MAC02_UnmProdu,
        ultCosto: this.toNumber(producto.MAC02_UltimoCto),
        unitSImp: this.toNumber(producto.MAC02_CostoPro),
        porImpto: this.toNumber(producto.MAC02_PorImpto),
        exento,
        moneda: this.form.controls.moneda.value,
        tcambio: this.form.controls.tCambio.value
      },
      { emitEvent: false }
    );
    if (this.origenCompra === 'XML') this.xmlEconomicChanged = true;
    this.recalculateRow(this.selectedDetalleIndex);
    this.closeProductoModal();
  }

  seleccionarAlmacen(almacen: Almacen): void {
    if (this.selectedAlmacenIndex === null) {
      return;
    }
    const group = this.detalleArray.at(this.selectedAlmacenIndex);
    if (group) {
      group.controls.almacen.setValue(almacen.CAC05_CodAlmacen);
    }
    this.closeAlmacenModal();
  }

  buscarAlmacenes(): void {
    const term = this.normalizeValue(this.almacenSearchForm.controls.search.value) ?? '';
    const normalized = term.toLowerCase();
    this.almacenPage = 1;
    this.almacenesFiltered = normalized
      ? this.almacenes.filter(
          (item) =>
            item.CAC05_CodAlmacen?.toLowerCase().includes(normalized) ||
            item.CAC05_NomAlmacen?.toLowerCase().includes(normalized)
        )
      : [...this.almacenes];
  }

  limpiarBusquedaAlmacenes(): void {
    this.almacenSearchForm.reset({ search: '' });
    this.buscarAlmacenes();
  }

  prevAlmacenPage(): void {
    if (this.almacenPage > 1) {
      this.almacenPage -= 1;
    }
  }

  nextAlmacenPage(): void {
    if (this.almacenPage < this.almacenTotalPages) {
      this.almacenPage += 1;
    }
  }

  get almacenTotalPages(): number {
    return Math.max(1, Math.ceil(this.almacenesFiltered.length / this.almacenPageSize));
  }

  get paginatedAlmacenes(): Almacen[] {
    const start = (this.almacenPage - 1) * this.almacenPageSize;
    return this.almacenesFiltered.slice(start, start + this.almacenPageSize);
  }

  addDetalleRow(): void {
    if (this.origenCompra === 'XML') this.xmlEconomicChanged = true;
    const group = this.createDetalleGroup();

    this.detalleArray.push(group);
    this.registerRowSubscriptions(group);
    this.recalculateRow(this.detalleArray.length - 1);
  }

  private createDetalleGroup(): FormGroup<CompraArticuloDetalleForm> {
    return this.fb.group({
      codProdu: this.fb.control('', { validators: [Validators.required] }),
      producto: this.fb.control('', { validators: [Validators.required] }),
      almacen: this.fb.control('PRINCIP', { validators: [Validators.required] }),
      cantidad: this.fb.control(1, { validators: [Validators.required, Validators.min(0.01)] }),
      undMedida: this.fb.control(''),
      exento: this.fb.control(false),
      subTotal: this.fb.control(0),
      unitSImp: this.fb.control(0, { validators: [Validators.required, Validators.min(0)] }),
      porDesc: this.fb.control(0, { validators: [Validators.min(0), Validators.max(100)] }),
      mtoDesc: this.fb.control(0),
      mtoNeto: this.fb.control(0),
      porImpto: this.fb.control(0, { validators: [Validators.min(0), Validators.max(100)] }),
      mtoImpto: this.fb.control(0),
      porExonera: this.fb.control(0, { validators: [Validators.min(0), Validators.max(100)] }),
      mtoExonera: this.fb.control(0),
      unitCImp: this.fb.control(0),
      total: this.fb.control(0),
      ultCosto: this.fb.control(0),
      observaciones: this.fb.control(''),
      imponible: this.fb.control(1),
      fleteInd: this.fb.control(0),
      fleteTot: this.fb.control(0),
      moneda: this.fb.control(this.form.controls.moneda.value),
      tcambio: this.fb.control(this.form.controls.tCambio.value),
      orden: this.fb.control(this.detalleArray.length + 1),
      codProduProv: this.fb.control(''),
      productoProv: this.fb.control('')
    });
  }

  addDetalleAndOpenProducto(): void {
    this.addDetalleRow();
    const index = this.detalleArray.length - 1;
    if (index >= 0) {
      this.openProductoModal(index, true);
    }
  }

  removeDetalleRow(index: number): void {
    if (this.origenCompra === 'XML') this.xmlEconomicChanged = true;
    this.detalleArray.removeAt(index);
    this.updateOrdenes();
    this.recalculateTotals();
  }

  recalculateRow(index: number): void {
    const group = this.detalleArray.at(index);
    const cantidad = this.toNumber(group.controls.cantidad.value);
    const unitSImp = this.toNumber(group.controls.unitSImp.value);
    const porDesc = this.toNumber(group.controls.porDesc.value);
    const porImpto = this.toNumber(group.controls.porImpto.value);
    const porExonera = this.toNumber(group.controls.porExonera.value);
    const exento = group.controls.exento.value;

    const subTotal = cantidad * unitSImp;
    const mtoDesc = subTotal * (porDesc / 100);
    const mtoNeto = subTotal - mtoDesc;
    const impuestoBase = exento ? 0 : mtoNeto * (porImpto / 100);
    const mtoExonera = impuestoBase * (porExonera / 100);
    const total = mtoNeto + (impuestoBase - mtoExonera);
    const unitCImp = cantidad > 0 ? total / cantidad : 0;

    group.patchValue(
      {
        subTotal,
        mtoDesc,
        mtoNeto,
        mtoImpto: impuestoBase,
        mtoExonera,
        total,
        unitCImp
      },
      { emitEvent: false }
    );

    this.recalculateTotals();
  }

  recalculateTotals(): void {
    const values = this.detalleArray.getRawValue();
    if (this.origenCompra === 'XML') {
      const total = (field: 'subTotal' | 'mtoNeto' | 'mtoImpto' | 'mtoExonera' | 'total') =>
        sum(values.map((item) => item[field])).round(4).toNumber();
      const totImpu = sum(values.map((item) => Decimal.from(item.mtoImpto).sub(Decimal.from(item.mtoExonera)).toNumber())).round(4).toNumber();
      const totalDocu = sum([total('total'), this.form.controls.montoFlete.value, this.form.controls.montoPercep.value]).round(4).toNumber();
      this.form.patchValue({
        totDeta: total('subTotal'), totNeto: total('mtoNeto'), exonera: total('mtoExonera'),
        subTotal: total('mtoNeto'), totImpu, totalDocu
      }, { emitEvent: false });
      return;
    }
    const totDeta = values.reduce((sum, item) => sum + this.toNumber(item.subTotal), 0);
    const totNeto = values.reduce((sum, item) => sum + this.toNumber(item.mtoNeto), 0);
    const totImpu = values.reduce(
      (sum, item) => sum + (this.toNumber(item.mtoImpto) - this.toNumber(item.mtoExonera)),
      0
    );
    const exonera = values.reduce((sum, item) => sum + this.toNumber(item.mtoExonera), 0);
    const montoFlete = this.toNumber(this.form.controls.montoFlete.value);
    const montoPercep = this.toNumber(this.form.controls.montoPercep.value);
    const totalDocu = totNeto + totImpu + montoFlete + montoPercep;

    this.form.patchValue(
      {
        totDeta,
        totNeto,
        exonera,
        subTotal: totNeto,
        totImpu,
        totalDocu
      },
      { emitEvent: false }
    );
  }

  async submit(): Promise<void> {
    await this.save(false);
  }

  async submitAndNew(): Promise<void> {
    await this.save(true);
  }

  cancel(): void {
    this.router.navigate(['/compras/recepcion-facturas']);
  }

  isFieldInvalid(controlName: keyof CompraArticuloForm): boolean {
    const control = this.form.get(controlName);
    return !!control && control.invalid && (control.dirty || control.touched);
  }

  isDetalleInvalid(index: number, controlName: keyof CompraArticuloDetalleForm): boolean {
    const control = this.detalleArray.at(index).get(controlName);
    return !!control && control.invalid && (control.dirty || control.touched);
  }

  hasFechaRangoError(): boolean {
    return !!this.form.errors?.['fechaRango'] && (this.form.controls.fechaVenci.dirty || this.form.controls.fechaVenci.touched);
  }

  isTipoCambioInvalid(): boolean {
    const control = this.form.controls.tCambio;
    return (control.invalid || !!this.form.errors?.['tipoCambio']) && (control.dirty || control.touched);
  }

  getMonedaSimbolo(): string {
    const moneda = this.form.controls.moneda.value;
    if (moneda === 'COL' || moneda === 'CRC') return '₡';
    return this.monedas.find((item) => item.codMoneda === moneda)?.simbolo || moneda || '—';
  }

  trackByDetalle(index: number): number {
    return index;
  }

  private async save(resetAfter: boolean): Promise<void> {
    if (this.form.invalid || this.detalleArray.length === 0) {
      this.form.markAllAsTouched();
      this.detalleArray.controls.forEach((group) => group.markAllAsTouched());
      return;
    }
    if (this.origenCompra === 'XML' && this.xmlEconomicChanged) {
      const confirmation = await Swal.fire({
        title: 'Importes modificados',
        text: 'Se modificaron valores económicos de la compra importada. Revise los totales antes de registrar el documento.',
        icon: 'warning', showCancelButton: true, confirmButtonText: 'Registrar con cambios', cancelButtonText: 'Seguir revisando'
      });
      if (!confirmation.isConfirmed) return;
    }

    const payload = this.buildDto();
    console.log('Compra articulo payload', payload);
    console.log('Compra articulo payload.json', JSON.stringify(payload, null, 2));
    this.isSaving = true;
    this.errorMessage = '';

    try {
      const request = this.isEditMode
        ? this.comprasService.actualizarCompraArticulo(this.editingTipDocu, this.editingNumDocu, payload)
        : this.comprasService.crearCompraArticulo(payload);
      const response = await firstValueFrom(request);
      const numDocu = response.data?.numDocu?.trim() || (this.isEditMode ? this.editingNumDocu : '') || 'No informado';
      const numAsiento = response.data?.numAsiento?.trim();
      await Swal.fire({
        title: numAsiento
          ? (this.isEditMode ? 'Compra actualizada' : 'Compra registrada')
          : 'Compra guardada; asiento no informado',
        text: `Documento de compra: ${numDocu}\nAsiento contable: ${numAsiento || 'No informado por el servidor; verifique la contabilización.'}`,
        icon: numAsiento ? 'success' : 'warning',
        didOpen: () => Swal.getHtmlContainer()?.style.setProperty('white-space', 'pre-line')
      });
      if (this.isEditMode || !resetAfter) {
        this.cancel();
      } else {
        this.resetForm();
      }
    } catch (error) {
      this.handleError(this.isEditMode ? 'No se pudo actualizar la compra.' : 'No se pudo guardar la compra.', error);
    } finally {
      this.isSaving = false;
    }
  }

  private resetForm(): void {
    this.origenCompra = 'MANUAL';
    this.importedDraft = null;
    this.xmlEconomicChanged = false;
    this.conservarTipoCambio = false;
    const tipDocu = this.resolveTipoDocumentoCode(NuevaCompraArticulosComponent.TIPO_DOCUMENTO_COMPRA);
    this.form.reset(
      {
        tipDocu: tipDocu,
        fechaIngreso: this.todayIso(),
        moneda: this.baseMoneda,
        tCambio: 0,
        codProve: '',
        rucProve: '',
        nomProve: '',
        tipDocProve: tipDocu,
        serie: '000',
        numFactura: '',
        fechaFactura: '',
        fechaVenci: '',
        frmPago: this.formasPago[0]?.codigo ?? '',
        numOrdenCmp: '',
        docFlete: '',
        montoFlete: 0,
        docPercep: '',
        montoPercep: 0,
        operador: this.getOperador(),
        totDeta: 0,
        totNeto: 0,
        exonera: 0,
        subTotal: 0,
        totImpu: 0,
        totalDocu: 0,
        totPago: 0
      },
      { emitEvent: false }
    );
    this.detalleArray.clear();
    this.cargarTipoCambio(true);
  }

  private applyImportedDraft(draft: CompraImportadaDraft): void {
    this.importedDraft = draft;
    this.origenCompra = 'XML';
    this.conservarTipoCambio = this.toNumber(draft.header.exchangeRate) > 0;
    const fechaFactura = draft.header.issuedAt.slice(0, 10);
    const diasCredito = Number(draft.header.creditDays);
    const fechaVenci = draft.header.saleCondition === '01'
      ? fechaFactura
      : draft.header.saleCondition === '02' && Number.isInteger(diasCredito) && diasCredito >= 0 && draft.header.creditDays.trim()
        ? this.addDays(fechaFactura, diasCredito)
        : '';
    this.form.patchValue({
      tipDocu: NuevaCompraArticulosComponent.TIPO_DOCUMENTO_COMPRA,
      codProve: draft.supplier.codProveedor,
      nomProve: draft.supplier.nombreProveedor,
      rucProve: draft.supplier.identificacion,
      tipDocProve: NuevaCompraArticulosComponent.TIPO_DOCUMENTO_COMPRA,
      numFactura: draft.header.consecutive,
      fechaFactura,
      fechaVenci,
      moneda: draft.header.currency,
      tCambio: Number(draft.header.exchangeRate)
    }, { emitEvent: false });
    this.detalleArray.clear();
    draft.lines.forEach((line) => {
      const group = this.createDetalleGroup();
      group.controls.cantidad.setValidators([Validators.required, Validators.min(0.0001), this.decimalScale(4)]);
      group.controls.unitSImp.addValidators(this.decimalScale(6));
      group.controls.porDesc.addValidators(this.decimalScale(4));
      group.controls.porImpto.addValidators(this.decimalScale(4));
      group.controls.porExonera.addValidators(this.decimalScale(4));
      const mapping = line.purchaseMapping;
      const { exento, imponible, ...amounts } = mapping;
      const quantity = Number(line.localQuantity);
      const unitCImp = quantity > 0
        ? Decimal.from(line.originalAmounts.total).div(Decimal.from(line.localQuantity)).round(6).toNumber()
        : 0;
      group.patchValue({
        ...amounts,
        ...(exento !== undefined ? { exento: exento > 0 } : {}),
        ...(imponible !== undefined ? { imponible: Number(imponible) } : {}),
        codProdu: line.localCode,
        producto: line.localName,
        almacen: draft.warehouse,
        cantidad: quantity,
        undMedida: line.localUnit,
        unitSImp: Number(line.localUnitPrice),
        unitCImp,
        moneda: draft.header.currency,
        tcambio: Number(draft.header.exchangeRate)
      }, { emitEvent: false });
      group.updateValueAndValidity({ emitEvent: false });
      this.detalleArray.push(group);
      this.importedLines.set(group, line);
      this.registerRowSubscriptions(group);
    });
    this.updateOrdenes();
    this.applyImportedPayment(draft);
    this.updateTipoCambioValidators();
    this.recalculateTotals();
    this.form.updateValueAndValidity({ emitEvent: false });
    this.cargarTipoCambio();
  }

  private applyImportedPayment(draft: CompraImportadaDraft): void {
    const paymentType = draft.header.saleCondition === '02' ? 'CR' : draft.header.saleCondition === '01' ? 'CE' : '';
    if (!paymentType || !this.formasPago.length) return;
    const days = Number(draft.header.creditDays);
    const candidates = this.formasPago.filter((item) => item.tipoPago === paymentType);
    const selected = paymentType === 'CR' && Number.isFinite(days)
      ? candidates.find((item) => item.nDias === days) ?? candidates[0]
      : candidates[0];
    if (selected) this.form.controls.frmPago.setValue(selected.codigo, { emitEvent: false });
  }

  private addDays(isoDate: string, days: number): string {
    const date = new Date(`${isoDate}T12:00:00`);
    if (Number.isNaN(date.getTime())) return '';
    date.setDate(date.getDate() + days);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  private dtoNumber(value: number | string | null | undefined, xmlDecimals: number, manualDecimals = 2): number {
    const numeric = this.toNumber(value);
    return this.origenCompra === 'XML'
      ? Decimal.from(numeric).round(xmlDecimals).toNumber()
      : this.roundNumber(numeric, manualDecimals);
  }

  private decimalScale(places: number): ValidatorFn {
    return (control) => {
      const value = String(control.value ?? '').trim();
      return /^-?\d+(?:\.\d+)?$/.test(value) && (value.split('.')[1]?.length ?? 0) <= places
        ? null : { decimalScale: { places } };
    };
  }

  private buildDto(): CompraArticuloRequest {
    const raw = this.form.getRawValue();
    const detalle = this.detalleArray.getRawValue().map((item, index) => this.mapDetalle(item, index + 1));
    const tCambio = this.dtoNumber(raw.tCambio, 6, 4);

    return {
      proceso: 1,
      tipDocu: NuevaCompraArticulosComponent.TIPO_DOCUMENTO_COMPRA,
      fechaIngreso: this.formatDateForApi(raw.fechaIngreso),
      moneda: this.sanitizeString(raw.moneda),
      tCambio,
      codProve: this.sanitizeString(raw.codProve),
      rucProve: this.sanitizeString(raw.rucProve),
      nomProve: this.sanitizeString(raw.nomProve),
      tipDocProve: this.resolveTipoDocumentoCode(raw.tipDocu),
      serie: this.sanitizeString(raw.serie),
      numFactura: this.sanitizeString(raw.numFactura),
      fechaFactura: this.formatDateForApi(raw.fechaFactura),
      fechaVenci: this.formatDateForApi(raw.fechaVenci),
      totDeta: this.dtoNumber(raw.totDeta, 4),
      totNeto: this.dtoNumber(raw.totNeto, 4),
      exonera: this.dtoNumber(raw.exonera, 4),
      subTotal: this.dtoNumber(raw.subTotal, 4),
      totImpu: this.dtoNumber(raw.totImpu, 4),
      totalDocu: this.dtoNumber(raw.totalDocu, 4),
      totPago: 0,
      docFlete: this.sanitizeString(raw.docFlete),
      montoFlete: this.dtoNumber(raw.montoFlete, 4),
      docPercep: this.sanitizeString(raw.docPercep),
      montoPercep: this.dtoNumber(raw.montoPercep, 4),
      frmPago: this.sanitizeString(raw.frmPago),
      numOrdenCmp: this.sanitizeString(raw.numOrdenCmp),
      operador: this.sanitizeString(raw.operador),
      detalle
    };
  }

  private async loadCompraArticuloForEdit(tipDocu: string, numDocu: string): Promise<void> {
    this.loadingDocument = true;
    this.errorMessage = '';

    try {
      const data = await firstValueFrom(this.comprasService.getCompraArticuloDetalle(tipDocu, numDocu));
      if (!data?.encabezado) {
        this.errorMessage = 'No se encontró información de la compra seleccionada.';
        this.cargarTipoCambio();
        return;
      }
      this.applyCompraArticuloData(data);
    } catch (error) {
      console.error('No se pudo cargar la compra de artículos para edición.', error);
      this.errorMessage = 'No se pudo cargar la compra de artículos para edición.';
      this.cargarTipoCambio();
    } finally {
      this.loadingDocument = false;
    }
  }

  private applyCompraArticuloData(data: CompraArticuloDetalleData): void {
    const header = data.encabezado;
    const tipDocu = this.resolveTipoDocumentoCode(header.tipDocu);
    const moneda = this.sanitizeString(header.moneda);
    const tCambio = this.toNumber(header.tipoCambio);
    this.conservarTipoCambio = tCambio > 0 && (!this.isMonedaBase(moneda) || tCambio !== 1);

    this.form.patchValue(
      {
        tipDocu,
        fechaIngreso: this.formatDateToInput(header.fechaIngreso),
        moneda,
        tCambio,
        codProve: this.sanitizeString(header.codProveedor),
        rucProve: this.sanitizeString(header.rucProveedor),
        nomProve: this.sanitizeString(header.proveedor),
        tipDocProve: tipDocu,
        serie: this.sanitizeString(header.serie),
        numFactura: this.sanitizeString(header.numFactura),
        fechaFactura: this.formatDateToInput(header.fechaFactura),
        fechaVenci: this.formatDateToInput(header.fechaVencimiento),
        frmPago: this.sanitizeString(header.formaPago),
        numOrdenCmp: this.sanitizeString(header.numOrden),
        docFlete: '',
        montoFlete: 0,
        docPercep: '',
        montoPercep: 0,
        operador: this.sanitizeString(header.operador),
        totDeta: this.roundNumber(this.toNumber(header.totalDetalle)),
        totNeto: this.roundNumber(this.toNumber(header.neto)),
        exonera: this.roundNumber(this.toNumber(header.exento)),
        subTotal: this.roundNumber(this.toNumber(header.subTotal)),
        totImpu: this.roundNumber(this.toNumber(header.impuesto)),
        totalDocu: this.roundNumber(this.toNumber(header.total)),
        totPago: this.roundNumber(this.toNumber(header.totalPagado))
      },
      { emitEvent: false }
    );

    this.detalleArray.clear();
    (data.detalle || []).forEach((item) => {
      const group = this.createDetalleGroup();
      group.patchValue(
        {
          codProdu: this.sanitizeString(item.codProducto),
          producto: this.sanitizeString(item.producto),
          almacen: this.sanitizeString(item.almacen),
          cantidad: this.roundNumber(this.toNumber(item.cantidad)),
          undMedida: this.sanitizeString(item.undMedida),
          exento: this.toNumber(item.exento) > 0,
          subTotal: this.roundNumber(this.toNumber(item.mtoTotal)),
          unitSImp: this.roundNumber(this.toNumber(item.costoReal)),
          porDesc: this.roundNumber(this.toNumber(item.porDesc)),
          mtoDesc: this.roundNumber(this.toNumber(item.mtoDesc)),
          mtoNeto: this.roundNumber(this.toNumber(item.neto)),
          porImpto: this.roundNumber(this.toNumber(item.porImpto)),
          mtoImpto: this.roundNumber(this.toNumber(item.mtoImpto)),
          porExonera: this.roundNumber(this.toNumber(item.porExo)),
          mtoExonera: this.roundNumber(this.toNumber(item.mtoExo)),
          unitCImp: this.roundNumber(this.toNumber(item.costo)),
          total: this.roundNumber(this.toNumber(item.total)),
          ultCosto: this.roundNumber(this.toNumber(item.costoReal)),
          observaciones: this.sanitizeString(item.observaciones),
          imponible: this.toNumber(item.imponible) > 0 ? 1 : 0,
          fleteInd: this.roundNumber(this.toNumber(item.fleteInd)),
          fleteTot: this.roundNumber(this.toNumber(item.fleteTot)),
          moneda: this.sanitizeString(item.moneda),
          tcambio: this.roundNumber(this.toNumber(item.tcambio), 4),
          orden: this.toNumber(item.orden),
          codProduProv: this.sanitizeString(item.codProducto),
          productoProv: this.sanitizeString(item.producto)
        },
        { emitEvent: false }
      );
      this.detalleArray.push(group);
      this.registerRowSubscriptions(group);
    });

    this.updateOrdenes();
    this.recalculateTotals();
    this.updateTipoCambioValidators();
    this.cargarTipoCambio();
  }

  private mapDetalle(item: CompraArticuloDetalleFormModel, orden: number): CompraArticuloDetalle {
    const tCambio = this.dtoNumber(this.form.controls.tCambio.value, 6, 4);
    return {
      codProdu: this.sanitizeString(item.codProdu),
      producto: this.sanitizeString(item.producto),
      almacen: this.sanitizeString(item.almacen),
      cantidad: this.dtoNumber(item.cantidad, 4),
      undMedida: this.sanitizeString(item.undMedida),
      exento: item.exento ? 1 : 0,
      subTotal: this.dtoNumber(item.subTotal, 4),
      unitSImp: this.dtoNumber(item.unitSImp, 6),
      porDesc: this.dtoNumber(item.porDesc, 4),
      mtoDesc: this.dtoNumber(item.mtoDesc, 4),
      mtoNeto: this.dtoNumber(item.mtoNeto, 4),
      porImpto: this.dtoNumber(item.porImpto, 4),
      mtoImpto: this.dtoNumber(item.mtoImpto, 4),
      porExonera: this.dtoNumber(item.porExonera, 4),
      mtoExonera: this.dtoNumber(item.mtoExonera, 4),
      unitCImp: this.dtoNumber(item.unitCImp, 6),
      total: this.dtoNumber(item.total, 4),
      ultCosto: this.dtoNumber(item.ultCosto, 6),
      observaciones: this.sanitizeString(item.observaciones),
      imponible: this.toNumber(item.imponible) > 0 ? '1' : '0',
      fleteInd: this.dtoNumber(item.fleteInd, 4),
      fleteTot: this.dtoNumber(item.fleteTot, 4),
      moneda: this.sanitizeString(item.moneda),
      tcambio: tCambio,
      orden,
      codProduProv: this.sanitizeString(item.codProduProv),
      productoProv: this.sanitizeString(item.productoProv)
    };
  }

  private loadCatalogs(): void {
    this.monedasLoading = true;
    this.formasPagoLoading = true;
    this.almacenesLoading = true;

    forkJoin({
      monedas: this.monedaService.getAll().pipe(catchError(() => of([]))),
      formasPago: this.formaPagoService.getAll().pipe(catchError(() => of([]))),
      almacenes: this.almacenService.getAlmacenes().pipe(catchError(() => of([])))
    })
      .pipe(
        finalize(() => {
          this.monedasLoading = false;
          this.formasPagoLoading = false;
          this.almacenesLoading = false;
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ monedas, formasPago, almacenes }) => {
        this.monedas = monedas ?? [];
    this.formasPago = formasPago ?? [];
    this.almacenes = almacenes ?? [];
    this.almacenesFiltered = [...this.almacenes];

        const base = this.monedas.find((item) => item.primario === 1)?.codMoneda ?? this.baseMoneda;
        this.baseMoneda = base || this.baseMoneda;

        if (!this.form.controls.moneda.value) {
          this.form.controls.moneda.setValue(this.baseMoneda, { emitEvent: false });
        }

        if (!this.form.controls.frmPago.value && this.formasPago.length > 0) {
          this.form.controls.frmPago.setValue(this.formasPago[0].codigo, { emitEvent: false });
        }
        if (this.importedDraft) this.applyImportedPayment(this.importedDraft);

        this.updateTipoCambioValidators();
        this.syncDetalleMoneda();
      });
  }

  private registerHeaderSubscriptions(): void {
    this.form.controls.moneda.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.origenCompra === 'XML') this.xmlEconomicChanged = true;
      this.conservarTipoCambio = false;
      this.updateTipoCambioValidators();
      this.syncDetalleMoneda();
      this.cargarTipoCambio(true);
    });

    this.form.controls.tipDocu.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      this.form.controls.tipDocProve.setValue(this.resolveTipoDocumentoCode(value), { emitEvent: false });
    });

    this.form.controls.frmPago.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.updateFechaVencimientoCredito();
    });

    this.form.controls.fechaFactura.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.updateFechaVencimientoCredito();
      this.cargarTipoCambio();
    });

    this.form.controls.fechaIngreso.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (!this.form.controls.fechaFactura.value) this.cargarTipoCambio();
    });

    this.form.controls.tCambio.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.origenCompra === 'XML') this.xmlEconomicChanged = true;
      if (this.form.controls.tCambio.dirty && this.form.controls.tCambio.valid) this.tipoCambioError = '';
      this.syncDetalleMoneda();
    });

    this.tipoCambioFecha$.pipe(
      distinctUntilChanged((previous, current) => previous.fecha === current.fecha && !current.forzar),
      switchMap(({ fecha }) => {
        this.tipoCambioLoading = true;
        this.tipoCambioError = '';
        return this.tipoCambioService.fetchTipoCambio(fecha, 'usd').pipe(
          catchError((error: unknown) => {
            console.error('No se pudo cargar el tipo de cambio USD de la compra.', error);
            if (!this.conservarTipoCambio && !this.form.controls.tCambio.dirty) {
              this.tipoCambioError = 'No se pudo consultar el tipo de cambio USD. Ingrese el valor manualmente.';
            }
            return of([]);
          }),
          finalize(() => { this.tipoCambioLoading = false; })
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((items) => {
      const valor = valorTipoCambioCompraUsd(items);
      if (valor === null && !this.tipoCambioError && !this.conservarTipoCambio && !this.form.controls.tCambio.dirty) {
        this.tipoCambioError = 'No hay tipo de cambio USD para esta fecha. Ingrese el valor manualmente.';
      }
      if (!this.conservarTipoCambio && !this.form.controls.tCambio.dirty) {
        this.form.controls.tCambio.setValue(valor ?? 0, { emitEvent: false });
        this.syncDetalleMoneda();
      }
    });

    merge(this.form.controls.montoFlete.valueChanges, this.form.controls.montoPercep.valueChanges)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.origenCompra === 'XML') this.xmlEconomicChanged = true;
        this.recalculateTotals();
      });
  }

  private cargarTipoCambio(forzar = false): void {
    const fecha = fechaTipoCambioCompra(this.form.controls.fechaFactura.value, this.form.controls.fechaIngreso.value);
    this.tipoCambioFecha$.next({ fecha, forzar });
  }

  private updateFechaVencimientoCredito(): void {
    const dias = this.diasCreditoSeleccionado;
    const fechaFactura = this.form.controls.fechaFactura.value;
    if (dias === null || !/^\d{4}-\d{2}-\d{2}$/.test(fechaFactura)) return;

    const fecha = new Date(`${fechaFactura}T00:00:00Z`);
    if (Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== fechaFactura) return;
    fecha.setUTCDate(fecha.getUTCDate() + dias);
    if (Number.isNaN(fecha.getTime())) return;
    this.form.controls.fechaVenci.setValue(fecha.toISOString().slice(0, 10));
  }

  private registerRowSubscriptions(group: FormGroup<CompraArticuloDetalleForm>): void {
    group.controls.cantidad.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const currentIndex = this.detalleArray.controls.indexOf(group);
      if (currentIndex < 0) return;
      if (this.origenCompra === 'XML') {
        const draftLine = this.importedLines.get(group);
        const quantity = group.controls.cantidad.value;
        if (draftLine && quantity > 0 && group.controls.cantidad.valid) {
          const price = Decimal.from(draftLine.originalAmounts.gross).div(Decimal.from(quantity)).round(6).toNumber();
          const total = Decimal.from(draftLine.originalAmounts.total);
          group.patchValue({ unitSImp: price, unitCImp: total.div(Decimal.from(quantity)).round(6).toNumber() }, { emitEvent: false });
        }
        return;
      }
      this.recalculateRow(currentIndex);
    });
    merge(
      group.controls.unitSImp.valueChanges,
      group.controls.porDesc.valueChanges,
      group.controls.porImpto.valueChanges,
      group.controls.porExonera.valueChanges,
      group.controls.exento.valueChanges
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        const currentIndex = this.detalleArray.controls.indexOf(group);
        if (currentIndex >= 0) {
          if (this.origenCompra === 'XML') this.xmlEconomicChanged = true;
          this.recalculateRow(currentIndex);
        }
      });
  }

  private loadDocumentosCompra(): void {
    this.documentosCompraLoading = true;
    this.http
      .get<DocumentoCompra[] | DocumentoCompra>(this.documentoCompraUrl)
      .pipe(
        catchError(() => of([])),
        finalize(() => {
          this.documentosCompraLoading = false;
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response) => {
        const items = Array.isArray(response) ? response : response ? [response] : [];
        this.documentosCompra = items;
        const selectedDoc =
          this.documentosCompra.find(
            (doc) => this.sanitizeString(doc.CA04_CodDocu) === NuevaCompraArticulosComponent.TIPO_DOCUMENTO_COMPRA
          ) ??
          this.documentosCompra.find((doc) => this.sanitizeString(doc.CA04_CodDocu) === this.form.controls.tipDocu.value) ??
          this.documentosCompra[0];

        const selectedCode = this.resolveTipoDocumentoCode(selectedDoc?.CA04_CodDocu);
        this.form.controls.tipDocu.setValue(selectedCode, { emitEvent: false });
        this.form.controls.tipDocProve.setValue(selectedCode, { emitEvent: false });
      });
  }

  private updateTipoCambioValidators(): void {
    const control = this.form.controls.tCambio;
    const validators = [Validators.required, Validators.min(0.0001)];
    if (this.origenCompra === 'XML') validators.push(this.decimalScale(6));
    control.setValidators(validators);
    control.updateValueAndValidity({ emitEvent: false });
  }

  private syncDetalleMoneda(): void {
    const moneda = this.form.controls.moneda.value;
    const tcambio = this.form.controls.tCambio.value;
    this.detalleArray.controls.forEach((group) => {
      group.patchValue({ moneda, tcambio }, { emitEvent: false });
    });
  }

  private updateOrdenes(): void {
    this.detalleArray.controls.forEach((group, index) => {
      group.controls.orden.setValue(index + 1, { emitEvent: false });
    });
  }

  private handleError(message: string, error: unknown): void {
    console.error(message, error);
    this.errorMessage = message;
    Swal.fire({
      title: 'Error',
      text: message,
      icon: 'error'
    });
  }

  private getOperador(): string {
    return this.authService.getCurrentUser()?.usuario ?? '';
  }

  private isMonedaBase(moneda: string): boolean {
    return moneda === this.baseMoneda;
  }

  private normalizeValue(value?: string): string | undefined {
    if (!value) {
      return undefined;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  private toNumber(value: number | string | null | undefined): number {
    const numeric = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(numeric) ? numeric : 0;
  }

  private roundNumber(value: number, decimals = 2): number {
    const factor = Math.pow(10, decimals);
    return Math.round(value * factor) / factor;
  }

  private resolveTipoDocumentoCode(value?: string | null): string {
    const requestedCode = this.sanitizeString(value);
    const matchedDoc = requestedCode
      ? this.documentosCompra.find((doc) => this.sanitizeString(doc.CA04_CodDocu) === requestedCode)
      : undefined;
    const fallbackDoc =
      this.documentosCompra.find(
        (doc) => this.sanitizeString(doc.CA04_CodDocu) === NuevaCompraArticulosComponent.TIPO_DOCUMENTO_COMPRA
      ) ?? this.documentosCompra[0];

    return this.sanitizeString(matchedDoc?.CA04_CodDocu ?? fallbackDoc?.CA04_CodDocu ?? requestedCode);
  }

  private sanitizeString(value: string | null | undefined): string {
    return (value ?? '').toString().trim();
  }

  private formatDateForApi(value: string | null | undefined): string {
    const trimmed = this.sanitizeString(value);
    if (!trimmed) {
      return '';
    }
    if (trimmed.includes('/')) {
      return trimmed;
    }
    const parts = trimmed.split('-');
    if (parts.length !== 3) {
      return trimmed;
    }
    const [year, month, day] = parts;
    if (!year || !month || !day) {
      return trimmed;
    }
    return `${day}/${month}/${year}`;
  }

  private formatDateToInput(value: string | null | undefined): string {
    const trimmed = this.sanitizeString(value);
    if (!trimmed) {
      return '';
    }
    const inputDate = toPmsDateInputValue(trimmed);
    if (inputDate) return inputDate;
    const date = new Date(trimmed);
    if (!Number.isNaN(date.getTime())) {
      const year = date.getFullYear();
      const month = `${date.getMonth() + 1}`.padStart(2, '0');
      const day = `${date.getDate()}`.padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
    if (trimmed.includes('/')) {
      const parts = trimmed.split('/');
      if (parts.length === 3) {
        const [day, month, year] = parts;
        return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
      }
    }
    return trimmed;
  }

  private todayIso(): string {
    return toPmsDateInputValue(new Date());
  }

  private minArrayLength(min: number): ValidatorFn {
    return (control) => {
      const value = control as FormArray;
      return value && value.length >= min ? null : { minArrayLength: { min } };
    };
  }

  private dateRangeValidator(): ValidatorFn {
    return (control) => {
      const group = control as FormGroup<CompraArticuloForm>;
      const inicio = group.controls.fechaFactura.value;
      const fin = group.controls.fechaVenci.value;
      if (!inicio || !fin) {
        return null;
      }
      return fin >= inicio ? null : { fechaRango: true };
    };
  }

  private tipoCambioValidator(): ValidatorFn {
    return (control) => {
      const group = control as FormGroup<CompraArticuloForm>;
      const moneda = group.controls.moneda.value;
      const tcambio = this.toNumber(group.controls.tCambio.value);
      if (!moneda) {
        return null;
      }
      if (this.isMonedaBase(moneda)) {
        return null;
      }
      return tcambio > 0 ? null : { tipoCambio: true };
    };
  }
}
