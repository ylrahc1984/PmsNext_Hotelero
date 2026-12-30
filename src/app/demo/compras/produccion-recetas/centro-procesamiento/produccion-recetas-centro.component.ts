import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { addPmsCalendarDays, normalizePmsDateDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { PuntosVentaRestauranteService } from 'src/app/demo/restaurante/puntos-venta-restaurante/puntos-venta-restaurante.service';
import { EstadoDiarioReceta } from '../produccion-recetas.models';
import { ProduccionRecetasService } from '../produccion-recetas.service';

type FiltroCentro = 'todos' | 'habilitados' | 'pendientes' | 'procesados' | 'sin-configuracion' | 'revision';

const FILTROS: { id: FiltroCentro; label: string }[] = [
  { id: 'todos', label: 'Todos' }, { id: 'habilitados', label: 'Habilitados' },
  { id: 'pendientes', label: 'Pendientes' }, { id: 'procesados', label: 'Procesados' },
  { id: 'sin-configuracion', label: 'Sin configuración' }, { id: 'revision', label: 'Requieren revisión' }
];

@Component({
  selector: 'app-produccion-recetas-centro',
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './produccion-recetas-centro.component.html',
  styleUrl: './produccion-recetas-centro.component.scss'
})
export class ProduccionRecetasCentroComponent implements OnInit {
  private readonly api = inject(ProduccionRecetasService);
  private readonly fechas = inject(OperationalDateService);
  private readonly puntosApi = inject(PuntosVentaRestauranteService);
  private readonly monedasApi = inject(MonedaService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  private version = 0;

  readonly filtros = FILTROS;
  readonly fecha = signal('');
  readonly fechaOperativa = signal('');
  readonly filtro = signal<FiltroCentro>('todos');
  readonly registros = signal<EstadoDiarioReceta[]>([]);
  readonly nombres = signal<Record<string, string>>({});
  readonly cargandoFecha = signal(true);
  readonly consultando = signal(false);
  readonly consultado = signal(false);
  readonly error = signal('');
  readonly fechaError = signal('');
  readonly catalogoError = signal('');
  readonly moneda = signal('');
  fechaEditable = '';

  readonly habilitados = computed(() => this.registros().filter((item) => this.habilitado(item)).length);
  readonly pendientes = computed(() => this.registros().filter((item) => item.estado === 'PENDIENTE').length);
  readonly procesados = computed(() => this.registros().filter((item) => this.procesado(item)).length);
  readonly costoProcesado = computed(() => {
    const costos = this.registros().filter((item) => this.procesado(item)).map((item) => item.costoTotal);
    if (!costos.length) return 0;
    if (costos.every((cost) => cost === null)) return null;
    // Los costos del backend tienen hasta cuatro decimales; sumar unidades enteras evita residuos binarios.
    return costos.reduce((total: number, cost) => total + Math.round((cost ?? 0) * 10000), 0) / 10000;
  });
  readonly costosPendientes = computed(() => this.registros().some((item) => this.procesado(item) && item.costoTotal === null));
  readonly contadores = computed<Record<FiltroCentro, number>>(() => {
    const items = this.registros();
    return {
      todos: items.length,
      habilitados: items.filter((item) => this.habilitado(item)).length,
      pendientes: items.filter((item) => item.estado === 'PENDIENTE').length,
      procesados: items.filter((item) => this.procesado(item)).length,
      'sin-configuracion': items.filter((item) => item.estado === 'SIN_CONFIGURACION').length,
      revision: items.filter((item) => this.revision(item)).length
    };
  });
  readonly visibles = computed(() => [...this.registros()].filter((item) => this.coincide(item, this.filtro()))
    .sort((a, b) => this.prioridad(a) - this.prioridad(b) || (a.puntoVenta ?? '').localeCompare(b.puntoVenta ?? '', 'es') || a.fechaProceso.localeCompare(b.fechaProceso, 'es')));

  ngOnInit(): void {
    this.puntosApi.getPuntosVenta().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => this.nombres.set(Object.fromEntries(items.filter((item) => item.codPntVenta?.trim()).map((item) => [item.codPntVenta, item.nomPntVenta?.trim() || item.codPntVenta]))),
      error: () => this.catalogoError.set('No se pudo cargar el catálogo de puntos de venta. Se muestran sus códigos.')
    });
    this.monedasApi.getAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        const principal = items.find((item) => item.primario === 1);
        this.moneda.set(principal?.simbolo?.trim() || principal?.codMoneda?.trim() || '');
      }, error: () => this.moneda.set('')
    });
    this.cargarFechaOperativa();
  }

  private cargarFechaOperativa(): void {
    this.cargandoFecha.set(true);
    this.error.set('');
    this.fechas.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        this.cargandoFecha.set(false);
        const operativa = toPmsDateInputValue(normalizePmsDateDDMMYYYY(value));
        if (!this.fechaValida(operativa)) { this.error.set('No fue posible obtener una fecha operativa válida del hotel.'); return; }
        this.fechaOperativa.set(operativa);
        const filtro = this.route.snapshot.queryParamMap?.get('filtro');
        if (FILTROS.some((item) => item.id === filtro)) this.filtro.set(filtro as FiltroCentro);
        const restaurada = this.route.snapshot.queryParamMap?.get('fecha') || '';
        const seleccionada = this.fechaValida(restaurada) && restaurada <= operativa ? restaurada : operativa;
        this.seleccionarFecha(seleccionada);
      },
      error: () => { this.cargandoFecha.set(false); this.error.set('No fue posible obtener la fecha operativa del hotel.'); }
    });
  }

  cambiarFecha(value: string): void {
    this.fechaEditable = value;
    if (!this.fechaValida(value) || value > this.fechaOperativa()) {
      this.fechaError.set('Seleccione una fecha válida que no sea posterior a la fecha operativa.');
      return;
    }
    this.fechaError.set('');
    if (value !== this.fecha()) this.seleccionarFecha(value);
  }

  moverDia(days: -1 | 1): void {
    const next = toPmsDateInputValue(addPmsCalendarDays(this.fecha(), days));
    if (this.fechaValida(next) && next <= this.fechaOperativa()) this.seleccionarFecha(next);
  }

  actualizar(): void { if (!this.consultando() && this.fecha()) this.cargar(this.fecha()); }
  reintentar(): void {
    if (this.consultando() || this.cargandoFecha()) return;
    if (this.fecha()) this.cargar(this.fecha());
    else this.cargarFechaOperativa();
  }

  seleccionarFiltro(value: FiltroCentro): void {
    this.filtro.set(value);
    this.sincronizarUrl();
  }

  volver(): void {
    const { fecha: _fecha, filtro: _filtro, origen: _origen, puntoVentaHistorial, ...historial } = this.route.snapshot.queryParams;
    if (puntoVentaHistorial) historial['puntoVenta'] = puntoVentaHistorial;
    void this.router.navigate(['/compras/produccion-recetas'], { queryParams: historial });
  }

  detalleQueryParams(): Record<string, string | number> {
    return { ...this.route.snapshot.queryParams, origen: 'centro', fecha: this.fecha(), filtro: this.filtro() };
  }

  preparacionQueryParams(item: EstadoDiarioReceta): Record<string, string | number> {
    return { ...this.detalleQueryParams(), puntoVentaHistorial: this.route.snapshot.queryParams['puntoVenta'] || '', puntoVenta: item.puntoVenta ?? '' };
  }

  nombrePunto(item: EstadoDiarioReceta): string { return item.puntoVenta ? this.nombres()[item.puntoVenta] || item.puntoVenta : 'Punto de venta sin código'; }
  habilitado(item: EstadoDiarioReceta): boolean { return item.totalListasPrincipales === 1 && item.totalConfiguraciones > 0; }
  procesado(item: EstadoDiarioReceta): boolean { return item.estado === 'PROCESADO' || item.estado === 'PROCESADO_SIN_DESCARGO'; }
  revision(item: EstadoDiarioReceta): boolean { return item.estado === 'CONFIGURACION_INVALIDA' || item.estado === 'INCONSISTENTE'; }
  puedeVerDetalle(item: EstadoDiarioReceta): boolean { return this.procesado(item) && !!item.numOpe?.trim(); }
  estadoTexto(item: EstadoDiarioReceta): string {
    switch (item.estado) {
      case 'PENDIENTE': return 'Pendiente';
      case 'PROCESADO': return 'Procesado';
      case 'PROCESADO_SIN_DESCARGO': return 'Procesado sin descargo';
      case 'SIN_CONFIGURACION': return 'Sin configuración';
      case 'CONFIGURACION_INVALIDA': return 'Configuración inválida';
      case 'INCONSISTENTE': return 'Inconsistente';
      default: return 'Estado no reconocido';
    }
  }
  estadoClase(item: EstadoDiarioReceta): string {
    switch (item.estado) {
      case 'PENDIENTE': return 'pending';
      case 'PROCESADO': return 'processed';
      case 'PROCESADO_SIN_DESCARGO': return 'without-discharge';
      case 'SIN_CONFIGURACION': return 'unconfigured';
      case 'CONFIGURACION_INVALIDA': case 'INCONSISTENTE': return 'review';
      default: return 'unknown';
    }
  }
  mensaje(item: EstadoDiarioReceta): string {
    switch (item.estado) {
      case 'PENDIENTE': return 'Pendiente de procesamiento.';
      case 'SIN_CONFIGURACION': return 'Este punto de venta no dispone de configuración de descargo.';
      case 'CONFIGURACION_INVALIDA': return 'Configuración de lista principal inválida. Requiere revisión.';
      case 'INCONSISTENTE': return 'Se detectó una inconsistencia en las producciones registradas para esta fecha.';
      default: return 'El estado recibido requiere revisión.';
    }
  }
  importe(value: number | null, decimales: 2 | 4 = 4): string {
    if (value === null) return 'No disponible';
    const formatted = new Intl.NumberFormat('es-CR', { useGrouping: true, minimumFractionDigits: decimales, maximumFractionDigits: decimales })
      .formatToParts(value).map((part) => part.type === 'group' ? '.' : part.value).join('');
    const moneda = this.moneda();
    const simbolo = !moneda || /^(CRC|₡|¢)$/i.test(moneda) ? '₡' : moneda;
    return `${simbolo}${formatted}`;
  }
  trackByPunto(_index: number, item: EstadoDiarioReceta): string { return item.puntoVenta ?? `sin-codigo:${_index}`; }

  private seleccionarFecha(value: string): void {
    this.fecha.set(value);
    this.fechaEditable = value;
    this.fechaError.set('');
    this.sincronizarUrl();
    this.cargar(value);
  }

  private sincronizarUrl(): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { fecha: this.fecha(), filtro: this.filtro() }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  private cargar(value: string): void {
    this.request?.unsubscribe();
    const version = ++this.version;
    this.registros.set([]);
    this.consultado.set(false);
    this.error.set('');
    this.consultando.set(true);
    this.request = this.api.consultarEstadoDiario(value).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        if (version !== this.version) return;
        this.registros.set(items);
        this.consultado.set(true);
        this.consultando.set(false);
      },
      error: (error: unknown) => {
        if (version !== this.version) return;
        this.consultando.set(false);
        this.error.set(error instanceof HttpErrorResponse && error.status === 403
          ? 'No tiene permiso para consultar el estado diario de producción.'
          : 'No se pudo consultar el estado diario de producción. Intente nuevamente.');
      }
    });
  }

  private coincide(item: EstadoDiarioReceta, filtro: FiltroCentro): boolean {
    switch (filtro) {
      case 'habilitados': return this.habilitado(item);
      case 'pendientes': return item.estado === 'PENDIENTE';
      case 'procesados': return this.procesado(item);
      case 'sin-configuracion': return item.estado === 'SIN_CONFIGURACION';
      case 'revision': return this.revision(item);
      default: return true;
    }
  }
  private prioridad(item: EstadoDiarioReceta): number {
    switch (item.estado) {
      case 'PENDIENTE': return 0;
      case 'CONFIGURACION_INVALIDA': case 'INCONSISTENTE': return 1;
      case 'PROCESADO': return 2;
      case 'PROCESADO_SIN_DESCARGO': return 3;
      case 'SIN_CONFIGURACION': return 4;
      default: return 5;
    }
  }
  private fechaValida(value: string): boolean {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '1753-01-01' && value <= '9999-12-30' && toPmsDateInputValue(value) === value;
  }
}
