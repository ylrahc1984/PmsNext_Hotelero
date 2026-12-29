import { CommonModule } from '@angular/common';
import { ConnectedPosition, OverlayModule } from '@angular/cdk/overlay';
import { CdkScrollable } from '@angular/cdk/scrolling';
import { Component, DestroyRef, ElementRef, HostListener, Input, Output, EventEmitter, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, catchError, debounceTime, distinctUntilChanged, forkJoin, map, of, switchMap, takeUntil, tap } from 'rxjs';
import Swal from 'sweetalert2';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { normalizePmsDateDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { PmsDateInputComponent } from 'src/app/theme/shared/components/pms-date-input/pms-date-input.component';
import { Almacen } from '../../almacen/interfaces/Almacen.interface';
import { AlmacenService } from '../../almacen/almacen.service';
import { Producto } from '../../producto-list/interfaces/Producto.interface';
import { ProductoResponse } from '../../producto-list/interfaces/ProductoResponse.interface';
import { LineaProducto } from '../../producto-list/interfaces/LineaProducto.interface';
import { CategoriaProducto } from '../../producto-list/interfaces/CategoriaProducto.interface';
import { ProductoService } from '../../producto-list/producto.service';
import { AuthService } from 'src/app/core/services/auth.service';
import { EmpresaContextService } from 'src/app/core/services/empresa-context.service';
import { MovimientoAlmacenDetalle, MovimientoAlmacenRequest, TIPOS_DOCUMENTO_MOVIMIENTO } from '../movimientos-almacen.model';
import { MovimientosAlmacenService } from '../movimientos-almacen.service';
import { MovimientoAlmacenPdfService } from '../movimiento-almacen-pdf.service';
import { AnalisisInventarioService } from '../../reportes/analisis-inventario/services/analisis-inventario.service';

interface Linea {
  tipoProducto          : string;
  codigoProducto        : string;
  nombreProducto        : string;
  unidadMedida          : string;
  almacenOrigen         : string;
  almacenDestino        : string;
  cantidad              : number | null;
  costoUnitario         : number | null;
  stockReferencia       : number | null;
}

interface DetailedFilters {
  codigo: string;
  nombre: string;
  linea: string;
  categoria: string;
  almacen: string;
  page: number;
}

@Component({
  selector: 'app-almacen-picker', standalone: true, imports: [CommonModule, FormsModule, OverlayModule],
  template: `<div class="picker" cdkOverlayOrigin #pickerOrigin="cdkOverlayOrigin" (keydown.escape)="close()">
    <button type="button" class="picker-trigger" [disabled]="readonly" (click)="toggle()" [title]="selected?.CAC05_NomAlmacen || 'Seleccionar almacén'">
      <span>{{ selected ? selected.CAC05_NomAlmacen : (placeholder || 'Seleccionar') }}</span><small>{{ selected?.CAC05_CodAlmacen }}</small><i class="feather icon-chevron-down"></i>
    </button>
    <ng-template cdkConnectedOverlay [cdkConnectedOverlayOrigin]="pickerOrigin" [cdkConnectedOverlayOpen]="open"
      [cdkConnectedOverlayPositions]="menuPositions" [cdkConnectedOverlayWidth]="pickerOrigin.elementRef.nativeElement.offsetWidth"
      [cdkConnectedOverlayPush]="true" [cdkConnectedOverlayViewportMargin]="8" (overlayOutsideClick)="close()">
      <div class="picker-menu" (keydown.escape)="close()">
        <input #searchBox type="text" [(ngModel)]="query" (ngModelChange)="cursor = 0" (keydown)="onKeydown($event)" placeholder="Código o nombre" aria-label="Buscar almacén">
        <div class="picker-options">
          <button *ngIf="allowEmpty" type="button" (click)="choose('')">Sin destino</button>
          <button *ngFor="let item of options; let index = index" type="button" [class.active]="index === cursor" (click)="choose(item.CAC05_CodAlmacen)"><span>{{ item.CAC05_NomAlmacen }}</span><small>{{ item.CAC05_CodAlmacen }}</small></button>
          <div *ngIf="!options.length" class="picker-empty">Sin coincidencias</div>
        </div>
      </div>
    </ng-template>
  </div>`,
  styles: [`.picker{position:relative;min-width:0}.picker-trigger{width:100%;min-height:2.35rem;padding:.35rem .55rem;border:1px solid #dce3eb;border-radius:.5rem;background:#fff;text-align:left;display:flex;align-items:center;gap:.35rem;color:#405269}.picker-trigger span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}.picker-trigger small{color:#8391a0}.picker-trigger:disabled{background:#f6f8fa}.picker-menu{width:100%;padding:.5rem;border:1px solid #dce3eb;border-radius:.6rem;background:#fff;box-shadow:0 12px 26px #1c355a24}.picker-menu input{width:100%;padding:.4rem .55rem;border:1px solid #dce3eb;border-radius:.4rem;outline:0}.picker-options{max-height:min(13rem, 40vh);overflow:auto;margin-top:.4rem}.picker-options button{display:flex;justify-content:space-between;gap:.5rem;width:100%;padding:.42rem .5rem;border:0;border-radius:.35rem;background:#fff;text-align:left;color:#405269}.picker-options button:hover,.picker-options button.active{background:#edf5fb}.picker-options small{color:#8b98a6}.picker-empty{padding:.5rem;color:#8b98a6}`]
})
export class AlmacenPickerComponent {
  @Input() almacenes: Almacen[] = [];
  @Input() recent: string[] = [];
  @Input() value = '';
  @Input() placeholder = '';
  @Input() allowEmpty = false;
  @Input() readonly = false;
  @Output() valueChange = new EventEmitter<string>();
  @ViewChild('searchBox') searchBox?: ElementRef<HTMLInputElement>;
  open = false;
  query = '';
  cursor = 0;
  readonly menuPositions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 }
  ];
  get selected(): Almacen | undefined { return this.almacenes.find((item) => item.CAC05_CodAlmacen === this.value); }
  get options(): Almacen[] {
    const term = this.query.trim().toLocaleLowerCase();
    const priority = (code: string) => { const index = this.recent.indexOf(code); return index < 0 ? 999 : index; };
    const sorted = [...this.almacenes].sort((a, b) => priority(a.CAC05_CodAlmacen) - priority(b.CAC05_CodAlmacen));
    return (term ? sorted.filter((item) => `${item.CAC05_CodAlmacen} ${item.CAC05_NomAlmacen}`.toLocaleLowerCase().includes(term)) : sorted).slice(0, 60);
  }
  toggle(): void { this.open = !this.open; this.query = ''; this.cursor = 0; if (this.open) setTimeout(() => this.searchBox?.nativeElement.focus()); }
  close(): void { this.open = false; }
  choose(value: string): void { this.valueChange.emit(value); this.close(); }
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') { event.preventDefault(); this.cursor = Math.min(this.cursor + 1, this.options.length - 1); }
    if (event.key === 'ArrowUp') { event.preventDefault(); this.cursor = Math.max(0, this.cursor - 1); }
    if (event.key === 'Enter') { event.preventDefault(); const item = this.options[this.cursor]; if (item) this.choose(item.CAC05_CodAlmacen); }
  }
}

