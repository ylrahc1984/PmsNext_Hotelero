import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, HostListener, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NgbPopoverModule } from '@ng-bootstrap/ng-bootstrap';
import { ApexOptions, NgApexchartsModule } from 'ng-apexcharts';
import { Subject, Subscription, catchError, debounceTime, of, switchMap } from 'rxjs';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { differenceInPmsCalendarDays, normalizePmsDateDDMMYYYY, normalizePmsDateInputDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { AlmacenService } from '../../almacen/almacen.service';
import { Almacen } from '../../almacen/interfaces/Almacen.interface';
import { Producto } from '../../producto-list/interfaces/Producto.interface';
import { ProductoService } from '../../producto-list/producto.service';
import { KardexAnalisis, KardexEvolucionDiaria, KardexFiltro, KardexMovimiento, KardexTipoMovimiento } from './models/analisis-kardex.model';
import { AnalisisKardexService } from './services/analisis-kardex.service';

type Perspective = 'movimientos' | 'evolucion' | 'composicion';
type ViewState = 'initial' | 'loading' | 'ready' | 'error';
type DailyFilter = 'todos' | 'movimientos' | 'sin-existencias' | 'negativos';
const MAIN_WAREHOUSE = 'PRINCIP';
const MOVEMENT_COLORS: Readonly<Record<string, string>> = {
  CMP: '#2e9b73', SAL: '#397cb9', AJU: '#d4a037', NCD: '#df8443',
  VTA: '#8965b5', NCC: '#2caaad', PRC: '#74889e'
};
const FALLBACK_MOVEMENT_COLOR = '#74889e';
const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

interface EvolutionMetrics {
  maximum: number | null;
  minimum: number | null;
  totalDays: number;
  movementDays: number;
  noStockDays: number;
  negativeDays: number;
}

@Component({
  selector: 'app-analisis-kardex',
  imports: [CommonModule, FormsModule, NgbPopoverModule, NgApexchartsModule],
  templateUrl: './analisis-kardex.component.html',
  styleUrl: './analisis-kardex.component.scss'
})
export class AnalisisKardexComponent implements OnInit {
  private readonly service = inject(AnalisisKardexService);
  private readonly almacenesService = inject(AlmacenService);
  private readonly productosService = inject(ProductoService);
  private readonly operationalDateService = inject(OperationalDateService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly productQueries = new Subject<string>();
  private request?: Subscription;
  private requestToken = 0;
  private warehouseAvailable: boolean | null = null;
  private operationalDate = new Date();

  filtros: KardexFiltro = this.initialFilters();
  filtrosAplicados: KardexFiltro | null = null;
  resultado: KardexAnalisis | null = null;
  almacenes: Almacen[] = [];
  productos: Producto[] = [];
  productoTexto = '';
  productoAbierto = false;
  buscandoProducto = false;
  catalogWarning = '';
  state: ViewState = 'initial';
  error = '';
  perspective: Perspective = 'movimientos';
  localSearch = '';
  localType = '';
  page = 1;
  pageSize = 20;
  readonly pageSizes = [20, 50, 100];
  dailyFilter: DailyFilter = 'todos';
  dailyPage = 1;
  dailyPageSize = 20;
  readonly dailyPageSizes = [20, 50, 100];
  evolutionMetrics: EvolutionMetrics = { maximum: null, minimum: null, totalDays: 0, movementDays: 0, noStockDays: 0, negativeDays: 0 };
  readonly perspectives: { id: Perspective; label: string; icon: string }[] = [
    { id: 'movimientos', label: 'Movimientos', icon: 'icon-list' },
    { id: 'evolucion', label: 'Evolución de existencias', icon: 'icon-trending-up' },
    { id: 'composicion', label: 'Composición por tipo', icon: 'icon-bar-chart-2' }
  ];
  donutOptions: ApexOptions = {};
  evolutionOptions: ApexOptions = {};
  compositionOptions: ApexOptions = {};

  ngOnInit(): void {
    this.almacenesService.getAlmacenes().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        this.almacenes = items;
        this.warehouseAvailable = items.some((item) => item.CAC05_CodAlmacen === MAIN_WAREHOUSE);
        if (!this.warehouseAvailable && this.filtros.codAlmacen === MAIN_WAREHOUSE) this.filtros.codAlmacen = '';
      },
      error: () => {
        this.warehouseAvailable = false;
        if (this.filtros.codAlmacen === MAIN_WAREHOUSE) this.filtros.codAlmacen = '';
        this.catalogWarning = 'No se pudo cargar el catálogo de almacenes.';
      }
    });
    this.operationalDateService.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        const date = normalizePmsDateDDMMYYYY(value);
        if (!date) return;
        const previous = this.initialFilters();
        const untouched = this.filtros.fechaInicial === previous.fechaInicial && this.filtros.fechaFinal === previous.fechaFinal;
        const [day, month, year] = date.split('/').map(Number);
        this.operationalDate = new Date(year, month - 1, day);
        if (untouched) {
          const dates = this.initialFilters();
          this.filtros.fechaInicial = dates.fechaInicial;
          this.filtros.fechaFinal = dates.fechaFinal;
        }
      },
      error: () => { this.catalogWarning = 'No se pudo cargar la fecha operativa. Verifique el período antes de consultar.'; }
    });
    this.productQueries.pipe(
      debounceTime(250),
      switchMap((query) => {
        if (!query) return of({ datos: [] as Producto[] });
        const byCode = /^\d+$/.test(query);
        return this.productosService.getProductos({ pageNumber: 1, pageSize: 20, ...(byCode ? { codProducto: query } : { nomProducto: query }) }).pipe(
          catchError(() => { this.catalogWarning = 'No se pudo buscar productos.'; return of({ datos: [] as Producto[] }); })
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((response) => { this.productos = response.datos ?? []; this.buscandoProducto = false; });
  }

  private initialFilters(): KardexFiltro {
    const date = this.operationalDate;
    return {
      codAlmacen: this.warehouseAvailable === false ? '' : MAIN_WAREHOUSE,
      codProducto: '',
      fechaInicial: `01/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`,
      fechaFinal: normalizePmsDateDDMMYYYY(date)
    };
  }

  buscarProducto(value: string): void {
    this.productoTexto = value;
    this.filtros.codProducto = '';
    this.productoAbierto = true;
    this.buscandoProducto = !!value.trim();
    this.productos = [];
    this.productQueries.next(value.trim());
  }

  seleccionarProducto(producto: Producto): void {
    this.filtros.codProducto = producto.MAC02_CodProducto;
    this.productoTexto = `${producto.MAC02_NomProducto} · ${producto.MAC02_CodProducto}`;
    this.productoAbierto = false;
  }

  limpiarProducto(): void {
    this.filtros.codProducto = '';
    this.productoTexto = '';
    this.productos = [];
    this.productoAbierto = false;
    this.productQueries.next('');
  }

  consultar(): void {
    const start = normalizePmsDateInputDDMMYYYY(this.filtros.fechaInicial);
    const end = normalizePmsDateInputDDMMYYYY(this.filtros.fechaFinal);
    const days = differenceInPmsCalendarDays(start, end);
    if (!this.filtros.codAlmacen || !this.almacenes.some((item) => item.CAC05_CodAlmacen === this.filtros.codAlmacen)) this.error = 'Seleccione un almacén válido.';
    else if (!this.filtros.codProducto) this.error = 'Seleccione un producto de la búsqueda.';
    else if (!start || !end || days === null) this.error = 'Ingrese fechas válidas en formato dd/MM/yyyy.';
    else if (days < 0) this.error = 'La fecha inicial no puede ser posterior a la fecha final.';
    else if (days >= 366) this.error = 'El período no puede superar 366 días inclusivos.';
    else this.error = '';
    if (this.error) return;
    const filtro: KardexFiltro = {
      codAlmacen: this.filtros.codAlmacen,
      codProducto: this.filtros.codProducto,
      fechaInicial: toPmsDateInputValue(start),
      fechaFinal: toPmsDateInputValue(end)
    };
    this.request?.unsubscribe();
    const token = ++this.requestToken;
    this.state = 'loading';
    this.resultado = null;
    this.filtrosAplicados = null;
    this.request = this.service.consultar(filtro).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => {
        if (token !== this.requestToken) return;
        this.resultado = data;
        this.filtrosAplicados = filtro;
        this.state = 'ready';
        this.perspective = 'movimientos';
        this.resetLocalFilters();
        this.resetDailyFilters();
        this.evolutionMetrics = this.calculateEvolutionMetrics(data.evolucionDiaria);
        this.buildCharts(data);
      },
      error: (caught: unknown) => {
        if (token !== this.requestToken) return;
        this.state = 'error';
        this.error = this.errorMessage(caught);
        this.toast.error(this.error);
      }
    });
  }

  limpiar(): void {
    ++this.requestToken;
    this.request?.unsubscribe();
    this.filtros = this.initialFilters();
    this.limpiarProducto();
    this.resultado = null;
    this.filtrosAplicados = null;
    this.state = 'initial';
    this.error = '';
    this.perspective = 'movimientos';
    this.resetLocalFilters();
    this.resetDailyFilters();
    this.evolutionMetrics = this.calculateEvolutionMetrics([]);
  }

  private resetLocalFilters(): void { this.localSearch = ''; this.localType = ''; this.page = 1; this.pageSize = 20; }
  private resetDailyFilters(): void { this.dailyFilter = 'todos'; this.dailyPage = 1; this.dailyPageSize = 20; }

  get filteredDaily(): KardexEvolucionDiaria[] {
    const days = this.resultado?.evolucionDiaria ?? [];
    switch (this.dailyFilter) {
      case 'movimientos': return days.filter((day) => day.tieneMovimientos);
      case 'sin-existencias': return days.filter((day) => day.sinExistencias);
      case 'negativos': return days.filter((day) => day.stockNegativo);
      default: return days;
    }
  }
  get visibleDaily(): KardexEvolucionDiaria[] { return this.filteredDaily.slice((this.dailyPage - 1) * this.dailyPageSize, this.dailyPage * this.dailyPageSize); }
  get dailyPageCount(): number { return Math.max(1, Math.ceil(this.filteredDaily.length / this.dailyPageSize)); }
  changeDailyFilter(): void { this.dailyPage = 1; }
  dailyPageSizeChanged(): void { this.dailyPage = 1; }

  get filteredMovements(): KardexMovimiento[] {
    const query = this.localSearch.trim().toLocaleLowerCase();
    return (this.resultado?.movimientos ?? []).filter((item) => {
      if (this.localType && item.tipoMovimiento !== this.localType) return false;
      return !query || [item.documentoInterno, item.documentoReferencia, item.descripcion, item.almacenOrigen, item.almacenDestino]
        .some((value) => (value ?? '').toLocaleLowerCase().includes(query));
    });
  }

  get visibleMovements(): KardexMovimiento[] { return this.filteredMovements.slice((this.page - 1) * this.pageSize, this.page * this.pageSize); }
  get pageCount(): number { return Math.max(1, Math.ceil(this.filteredMovements.length / this.pageSize)); }
  get movementTypes(): string[] { return [...new Set((this.resultado?.movimientos ?? []).map((item) => item.tipoMovimiento))]; }
  get localFiltersActive(): boolean { return !!(this.localSearch.trim() || this.localType); }
  setPerspective(value: Perspective): void { this.perspective = value; }
  changeLocalFilter(): void { this.page = 1; }
  pageSizeChanged(): void { this.page = 1; }
  fmt(value: number | null | undefined): string { return new Intl.NumberFormat('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(value ?? 0); }
  date(value: string | null | undefined): string { return value ? normalizePmsDateDDMMYYYY(value) || '—' : '—'; }
  displayReference(value: string | null): string { return value?.trim() && !/^0+$/.test(value.trim()) ? value : '—'; }
  typeLabel(code: string): string { return ({ CMP: 'Compras', NCD: 'Devoluciones a proveedores', AJU: 'Ajustes', SAL: 'Movimientos de almacén', VTA: 'Ventas', NCC: 'Devoluciones de clientes', PRC: 'Producción' } as Record<string, string>)[code] ?? code; }
  movementColor(code: string): string { return MOVEMENT_COLORS[code] ?? FALLBACK_MOVEMENT_COLOR; }
  percentage(item: KardexTipoMovimiento): string {
    const total = this.resultado?.resumen.cantidadMovimientos ?? 0;
    return total ? `${this.fmt(item.cantidadMovimientos / total * 100)} %` : '0 %';
  }
  get totalTypeEntries(): number { return (this.resultado?.resumenPorTipo ?? []).reduce((sum, item) => sum + item.totalEntradas, 0); }
  get totalTypeExits(): number { return (this.resultado?.resumenPorTipo ?? []).reduce((sum, item) => sum + item.totalSalidas, 0); }
  get totalTypeNet(): number { return (this.resultado?.resumenPorTipo ?? []).reduce((sum, item) => sum + item.movimientoNeto, 0); }

  private calculateEvolutionMetrics(days: KardexEvolucionDiaria[]): EvolutionMetrics {
    return {
      maximum: days.length ? Math.max(...days.map((day) => day.saldoFinalDia)) : null,
      minimum: days.length ? Math.min(...days.map((day) => day.saldoFinalDia)) : null,
      totalDays: days.length,
      movementDays: days.filter((day) => day.tieneMovimientos).length,
      noStockDays: days.filter((day) => day.sinExistencias).length,
      negativeDays: days.filter((day) => day.stockNegativo).length
    };
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (this.resultado && this.state === 'ready') this.buildCharts(this.resultado);
  }

  private shortDate(value: string): string {
    const [day, month] = this.date(value).split('/').map(Number);
    return month >= 1 && month <= 12 ? `${day} ${SHORT_MONTHS[month - 1]}` : this.date(value);
  }

  private evolutionTickCount(days: number): number {
    const viewport = typeof window === 'undefined' ? 1200 : window.innerWidth;
    const available = Math.max(280, viewport - (viewport > 1200 ? 110 : 70));
    return Math.min(days, Math.max(3, Math.floor(available / 95)));
  }

  private axisQuantity(value: string): string {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric.toLocaleString('es-CR', { maximumSignificantDigits: 12 }) : value;
  }

  private buildCharts(data: KardexAnalisis): void {
    const types = data.resumenPorTipo;
    const unit = data.resumen.unidadMedida || '';
    this.donutOptions = {
      chart: { type: 'donut', height: 222, fontFamily: 'inherit' },
      series: types.map((item) => item.cantidadMovimientos),
      labels: types.map((item) => item.descripcionMovimiento || this.typeLabel(item.tipoMovimiento)),
      colors: types.map((item) => this.movementColor(item.tipoMovimiento)),
      legend: { show: false },
      dataLabels: { enabled: false },
      plotOptions: { pie: { donut: { size: '72%', labels: { show: true, total: { show: true, label: 'Movimientos', formatter: () => String(data.resumen.cantidadMovimientos) } } } } },
      tooltip: { y: { formatter: (value) => `${value} movimientos` } },
      noData: { text: 'Sin movimientos' }
    };
    const daily = data.evolucionDiaria;
    this.evolutionOptions = {
      chart: { type: 'line', height: 340, fontFamily: 'inherit', toolbar: { show: false }, zoom: { enabled: false } },
      series: [
        { name: 'Saldo final', type: 'line', data: daily.map((item) => item.saldoFinalDia) },
        { name: 'Entradas', type: 'column', data: daily.map((item) => item.totalEntradas) },
        { name: 'Salidas', type: 'column', data: daily.map((item) => -item.totalSalidas) }
      ],
      labels: daily.map((item) => this.shortDate(item.fecha)),
      colors: ['#3469a8', '#37a787', '#d86d75'],
      stroke: { width: [4, 0, 0], curve: 'stepline' },
      markers: { size: [daily.length > 60 ? 0 : 2, 0, 0], discrete: daily.flatMap((item, index) => item.stockNegativo ? [{ seriesIndex: 0, dataPointIndex: index, fillColor: '#d86d75', strokeColor: '#d86d75', size: daily.length > 60 ? 3 : 5 }] : []) },
      xaxis: { type: 'category', tickAmount: this.evolutionTickCount(daily.length), labels: { rotate: 0, hideOverlappingLabels: true, trim: false, style: { fontSize: '10px' } } },
      yaxis: { title: { text: unit } },
      annotations: { yaxis: [{ y: 0, borderColor: '#8796a9', strokeDashArray: 4 }] },
      tooltip: { shared: true, intersect: false, custom: ({ dataPointIndex }) => this.dailyTooltip(daily[dataPointIndex], unit) },
      noData: { text: 'Sin datos diarios' }
    };
    this.compositionOptions = {
      chart: { type: 'bar', height: Math.max(250, types.length * 52 + 90), fontFamily: 'inherit', toolbar: { show: false } },
      series: [
        { name: 'Entradas', data: types.map((item) => item.totalEntradas) },
        { name: 'Salidas', data: types.map((item) => item.totalSalidas) }
      ],
      xaxis: { categories: types.map((item) => this.typeLabel(item.tipoMovimiento)), title: { text: unit }, labels: { formatter: (value) => this.axisQuantity(value) } },
      plotOptions: { bar: { horizontal: true, borderRadius: 2, dataLabels: { position: 'center', hideOverflowingLabels: false } } },
      colors: ['#37a787', '#d86d75'],
      dataLabels: { enabled: true, formatter: (value) => Number(value) === 0 ? '' : this.fmt(Number(value)), style: { fontSize: '11px' }, background: { enabled: true, opacity: 0.72 } },
      tooltip: { x: { formatter: (_value, options) => types[options.dataPointIndex]?.descripcionMovimiento || this.typeLabel(types[options.dataPointIndex]?.tipoMovimiento ?? '') }, y: { formatter: (value) => `${this.fmt(value)} ${unit}` } },
      noData: { text: 'Sin tipos de movimiento' }
    };
  }

  private dailyTooltip(day: KardexEvolucionDiaria | undefined, unit: string): string {
    if (!day) return '';
    const rows: [string, number][] = [['Saldo inicial', day.saldoInicialDia], ['Entradas', day.totalEntradas], ['Salidas', day.totalSalidas], ['Saldo final', day.saldoFinalDia]];
    const safeUnit = unit.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
    return `<div class="kardex-chart-tooltip"><strong>${this.date(day.fecha)}</strong>${rows.map(([label, value]) => `<div>${label}: <b>${this.fmt(value)} ${safeUnit}</b></div>`).join('')}<div>Movimientos: <b>${day.cantidadMovimientos}</b></div></div>`;
  }

  private errorMessage(caught: unknown): string {
    const response = caught instanceof HttpErrorResponse ? caught.error : null;
    const message = typeof response === 'object' && response !== null && 'mensaje' in response && typeof response.mensaje === 'string'
      ? response.mensaje : caught instanceof Error ? caught.message : '';
    if (/reinicio|inventario inicial.*per[ií]odo|inventory reset/i.test(message)) return 'Hay un reinicio de inventario dentro del período. Ajuste el rango de fechas e intente de nuevo.';
    if (/exception|stack trace|sql(?:server)?|system\.|at\s+[\w.]+\(/i.test(message)) return 'No se pudo consultar el Kardex. Revise los filtros e intente de nuevo.';
    return message && !(caught instanceof HttpErrorResponse && !response?.mensaje) ? message : 'No se pudo consultar el Kardex. Revise los filtros e intente de nuevo.';
  }
}
