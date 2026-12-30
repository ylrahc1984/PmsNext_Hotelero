import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Subscription, catchError, forkJoin, of } from 'rxjs';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { AlmacenService } from '../../almacen/almacen.service';
import { Almacen } from '../../almacen/interfaces/Almacen.interface';
import { ConsolidadoProductoReceta, FiltroPeriodoProduccionRecetas, ResumenAlmacenReceta } from '../../produccion-recetas/produccion-recetas.models';
import { ProduccionRecetasService } from '../../produccion-recetas/produccion-recetas.service';
import { PuntoVentaRestaurante, PuntosVentaRestauranteService } from 'src/app/demo/restaurante/puntos-venta-restaurante/puntos-venta-restaurante.service';
import { analizarConsumo, AnalisisConsumo, ConcentracionEconomica, ImpactoConsumo } from './consumo-ingredientes-insights';
import { formatoConsumo } from './consumo-ingredientes-formato';

type SortKey = 'codProducto' | 'nombreProducto' | 'codAlmacen' | 'cantidadDescarga' | 'costoTotal' | 'recetasDiferentes' | 'procesosDiferentes' | 'participacion';
type Filtros = FiltroPeriodoProduccionRecetas & { busqueda: string };

@Component({
  selector: 'app-analisis-consumo-ingredientes',
  imports: [CommonModule, FormsModule],
  templateUrl: './analisis-consumo-ingredientes.component.html',
  styleUrl: './analisis-consumo-ingredientes.component.scss'
})
export class AnalisisConsumoIngredientesComponent implements OnInit {
  private readonly service = inject(ProduccionRecetasService);
  private readonly fechas = inject(OperationalDateService);
  private readonly puntosService = inject(PuntosVentaRestauranteService);
  private readonly almacenesService = inject(AlmacenService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  private token = 0;
  fechaOperativa = '';

  filtros: Filtros = { fechaInicio: '', fechaFin: '', puntoVenta: '', almacen: '', busqueda: '' };
  aplicados: Filtros | null = null;
  puntos: PuntoVentaRestaurante[] = [];
  almacenesCatalogo: Almacen[] = [];
  catalogWarning = '';
  state: 'loading' | 'ready' | 'error' = 'loading';
  error = '';
  partialWarning = '';
  validation = '';
  readonly registros = signal<ConsolidadoProductoReceta[]>([]);
  readonly resumen = signal<ResumenAlmacenReceta[] | null>(null);
  readonly explorandoProducto = signal<string | null>(null);
  readonly explorandoAlmacen = signal<string | null>(null);
  readonly explorandoUmbral = signal<50 | 80 | 90 | null>(null);
  readonly almacenFiltrado = signal(false);
  readonly sortKey = signal<SortKey>('costoTotal');
  readonly sortDirection = signal<1 | -1>(-1);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly pageSizes = [20, 50, 100];

  readonly analisis = computed<AnalisisConsumo>(() => analizarConsumo(this.registros(), this.resumen(), { almacenFiltrado: this.almacenFiltrado() }));
  readonly concentracion80 = computed(() => this.analisis().concentraciones.find((item) => item.porcentajeObjetivo === 80));
  readonly destacarAlmacen = computed(() => this.analisis().hallazgoPrincipal.tipo === 'almacen' || this.analisis().hallazgosSecundarios.some((item) => item.tipo === 'almacen'));
  readonly coloresAlmacen = ['#7548da', '#1688d5', '#05aeb7', '#a581e9', '#4c70d8', '#56bbc0'];
  readonly graficoAlmacenes = computed(() => {
    if (!this.analisis().concentracionValida || this.analisis().almacenes.length < 2) return '';
    let inicio = 0;
    const segmentos = this.analisis().almacenes.map((item, index) => {
      const fin = Math.min(100, inicio + (item.participacion ?? 0));
      const tramo = `${this.colorAlmacen(index)} ${inicio}% ${fin}%`;
      inicio = fin;
      return tramo;
    });
    return `conic-gradient(${segmentos.join(', ')})`;
  });
  readonly tabla = computed(() => {
    const producto = this.explorandoProducto();
    const almacen = this.explorandoAlmacen();
    const umbral = this.explorandoUmbral();
    const codigos = umbral ? new Set(this.analisis().concentraciones.find((item) => item.porcentajeObjetivo === umbral)?.codigosProducto ?? []) : null;
    const key = this.sortKey();
    const direction = this.sortDirection();
    const total = this.analisis().costoTotal;
    const valido = this.analisis().concentracionValida;
    return this.registros().filter((row) => (!producto || row.codProducto === producto) && (!almacen || row.codAlmacen === almacen) && (!codigos || codigos.has(row.codProducto)))
      .map((row) => ({ ...row, participacion: valido && row.costoTotal !== null ? row.costoTotal / total * 100 : null }))
      .sort((a, b) => {
        const av = a[key], bv = b[key];
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * direction;
        return String(av ?? '').localeCompare(String(bv ?? ''), 'es', { numeric: true }) * direction;
      });
  });
  readonly paginas = computed(() => Math.max(1, Math.ceil(this.tabla().length / this.pageSize())));
  readonly pagina = computed(() => this.tabla().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));

