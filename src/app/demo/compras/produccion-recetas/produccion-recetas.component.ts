import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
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
  private request?: Subscription;
  private requestVersion = 0;
  private restoredPage: number | null = null;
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
    if (!this.consultando && this.filtrosAplicados) this.cargar(this.filtrosAplicados);
  }

  limpiar(): void {
    if (!this.inicial || this.consultando) return;
    this.filtros = { ...this.inicial };
    this.filtroError = '';
    this.consultar();
  }

  reintentar(): void {
    if (this.consultando) return;
    if (this.filtrosAplicados) this.cargar(this.filtrosAplicados);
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

  alternarMenu(item: ProduccionRecetaHistorial): void {
    this.menuAbierto = this.menuAbierto === item.numOpe ? null : item.numOpe;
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

  importeVisible(value: number): string {
    const amount = new Intl.NumberFormat('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(value);
    return this.moneda ? `${this.moneda} ${amount}` : amount;
  }

  trackByOperacion(_index: number, item: ProduccionRecetaHistorial): string {
    return `${item.tipoOperacion}:${item.numOpe}:${item.puntoVenta}`;
  }

  private cargar(aplicados: FiltroHistorialProduccionRecetas): void {
    this.request?.unsubscribe();
    const version = ++this.requestVersion;
    this.consultando = true;
    this.error = '';
    this.filtroError = '';
    this.menuAbierto = null;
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
      },
      error: (cause: unknown) => {
        if (version !== this.requestVersion) return;
        this.consultando = false;
        this.error = cause instanceof HttpErrorResponse
          ? `No se pudo consultar el historial (HTTP ${cause.status || 'sin conexión'}). Intente nuevamente.`
          : cause instanceof Error ? cause.message : 'No se pudo consultar el historial. Intente nuevamente.';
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
