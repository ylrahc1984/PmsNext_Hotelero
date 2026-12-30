import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { normalizePmsDateDDMMYYYY } from 'src/app/core/utils/pms-date.util';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { PuntoVentaRestaurante, PuntosVentaRestauranteService } from 'src/app/demo/restaurante/puntos-venta-restaurante/puntos-venta-restaurante.service';
import { ConsolidadoProductoReceta, DetalleHistoricoReceta, IngredienteHistoricoReceta, ResumenAlmacenReceta } from '../produccion-recetas.models';
import { ProduccionRecetasService } from '../produccion-recetas.service';

type Tab = 'ingredientes' | 'productos' | 'almacenes';
type IngredientSort = 'codAlmacen' | 'codReceta' | 'codProducto' | 'cantidadDescarga' | 'total';
type ProductSort = 'codProducto' | 'codAlmacen' | 'cantidadDescarga' | 'costoTotal';
type WarehouseSort = 'codAlmacen' | 'costoTotal';

@Component({
  selector: 'app-produccion-recetas-detalle',
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './produccion-recetas-detalle.component.html',
  styleUrl: './produccion-recetas-detalle.component.scss'
})
export class ProduccionRecetasDetalleComponent implements OnInit {
  private readonly api = inject(ProduccionRecetasService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly puntosApi = inject(PuntosVentaRestauranteService);
  private readonly monedasApi = inject(MonedaService);
  private readonly destroyRef = inject(DestroyRef);
  private detailRequest?: Subscription;
  private summaryRequest?: Subscription;
  private productRequest?: Subscription;
  private version = 0;

  numeroOperacion = signal('');
  activeTab = signal<Tab>('ingredientes');
  detalle = signal<DetalleHistoricoReceta | null>(null);
  resumen = signal<ResumenAlmacenReceta[] | null>(null);
  productos = signal<ConsolidadoProductoReceta[] | null>(null);
  cargandoDetalle = signal(false);
  cargandoResumen = signal(false);
  cargandoProductos = signal(false);
  errorDetalle = signal('');
  errorResumen = signal('');
  errorProductos = signal('');
  noEncontrada = signal(false);
  puntosVenta: PuntoVentaRestaurante[] = [];
  moneda = '';

  filtroAlmacen = signal('');
  filtroOrigen = signal('');
  busquedaIngrediente = signal('');
  filtroAlmacenProducto = signal('');
  busquedaProducto = signal('');
  ingredienteSort = signal<IngredientSort>('codAlmacen');
  ingredienteDirection = signal<1 | -1>(1);
  productoSort = signal<ProductSort>('codProducto');
  productoDirection = signal<1 | -1>(1);
  almacenSort = signal<WarehouseSort>('costoTotal');
  almacenDirection = signal<1 | -1>(-1);
  ingredientePage = signal(1);
  ingredientePageSize = signal(10);
  productoPage = signal(1);
  productoPageSize = signal(10);
  readonly pageSizes = [10, 20, 50, 100];

  ingredientes = computed(() => this.detalle()?.ingredientes ?? []);
  almacenesFiltro = computed(() => [...new Set(this.ingredientes().map((item) => item.codAlmacen))].sort());
  origenesFiltro = computed(() => [...new Set(this.ingredientes().map((item) => item.origenConsumo))].sort());
  productosDiferentes = computed(() => new Set(this.ingredientes().map((item) => item.codProducto)).size);
  almacenesUtilizados = computed(() => new Set(this.ingredientes().map((item) => item.codAlmacen)).size);
  costoDetalle = computed(() => this.suma(this.ingredientes().map((item) => item.total)));
  detalleParcial = computed(() => this.ingredientes().some((item) => item.total === null));
  costoResumen = computed(() => this.resumen() === null ? null : this.suma(this.resumen()!.map((item) => item.costoTotal)));
  resumenParcial = computed(() => this.resumen()?.some((item) => item.costoTotal === null) ?? false);
  resumenOrdenado = computed(() => this.sortItems(this.resumen() ?? [], this.almacenSort(), this.almacenDirection()));
  almacenesProducto = computed(() => [...new Set((this.productos() ?? []).map((item) => item.codAlmacen))].sort());

  ingredientesFiltrados = computed(() => {
    const query = this.busquedaIngrediente().trim().toLocaleLowerCase('es');
    const items = this.ingredientes().filter((item) =>
      (!this.filtroAlmacen() || item.codAlmacen === this.filtroAlmacen()) &&
      (!this.filtroOrigen() || item.origenConsumo === this.filtroOrigen()) &&
      (!query || `${item.codReceta} ${item.nombreReceta ?? ''} ${item.codProducto} ${item.nombreProducto ?? ''}`.toLocaleLowerCase('es').includes(query))
    );
    return this.sortItems(items, this.ingredienteSort(), this.ingredienteDirection());
  });
  productosFiltrados = computed(() => {
    const query = this.busquedaProducto().trim().toLocaleLowerCase('es');
    const items = (this.productos() ?? []).filter((item) =>
      (!this.filtroAlmacenProducto() || item.codAlmacen === this.filtroAlmacenProducto()) &&
      (!query || `${item.codProducto} ${item.nombreProducto ?? ''}`.toLocaleLowerCase('es').includes(query))
    );
    return this.sortItems(items, this.productoSort(), this.productoDirection());
  });
  subtotalIngredientes = computed(() => this.suma(this.ingredientesFiltrados().map((item) => item.total)));
  ingredientesParcial = computed(() => this.ingredientesFiltrados().some((item) => item.total === null));
  subtotalProductos = computed(() => this.suma(this.productosFiltrados().map((item) => item.costoTotal)));
  productosParcial = computed(() => this.productosFiltrados().some((item) => item.costoTotal === null));
  ingredientesPageCount = computed(() => Math.max(1, Math.ceil(this.ingredientesFiltrados().length / this.ingredientePageSize())));
  productosPageCount = computed(() => Math.max(1, Math.ceil(this.productosFiltrados().length / this.productoPageSize())));
  ingredientesVisibles = computed(() => this.ingredientesFiltrados().slice((this.ingredientePage() - 1) * this.ingredientePageSize(), this.ingredientePage() * this.ingredientePageSize()));
  productosVisibles = computed(() => this.productosFiltrados().slice((this.productoPage() - 1) * this.productoPageSize(), this.productoPage() * this.productoPageSize()));
  conciliacion = computed(() => {
    const header = this.detalle()?.encabezado.total;
    const detail = this.costoDetalle();
    const summary = this.costoResumen();
    if (header === null || header === undefined || detail === null || summary === null || this.resumen() === null) return false;
    if (this.ingredientes().some((item) => item.total === null) || this.resumen()!.some((item) => item.costoTotal === null)) return false;
    return Math.abs(header - detail) > 0.01 || Math.abs(header - summary) > 0.01 || Math.abs(detail - summary) > 0.01;
  });

  ngOnInit(): void {
    this.puntosApi.getPuntosVenta().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: (items) => this.puntosVenta = items, error: () => this.puntosVenta = [] });
    this.monedasApi.getAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { const principal = items.find((item) => item.primario === 1); this.moneda = principal?.simbolo?.trim() || principal?.codMoneda?.trim() || ''; },
      error: () => this.moneda = ''
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => this.cargarOperacion(params.get('numeroOperacion') || ''));
  }

  volver(): void {
    const origen = this.route.snapshot.queryParamMap?.get('origen');
    const destino = origen === 'centro' ? '/compras/produccion-recetas/centro-procesamiento' : '/compras/produccion-recetas';
    void this.router.navigate([destino], { queryParams: this.route.snapshot.queryParams });
  }

  destinoVolver(): string {
    return this.route.snapshot.queryParamMap?.get('origen') === 'centro' ? 'centro de procesamiento' : 'historial';
  }

  seleccionarTab(tab: Tab): void {
    this.activeTab.set(tab);
    if (tab === 'productos' && this.productos() === null && !this.cargandoProductos() && !this.errorProductos()) this.cargarProductos();
  }

  reintentarDetalle(): void { if (!this.cargandoDetalle()) this.cargarDetalle(this.numeroOperacion(), this.version); }
  reintentarResumen(): void { if (!this.cargandoResumen()) this.cargarResumen(this.numeroOperacion(), this.version); }
  reintentarProductos(): void { if (!this.cargandoProductos()) this.cargarProductos(); }

  setFiltroAlmacen(value: string): void { this.filtroAlmacen.set(value); this.ingredientePage.set(1); }
  setFiltroOrigen(value: string): void { this.filtroOrigen.set(value); this.ingredientePage.set(1); }
  setBusquedaIngrediente(value: string): void { this.busquedaIngrediente.set(value); this.ingredientePage.set(1); }
  limpiarIngredientes(): void { this.filtroAlmacen.set(''); this.filtroOrigen.set(''); this.busquedaIngrediente.set(''); this.ingredientePage.set(1); }
  setFiltroAlmacenProducto(value: string): void { this.filtroAlmacenProducto.set(value); this.productoPage.set(1); }
  setBusquedaProducto(value: string): void { this.busquedaProducto.set(value); this.productoPage.set(1); }
  limpiarProductos(): void { this.filtroAlmacenProducto.set(''); this.busquedaProducto.set(''); this.productoPage.set(1); }
  setIngredientePageSize(value: string): void { this.ingredientePageSize.set(Number(value)); this.ingredientePage.set(1); }
  setProductoPageSize(value: string): void { this.productoPageSize.set(Number(value)); this.productoPage.set(1); }
  cambiarPagina(tab: 'ingredientes' | 'productos', delta: number): void {
    if (tab === 'ingredientes') this.ingredientePage.update((value) => Math.max(1, Math.min(this.ingredientesPageCount(), value + delta)));
    else this.productoPage.update((value) => Math.max(1, Math.min(this.productosPageCount(), value + delta)));
  }

  ordenarIngredientes(key: IngredientSort): void { this.setSort(key, this.ingredienteSort, this.ingredienteDirection); this.ingredientePage.set(1); }
  ordenarProductos(key: ProductSort): void { this.setSort(key, this.productoSort, this.productoDirection); this.productoPage.set(1); }
  ordenarAlmacenes(key: WarehouseSort): void { this.setSort(key, this.almacenSort, this.almacenDirection); }

  puntoVentaVisible(code: string): string {
    const item = this.puntosVenta.find((point) => point.codPntVenta === code);
    return item?.nomPntVenta ? `${code} · ${item.nomPntVenta}` : code || '—';
  }
  fechaVisible(value: string | null): string { return value ? normalizePmsDateDDMMYYYY(value) || '—' : '—'; }
  numeroVisible(value: number | null, digits = 12): string {
    return value === null ? '—' : new Intl.NumberFormat('en-US', { useGrouping: true, maximumFractionDigits: digits }).format(value);
  }
  importeVisible(value: number | null): string {
    if (value === null) return 'Sin dato';
    const amount = new Intl.NumberFormat('en-US', { useGrouping: true, minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(value);
    return this.moneda ? `${this.moneda} ${amount}` : amount;
  }
  porcentajeVisible(value: number | null): string { return value === null ? 'Sin dato' : `${this.numeroVisible(value, 4)} %`; }
  barraPorcentaje(value: number | null): number { return value === null || !Number.isFinite(value) ? 0 : Math.min(100, Math.max(0, value)); }
  colorAlmacen(index: number): string {
    return ['#6540e9', '#1199f1', '#12b8a5', '#e49a23', '#d9638f', '#5277cf'][index % 6];
  }
  gradienteAlmacenes(): string {
    let accumulated = 0;
    const segments = this.resumenOrdenado().map((item, index) => {
      const start = accumulated;
      accumulated = Math.min(100, start + this.barraPorcentaje(item.porcentajeParticipacion));
      return `${this.colorAlmacen(index)} ${start}% ${accumulated}%`;
    });
    segments.push(`#e7edf5 ${accumulated}% 100%`);
    return `conic-gradient(${segments.join(', ')})`;
  }
  origenNombre(item: IngredienteHistoricoReceta): string { return item.descripcionOrigen || ({ VT: 'Ventas', CH: 'Cargos a habitaciones', CI: 'Cargos incluidos', CC: 'Consumo de colaboradores' } as Record<string, string>)[item.origenConsumo] || item.origenConsumo; }
  complemento(item: IngredienteHistoricoReceta): string {
    return `Centro de costo: ${item.centroCosto || '—'} · Línea: ${item.codLinea || '—'} · Tipo: ${item.tipoProducto || '—'} · Equivalencia: ${this.numeroVisible(item.codEquivalencia)} · Unidad secundaria: ${item.unidadSecundaria || '—'}`;
  }
  trackIngrediente(_index: number, item: IngredienteHistoricoReceta): IngredienteHistoricoReceta { return item; }
  trackProducto(_index: number, item: ConsolidadoProductoReceta): string { return `${item.codAlmacen}:${item.codProducto}:${item.codLinea}:${item.unidadPrincipal ?? ''}`; }
  trackAlmacen(_index: number, item: ResumenAlmacenReceta): string { return item.codAlmacen; }

  private cargarOperacion(numero: string): void {
    this.detailRequest?.unsubscribe(); this.summaryRequest?.unsubscribe(); this.productRequest?.unsubscribe();
    const version = ++this.version;
    this.numeroOperacion.set(numero);
    this.detalle.set(null); this.resumen.set(null); this.productos.set(null);
    this.errorDetalle.set(''); this.errorResumen.set(''); this.errorProductos.set(''); this.noEncontrada.set(false);
    this.cargandoDetalle.set(false); this.cargandoResumen.set(false); this.cargandoProductos.set(false);
    this.activeTab.set('ingredientes'); this.limpiarIngredientes(); this.limpiarProductos();
    if (!numero) { this.errorDetalle.set('La URL no contiene un número de operación válido.'); return; }
    this.cargarDetalle(numero, version);
    this.cargarResumen(numero, version);
  }

  private cargarDetalle(numero: string, version: number): void {
    this.detailRequest?.unsubscribe();
    this.errorDetalle.set(''); this.noEncontrada.set(false);
    this.cargandoDetalle.set(true);
    this.detailRequest = this.api.consultarDetalle(numero).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => { if (version === this.version) { this.detalle.set(data); this.cargandoDetalle.set(false); } },
      error: (error: unknown) => {
        if (version !== this.version) return;
        this.cargandoDetalle.set(false);
        this.noEncontrada.set(error instanceof HttpErrorResponse && error.status === 404);
        this.errorDetalle.set(this.noEncontrada() ? 'No se encontró la producción de recetas solicitada.' : this.errorMessage(error, 'No se pudo cargar el detalle histórico.'));
      }
    });
  }

  private cargarResumen(numero: string, version: number): void {
    this.summaryRequest?.unsubscribe();
    this.resumen.set(null); this.errorResumen.set(''); this.cargandoResumen.set(true);
    this.summaryRequest = this.api.consultarResumenAlmacenes(numero).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { if (version === this.version) { this.resumen.set(items); this.cargandoResumen.set(false); } },
      error: (error: unknown) => { if (version === this.version) { this.errorResumen.set(this.errorMessage(error, 'No se pudo cargar el resumen por almacén.')); this.cargandoResumen.set(false); } }
    });
  }

  private cargarProductos(): void {
    this.productRequest?.unsubscribe();
    const version = this.version;
    this.productos.set(null); this.errorProductos.set(''); this.cargandoProductos.set(true);
    this.productRequest = this.api.consultarProductosConsolidados(this.numeroOperacion()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { if (version === this.version) { this.productos.set(items); this.cargandoProductos.set(false); } },
      error: (error: unknown) => { if (version === this.version) { this.errorProductos.set(this.errorMessage(error, 'No se pudieron cargar los productos consolidados.')); this.cargandoProductos.set(false); } }
    });
  }

  private suma(values: Array<number | null>): number | null {
    if (!values.length) return 0;
    const known = values.filter((value): value is number => value !== null);
    return known.length ? known.reduce((sum, value) => sum + value, 0) : null;
  }

  private sortItems<T>(items: T[], key: keyof T, direction: 1 | -1): T[] {
    return [...items].sort((a, b) => {
      const left = a[key]; const right = b[key];
      if (left === null) return right === null ? 0 : 1;
      if (right === null) return -1;
      const result = typeof left === 'number' && typeof right === 'number'
        ? left - right : String(left).localeCompare(String(right), 'es', { sensitivity: 'base' });
      return result * direction;
    });
  }

  private setSort<T extends string>(key: T, current: { (): T; set(value: T): void }, direction: { (): 1 | -1; set(value: 1 | -1): void }): void {
    if (current() === key) direction.set(direction() === 1 ? -1 : 1);
    else { current.set(key); direction.set(key === 'costoTotal' || key === 'total' ? -1 : 1); }
  }

  private errorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) return `${fallback} (HTTP ${error.status || 'sin conexión'}).`;
    return error instanceof Error ? error.message : fallback;
  }
}