  ngOnInit(): void {
    this.puntosService.getPuntosVenta().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { this.puntos = items; }, error: () => { this.catalogWarning = 'No se pudo cargar el catálogo de puntos de venta.'; }
    });
    this.almacenesService.getAlmacenes().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { this.almacenesCatalogo = items; }, error: () => { this.catalogWarning += ' No se pudo cargar el catálogo de almacenes.'; }
    });
    this.fechas.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (fecha) => {
        if (!this.fechaValida(fecha)) { this.state = 'error'; this.error = 'La fecha operativa recibida no es válida.'; return; }
        this.fechaOperativa = fecha;
        this.restaurarFiltros();
        this.consultar();
      },
      error: () => { this.state = 'error'; this.error = 'No se pudo obtener la fecha operativa del hotel. Intente actualizar la página.'; }
    });
  }

  private restaurarFiltros(): void {
    this.filtros = { fechaInicio: `${this.fechaOperativa.slice(0, 7)}-01`, fechaFin: this.fechaOperativa, puntoVenta: '', almacen: '', busqueda: '' };
  }

  limpiar(): void { this.restaurarFiltros(); this.consultar(); }
  actualizar(): void { if (this.aplicados) this.ejecutar({ ...this.aplicados }); else this.consultar(); }

  consultar(): void {
    this.validation = '';
    const filtros = { ...this.filtros, puntoVenta: this.filtros.puntoVenta?.trim() || '', almacen: this.filtros.almacen?.trim() || '', busqueda: this.filtros.busqueda.trim() };
    if (!this.fechaValida(filtros.fechaInicio) || !this.fechaValida(filtros.fechaFin) || filtros.fechaInicio > filtros.fechaFin) {
      this.validation = 'Indique un período válido en formato AAAA-MM-DD; la fecha inicial no puede superar la final.'; return;
    }
    if (filtros.puntoVenta && (!/^[\w-]{1,2}$/.test(filtros.puntoVenta) || (this.puntos.length > 0 && !this.puntos.some((item) => item.codPntVenta === filtros.puntoVenta)))) {
      this.validation = 'Seleccione un punto de venta válido.'; return;
    }
    if (filtros.almacen && (!/^[\w-]{1,7}$/.test(filtros.almacen) || (this.almacenesCatalogo.length > 0 && !this.almacenesCatalogo.some((item) => item.CAC05_CodAlmacen === filtros.almacen)))) {
      this.validation = 'Seleccione un almacén válido.'; return;
    }
    if (filtros.busqueda.length > 100) { this.validation = 'La búsqueda admite hasta 100 caracteres.'; return; }
    this.ejecutar(filtros);
  }

  private ejecutar(filtros: Filtros): void {
    this.request?.unsubscribe();
    const token = ++this.token;
    this.state = 'loading'; this.error = ''; this.partialWarning = '';
    const periodo: FiltroPeriodoProduccionRecetas = { fechaInicio: filtros.fechaInicio, fechaFin: filtros.fechaFin, puntoVenta: filtros.puntoVenta, almacen: filtros.almacen };
    this.request = forkJoin({
      productos: this.service.consultarConsolidadoPeriodo(periodo),
      almacenes: filtros.busqueda ? of(null) : this.service.consultarResumenPeriodo(periodo).pipe(catchError(() => of(null)))
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ productos, almacenes }) => {
        if (token !== this.token) return;
        const buscar = filtros.busqueda.toLocaleLowerCase('es');
        const visibles = buscar ? productos.filter((item) => `${item.codProducto ?? ''} ${item.nombreProducto ?? ''}`.toLocaleLowerCase('es').includes(buscar)) : productos;
        this.registros.set(visibles);
        this.resumen.set(buscar ? null : almacenes);
        this.almacenFiltrado.set(!!filtros.almacen);
        this.partialWarning = !buscar && almacenes === null ? 'El resumen de almacenes no está disponible. La distribución se calculó desde el consolidado de productos.' : '';
        this.aplicados = filtros;
        this.limpiarExploracion();
        this.state = 'ready';
      },
      error: (error: unknown) => {
        if (token !== this.token) return;
        this.state = 'error';
        this.error = error instanceof Error ? error.message : 'No se pudo consultar el consumo de ingredientes.';
      }
    });
  }

  private fechaValida(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }

  sort(key: SortKey): void {
    if (this.sortKey() === key) this.sortDirection.set(this.sortDirection() === 1 ? -1 : 1);
    else { this.sortKey.set(key); this.sortDirection.set(key === 'costoTotal' || key === 'cantidadDescarga' || key === 'participacion' ? -1 : 1); }
    this.page.set(1);
  }
  // Cada elección exploratoria reemplaza la anterior; el universo gerencial permanece intacto.
  seleccionarProducto(item: ImpactoConsumo): void { const nuevo = this.explorandoProducto() === item.codigo ? null : item.codigo; this.limpiarExploracion(); this.explorandoProducto.set(nuevo); }
  seleccionarAlmacen(item: ImpactoConsumo): void { const nuevo = this.explorandoAlmacen() === item.codigo ? null : item.codigo; this.limpiarExploracion(); this.explorandoAlmacen.set(nuevo); }
  seleccionarUmbral(item: ConcentracionEconomica): void { const nuevo = this.explorandoUmbral() === item.porcentajeObjetivo ? null : item.porcentajeObjetivo; this.limpiarExploracion(); this.explorandoUmbral.set(nuevo); }
  limpiarExploracion(): void { this.explorandoProducto.set(null); this.explorandoAlmacen.set(null); this.explorandoUmbral.set(null); this.page.set(1); }
  cambiarTamano(value: number): void { this.pageSize.set(Number(value)); this.page.set(1); }
  entero(value: number): string { return formatoConsumo(value); }
  dinero(value: number | null): string { return value === null ? '—' : `₡${formatoConsumo(value, 2, 2)}`; }
  cantidad(value: number | null): string { return value === null ? '—' : formatoConsumo(value, 0, 4); }
  porcentaje(value: number | null): string { return value === null ? '—' : `${formatoConsumo(value, 1, 1)} %`; }
  periodo(value: string): string { return /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : value; }
  unidad(value: string | null): string { return value?.trim().toLowerCase() === 'kg' ? 'kg' : value || '—'; }
  ancho(value: number, max: number): string { return `${Math.max(0, Math.min(100, max > 0 ? value / max * 100 : 0))}%`; }
  nombreProducto(codigo: string | null): string { return this.analisis().productos.find((item) => item.codigo === codigo)?.nombre || codigo || ''; }
  nombreAlmacen(codigo: string | null): string { return this.analisis().almacenes.find((item) => item.codigo === codigo)?.nombre || codigo || ''; }
  destacarProducto(item: ImpactoConsumo, index: number): boolean {
    const ranking = this.analisis().productos;
    return this.analisis().concentracionValida && (index < 3 || (ranking.length > 3 && item.costo === ranking[2].costo));
  }
  colorAlmacen(index: number): string { return this.coloresAlmacen[index % this.coloresAlmacen.length]; }
}