@Component({
  selector: 'app-movimiento-almacen-form', standalone: true,
  imports: [CommonModule, FormsModule, PmsDateInputComponent, AlmacenPickerComponent, CdkScrollable],
  templateUrl: './movimiento-almacen-form.component.html',
  styleUrl: './movimiento-almacen-form.component.scss'
})
export class MovimientoAlmacenFormComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly service = inject(MovimientosAlmacenService);
  private readonly pdf = inject(MovimientoAlmacenPdfService);
  private readonly warehouseService = inject(AlmacenService);
  private readonly productService = inject(ProductoService);
  private readonly inventoryService = inject(AnalisisInventarioService);
  private readonly dateService = inject(OperationalDateService);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly empresa = inject(EmpresaContextService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly searches = new Subject<string>();
  private readonly detailedSearches = new Subject<DetailedFilters>();
  private readonly detailedNameChanges = new Subject<string>();
  @ViewChild('productSearch') productSearch?: ElementRef<HTMLInputElement>;
  @ViewChild('detailedName') detailedName?: ElementRef<HTMLInputElement>;
  @ViewChild('productDialog') productDialog?: ElementRef<HTMLDialogElement>;

  mode: 'nuevo' | 'editar' | 'ver' = 'nuevo';
  loading = true;
  saving = false;
  printing = false;
  searched = false;
  searching = false;
  submitted = false;
  dirty = false;
  leaving = false;
  error = '';
  documentNumber = '';
  tipoDocumento = '';
  readonly tiposDocumento = TIPOS_DOCUMENTO_MOVIMIENTO;
  get tipoDocumentoHistorico(): boolean {
    return !!this.tipoDocumento && !this.tiposDocumento.some((item) => item.codigo === this.tipoDocumento);
  }
  fecha = '';
  personaRemite = '';
  documentoGuia = '';
  personaRecibe = '';
  descripcion = '';
  origen = '';
  destino = '';
  inheritWarehouses = true;
  almacenes: Almacen[] = [];
  recent: string[] = [];
  query = '';
  products: Producto[] = [];
  activeProductIndex = 0;
  showProductModal = false;
  detailedCode = '';
  detailedNameQuery = '';
  detailedLine = '';
  detailedCategory = '';
  detailedLines: LineaProducto[] = [];
  detailedCategories: CategoriaProducto[] = [];
  detailedProducts: Producto[] = [];
  detailedStock = new Map<string, number | null>();
  detailedStockError = '';
  detailedLoading = false;
  detailedSearched = false;
  detailedError = '';
  detailedPage = 1;
  detailedPages = 1;
  detailedTotal = 0;
  lines: Linea[] = [];
  private readonly detailedCatalogCache = new Map<string, ProductoResponse>();
  private readonly detailedInventoryCache = new Map<string, { stock: Map<string, number | null>; expiresAt: number }>();
  private readonly stockCacheDurationMs = 60_000;
  private lastDetailedSearchKey = '';
  private pendingDetailedSearchKey = '';
  private initialSnapshot = '';

  get readonly(): boolean { return this.mode === 'ver'; }
  get title(): string { return this.mode === 'nuevo' ? 'Nuevo movimiento' : this.mode === 'editar' ? 'Editar movimiento' : 'Visualizar movimiento'; }
  get total(): number { return this.lines.reduce((sum, line) => sum + this.importe(line), 0); }
  get recentKey(): string {
    const company = this.empresa.getSnapshot()?.MA04_Unidad;
    const user = this.auth.getCurrentUser()?.usuario;
    return company && user ? `pms_mov_alm_recent:${company}:${user}` : '';
  }

  ngOnInit(): void {
    const params = this.route.snapshot.paramMap;
    this.mode = params.get('modo') === 'ver' ? 'ver' : params.get('modo') === 'editar' ? 'editar' : 'nuevo';
    this.tipoDocumento = this.mode === 'nuevo' ? 'SAL' : (params.get('tipoDocumento') ?? '');
    this.documentNumber = params.get('numeroDocumento') ?? '';
    try { this.recent = this.recentKey ? JSON.parse(localStorage.getItem(this.recentKey) || '[]') as string[] : []; } catch { this.recent = []; }
    this.searches.pipe(
      debounceTime(180), distinctUntilChanged(),
      switchMap((term) => {
        if (!term.trim()) { this.searching = false; return of([] as Producto[]); }
        this.searching = true;
        return forkJoin([
          this.productService.getProductos({ nomProducto: term, pageNumber: 1, pageSize: 25 }),
          this.productService.obtenerProductoPorCodigo(term)
        ]).pipe(
          catchError(() => { this.toast.warning('No se pudo buscar productos.'); return of([{ datos: [] as Producto[] }, null] as const); }),
          switchMap(([list, exact]) => of([...new Map([...(exact?.MAC02_CodProducto === term ? [exact] : []), ...(list.datos ?? [])].map((item) => [item.MAC02_CodProducto, item])).values()])),
        );
      }), takeUntilDestroyed(this.destroyRef)
    ).subscribe((items) => { this.products = items; this.activeProductIndex = 0; this.searching = false; this.searched = true; });

    this.detailedNameChanges.pipe(debounceTime(2000), takeUntilDestroyed(this.destroyRef)).subscribe((name) => {
      if (this.showProductModal && name && name === this.detailedNameQuery.trim()) this.searchDetailed(1);
    });

    this.detailedSearches.pipe(
      switchMap((filters) => {
        this.detailedLoading = true;
        this.detailedError = '';
        this.detailedStockError = '';
        this.detailedStock = new Map();
        const catalogKey = this.catalogCacheKey(filters);
        const inventoryKey = this.inventoryCacheKey(filters);
        const cachedCatalog = this.detailedCatalogCache.get(catalogKey);
        const catalog$ = cachedCatalog ? of(cachedCatalog) : this.productService.getProductos({ codProducto: filters.codigo, nomProducto: filters.nombre, linea: filters.linea, categoria: filters.categoria, pageNumber: filters.page, pageSize: 20 }).pipe(
          tap((response) => {
            if (this.detailedCatalogCache.size >= 30) this.detailedCatalogCache.delete(this.detailedCatalogCache.keys().next().value!);
            this.detailedCatalogCache.set(catalogKey, response);
          })
        );
        return catalog$.pipe(
          switchMap((response) => {
            if (!filters.almacen || !response.datos?.length) return of({ response, stock: new Map<string, number | null>(), key: this.detailedSearchKey(filters) });
            const cachedInventory = this.detailedInventoryCache.get(inventoryKey);
            if (cachedInventory && cachedInventory.expiresAt > Date.now()) return of({ response, stock: cachedInventory.stock, key: this.detailedSearchKey(filters) });
            return this.inventoryService.consultarInventario({ almacen: filters.almacen, codProducto: filters.codigo, busqueda: filters.nombre, linea: filters.linea, categoria: filters.categoria, soloConExistencia: false }).pipe(
              map((items) => new Map<string, number | null>(items.filter((item) => item.codAlmacen === filters.almacen && item.codProducto != null).map((item): [string, number | null] => [item.codProducto!, this.normalizeStock(item.stock)]))),
              tap((stock) => {
                if (this.detailedInventoryCache.size >= 12) this.detailedInventoryCache.delete(this.detailedInventoryCache.keys().next().value!);
                this.detailedInventoryCache.set(inventoryKey, { stock, expiresAt: Date.now() + this.stockCacheDurationMs });
              }),
              map((stock) => ({ response, stock, key: this.detailedSearchKey(filters) })),
              catchError(() => { this.detailedStockError = 'No se pudo consultar el stock del almacén de origen.'; return of({ response, stock: new Map<string, number | null>(), key: '' }); })
            );
          }),
          catchError(() => { this.detailedError = 'No se pudieron consultar los productos.'; return of({ response: { datos: [] as Producto[], paginacion: [] }, stock: new Map<string, number | null>(), key: '' }); }),
          takeUntil(this.detailedNameChanges)
        );
      }), takeUntilDestroyed(this.destroyRef)
    ).subscribe(({ response, stock, key }) => {
      this.detailedProducts = response.datos ?? [];
      this.detailedStock = stock;
      this.lastDetailedSearchKey = key;
      this.pendingDetailedSearchKey = '';
      this.detailedSearched = true;
      const pagination = response.paginacion?.[0];
      this.detailedTotal = pagination?.TotalRegistros ?? this.detailedProducts.length;
      this.detailedPages = Math.max(1, pagination?.TotalPaginas ?? 1);
      this.detailedLoading = false;
    });

    forkJoin({ almacenes: this.warehouseService.getAlmacenes(), fecha: this.dateService.ensureLoaded() }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ almacenes, fecha }) => {
        this.almacenes = almacenes;
        this.recent = this.recent.filter((code) => almacenes.some((item) => item.CAC05_CodAlmacen === code));
        this.fecha = normalizePmsDateDDMMYYYY(fecha);
        if (this.mode === 'nuevo') { this.loading = false; this.capture(); }
        else this.loadExisting();
      },
      error: () => { this.loading = false; this.error = 'No se pudieron cargar la fecha operativa y los almacenes.'; }
    });
  }

  private loadExisting(): void {
    forkJoin({ header: this.service.buscarExacto(this.tipoDocumento, this.documentNumber), detail: this.service.detalle(this.tipoDocumento, this.documentNumber) })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: ({ header, detail }) => {
          this.fecha = normalizePmsDateDDMMYYYY(header.fecha);
          this.personaRemite = header.personaRemite ?? '';
          this.documentoGuia = header.documentoGuia ?? '';
          this.personaRecibe = header.personaRecibe ?? '';
          this.descripcion = header.descripcion ?? '';
          this.lines = detail.map((item) => this.mapLine(item));
          this.lines.forEach((line) => this.refreshLineStock(line));
          this.loading = false; this.capture();
        },
        error: (error: unknown) => { this.loading = false; this.error = error instanceof Error ? error.message : 'No se pudo cargar el movimiento.'; }
      });
  }

  private mapLine(item: MovimientoAlmacenDetalle): Linea {
    return { tipoProducto: item.tipoProducto ?? '', codigoProducto: item.codigoProducto ?? '', nombreProducto: item.nombreProducto ?? '', unidadMedida: item.unidadMedida ?? '', almacenOrigen: item.almacenOrigen ?? '', almacenDestino: item.almacenDestino ?? '', cantidad: item.cantidad, costoUnitario: item.costoUnitario, stockReferencia: null };
  }

  searchProducts(): void { if (!this.readonly) { this.products = []; this.activeProductIndex = 0; this.searches.next(this.query); } }
  openProductModal(): void {
    if (this.readonly) return;
    this.products = [];
    this.detailedNameChanges.next('');
    this.detailedCode = '';
    this.detailedNameQuery = '';
    this.resetDetailedResults();
    this.productDialog?.nativeElement.showModal();
    this.showProductModal = true;
    if (!this.detailedLines.length) {
      this.productService.getLineas().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (items) => { this.detailedLines = items; },
        error: () => { this.detailedError = 'No se pudieron cargar las líneas de productos.'; }
      });
    }
    setTimeout(() => this.detailedName?.nativeElement.focus());
  }
  closeProductModal(): void {
    this.detailedNameChanges.next('');
    this.detailedLoading = false;
    this.pendingDetailedSearchKey = '';
    this.productDialog?.nativeElement.close();
    this.showProductModal = false;
  }
  private resetDetailedResults(): void {
    this.detailedProducts = [];
    this.detailedStock = new Map();
    this.detailedTotal = 0;
    this.detailedPage = 1;
    this.detailedPages = 1;
    this.detailedLoading = false;
    this.detailedSearched = false;
    this.detailedError = '';
    this.detailedStockError = '';
    this.lastDetailedSearchKey = '';
    this.pendingDetailedSearchKey = '';
  }
  onDetailedNameChange(value: string): void {
    if (value.trim()) this.detailedCode = '';
    this.resetDetailedResults();
    this.detailedNameChanges.next(value.trim());
  }
  onDetailedCodeChange(value: string): void {
    if (value.trim()) this.detailedNameQuery = '';
    this.detailedNameChanges.next('');
    this.resetDetailedResults();
  }
  runDetailedSearch(): void {
    this.detailedNameChanges.next('');
    this.searchDetailed(1, true);
  }
  chooseDetailedProduct(product: Producto): void {
    const stock = this.inheritWarehouses && this.detailedStock.has(product.MAC02_CodProducto) ? this.modalStock(product) : undefined;
    this.closeProductModal();
    this.addProduct(product, stock);
  }
  changeDetailedLine(): void {
    this.detailedCategory = '';
    this.detailedCategories = [];
    if (this.detailedLine) {
      this.productService.getCategoriasPorLinea(this.detailedLine).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (items) => { this.detailedCategories = items; },
        error: () => { this.detailedError = 'No se pudieron cargar las categorías.'; }
      });
    }
    this.searchDetailed(1);
  }
  private catalogCacheKey(filters: DetailedFilters): string {
    return JSON.stringify([this.empresa.getSnapshot()?.MA04_Unidad, filters.codigo, filters.nombre, filters.linea, filters.categoria, filters.page]);
  }
  private inventoryCacheKey(filters: DetailedFilters): string {
    return JSON.stringify([this.empresa.getSnapshot()?.MA04_Unidad, filters.almacen, filters.codigo, filters.nombre, filters.linea, filters.categoria]);
  }
  private detailedSearchKey(filters: DetailedFilters): string {
    return JSON.stringify([this.catalogCacheKey(filters), filters.almacen]);
  }
  searchDetailed(page = 1, refresh = false): void {
    this.detailedPage = page;
    const filters: DetailedFilters = { codigo: this.detailedCode.trim(), nombre: this.detailedNameQuery.trim(), linea: this.detailedLine, categoria: this.detailedCategory, almacen: this.origen, page };
    const inventoryKey = this.inventoryCacheKey(filters);
    if (refresh) {
      this.detailedCatalogCache.clear();
      this.detailedInventoryCache.delete(inventoryKey);
      this.lastDetailedSearchKey = '';
    }
    const cachedStock = this.detailedInventoryCache.get(inventoryKey);
    const searchKey = this.detailedSearchKey(filters);
    if (!refresh && this.detailedLoading && this.pendingDetailedSearchKey === searchKey) return;
    if (!refresh && this.lastDetailedSearchKey === searchKey && (!filters.almacen || !this.detailedProducts.length || (cachedStock && cachedStock.expiresAt > Date.now()))) return;
    this.pendingDetailedSearchKey = searchKey;
    this.detailedSearches.next(filters);
  }
  productKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') { event.preventDefault(); this.activeProductIndex = Math.min(this.activeProductIndex + 1, this.products.length - 1); }
    if (event.key === 'ArrowUp') { event.preventDefault(); this.activeProductIndex = Math.max(0, this.activeProductIndex - 1); }
    if (event.key === 'Enter') { event.preventDefault(); const item = this.products[this.activeProductIndex]; if (item) this.addProduct(item); }
    if (event.key === 'Escape') this.products = [];
  }
  addProduct(product: Producto, stockFromModal?: number | null): void {
    if (this.readonly) return;
    const ultimoCosto = product.MAC02_UltimoCto == null ? null : Number(product.MAC02_UltimoCto);
    const line: Linea = { tipoProducto: 'P', codigoProducto: product.MAC02_CodProducto, nombreProducto: product.MAC02_NomProducto, unidadMedida: product.MAC02_UnmProdu ?? '', almacenOrigen: this.inheritWarehouses ? this.origen : '', almacenDestino: this.inheritWarehouses ? this.destino : '', cantidad: null, costoUnitario: ultimoCosto != null && Number.isFinite(ultimoCosto) && ultimoCosto >= 0 ? ultimoCosto : null, stockReferencia: stockFromModal ?? null };
    this.lines.push(line);
    if (stockFromModal === undefined) this.refreshLineStock(line);
    this.products = []; this.query = ''; this.searches.next(''); this.touch();
    setTimeout(() => document.getElementById(`cantidad-${this.lines.length - 1}`)?.focus());
  }
  onQuantityEnter(event: Event): void { event.preventDefault(); this.productSearch?.nativeElement.focus(); }
  removeLine(index: number): void { this.lines.splice(index, 1); this.touch(); }
  importe(line: Linea): number { return Math.round(((Number(line.cantidad) || 0) * (Number(line.costoUnitario) || 0)) * 10000) / 10000; }
  modalStock(product: Producto): number | null { return this.detailedStock.get(product.MAC02_CodProducto) ?? null; }
  private normalizeStock(value: number | null | undefined): number | null {
    if (value == null) return null;
    const stock = Number(value);
    return Number.isFinite(stock) ? stock : null;
  }
  private refreshLineStock(line: Linea): void {
    const almacen = line.almacenOrigen;
    const codigo = line.codigoProducto;
    line.stockReferencia = null;
    if (!almacen || !codigo) return;
    this.inventoryService.consultarInventario({ almacen, codProducto: codigo, soloConExistencia: false })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (items) => {
          if (line.almacenOrigen !== almacen) return;
          line.stockReferencia = this.normalizeStock(items.find((item) => item.codAlmacen === almacen && item.codProducto === codigo)?.stock);
        },
        error: () => { if (line.almacenOrigen === almacen) line.stockReferencia = null; }
      });
  }
  setWarehouse(line: Linea | null, side: 'origen' | 'destino', code: string): void {
    if (line) line[side === 'origen' ? 'almacenOrigen' : 'almacenDestino'] = code;
    else this[side] = code;
    if (side === 'origen') {
      if (line) this.refreshLineStock(line);
      else if (this.showProductModal) this.searchDetailed(this.detailedPage);
    }
    if (code) { this.recent = [code, ...this.recent.filter((item) => item !== code)].slice(0, 5); if (this.recentKey) localStorage.setItem(this.recentKey, JSON.stringify(this.recent)); }
    this.touch();
  }
  async applyAll(): Promise<void> {
    if (!this.lines.length) return;
    const overwrites = this.lines.some((line) => (line.almacenOrigen && line.almacenOrigen !== this.origen) || (line.almacenDestino && line.almacenDestino !== this.destino));
    if (overwrites) {
      const answer = await Swal.fire({ title: 'Aplicar almacenes a todas las líneas', text: 'Se sobrescribirán los almacenes asignados individualmente.', icon: 'question', showCancelButton: true, confirmButtonText: 'Aplicar', cancelButtonText: 'Cancelar' });
      if (!answer.isConfirmed) return;
    }
    this.lines.forEach((line) => { line.almacenOrigen = this.origen; line.almacenDestino = this.destino; this.refreshLineStock(line); });
    this.touch();
  }
  touch(): void { this.dirty = this.snapshot() !== this.initialSnapshot; }
  private capture(): void { this.initialSnapshot = this.snapshot(); this.dirty = false; }
  private snapshot(): string { return JSON.stringify([this.tipoDocumento, this.fecha, this.personaRemite, this.documentoGuia, this.personaRecibe, this.descripcion, this.origen, this.destino, this.inheritWarehouses, this.lines]); }
  private validMoney(value: number | null, positive: boolean): boolean {
    return value != null && Number.isFinite(value) && (positive ? value > 0 : value >= 0) && value <= 922337203685477.5807 && Math.abs(value * 10000 - Math.round(value * 10000)) < .000001;
  }
  lineInvalid(line: Linea): boolean {
    return !line.tipoProducto.trim() || line.tipoProducto.length > 2 || !line.codigoProducto || line.codigoProducto.length > 15 || line.nombreProducto.length > 70 || line.unidadMedida.length > 4 || !this.validMoney(line.cantidad, true) || !this.validMoney(line.costoUnitario, false) || !this.validMoney(this.importe(line), false) || !line.almacenOrigen || (line.almacenDestino !== '' && line.almacenDestino === line.almacenOrigen);
  }
  get canSave(): boolean {
    const iso = toPmsDateInputValue(this.fecha);
    return !this.readonly && !this.loading && !this.saving && !!this.tipoDocumento.trim() && this.tipoDocumento.length <= 3 && !!iso && iso >= '1900-01-01' && iso <= '2079-06-06' && this.documentoGuia.length <= 15 && this.personaRemite.length <= 40 && this.personaRecibe.length <= 40 && this.descripcion.length <= 200 && this.lines.length > 0 && this.lines.every((line) => !this.lineInvalid(line));
  }
  save(): void {
    this.submitted = true;
    if (!this.canSave) { this.error = 'Revise el encabezado y las líneas. Indique tipo de producto y costo unitario confirmado en cada línea.'; return; }
    const request: MovimientoAlmacenRequest = {
      tipoDocumento: this.tipoDocumento.trim(), documentoGuia: this.documentoGuia.trim(), fecha: toPmsDateInputValue(this.fecha), personaRecibe: this.personaRecibe.trim(), personaRemite: this.personaRemite.trim(), descripcion: this.descripcion.trim(),
      detalle: this.lines.map((line, index) => ({ tipoProducto: line.tipoProducto.trim(), codigoProducto: line.codigoProducto, nombreProducto: line.nombreProducto, cantidad: Number(line.cantidad), unidadMedida: line.unidadMedida, costoUnitario: Number(line.costoUnitario), importe: this.importe(line), almacenOrigen: line.almacenOrigen, almacenDestino: line.almacenDestino || null, orden: index + 1 }))
    };
    this.saving = true; this.error = '';
    this.service.guardar(request, this.mode === 'editar' ? { tipoDocumento: this.tipoDocumento, numeroDocumento: this.documentNumber } : undefined).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => { this.service.refrescarAlVolver = true; this.toast.success(response.mensaje || 'Movimiento guardado correctamente.'); this.router.navigate(['/compras/movimientos-almacen']); },
      error: (error: unknown) => { this.saving = false; this.error = error instanceof Error ? error.message : 'No se pudo guardar el movimiento.'; }
    });
  }
  async print(): Promise<void> {
    if (this.mode !== 'ver' || this.loading || this.printing || !this.documentNumber) return;
    this.printing = true;
    try {
      await this.pdf.open(this.tipoDocumento, this.documentNumber);
    } catch (error) {
      this.toast.error(error instanceof Error ? error.message : 'No se pudo generar la hoja del movimiento.');
    } finally {
      this.printing = false;
    }
  }
  async cancel(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    try {
      await this.router.navigate(['/compras/movimientos-almacen']);
    } catch (error) {
      this.toast.error('No se pudo regresar a movimientos de almacén. Intente nuevamente.');
      console.error('No se pudo salir del formulario de movimiento de almacén.', error);
    } finally {
      this.leaving = false;
    }
  }
  @HostListener('window:keydown', ['$event']) onShortcut(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.showProductModal) { this.closeProductModal(); return; }
    if (event.key === 'F2' && !this.readonly) { event.preventDefault(); if (this.showProductModal) this.detailedName?.nativeElement.focus(); else this.productSearch?.nativeElement.focus(); }
  }
}
