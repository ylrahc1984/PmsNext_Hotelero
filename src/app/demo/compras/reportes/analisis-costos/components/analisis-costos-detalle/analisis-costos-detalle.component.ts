import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, EventEmitter, HostListener, Input, OnChanges, OnDestroy, Output, SimpleChanges, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ApexOptions, NgApexchartsModule } from 'ng-apexcharts';
import { NgbPopover, NgbPopoverModule } from '@ng-bootstrap/ng-bootstrap';
import { MonedaUI } from 'src/app/demo/administracion/monedas/moneda.service';
import { Almacen } from '../../../../almacen/interfaces/Almacen.interface';
import { AnalisisCostos, AnalisisCostosFiltro, AnalisisCostosHistorial, AnalisisCostosHistorialFiltro, DocumentoCostoHistorial } from '../../models/analisis-costos.model';
import { AnalisisCostosService } from '../../services/analisis-costos.service';
import { COST_DETAIL_HELP } from '../../analisis-costos-ayuda';

type DetailTab = 'resumen' | 'evolucion' | 'historial';
type HistoryScope = 'periodo' | 'completo';
type HistoryState = 'idle' | 'loading' | 'ready' | 'error';

@Component({
  selector: 'app-analisis-costos-detalle',
  imports: [CommonModule, FormsModule, NgApexchartsModule, NgbPopoverModule],
  templateUrl: './analisis-costos-detalle.component.html',
  styleUrl: './analisis-costos-detalle.component.scss'
})
export class AnalisisCostosDetalleComponent implements OnChanges, OnDestroy {
  @ViewChild('detailHelpPopover') private detailHelpPopover?: NgbPopover;
  private readonly service = inject(AnalisisCostosService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  private requestId = 0;
  private cache = new Map<string, AnalisisCostosHistorial[]>();
  private identityCache = '';

  @Input({ required: true }) producto!: AnalisisCostos;
  @Input() monedas: MonedaUI[] = [];
  @Input() filtros: AnalisisCostosFiltro | null = null;
  @Input() almacenes: Almacen[] = [];
  @Output() cerrar = new EventEmitter<void>();

  tab: DetailTab = 'resumen';
  scope: HistoryScope = 'periodo';
  historyState: HistoryState = 'idle';
  historyError = '';
  historialOriginal: AnalisisCostosHistorial[] = [];
  documentos: DocumentoCostoHistorial[] = [];
  expandedDocument: string | null = null;
  historySearch = '';
  historyPage = 1;
  readonly historyPageSize = 10;
  chartOptions: Partial<ApexOptions> = this.buildChartOptions([]);
  readonly detailHelp = COST_DETAIL_HELP;

  ngOnChanges(changes: SimpleChanges = {}): void {
    const identity = JSON.stringify([this.producto?.codProducto ?? '', this.producto?.moneda ?? '', this.producto?.unidadMedida ?? '']);
    if (identity !== this.identityCache) {
      this.identityCache = identity;
      this.requestId++;
      this.request?.unsubscribe();
      this.tab = 'resumen';
      this.scope = 'periodo';
      this.historyState = 'idle';
      this.historyError = '';
      this.historialOriginal = [];
      this.documentos = [];
      this.expandedDocument = null;
      this.historySearch = '';
      this.historyPage = 1;
      this.chartOptions = this.buildChartOptions([]);
    } else if (changes['filtros']) {
      this.invalidateHistoryForAppliedFilters();
    }
  }

  ngOnDestroy(): void {
    this.requestId++;
    this.request?.unsubscribe();
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: KeyboardEvent): void {
    if (this.detailHelpPopover?.isOpen()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.detailHelpPopover.close();
      return;
    }
    this.cerrar.emit();
  }

  seleccionarTab(tab: DetailTab): void {
    if (tab === this.tab) return;
    if (this.detailHelpPopover?.isOpen()) this.detailHelpPopover.close();
    this.tab = tab;
    if (tab === 'evolucion' || tab === 'historial') this.ensureHistory();
  }

  cambiarScope(scope: HistoryScope): void {
    if (scope === this.scope) return;
    this.scope = scope;
    this.expandedDocument = null;
    this.historySearch = '';
    this.historyPage = 1;
    this.ensureHistory();
  }

  reintentar(): void { this.ensureHistory(true); }

  private ensureHistory(force = false): void {
    const code = this.producto?.codProducto;
    if (!code) {
      this.historyState = 'error';
      this.historyError = 'Este producto no tiene un código disponible para consultar el historial.';
      return;
    }
    const filtros = this.historyFilters();
    const key = JSON.stringify([code, this.producto.moneda ?? '', this.producto.unidadMedida ?? '', this.scope, filtros]);
    if (!force) {
      const cached = this.cache.get(key);
      if (cached) {
        this.applyHistory(cached);
        return;
      }
    }
    this.request?.unsubscribe();
    const currentRequest = ++this.requestId;
    this.historyState = 'loading';
    this.historyError = '';
    this.historialOriginal = [];
    this.documentos = [];
    this.expandedDocument = null;
    this.chartOptions = this.buildChartOptions([]);
    this.request = this.service.consultarHistorialProducto(code, filtros).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        if (currentRequest !== this.requestId) return;
        this.cache.set(key, items);
        this.applyHistory(items);
      },
      error: (error: unknown) => {
        if (currentRequest !== this.requestId) return;
        this.historyState = 'error';
        this.historyError = this.historyErrorMessage(error);
      }
    });
  }

  private invalidateHistoryForAppliedFilters(): void {
    this.requestId++;
    this.request?.unsubscribe();
    this.cache.clear();
    this.historyState = 'idle';
    this.historyError = '';
    this.historialOriginal = [];
    this.documentos = [];
    this.expandedDocument = null;
    this.historySearch = '';
    this.historyPage = 1;
    this.chartOptions = this.buildChartOptions([]);
  }

  private historyFilters(): AnalisisCostosHistorialFiltro {
    const filtro: AnalisisCostosHistorialFiltro = {
      fechaFin: this.filtros?.fechaFin,
      almacen: this.filtros?.almacen,
      codProveedor: this.filtros?.codProveedor,
      moneda: this.producto.moneda ?? undefined,
      unidadMedida: this.producto.unidadMedida ?? undefined
    };
    if (this.scope === 'periodo') filtro.fechaInicio = this.filtros?.fechaInicio;
    return this.compactHistoryFilters(filtro);
  }

  private compactHistoryFilters(filtro: AnalisisCostosHistorialFiltro): AnalisisCostosHistorialFiltro {
    const result: AnalisisCostosHistorialFiltro = {};
    for (const key of ['fechaInicio', 'fechaFin', 'almacen', 'codProveedor', 'moneda', 'unidadMedida'] as const) {
      const value = filtro[key];
      if (value !== undefined && value !== '') result[key] = value;
    }
    return result;
  }

  private applyHistory(items: AnalisisCostosHistorial[]): void {
    this.historialOriginal = items;
    this.documentos = this.groupDocuments(items);
    this.historyPage = 1;
    this.historyState = 'ready';
    this.chartOptions = this.buildChartOptions(this.documentos);
  }

  private groupDocuments(items: AnalisisCostosHistorial[]): DocumentoCostoHistorial[] {
    const map = new Map<string, AnalisisCostosHistorial[]>();
    for (const line of items) {
      const key = JSON.stringify([
        line.codProducto ?? '',
        line.moneda ?? this.producto.moneda ?? '',
        line.unidadMedida ?? this.producto.unidadMedida ?? '',
        line.tipoDocumento ?? '',
        line.numeroDocumento ?? ''
      ]);
      const lines = map.get(key);
      if (lines) lines.push(line);
      else map.set(key, [line]);
    }
    const threshold = this.filtros?.porcentajeAlerta && this.filtros.porcentajeAlerta > 0
      ? this.filtros.porcentajeAlerta
      : 100;
    return [...map.entries()].map(([key, lines]) => {
      const comparable = lines.filter((line) =>
        line.esComparable &&
        line.cantidad !== null && line.cantidad > 0 &&
        line.montoNeto !== null && Number.isFinite(line.montoNeto)
      );
      const quantity = comparable.reduce((sum, line) => sum + (line.cantidad ?? 0), 0);
      const net = comparable.reduce((sum, line) => sum + (line.montoNeto ?? 0), 0);
      const unitPrices = comparable
        .map((line) => line.precioUnitarioNeto)
        .filter((value): value is number => value !== null && Number.isFinite(value) && value > 0);
      const extraordinary = unitPrices.length > 1 && this.exceedsThreshold(unitPrices, threshold);
      const first = lines[0];
      return {
        key,
        codProducto: first.codProducto,
        moneda: first.moneda ?? this.producto.moneda,
        unidadMedida: first.unidadMedida ?? this.producto.unidadMedida,
        tipoDocumento: first.tipoDocumento,
        numeroDocumento: first.numeroDocumento,
        numeroFactura: first.numeroFactura,
        fechaCompra: first.fechaCompra,
        fechaFactura: first.fechaFactura,
        estadoDocumento: first.estadoDocumento,
        codProveedor: first.codProveedor,
        nomProveedor: first.nomProveedor,
        lineas: [...lines].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0)),
        cantidadLineas: lines.length,
        cantidadLineasComparables: comparable.length,
        cantidadLineasNoComparables: lines.length - comparable.length,
        cantidadComparable: quantity > 0 ? quantity : null,
        montoNetoComparable: comparable.length ? net : null,
        precioNetoPonderado: quantity > 0 ? net / quantity : null,
        tieneLineasMixtas: comparable.length > 0 && comparable.length < lines.length,
        advertenciaExtraordinaria: extraordinary
      };
    }).sort((a, b) => this.compareDocuments(a, b));
  }

  private exceedsThreshold(values: number[], threshold: number): boolean {
    const min = Math.min(...values);
    const max = Math.max(...values);
    return min > 0 && max >= min * (1 + threshold / 100);
  }

  private compareDocuments(a: DocumentoCostoHistorial, b: DocumentoCostoHistorial): number {
    const dateComparison = this.documentTimestamp(b.fechaCompra, b.fechaFactura) - this.documentTimestamp(a.fechaCompra, a.fechaFactura);
    if (dateComparison !== 0) return dateComparison;
    const type = (a.tipoDocumento ?? '').localeCompare(b.tipoDocumento ?? '', 'es', { numeric: true });
    if (type !== 0) return type;
    return (b.numeroDocumento ?? '').localeCompare(a.numeroDocumento ?? '', 'es', { numeric: true });
  }

  private documentTimestamp(date: string | null, invoiceDate: string | null): number {
    const match = String(date ?? invoiceDate ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return 0;
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  get filteredDocuments(): DocumentoCostoHistorial[] {
    const query = this.historySearch.trim().toLocaleLowerCase('es');
    const list = query
      ? this.documentos.filter((document) => [
          document.numeroDocumento,
          document.numeroFactura,
          document.codProveedor,
          document.nomProveedor
        ].some((value) => (value ?? '').toLocaleLowerCase('es').includes(query)))
      : this.documentos;
    return list;
  }

  get historyTotalPages(): number { return Math.max(1, Math.ceil(this.filteredDocuments.length / this.historyPageSize)); }
  get pagedDocuments(): DocumentoCostoHistorial[] {
    return this.filteredDocuments.slice((this.historyPage - 1) * this.historyPageSize, this.historyPage * this.historyPageSize);
  }
  get comparableDocuments(): DocumentoCostoHistorial[] {
    return this.documentos.filter((document) => document.precioNetoPonderado !== null);
  }

  get evolutionMinimum(): number | null {
    if (this.scope === 'periodo') return this.producto.precioMinimo;
    const prices = this.comparableDocuments.map((document) => document.precioNetoPonderado).filter((value): value is number => value !== null);
    return prices.length ? Math.min(...prices) : null;
  }

  get evolutionMaximum(): number | null {
    if (this.scope === 'periodo') return this.producto.precioMaximo;
    const prices = this.comparableDocuments.map((document) => document.precioNetoPonderado).filter((value): value is number => value !== null);
    return prices.length ? Math.max(...prices) : null;
  }

  get evolutionAverage(): number | null {
    if (this.scope === 'periodo') return this.producto.precioPromedioPonderado;
    const quantity = this.comparableDocuments.reduce((sum, document) => sum + (document.cantidadComparable ?? 0), 0);
    const net = this.comparableDocuments.reduce((sum, document) =>
      sum + ((document.cantidadComparable ?? 0) * (document.precioNetoPonderado ?? 0)), 0);
    return quantity > 0 ? net / quantity : null;
  }

  changeHistoryPage(delta: number): void {
    this.historyPage = Math.min(this.historyTotalPages, Math.max(1, this.historyPage + delta));
  }

  historySearchChange(value: string): void {
    this.historySearch = value;
    this.historyPage = 1;
  }

  toggleDocument(key: string): void {
    this.expandedDocument = this.expandedDocument === key ? null : key;
  }

  selectDocument(document: DocumentoCostoHistorial): void {
    this.tab = 'historial';
    this.expandedDocument = document.key;
  }

  chartPointSelected(event: unknown): void {
    const context = event as { dataPointIndex?: number; seriesIndex?: number };
    const documents = this.comparableDocumentsForChart;
    const index = context?.dataPointIndex;
    if (index === undefined) return;
    const document = documents[index];
    if (document) this.selectDocument(document);
  }

  get comparableDocumentsForChart(): DocumentoCostoHistorial[] {
    return this.documentos
      .filter((document) => document.precioNetoPonderado !== null)
      .sort((a, b) => this.documentTimestamp(a.fechaCompra, a.fechaFactura) - this.documentTimestamp(b.fechaCompra, b.fechaFactura));
  }

  private buildChartOptions(documents: DocumentoCostoHistorial[]): Partial<ApexOptions> {
    const points = documents
      .filter((document) => document.precioNetoPonderado !== null)
      .sort((a, b) => this.documentTimestamp(a.fechaCompra, a.fechaFactura) - this.documentTimestamp(b.fechaCompra, b.fechaFactura));
    const normal = points.map((document) => document.advertenciaExtraordinaria ? null : document.precioNetoPonderado);
    const warning = points.map((document) => document.advertenciaExtraordinaria ? document.precioNetoPonderado : null);
    return {
      series: [
        { name: 'Precio neto ponderado', data: normal as number[] },
        { name: 'Advertencia local', data: warning as number[] }
      ],
      chart: {
        type: 'line',
        height: 250,
        toolbar: { show: false },
        fontFamily: 'inherit',
        animations: { enabled: true },
        events: {
          markerClick: (_event: unknown, _chart: unknown, context: unknown) => this.chartPointSelected(context),
          dataPointSelection: (_event: unknown, _chart: unknown, context: unknown) => this.chartPointSelected(context)
        }
      },
      colors: ['#1766a7', '#c6923b'],
      stroke: { curve: 'straight', width: 2 },
      markers: { size: 4, strokeWidth: 1, hover: { sizeOffset: 2 } },
      dataLabels: { enabled: false },
      legend: { show: false },
      grid: { borderColor: '#e5e9ef', strokeDashArray: 4 },
      xaxis: {
        categories: points.map((document) => this.fechaValor(document.fechaCompra)),
        labels: { rotate: -45, hideOverlappingLabels: true, trim: true, style: { fontSize: '10px' } }
      },
      yaxis: { labels: { formatter: (value) => this.compactPrice(Number(value)) }, decimalsInFloat: 2 },
      tooltip: {
        shared: false,
        intersect: true,
        custom: (context: { seriesIndex: number; dataPointIndex: number }) => {
          const document = points[context.dataPointIndex];
          if (!document) return '';
          const warnings = [
            document.tieneLineasMixtas ? 'Líneas comparables y no comparables' : '',
            document.advertenciaExtraordinaria ? 'Diferencia extraordinaria local' : ''
          ].filter(Boolean);
          return `<div class="cost-tooltip"><strong>${this.fechaValor(document.fechaCompra)}</strong>` +
            `<span>Factura: ${document.fechaFactura ? this.fechaValor(document.fechaFactura) : '—'}</span>` +
            `<span>Proveedor: ${document.nomProveedor || '—'}</span>` +
            `<span>Documento: ${document.tipoDocumento || ''} ${document.numeroDocumento || ''}</span>` +
            `<span>Precio: ${this.precio(document.precioNetoPonderado)}</span>` +
            `<span>Cantidad comparable: ${this.cantidad(document.cantidadComparable)} ${document.unidadMedida || ''}</span>` +
            (warnings.length ? `<b>${warnings.join(' · ')}</b>` : '') +
            `</div>`;
        }
      }
    };
  }

  compactPrice(value: number): string {
    if (!Number.isFinite(value)) return '—';
    return new Intl.NumberFormat('es-CR', { notation: 'compact', maximumFractionDigits: 2 }).format(value);
  }

  precio(value: number | null): string {
    if (value === null) return '—';
    if (value > 0 && value < 0.005) return `< 0.01 ${this.monedaLabel()}`.trim();
    const formatted = new Intl.NumberFormat('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
    const symbol = this.monedaSymbol();
    return `${symbol ? symbol + ' ' : ''}${formatted}${symbol ? '' : this.producto.moneda ? ' ' + this.producto.moneda : ''}`;
  }

  monedaLabel(): string {
    if (!this.producto?.moneda) return '';
    return this.monedas.find((item) => item.codMoneda === this.producto.moneda)?.simbolo || this.producto.moneda;
  }

  monedaSymbol(): string {
    if (!this.producto?.moneda) return '';
    return this.monedas.find((item) => item.codMoneda === this.producto.moneda)?.simbolo || '';
  }

  tendenciaLabel(): string {
    switch (this.producto.tendenciaPrecio) {
      case 'AUMENTO': return 'Aumento';
      case 'DISMINUCION': return 'Disminución';
      case 'ESTABLE': return 'Estable';
      case 'SIN_COMPARACION': return 'Sin comparación';
      default: return 'Sin datos';
    }
  }

  tendenciaIcon(): string {
    if (this.producto.tendenciaPrecio === 'AUMENTO') return 'icon-arrow-up';
    if (this.producto.tendenciaPrecio === 'DISMINUCION') return 'icon-arrow-down';
    return 'icon-minus';
  }

  proveedorDiferente(): boolean {
    return !!this.producto.codUltimoProveedor && !!this.producto.codProveedorAnterior &&
      this.producto.codUltimoProveedor !== this.producto.codProveedorAnterior;
  }

  almacenLabel(): string {
    const code = this.filtros?.almacen;
    if (!code) return '';
    return this.almacenes.find((item) => item.CAC05_CodAlmacen === code)?.CAC05_NomAlmacen || code;
  }

  fechaValor(value: string | null): string {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
  }

  cantidad(value: number | null): string {
    return value === null ? '—' :
      new Intl.NumberFormat('es-CR', { minimumFractionDigits: 0, maximumFractionDigits: 4 }).format(value);
  }

  private historyErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401 || error.status === 403) return 'No tienes acceso al historial de este producto.';
      if (error.status === 0) return 'No fue posible conectar con el servidor.';
      const message = typeof error.error?.mensaje === 'string' ? error.error.mensaje : '';
      return message || 'No fue posible consultar el historial. Intenta de nuevo.';
    }
    return error instanceof Error ? error.message : 'No fue posible consultar el historial. Intenta de nuevo.';
  }
}
