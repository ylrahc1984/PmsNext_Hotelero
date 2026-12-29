import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, HostListener, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NgbPopover, NgbPopoverModule } from '@ng-bootstrap/ng-bootstrap';
import { Subject, Subscription, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { ToastService } from 'src/app/core/services/toast.service';
import { normalizePmsDateInputDDMMYYYY } from 'src/app/core/utils/pms-date.util';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { AlmacenService } from '../../almacen/almacen.service';
import { Almacen } from '../../almacen/interfaces/Almacen.interface';
import { CategoriaProductoService } from '../../categoria-producto/categoria-producto.service';
import { CategoriaProducto } from '../../categoria-producto/interfaces/CategoriaProducto.interface';
import { LineaProductoService } from '../../linea-producto/linea-producto.service';
import { LineaProducto } from '../../linea-producto/interfaces/LineaProducto.interface';
import { ProveedorService, ProveedorUI } from '../../proveedores/proveedor.service';
import { AnalisisInventarioFiltro } from './models/analisis-inventario-filtro.model';
import { AnalisisInventario } from './models/analisis-inventario.model';
import { AnalisisInventarioService } from './services/analisis-inventario.service';
import { AnalisisInventarioDetalleComponent } from './components/analisis-inventario-detalle/analisis-inventario-detalle.component';
import { etiquetaActividad } from './analisis-inventario-presentacion.util';
import { ANALYSIS_MODE_HELP, AnalysisMode } from './analisis-inventario-ayuda';

type SortKey = keyof Pick<AnalisisInventario, 'nomProducto' | 'codAlmacen' | 'stock' | 'costoActual' | 'valorInventario' | 'fechaUltimaSalida' | 'diasSinActividad' | 'nomUltimoProveedor' | 'nomProveedorConsultado' | 'diasDesdeUltimaCompra' | 'fechaUltimoAbastecimiento' | 'fechaUltimaEntrada' | 'diasDesdeUltimaSalida' | 'estadoSalida' | 'costoUltimaCompra' | 'valorReposicionEstimado' | 'valorInventarioInmovilizado' | 'cantidadProveedoresAsociados'> | 'fechaCompra' | 'compraCosto';
type ViewState = 'initial' | 'loading' | 'ready' | 'error';
type Total = { value: number | null; partial: boolean };

@Component({
  selector: 'app-analisis-inventario',
  imports: [CommonModule, FormsModule, NgbPopoverModule, AnalisisInventarioDetalleComponent],
  templateUrl: './analisis-inventario.component.html',
  styleUrl: './analisis-inventario.component.scss'
})
export class AnalisisInventarioComponent implements OnInit {
  @ViewChild('modeHelpPopover') private modeHelpPopover?: NgbPopover;
  @ViewChild('providerField') private providerField?: ElementRef<HTMLElement>;
  private readonly inventoryService = inject(AnalisisInventarioService);
  private readonly almacenService = inject(AlmacenService);
  private readonly proveedorService = inject(ProveedorService);
  private readonly lineaService = inject(LineaProductoService);
  private readonly categoriaService = inject(CategoriaProductoService);
  private readonly monedaService = inject(MonedaService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly providerQueries = new Subject<string>();
  private request?: Subscription;
  private categoryRequest?: Subscription;

  filtros: AnalisisInventarioFiltro = this.initialFilters();
  filtrosAplicados: AnalisisInventarioFiltro | null = null;
  resultados: AnalisisInventario[] = [];
  almacenes: Almacen[] = [];
  lineas: LineaProducto[] = [];
  categorias: CategoriaProducto[] = [];
  proveedores: ProveedorUI[] = [];
  proveedorTexto = '';
  proveedorAbierto = false;
  buscandoProveedor = false;
  filtrosAvanzadosAbiertos = false;
  state: ViewState = 'initial';
  error = '';
  catalogWarning = '';
  monedaBase = '';
  pageSize = 20;
  readonly pageSizes = [20, 50, 100];
  readonly modes: { id: AnalysisMode; label: string }[] = [
    { id: 'general', label: 'General' }, { id: 'abastecimiento', label: 'Abastecimiento' },
    { id: 'actividad', label: 'Actividad' }, { id: 'valoracion', label: 'Valoración' },
    { id: 'alertas', label: 'Alertas' }
  ];
  readonly modeHelp = ANALYSIS_MODE_HELP;
  mode: AnalysisMode = 'general';
  page = 1;
  sortKey: SortKey = 'nomProducto';
  sortDirection: 1 | -1 = 1;
  selectedKey: string | null = null;
  selectedItem: AnalisisInventario | null = null;
  selectedTab: 'resumen' | 'proveedores' = 'resumen';
  selectionToken = 0;

  @HostListener('document:keydown.escape', ['$event'])
  onHelpEscape(event: KeyboardEvent): void {
    if (!this.modeHelpPopover?.isOpen()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.modeHelpPopover.close();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.proveedorAbierto && !this.providerField?.nativeElement.contains(event.target as Node)) {
      this.proveedorAbierto = false;
    }
  }

  ngOnInit(): void {
    this.almacenService.getAlmacenes().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { this.almacenes = items; },
      error: () => { this.catalogWarning = 'No se pudo cargar el catálogo de almacenes.'; }
    });
    this.lineaService.getLineas().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { this.lineas = items; },
      error: () => { this.catalogWarning = 'No se pudo cargar el catálogo de líneas.'; }
    });
    this.monedaService.getAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { this.monedaBase = items.find((item) => item.primario === 1)?.simbolo || ''; },
      error: () => { this.monedaBase = ''; }
    });
    this.providerQueries.pipe(
      debounceTime(250), distinctUntilChanged(),
      switchMap((query) => this.proveedorService.getProveedores(1, 20, undefined, query || undefined).pipe(
        catchError(() => { this.buscandoProveedor = false; this.catalogWarning = 'No se pudo buscar proveedores.'; return of(null); })
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((result) => {
      this.proveedores = result?.data ?? [];
      this.buscandoProveedor = false;
    });
  }

  private initialFilters(): AnalisisInventarioFiltro {
    return { almacen: '', codProveedor: '', busqueda: '', soloConExistencia: true, soloAlertas: false,
      linea: '', categoria: '', codProducto: '', estadoStock: '', estadoActividad: '', soloSinCosto: false,
      soloInmovilizado: false, diasInmovilizado: 90, fechaCorte: '' };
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
      error: () => { this.catalogWarning = 'No se pudo cargar el catálogo de categorías.'; }
    });
  }

  consultar(): void {
    if (this.state === 'loading') return;
    const filtro = { ...this.filtros };
    if (filtro.fechaCorte) {
      const normalized = normalizePmsDateInputDDMMYYYY(filtro.fechaCorte);
      if (!normalized) { this.error = 'La fecha de corte debe tener el formato dd/MM/yyyy.'; return; }
      filtro.fechaCorte = normalized;
    } else delete filtro.fechaCorte;
    if (!Number.isInteger(filtro.diasInmovilizado) || (filtro.diasInmovilizado ?? 0) <= 0) {
      this.error = 'Los días de inmovilización deben ser mayores que cero.'; return;
    }
    this.error = '';
    this.state = 'loading';
    this.resultados = [];
    this.filtrosAplicados = null;
    this.selectedKey = null;
    this.selectedItem = null;
    this.page = 1;
    this.resetSort();
    this.request = this.inventoryService.consultarInventario(filtro).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { this.resultados = items; this.filtrosAplicados = filtro; this.state = 'ready'; },
      error: (error: unknown) => {
        this.error = this.errorMessage(error);
        this.state = 'error';
        this.toast.error(this.error);
      }
    });
  }

  limpiar(): void {
    this.request?.unsubscribe();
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
    this.selectedKey = null;
    this.selectedItem = null;
    this.page = 1;
    this.pageSize = 20;
    this.mode = 'general';
    this.resetSort();
  }

  get productosCount(): number {
    return new Set(this.resultados.map((item) => item.codProducto).filter((code): code is string => code !== null)).size;
  }

  total(field: 'valorInventario' | 'valorInventarioInmovilizado'): Total {
    const known = this.resultados.map((item) => item[field]).filter((value): value is number => value !== null);
    return { value: known.length ? known.reduce((sum, value) => sum + value, 0) : null, partial: known.length < this.resultados.length };
  }

  get revisarCount(): number { return this.resultados.filter((item) => item.requiereRevision).length; }
  get proveedorAplicado(): boolean { return !!this.filtrosAplicados?.codProveedor; }
  get modeResults(): AnalisisInventario[] { return this.mode === 'alertas' ? this.resultados.filter((item) => item.requiereRevision) : this.resultados; }
  get totalPages(): number { return Math.max(1, Math.ceil(this.modeResults.length / this.pageSize)); }
  get start(): number { return this.modeResults.length ? (this.page - 1) * this.pageSize + 1 : 0; }
  get end(): number { return Math.min(this.page * this.pageSize, this.modeResults.length); }

  get orderedResults(): AnalisisInventario[] {
    return [...this.modeResults].sort((a, b) => {
      const left = this.sortValue(a);
      const right = this.sortValue(b);
      if (left == null && right == null) return 0;
      if (left == null) return 1;
      if (right == null) return -1;
      const comparison = typeof left === 'string' && typeof right === 'string'
        ? left.localeCompare(right, 'es', { sensitivity: 'base', numeric: true }) : (left < right ? -1 : left > right ? 1 : 0);
      return comparison * this.sortDirection;
    });
  }

  get visibles(): AnalisisInventario[] { return this.orderedResults.slice((this.page - 1) * this.pageSize, this.page * this.pageSize); }

  changeMode(mode: AnalysisMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.page = 1;
    this.resetSort();
    if (this.selectedItem && !this.modeResults.some((item) => this.rowKey(item) === this.selectedKey)) this.closeDetail();
  }

  private resetSort(): void {
    this.sortKey = this.mode === 'actividad' ? 'diasDesdeUltimaSalida' : this.mode === 'valoracion' ? 'valorInventario' : 'nomProducto';
    this.sortDirection = this.mode === 'actividad' || this.mode === 'valoracion' ? -1 : 1;
  }

  sort(key: SortKey): void {
    this.sortDirection = this.sortKey === key && this.sortDirection === 1 ? -1 : 1;
    this.sortKey = key;
    this.page = 1;
  }

  changePageSize(value: string): void { this.pageSize = Number(value); this.page = 1; }
  changePage(delta: number): void { this.page = Math.min(this.totalPages, Math.max(1, this.page + delta)); }
  select(item: AnalisisInventario): void { this.openDetail(item, 'resumen'); }
  selectProviders(item: AnalisisInventario): void { this.openDetail(item, 'proveedores'); }
  closeDetail(): void { this.selectedKey = null; this.selectedItem = null; }
  rowKey(item: AnalisisInventario): string { return JSON.stringify([item.codAlmacen, item.codProducto]); }

  private openDetail(item: AnalisisInventario, tab: 'resumen' | 'proveedores'): void {
    this.selectedKey = this.rowKey(item);
    this.selectedItem = item;
    this.selectedTab = tab;
    this.selectionToken++;
  }

  almacenNombre(code: string | null): string {
    return this.almacenes.find((item) => item.CAC05_CodAlmacen === code)?.CAC05_NomAlmacen || code || '—';
  }

  compraCosto(item: AnalisisInventario): number | null {
    return this.proveedorAplicado ? item.costoUltimaCompraProveedor : item.costoUltimaCompraRegistrada;
  }

  compraMoneda(item: AnalisisInventario): string | null {
    return this.proveedorAplicado ? item.monedaUltimaCompraProveedor : item.monedaUltimaCompra;
  }

  compraFecha(item: AnalisisInventario): string | null {
    return this.proveedorAplicado ? item.fechaUltimaCompraProveedor : item.fechaUltimaCompra;
  }

  actividad(value: string | null): string {
    return etiquetaActividad(value);
  }

  actividadSalida(value: string | null): string {
    return value === 'SIN_SALIDAS_REGISTRADAS' ? 'Sin salidas registradas' : etiquetaActividad(value);
  }

  alertReasons(item: AnalisisInventario): string[] {
    const reasons: string[] = [];
    if (item.estadoStock === 'NEG') reasons.push('Stock negativo');
    if (item.estadoStock === 'SDT') reasons.push('Sin datos de stock');
    if (item.stock !== null && item.stock > 0) {
      const costLabels: Record<string, string> = { SIN_COSTO: 'Sin costo', COSTO_NEGATIVO: 'Costo negativo', COSTO_CERO: 'Costo cero' };
      if (item.estadoCosto && item.estadoCosto !== 'OK') reasons.push(costLabels[item.estadoCosto] ?? 'Costo por revisar');
      if (item.fechaUltimaActividad === null) reasons.push('Sin historial de actividad');
    }
    if (item.esInventarioInmovilizado) reasons.push('Inventario inmovilizado');
    if (item.alertaCompraSinCosto) reasons.push('Compra sin costo');
    return reasons.length ? reasons : ['Requiere revisión'];
  }

  alerta(item: AnalisisInventario): string {
    return this.alertReasons(item).join(' · ');
  }

  private sortValue(item: AnalisisInventario): string | number | null {
    switch (this.sortKey) {
      case 'fechaCompra': return this.compraFecha(item);
      case 'compraCosto': return this.compraCosto(item);
      case 'nomProducto': return item.nomProducto;
      default: return item[this.sortKey];
    }
  }

  private errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401 || error.status === 403) return 'No tienes acceso a esta consulta.';
      if (error.status === 0) return 'No fue posible conectar con el servidor. Intenta de nuevo.';
      const message = typeof error.error?.mensaje === 'string' ? error.error.mensaje : '';
      return error.status === 400 && message ? message : 'No fue posible consultar el inventario. Intenta de nuevo.';
    }
    return error instanceof Error ? error.message : 'No fue posible consultar el inventario. Intenta de nuevo.';
  }
}
