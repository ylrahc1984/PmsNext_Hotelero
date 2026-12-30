import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import Swal from 'sweetalert2';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { normalizePmsDateDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { PuntoVentaRestaurante, PuntosVentaRestauranteService } from 'src/app/demo/restaurante/puntos-venta-restaurante/puntos-venta-restaurante.service';
import { FiltroHistorialProduccionRecetas, ProduccionRecetaHistorial } from './produccion-recetas.models';
import { ProduccionRecetasService } from './produccion-recetas.service';

type SortKey = 'numOpe' | 'fechaProceso' | 'puntoVenta' | 'total' | 'operador';
const SORT_KEYS: SortKey[] = ['numOpe', 'fechaProceso', 'puntoVenta', 'total', 'operador'];

@Component({
  selector: 'app-produccion-recetas',
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './produccion-recetas.component.html',
  styleUrl: './produccion-recetas.component.scss'
})
export class ProduccionRecetasComponent implements OnInit {
  private readonly api = inject(ProduccionRecetasService);
  private readonly fechas = inject(OperationalDateService);
  private readonly puntosVentaApi = inject(PuntosVentaRestauranteService);
  private readonly monedasApi = inject(MonedaService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private request?: Subscription;
  private requestVersion = 0;
  private restoredPage: number | null = null;
  private verificacionPendiente: ProduccionRecetaHistorial | null = null;
  private verificacionFiltros: FiltroHistorialProduccionRecetas | null = null;
  private menuTrigger: HTMLElement | null = null;
  inicial: FiltroHistorialProduccionRecetas | null = null;

  filtros: FiltroHistorialProduccionRecetas = { fechaInicio: '', fechaFin: '', puntoVenta: '', busqueda: '' };
  filtrosAplicados: FiltroHistorialProduccionRecetas | null = null;
  puntosVenta: PuntoVentaRestaurante[] = [];
  catalogoError = '';
  moneda = '';
  cargandoFecha = true;
  consultando = false;
  consultado = false;
  error = '';
  filtroError = '';
  menuAbierto: string | null = null;
  menuPosicion: { top: number; left: number } | null = null;
  readonly dialogoAnulacion = signal<string | null>(null);
  readonly anulandoOperacion = signal<string | null>(null);
  readonly anulacionesInciertas = signal<Set<string>>(new Set());
  page = signal(1);
  pageSize = signal(10);
  readonly pageSizes = [10, 20, 50, 100];
  sortKey = signal<SortKey>('fechaProceso');
  sortDirection = signal<1 | -1>(-1);
  registros = signal<ProduccionRecetaHistorial[]>([]);
  totalRegistros = computed(() => this.registros().length);
  costoTotal = computed(() => this.registros().reduce((sum, item) => sum + (item.total ?? 0), 0));
  costosAusentes = computed(() => this.registros().some((item) => item.total === null));
  ordenados = computed(() => {
    const key = this.sortKey();
    const direction = this.sortDirection();
    return [...this.registros()].sort((a, b) => {
      let result: number;
      if (key === 'total') result = a.total === null ? (b.total === null ? 0 : 1) : b.total === null ? -1 : a.total - b.total;
      else result = String(a[key] ?? '').localeCompare(String(b[key] ?? ''), 'es', { numeric: false, sensitivity: 'base' });
      if (result === 0 && key !== 'fechaProceso') return this.defaultCompare(a, b);
      return result * direction || this.defaultCompare(a, b);
    });
  });
  totalPaginas = computed(() => Math.max(1, Math.ceil(this.totalRegistros() / this.pageSize())));
  rangoInicio = computed(() => this.totalRegistros() ? (this.page() - 1) * this.pageSize() + 1 : 0);
  rangoFin = computed(() => Math.min(this.page() * this.pageSize(), this.totalRegistros()));
  visibles = computed(() => this.ordenados().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));

  ngOnInit(): void {
    this.puntosVentaApi.getPuntosVenta().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => this.puntosVenta = items.filter((item) => !!item.codPntVenta?.trim()),
      error: () => this.catalogoError = 'No se pudo cargar el catálogo de puntos de venta. Puede consultar todos los puntos.'
    });
    this.monedasApi.getAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        const principal = items.find((item) => item.primario === 1);
        this.moneda = principal?.simbolo?.trim() || principal?.codMoneda?.trim() || '';
      },
      error: () => this.moneda = ''
    });
    this.fechas.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        const fecha = toPmsDateInputValue(normalizePmsDateDDMMYYYY(value));
        this.cargandoFecha = false;
        if (!this.validDate(fecha)) { this.error = 'No fue posible obtener una fecha operativa válida del hotel.'; return; }
        this.inicial = { fechaInicio: `${fecha.slice(0, 7)}-01`, fechaFin: fecha, puntoVenta: '', busqueda: '' };
        this.filtros = { ...this.inicial };
        const params = this.route.snapshot.queryParamMap;
        const inicio = params.get('fechaInicio') || '';
        const fin = params.get('fechaFin') || '';
        if (this.validDate(inicio) && (!fin || this.validDate(fin)) && (!fin || fin >= inicio)) {
          this.filtros = {
            fechaInicio: inicio, fechaFin: fin,
            puntoVenta: params.get('puntoVenta') || '', busqueda: (params.get('busqueda') || '').slice(0, 100)
          };
        }
        const key = params.get('orden');
        if (SORT_KEYS.includes(key as SortKey)) this.sortKey.set(key as SortKey);
        if (params.get('direccion') === '1') this.sortDirection.set(1);
        const size = Number(params.get('filas'));
        if (this.pageSizes.includes(size)) this.pageSize.set(size);
        const page = Number(params.get('pagina'));
        if (Number.isSafeInteger(page) && page > 0) this.restoredPage = page;
        this.consultar();
      },
      error: () => { this.cargandoFecha = false; this.error = 'No fue posible obtener la fecha operativa del hotel.'; }
    });
  }

  consultar(): void {
    if (this.consultando || this.cargandoFecha) return;
    const inicio = this.filtros.fechaInicio;
    const fin = this.filtros.fechaFin || '';
    if (!this.validDate(inicio) || (fin && !this.validDate(fin)) || (fin && fin < inicio)) {
      this.filtroError = 'Seleccione un rango de fechas válido. La fecha inicial es obligatoria y la final no puede ser anterior.';
      return;
    }
    this.filtroError = '';
    const aplicados: FiltroHistorialProduccionRecetas = {
      fechaInicio: inicio, fechaFin: fin || undefined,
      puntoVenta: this.filtros.puntoVenta?.trim() || undefined,
      busqueda: this.filtros.busqueda?.trim().slice(0, 100) || undefined
    };
    this.cargar(aplicados);
  }

  actualizar(): void {
    if (!this.consultando && this.filtrosAplicados) this.cargar(this.verificacionFiltros ?? this.filtrosAplicados, this.verificacionPendiente ? this.page() : null, this.verificacionPendiente ?? undefined);
  }

  limpiar(): void {
    if (!this.inicial || this.consultando) return;
    this.filtros = { ...this.inicial };
    this.filtroError = '';
    this.consultar();
  }

  reintentar(): void {
    if (this.consultando) return;
    if (this.filtrosAplicados) this.cargar(this.verificacionFiltros ?? this.filtrosAplicados, this.verificacionPendiente ? this.page() : null, this.verificacionPendiente ?? undefined);
    else if (this.inicial) this.consultar();
    else this.ngOnInit();
  }

  ordenar(key: SortKey): void {
    if (this.sortKey() === key) this.sortDirection.set(this.sortDirection() === 1 ? -1 : 1);
    else { this.sortKey.set(key); this.sortDirection.set(key === 'fechaProceso' || key === 'numOpe' ? -1 : 1); }
    this.page.set(1);
  }

  detalleQueryParams(): Record<string, string | number> {
    const applied = this.filtrosAplicados;
    return {
      fechaInicio: applied?.fechaInicio || '', fechaFin: applied?.fechaFin || '',
      puntoVenta: applied?.puntoVenta || '', busqueda: applied?.busqueda || '',
      orden: this.sortKey(), direccion: this.sortDirection(), pagina: this.page(), filas: this.pageSize()
    };
  }

  puedeGenerarAsiento(item: ProduccionRecetaHistorial): boolean {
    return item.estadoContable === 'SIN_ASIENTO' && !item.numAsiento?.trim();
  }

  asientoQueryParams(item: ProduccionRecetaHistorial): Record<string, string | number> {
    return {
      ...this.detalleQueryParams(),
      puntoVentaProduccion: item.puntoVenta,
      fechaProduccion: toPmsDateInputValue(item.fechaProceso)
    };
  }

  alternarMenu(item: ProduccionRecetaHistorial, button: HTMLElement): void {
    if (this.anulandoOperacion() === this.claveOperacion(item)) return;
    const key = this.claveOperacion(item);
    if (this.menuAbierto === key) { this.cerrarMenu(); return; }
    const rect = button.getBoundingClientRect();
    const width = Math.min(220, Math.max(0, window.innerWidth - 16));
    const height = this.puedeGenerarAsiento(item) ? 128 : 88;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const top = rect.bottom + height + 8 <= window.innerHeight
      ? rect.bottom + 4
      : Math.max(8, rect.top - height - 4);
    this.menuPosicion = { top, left };
    this.menuTrigger = button;
    this.menuAbierto = key;
  }

  cerrarMenu(): void { this.menuAbierto = null; this.menuPosicion = null; this.menuTrigger = null; }

  @HostListener('window:scroll')
  @HostListener('window:resize')
  cerrarMenuPorEntorno(): void { this.cerrarMenu(); }

  @HostListener('document:keydown.escape')
  cerrarMenuPorEscape(): void {
    if (!this.menuAbierto) return;
    const trigger = this.menuTrigger;
    this.cerrarMenu();
    trigger?.focus();
  }

  @HostListener('document:click', ['$event'])
  cerrarMenuFuera(event: MouseEvent): void {
    if (this.menuAbierto && !(event.target as Element | null)?.closest('.row-actions')) this.cerrarMenu();
  }

  accionClave(item: ProduccionRecetaHistorial): string { return this.claveOperacion(item); }

  motivoAnulacion(item: ProduccionRecetaHistorial): string {
    const key = this.claveOperacion(item);
    if (this.consultando) return 'Espere a que termine la consulta del historial.';
    if (this.verificacionPendiente && this.claveOperacion(this.verificacionPendiente) !== key) return 'Hay una anulación pendiente de verificación.';
    if (this.anulandoOperacion() === key) return 'Anulación en curso.';
    if (this.dialogoAnulacion() === key) return 'Confirmación en curso.';
    if (this.anulacionesInciertas().has(key)) return 'Debe verificarse el estado real antes de repetir la anulación.';
    if (item.tipoOperacion !== 'PRC' || !item.numOpe?.trim() || item.numOpe.trim().length > 15 ||
        !item.puntoVenta?.trim() || item.puntoVenta.trim().length > 2 ||
        !this.fechaOperacion(item)) return 'La producción no tiene los datos necesarios para anularla.';
    if (item.numAsiento?.trim()) return 'No se puede anular una producción con asiento contable asociado.';
    if (item.estadoContable !== 'SIN_ASIENTO') return 'El estado contable debe verificarse antes de anular esta producción.';
    return '';
  }

  async anular(item: ProduccionRecetaHistorial): Promise<void> {
    if (this.motivoAnulacion(item) || this.anulandoOperacion() || this.dialogoAnulacion()) return;
    const key = this.claveOperacion(item);
    const fecha = this.fechaOperacion(item);
    const nombre = this.puntosVenta.find((point) => point.codPntVenta === item.puntoVenta)?.nomPntVenta?.trim();
    this.cerrarMenu();
    this.dialogoAnulacion.set(key);
    const answer = await Swal.fire({
      title: 'Anular producción de recetas', icon: 'warning', showCancelButton: true,
      text: `¿Está seguro de que desea anular esta producción?\n\nOperación: ${item.numOpe}\nPunto de venta: ${item.puntoVenta}${nombre ? ` - ${nombre}` : ''}\nFecha: ${this.fechaVisible(item.fechaProceso)}\nCosto registrado: ${item.total === null ? 'Sin dato' : this.importeVisible(item.total)}\n\nEsta acción eliminará la producción y su detalle de ingredientes. La operación no podrá deshacerse desde esta ventana.`,
      confirmButtonText: 'Anular producción', cancelButtonText: 'Cancelar', confirmButtonColor: '#b74350',
      reverseButtons: true, focusCancel: true,
      didOpen: () => { const content = Swal.getHtmlContainer(); if (content) content.style.whiteSpace = 'pre-line'; }
    });
    this.dialogoAnulacion.set(null);
    if (!answer.isConfirmed || this.motivoAnulacion(item) || this.anulandoOperacion()) return;
    const filtros = this.filtrosAplicados ? { ...this.filtrosAplicados } : null;
    this.anulandoOperacion.set(key);
    this.api.anularProduccion({ numeroOperacion: item.numOpe, puntoVenta: item.puntoVenta, fecha, modoPrueba: false })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (result) => {
          this.anulandoOperacion.set(null);
          if (result.esPrueba === false && result.estado === 'ANULADO' && result.tipoOperacion === 'PRC' &&
              result.numeroOperacion === item.numOpe && result.puntoVenta === item.puntoVenta &&
              toPmsDateInputValue(result.fechaProceso) === fecha) {
            this.toast.success(`La producción N.º ${item.numOpe} fue anulada correctamente.`);
            if (filtros) this.cargar(filtros, this.page());
          } else {
            this.toast.error('La respuesta no confirma una anulación definitiva. Se verificará el historial antes de repetir.');
            this.verificarTrasResultadoIncierto(item, filtros);
          }
        },
        error: (cause: unknown) => {
          this.anulandoOperacion.set(null);
          this.tratarErrorAnulacion(item, cause, filtros);
        }
      });
  }

  cambiarTamano(value: string): void {
    this.pageSize.set(Number(value));
    this.page.set(1);
  }

  cambiarPagina(delta: number): void {
    this.page.update((current) => Math.min(this.totalPaginas(), Math.max(1, current + delta)));
  }

  fechaVisible(value: string): string {
    const normalized = normalizePmsDateDDMMYYYY(value);
    return normalized || '—';
  }

  importeVisible(value: number, decimales: 2 | 4 = 4): string {
    const amount = new Intl.NumberFormat('es-CR', { useGrouping: true, minimumFractionDigits: decimales, maximumFractionDigits: decimales })
      .formatToParts(value).map((part) => part.type === 'group' ? '.' : part.value).join('');
    const symbol = !this.moneda || /^(CRC|₡|¢)$/i.test(this.moneda) ? '₡' : this.moneda;
    return `${symbol}${amount}`;
  }

  trackByOperacion(_index: number, item: ProduccionRecetaHistorial): string {
    return `${item.tipoOperacion}:${item.numOpe}:${item.puntoVenta}`;
  }

  private tratarErrorAnulacion(item: ProduccionRecetaHistorial, cause: unknown, filtros: FiltroHistorialProduccionRecetas | null): void {
    const status = cause instanceof HttpErrorResponse ? cause.status : 0;
    const raw = cause instanceof HttpErrorResponse && typeof cause.error?.mensaje === 'string' ? cause.error.mensaje as string : '';
    const code = /^ANU00[1-8](?=\||\b)/.exec(raw)?.[0] || '';
    if (code === 'ANU001' || status === 404) {
      this.toast.warning('La producción ya no se encuentra disponible. Se actualizará el historial.');
      if (filtros) this.cargar(filtros, this.page());
    } else if (code === 'ANU004') {
      this.toast.error('No es posible anular esta producción porque tiene un asiento contable asociado.');
      if (filtros) this.cargar(filtros, this.page());
    } else if (status === 409 && code) {
      this.toast.error(raw.replace(/^ANU00[1-8]\|/, ''));
      if (filtros) this.cargar(filtros, this.page());
    } else if (status === 400 || status === 422) {
      this.toast.error(raw && !/sql|exception|stack/i.test(raw) ? raw : 'La solicitud de anulación no pasó las validaciones.');
    } else {
      this.toast.error('No se pudo determinar el resultado de la anulación. Se verificará el historial.');
      this.verificarTrasResultadoIncierto(item, filtros);
    }
  }

  private verificarTrasResultadoIncierto(item: ProduccionRecetaHistorial, filtros: FiltroHistorialProduccionRecetas | null): void {
    const key = this.claveOperacion(item);
    this.anulacionesInciertas.update((current) => new Set([...current, key]));
    this.verificacionPendiente = item;
    this.verificacionFiltros = filtros ? { ...filtros } : null;
    if (filtros) this.cargar(filtros, this.page(), item);
  }

  private claveOperacion(item: ProduccionRecetaHistorial): string {
    return `${item.tipoOperacion}:${item.numOpe}:${item.puntoVenta}:${this.fechaOperacion(item)}`;
  }

  private fechaOperacion(item: ProduccionRecetaHistorial): string {
    const fecha = toPmsDateInputValue(item.fechaProceso);
    return this.validDate(fecha) ? fecha : '';
  }

  private cargar(aplicados: FiltroHistorialProduccionRecetas, paginaRestaurada: number | null = null, verificar?: ProduccionRecetaHistorial): void {
    if (paginaRestaurada !== null) this.restoredPage = paginaRestaurada;
    this.request?.unsubscribe();
    const version = ++this.requestVersion;
    this.consultando = true;
    this.error = '';
    this.filtroError = '';
    this.cerrarMenu();
    this.registros.set([]);
    this.consultado = false;
    this.filtrosAplicados = { ...aplicados };
    this.request = this.api.consultarHistorial(aplicados).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        if (version !== this.requestVersion) return;
        this.registros.set(items);
        this.page.set(this.restoredPage ? Math.min(this.restoredPage, Math.max(1, Math.ceil(items.length / this.pageSize()))) : 1);
        this.restoredPage = null;
        this.consultado = true;
        this.consultando = false;
        if (verificar) {
          const key = this.claveOperacion(verificar);
          this.anulacionesInciertas.update((current) => { const next = new Set(current); next.delete(key); return next; });
          this.verificacionPendiente = null;
          this.verificacionFiltros = null;
          const encontrado = items.some((row) => this.claveOperacion(row) === key);
          this.toast.warning(encontrado
            ? 'La producción continúa en el historial. Verifique su estado antes de intentar anularla nuevamente.'
            : 'La producción ya no se encuentra disponible en el historial. No se atribuye el cambio a la solicitud anterior.');
        }
      },
      error: (cause: unknown) => {
        if (version !== this.requestVersion) return;
        this.consultando = false;
        this.error = cause instanceof HttpErrorResponse
          ? `No se pudo consultar el historial (HTTP ${cause.status || 'sin conexión'}). Intente nuevamente.`
          : cause instanceof Error ? cause.message : 'No se pudo consultar el historial. Intente nuevamente.';
        if (verificar) this.toast.error('No se pudo verificar el resultado. La anulación permanece bloqueada hasta consultar nuevamente el historial.');
      }
    });
  }

  private validDate(value: string): boolean {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '1753-01-01' && value <= '9999-12-30' && toPmsDateInputValue(value) === value;
  }

  private defaultCompare(a: ProduccionRecetaHistorial, b: ProduccionRecetaHistorial): number {
    return b.fechaProceso.localeCompare(a.fechaProceso) || a.puntoVenta.localeCompare(b.puntoVenta) || b.numOpe.localeCompare(a.numOpe);
  }
}
