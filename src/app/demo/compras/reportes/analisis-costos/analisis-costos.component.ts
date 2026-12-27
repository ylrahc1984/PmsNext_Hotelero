import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, HostListener, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NgbPopover, NgbPopoverModule } from '@ng-bootstrap/ng-bootstrap';
import { Subject, Subscription, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { ToastService } from 'src/app/core/services/toast.service';
import { normalizePmsDateDDMMYYYY, normalizePmsDateInputDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { MonedaService, MonedaUI } from 'src/app/demo/administracion/monedas/moneda.service';
import { UnidadMedidaService } from 'src/app/demo/administracion/unidad-medida/unidad-medida.service';
import { UnidadMedidaDto } from 'src/app/demo/administracion/unidad-medida/unidad-medida.models';
import { AlmacenService } from '../../almacen/almacen.service';
import { Almacen } from '../../almacen/interfaces/Almacen.interface';
import { CategoriaProductoService } from '../../categoria-producto/categoria-producto.service';
import { CategoriaProducto } from '../../categoria-producto/interfaces/CategoriaProducto.interface';
import { LineaProductoService } from '../../linea-producto/linea-producto.service';
import { LineaProducto } from '../../linea-producto/interfaces/LineaProducto.interface';
import { ProveedorService, ProveedorUI } from '../../proveedores/proveedor.service';
import { AnalisisCostos, AnalisisCostosFiltro } from './models/analisis-costos.model';
import { AnalisisCostosService } from './services/analisis-costos.service';
import { AnalisisCostosDetalleComponent } from './components/analisis-costos-detalle/analisis-costos-detalle.component';
import { COST_MODE_HELP } from './analisis-costos-ayuda';

type ViewState = 'initial' | 'loading' | 'ready' | 'error';
type CostMode = 'general' | 'aumentos' | 'disminuciones' | 'estables' | 'sin-comparacion' | 'alertas';
type SortKey = 'nomProducto' | 'precioAnterior' | 'ultimoPrecio' | 'variacionPorcentaje' | 'precioPromedioPonderado' | 'fechaUltimaCompra' | 'nomUltimoProveedor';
const ALMACEN_PRINCIPAL = 'PRINCIP';

@Component({
  selector: 'app-analisis-costos',
  imports: [CommonModule, FormsModule, NgbPopoverModule, AnalisisCostosDetalleComponent],
  templateUrl: './analisis-costos.component.html',
  styleUrl: './analisis-costos.component.scss'
})
export class AnalisisCostosComponent implements OnInit {
  @ViewChild('modeHelpPopover') private modeHelpPopover?: NgbPopover;
  private readonly costosService = inject(AnalisisCostosService);
  private readonly proveedorService = inject(ProveedorService);
  private readonly lineaService = inject(LineaProductoService);
  private readonly categoriaService = inject(CategoriaProductoService);
  private readonly almacenService = inject(AlmacenService);
  private readonly monedaService = inject(MonedaService);
  private readonly unidadMedidaService = inject(UnidadMedidaService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly providerQueries = new Subject<string>();
  private request?: Subscription;
  private categoryRequest?: Subscription;
  private requestToken = 0;
  private almacenPrincipalDisponible: boolean | null = null;

  filtros: AnalisisCostosFiltro = this.initialFilters();
  filtrosAplicados: AnalisisCostosFiltro | null = null;
  resultados: AnalisisCostos[] = [];
  proveedores: ProveedorUI[] = [];
  lineas: LineaProducto[] = [];
  categorias: CategoriaProducto[] = [];
  almacenes: Almacen[] = [];
  monedas: MonedaUI[] = [];
  unidadesMedida: UnidadMedidaDto[] = [];
  proveedorTexto = '';
  proveedorAbierto = false;
  buscandoProveedor = false;
  filtrosAvanzadosAbiertos = false;
  catalogWarning = '';
  state: ViewState = 'initial';
  error = '';
  mode: CostMode = 'general';
  page = 1;
  pageSize = 20;
  readonly pageSizes = [20, 50, 100];
  sortKey: SortKey | null = null;
  sortDirection: 1 | -1 = 1;
  selectedKey: string | null = null;
  selectedItem: AnalisisCostos | null = null;
  readonly modes: { id: CostMode; label: string }[] = [
    { id: 'general', label: 'General' },
    { id: 'aumentos', label: 'Aumentos' },
    { id: 'disminuciones', label: 'Disminuciones' },
    { id: 'estables', label: 'Estables' },
    { id: 'sin-comparacion', label: 'Sin comparación' },
    { id: 'alertas', label: 'Alertas' }
  ];
  readonly modeHelp = COST_MODE_HELP;

  openCalendar(input: HTMLInputElement): void {
    if (typeof input.showPicker === 'function') {
      try { input.showPicker(); return; } catch { /* Use the native input when showPicker is unavailable. */ }
    }
    input.classList.add('date-native-picker--fallback');
    input.removeAttribute('aria-hidden');
    input.tabIndex = 0;
    input.focus();
    input.click();
  }

  closeCalendarFallback(input: HTMLInputElement): void {
    input.classList.remove('date-native-picker--fallback');
    input.setAttribute('aria-hidden', 'true');
    input.tabIndex = -1;
  }

  calendarValue(value: string): string { return toPmsDateInputValue(value); }
  calendarSelection(value: string): string { return normalizePmsDateDDMMYYYY(value); }
  tableDate(value: string | null): string { return value ? normalizePmsDateDDMMYYYY(value) || '—' : '—'; }

  tendencyDetails(item: AnalisisCostos): string {
    const details = [this.tendenciaLabel(item)];
    if (item.variacionSignificativa) details.push('Variación significativa');
    if (item.variacionExtraordinaria) details.push('Variación extraordinaria');
    if (item.requiereRevision) details.push('Requiere revisión');
    return details.join(' · ');
  }

  @HostListener('document:keydown.escape', ['$event'])
  onHelpEscape(event: KeyboardEvent): void {
    if (!this.modeHelpPopover?.isOpen()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.modeHelpPopover.close();
  }

  ngOnInit(): void {
    this.lineaService.getLineas().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { this.lineas = items; },
      error: () => { this.catalogWarning = this.withCatalogWarning('líneas'); }
    });
    this.almacenService.getAlmacenes().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        this.almacenes = items;
        this.almacenPrincipalDisponible = items.some((item) => item.CAC05_CodAlmacen === ALMACEN_PRINCIPAL);
        if (!this.almacenPrincipalDisponible && this.filtros.almacen === ALMACEN_PRINCIPAL) this.filtros.almacen = '';
      },
      error: () => {
        this.almacenPrincipalDisponible = false;
        if (this.filtros.almacen === ALMACEN_PRINCIPAL) this.filtros.almacen = '';
        this.catalogWarning = this.withCatalogWarning('almacenes');
      }
    });
    this.monedaService.getAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { this.monedas = items; },
      error: () => { this.catalogWarning = this.withCatalogWarning('monedas'); }
    });
    this.unidadMedidaService.getUnidades().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { this.unidadesMedida = items; },
      error: () => { this.catalogWarning = this.withCatalogWarning('unidades de medida'); }
    });
    this.providerQueries.pipe(
      debounceTime(250),
      distinctUntilChanged(),
      switchMap((query) => this.proveedorService.getProveedores(1, 20, undefined, query || undefined).pipe(
        catchError(() => { this.buscandoProveedor = false; this.catalogWarning = this.withCatalogWarning('proveedores'); return of(null); })
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((result) => {
      this.proveedores = result?.data ?? [];
      this.buscandoProveedor = false;
    });
  }

  private initialFilters(): AnalisisCostosFiltro {
    const hoy = new Date();
    const fin = normalizePmsDateDDMMYYYY(hoy) || '';
    const inicioDate = new Date(hoy);
    inicioDate.setFullYear(hoy.getFullYear() - 1);
    const inicio = normalizePmsDateDDMMYYYY(inicioDate) || '';
    return {
      fechaInicio: inicio,
      fechaFin: fin,
      almacen: this.almacenPrincipalDisponible === false ? '' : ALMACEN_PRINCIPAL,
      linea: '',
      categoria: '',
      codProducto: '',
      codProveedor: '',
      moneda: '',
      unidadMedida: '',
      busqueda: '',
      soloAumentos: false,
      soloDisminuciones: false,
      soloAlertas: false,
      porcentajeVariacion: 10,
      porcentajeAlerta: 100
    };
  }

  buscarProveedor(value: string): void {
    this.proveedorTexto = value;
    this.filtros.codProveedor = '';
    this.proveedorAbierto = true;
    this.buscandoProveedor = true;
    this.providerQueries.next(value.trim());
  }

  abrirProveedores(): void {
    this.proveedorAbierto = true;
    if (!this.proveedorTexto) this.buscarProveedor('');
  }

  elegirProveedor(item: ProveedorUI): void {
    this.filtros.codProveedor = item.codigo;
    this.proveedorTexto = `${item.descripcion} · ${item.codigo}`;
    this.proveedorAbierto = false;
  }

  limpiarProveedor(): void {
    this.filtros.codProveedor = '';
    this.proveedorTexto = '';
    this.proveedorAbierto = false;
  }

  cambiarLinea(): void {
    this.filtros.categoria = '';
    this.categorias = [];
    this.categoryRequest?.unsubscribe();
    if (!this.filtros.linea) return;
    this.categoryRequest = this.categoriaService.getCategoriasPorLinea(this.filtros.linea).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { this.categorias = items; },
      error: () => { this.catalogWarning = this.withCatalogWarning('categorías'); }
    });
  }

  soloAumentosChange(value: boolean): void {
    if (value) this.filtros.soloDisminuciones = false;
  }

  soloDisminucionesChange(value: boolean): void {
    if (value) this.filtros.soloAumentos = false;
  }

  consultar(): void {
    if (this.state === 'loading') return;
    this.closeDetail();
    const fechaInicio = normalizeOptionalDate(this.filtros.fechaInicio);
    if (this.filtros.fechaInicio && !fechaInicio) {
      this.error = 'La fecha inicial debe tener el formato dd/MM/yyyy.';
      return;
    }
    const fechaFin = normalizeOptionalDate(this.filtros.fechaFin);
    if (this.filtros.fechaFin && !fechaFin) {
      this.error = 'La fecha final debe tener el formato dd/MM/yyyy.';
      return;
    }
    if (fechaInicio && fechaFin && comparePmsDates(fechaInicio, fechaFin) > 0) {
      this.error = 'La fecha inicial no puede ser posterior a la fecha final.';
      return;
    }
    if (this.filtros.soloAumentos && this.filtros.soloDisminuciones) {
      this.error = 'Solo aumentos y solo disminuciones son filtros incompatibles.';
      return;
    }
    const variacion = this.filtros.porcentajeVariacion;
    if (variacion === undefined || !Number.isFinite(variacion) || variacion < 0) {
      this.error = 'El porcentaje de variación significativa debe ser mayor o igual a cero.';
      return;
    }
    const alerta = this.filtros.porcentajeAlerta;
    if (alerta === undefined || !Number.isFinite(alerta) || alerta <= 0) {
      this.error = 'El umbral de alerta extraordinaria debe ser mayor que cero.';
      return;
    }
    const filtro = { ...this.filtros };
    if (fechaInicio) filtro.fechaInicio = fechaInicio;
    else delete filtro.fechaInicio;
    if (fechaFin) filtro.fechaFin = fechaFin;
    else delete filtro.fechaFin;
    this.error = '';
    this.request?.unsubscribe();
    const token = ++this.requestToken;
    this.state = 'loading';
    this.request = this.costosService.consultarAnalisisCostos(filtro).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        if (token !== this.requestToken) return;
        this.resultados = items;
        this.filtrosAplicados = filtro;
        this.state = 'ready';
        this.mode = 'general';
        this.page = 1;
        this.sortKey = null;
        this.sortDirection = 1;
      },
      error: (caught: unknown) => {
        if (token !== this.requestToken) return;
        this.resultados = [];
        this.filtrosAplicados = null;
        this.state = 'error';
        this.error = this.errorMessage(caught);
        this.toast.error(this.error);
      }
    });
  }

  limpiar(): void {
    ++this.requestToken;
    this.request?.unsubscribe();
    this.closeDetail();
    this.categoryRequest?.unsubscribe();
    this.filtros = this.initialFilters();
    this.filtrosAplicados = null;
    this.resultados = [];
    this.categorias = [];
    this.proveedorTexto = '';
    this.proveedorAbierto = false;
    this.filtrosAvanzadosAbiertos = false;
    this.state = 'initial';
    this.error = '';
    this.mode = 'general';
    this.page = 1;
    this.pageSize = 20;
    this.sortKey = null;
    this.sortDirection = 1;
  }

  get productosCount(): number {
    return new Set(this.resultados.map((item) => item.codProducto).filter((value): value is string => value !== null)).size;
  }

  get gruposCount(): number { return this.resultados.length; }
  get aumentosCount(): number { return this.resultados.filter((item) => item.tendenciaPrecio === 'AUMENTO').length; }
  get disminucionesCount(): number { return this.resultados.filter((item) => item.tendenciaPrecio === 'DISMINUCION').length; }
  get revisarCount(): number { return this.resultados.filter((item) => item.requiereRevision).length; }
  get modeCountGeneral(): number { return this.resultados.length; }
  get modeCountAumentos(): number { return this.aumentosCount; }
  get modeCountDisminuciones(): number { return this.disminucionesCount; }
  get modeCountEstables(): number { return this.resultados.filter((item) => item.tendenciaPrecio === 'ESTABLE').length; }
  get modeCountSinComparacion(): number { return this.resultados.filter((item) => item.tendenciaPrecio === 'SIN_COMPARACION').length; }
  get modeCountAlertas(): number { return this.revisarCount; }

  porcentaje(count: number): string {
    if (!this.resultados.length) return '0 %';
    return `${((count / this.resultados.length) * 100).toFixed(1).replace('.', ',')} %`;
  }

  get modeResults(): AnalisisCostos[] {
    switch (this.mode) {
      case 'aumentos': return this.resultados.filter((item) => item.tendenciaPrecio === 'AUMENTO');
      case 'disminuciones': return this.resultados.filter((item) => item.tendenciaPrecio === 'DISMINUCION');
      case 'estables': return this.resultados.filter((item) => item.tendenciaPrecio === 'ESTABLE');
      case 'sin-comparacion': return this.resultados.filter((item) => item.tendenciaPrecio === 'SIN_COMPARACION');
      case 'alertas': return this.resultados.filter((item) => item.requiereRevision);
      default: return this.resultados;
    }
  }

  get modeCount(): number {
    return this.modeResults.length;
  }

  get modeLabel(): string {
    return this.modes.find((item) => item.id === this.mode)?.label ?? 'General';
  }

  get totalPages(): number { return Math.max(1, Math.ceil(this.modeResults.length / this.pageSize)); }
  get start(): number { return this.modeResults.length ? (this.page - 1) * this.pageSize + 1 : 0; }
  get end(): number { return Math.min(this.page * this.pageSize, this.modeResults.length); }

  get orderedResults(): AnalisisCostos[] {
    return [...this.modeResults].sort((a, b) => this.compareRows(a, b));
  }

  get visibles(): AnalisisCostos[] {
    return this.orderedResults.slice((this.page - 1) * this.pageSize, this.page * this.pageSize);
  }

  changeMode(mode: CostMode): void {
    if (mode === this.mode) return;
    if (this.modeHelpPopover?.isOpen()) this.modeHelpPopover.close();
    this.mode = mode;
    this.page = 1;
    if (this.selectedItem && !this.modeResults.some((item) => this.rowKey(item) === this.selectedKey)) this.closeDetail();
  }

  changePageSize(value: string): void {
    this.pageSize = Number(value);
    this.page = 1;
  }

  changePage(delta: number): void {
    this.page = Math.min(this.totalPages, Math.max(1, this.page + delta));
  }

  sort(key: SortKey): void {
    if (this.sortKey === key) this.sortDirection = this.sortDirection === 1 ? -1 : 1;
    else {
      this.sortKey = key;
      this.sortDirection = key === 'nomProducto' || key === 'nomUltimoProveedor' ? 1 : -1;
    }
    this.page = 1;
  }

  rowKey(item: AnalisisCostos): string {
    return JSON.stringify([item.codProducto ?? '', item.moneda ?? '', item.unidadMedida ?? '']);
  }

  select(item: AnalisisCostos): void {
    this.selectedKey = this.rowKey(item);
    this.selectedItem = item;
  }

  closeDetail(): void {
    this.selectedKey = null;
    this.selectedItem = null;
  }

  @HostListener('document:keydown.escape')
  onDetailEscape(): void {
    if (this.selectedItem) this.closeDetail();
  }

  precio(value: number | null, moneda: string | null): string {
    if (value === null) return '—';
    if (value > 0 && value < 0.005) return `< 0.01 ${this.monedaLabel(moneda)}`.trim();
    const symbol = this.monedaSymbol(moneda);
    const formatted = new Intl.NumberFormat('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
    return `${symbol ? symbol + ' ' : ''}${formatted}${symbol ? '' : moneda ? ' ' + moneda : ''}`;
  }

  monedaLabel(moneda: string | null): string {
    if (!moneda) return '';
    const item = this.monedas.find((value) => value.codMoneda === moneda);
    return item?.simbolo || moneda;
  }

  monedaSymbol(moneda: string | null): string {
    if (!moneda) return '';
    return this.monedas.find((value) => value.codMoneda === moneda)?.simbolo || '';
  }

  tendenciaLabel(item: AnalisisCostos): string {
    switch (item.tendenciaPrecio) {
      case 'AUMENTO': return 'Aumento';
      case 'DISMINUCION': return 'Disminución';
      case 'ESTABLE': return 'Estable';
      case 'SIN_COMPARACION': return 'Sin comparación';
      default: return 'Sin datos';
    }
  }

  tendenciaIcon(item: AnalisisCostos): string {
    if (item.tendenciaPrecio === 'AUMENTO') return 'icon-arrow-up';
    if (item.tendenciaPrecio === 'DISMINUCION') return 'icon-arrow-down';
    return 'icon-minus';
  }

  modoCount(mode: CostMode): number {
    switch (mode) {
      case 'aumentos': return this.modeCountAumentos;
      case 'disminuciones': return this.modeCountDisminuciones;
      case 'estables': return this.modeCountEstables;
      case 'sin-comparacion': return this.modeCountSinComparacion;
      case 'alertas': return this.modeCountAlertas;
      default: return this.modeCountGeneral;
    }
  }

  private compareRows(a: AnalisisCostos, b: AnalisisCostos): number {
    if (!this.sortKey) {
      if (a.requiereRevision !== b.requiereRevision) return a.requiereRevision ? -1 : 1;
      const leftAbs = a.variacionPorcentaje === null ? -1 : Math.abs(a.variacionPorcentaje);
      const rightAbs = b.variacionPorcentaje === null ? -1 : Math.abs(b.variacionPorcentaje);
      if (leftAbs !== rightAbs) return rightAbs - leftAbs;
      return this.text(a.nomProducto).localeCompare(this.text(b.nomProducto), 'es', { sensitivity: 'base', numeric: true });
    }
    const left = this.sortValue(a);
    const right = this.sortValue(b);
    if (left == null && right == null) return 0;
    if (left == null) return 1;
    if (right == null) return -1;
    if (this.isMonetaryKey(this.sortKey)) {
      const monedaComparison = this.text(a.moneda).localeCompare(this.text(b.moneda), 'es', { sensitivity: 'base' });
      if (monedaComparison !== 0) return monedaComparison;
    }
    const comparison = typeof left === 'string' && typeof right === 'string'
      ? left.localeCompare(right, 'es', { sensitivity: 'base', numeric: true })
      : left < right ? -1 : left > right ? 1 : 0;
    return comparison * this.sortDirection;
  }

  private isMonetaryKey(key: SortKey): boolean {
    return key === 'precioAnterior' || key === 'ultimoPrecio' || key === 'precioPromedioPonderado';
  }

  private sortValue(item: AnalisisCostos): string | number | null {
    switch (this.sortKey) {
      case 'nomProducto': return item.nomProducto;
      case 'precioAnterior': return item.precioAnterior;
      case 'ultimoPrecio': return item.ultimoPrecio;
      case 'variacionPorcentaje': return item.variacionPorcentaje;
      case 'precioPromedioPonderado': return item.precioPromedioPonderado;
      case 'fechaUltimaCompra': return item.fechaUltimaCompra;
      case 'nomUltimoProveedor': return item.nomUltimoProveedor;
      default: return null;
    }
  }

  private text(value: string | null): string { return value ?? ''; }

  private withCatalogWarning(catalog: string): string {
    const prefix = 'No se pudo cargar el catálogo de ';
    return this.catalogWarning ? this.catalogWarning : `${prefix}${catalog}.`;
  }

  private errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401 || error.status === 403) return 'No tienes acceso a esta consulta.';
      if (error.status === 0) return 'No fue posible conectar con el servidor. Intenta de nuevo.';
      const message = typeof error.error?.mensaje === 'string' ? error.error.mensaje : '';
      return error.status === 400 && message ? message : 'No fue posible consultar los costos de adquisición. Intenta de nuevo.';
    }
    return error instanceof Error ? error.message : 'No fue posible consultar los costos de adquisición. Intenta de nuevo.';
  }
}

function normalizeOptionalDate(value: string | undefined): string {
  if (!value) return '';
  return normalizePmsDateInputDDMMYYYY(value);
}

function comparePmsDates(left: string, right: string): number {
  const leftParts = left.split('/').map(Number);
  const rightParts = right.split('/').map(Number);
  for (let index = 2; index >= 0; index--) {
    const difference = leftParts[index] - rightParts[index];
    if (difference) return difference;
  }
  return 0;
}
