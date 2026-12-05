import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { addPmsCalendarDays, normalizePmsDateDDMMYYYY } from 'src/app/core/utils/pms-date.util';
import { PmsDateInputComponent } from 'src/app/theme/shared/components/pms-date-input/pms-date-input.component';
import { WalkInAgenciaOption } from 'src/app/modules/front-desk/walk-in/models/walk-in.model';
import { WalkInService } from 'src/app/modules/front-desk/walk-in/services/walk-in.service';
import { ControlPrepagosFiltro, EstadoPagoReserva, HistorialPrepagoReserva, IndicadoresPrepagos, ResumenPrepagosAgencia } from './control-prepagos.models';
import { ControlPrepagosService } from './control-prepagos.service';

type Tab = 'reservas' | 'agencias';
type WorkFilter = Pick<ControlPrepagosFiltro, 'estadoPago' | 'descripcion' | 'codReserva' | 'soloConPrepago' | 'soloConAlerta' | 'saldoMinimo' | 'diasVencimiento' | 'incluirVencidos' | 'rangoVencimiento'>;
const paymentStates = [
  ['TODAS', 'Todos'], ['PENDIENTE', 'Pendientes'], ['PARCIAL', 'Pagos parciales'],
  ['SINPAGO', 'Sin pagos'], ['PAGADA', 'Pagadas'], ['EXCEDENTE', 'Pagos excedentes'],
  ['SINIMPORTE', 'Sin importe'], ['REVISAR_MONEDA', 'Revisar moneda'], ['REVISAR_IMPORTE', 'Revisar importe']
] as const;

@Component({
  selector: 'app-control-prepagos-page', standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, PmsDateInputComponent],
  templateUrl: './control-prepagos-page.component.html',
  styleUrls: ['./control-prepagos-page.component.scss']
})
export class ControlPrepagosPageComponent implements OnInit {
  private readonly api = inject(ControlPrepagosService);
  private readonly operationalDate = inject(OperationalDateService);
  private readonly catalog = inject(WalkInService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly indicatorRequest = new Subject<ControlPrepagosFiltro>();
  private readonly tableRequest = new Subject<{ tab: Tab; filters: ControlPrepagosFiltro }>();
  private readonly historyRequest = new Subject<string | null>();
  private readonly agencySearch = new Subject<string>();
  private readonly tableKeys: Record<Tab, string> = { reservas: '', agencias: '' };
  readonly paymentStates = paymentStates;
  readonly horizons = [15, 30, 45, 60] as const;
  readonly pageSizes = [25, 50, 100];
  filters: ControlPrepagosFiltro = this.defaults();
  applied: ControlPrepagosFiltro = { ...this.filters };
  work: WorkFilter = { estadoPago: 'PENDIENTE' };
  agencyLabel = '';
  agencyQuery = '';
  agencies = signal<WalkInAgenciaOption[]>([]);
  agencyPicker = false;
  agencyLoading = false;
  advanced = false;
  validation = '';
  readonly activeTab = signal<Tab>('reservas');
  readonly indicators = signal<IndicadoresPrepagos | null>(null);
  readonly reservations = signal<EstadoPagoReserva[]>([]);
  readonly agencyRows = signal<ResumenPrepagosAgencia[]>([]);
  readonly selected = signal<EstadoPagoReserva | null>(null);
  readonly history = signal<HistorialPrepagoReserva[]>([]);
  readonly loadingIndicators = signal(false);
  readonly loadingReservations = signal(false);
  readonly loadingAgencies = signal(false);
  readonly loadingHistory = signal(false);
  readonly indicatorError = signal('');
  readonly tableError = signal('');
  readonly historyError = signal('');
  readonly page = signal(1);
  readonly pageSize = signal(25);
  readonly exporting = signal(false);
  readonly quickFilter = signal('');
  readonly rows = computed(() => this.activeTab() === 'reservas' ? this.reservations() : this.agencyRows());
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.rows().length / this.pageSize())));
  readonly visibleReservations = computed(() => this.reservations().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly visibleAgencies = computed(() => this.agencyRows().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  advancedActive(): boolean { return !!(this.filters.codReserva || this.filters.estados !== 'ABI-CCR' || this.filters.fechaPrepagoInicial || this.filters.fechaPrepagoFinal || this.filters.mercado || this.filters.pais || this.filters.saldoMinimo || this.filters.soloConPrepago || this.filters.soloConAlerta); }

  ngOnInit(): void {
    this.indicatorRequest.pipe(switchMap(filters => this.api.obtenerIndicadores(filters).pipe(
      catchError(() => { this.indicatorError.set('No fue posible consultar el resumen.'); return of([]); })
    )), takeUntilDestroyed(this.destroyRef)).subscribe(rows => {
      this.indicators.set(rows.find(row => row.moneda === this.applied.moneda) ?? null);
      this.loadingIndicators.set(false);
    });
    this.tableRequest.pipe(switchMap(({ tab, filters }) => {
      const request: Observable<EstadoPagoReserva[] | ResumenPrepagosAgencia[]> = tab === 'reservas' ? this.api.obtenerDetalle(filters) : this.api.obtenerAgencias(filters);
      return request.pipe(catchError(() => { this.tableKeys[tab] = ''; this.tableError.set('No fue posible consultar los resultados. Puede reintentar.'); return of(null); }));
    }), takeUntilDestroyed(this.destroyRef)).subscribe(rows => {
      if (rows !== null) {
        if (this.activeTab() === 'reservas') this.reservations.set(rows as EstadoPagoReserva[]);
        else this.agencyRows.set(rows as ResumenPrepagosAgencia[]);
      }
      this.loadingReservations.set(false); this.loadingAgencies.set(false);
    });
    this.historyRequest.pipe(switchMap(code => code ? this.api.obtenerHistorial(code).pipe(
      catchError((error: HttpErrorResponse) => {
        this.historyError.set(error.status === 404 ? 'Reservación no encontrada.' : 'No fue posible consultar el historial.');
        return of([]);
      })
    ) : of([])), takeUntilDestroyed(this.destroyRef)).subscribe(rows => { this.history.set(rows); this.loadingHistory.set(false); });
    this.agencySearch.pipe(debounceTime(250), distinctUntilChanged(), switchMap(term => this.catalog.buscarAgenciasPorNombre(term, 1, 50).pipe(catchError(() => of(null)))), takeUntilDestroyed(this.destroyRef))
      .subscribe(result => { this.agencies.set(result?.datos ?? []); this.agencyLoading = false; });
    this.refresh();
  }

  private defaults(): ControlPrepagosFiltro {
    const start = normalizePmsDateDDMMYYYY(this.operationalDate.operationalDate()) || normalizePmsDateDDMMYYYY(new Date());
    const end = addPmsCalendarDays(start, 60);
    return { fechaInicial: start, fechaFinal: end ? normalizePmsDateDDMMYYYY(end) : start, fechaReferencia: start, moneda: 'USD', estados: 'ABI-CCR' };
  }
  private localIso(value: Date): string { return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`; }
  private apiDate(value?: string): string | undefined {
    if (!value) return undefined;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const normalized = normalizePmsDateDDMMYYYY(value);
    const match = normalized.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    return match ? `${match[3]}-${match[2]}-${match[1]}` : undefined;
  }
  private general(): ControlPrepagosFiltro {
    const { fechaInicial, fechaFinal, fechaReferencia, fechaPrepagoInicial, fechaPrepagoFinal, codAgencia, moneda, estados, mercado, pais } = this.applied;
    return { fechaInicial, fechaFinal, fechaReferencia, fechaPrepagoInicial, fechaPrepagoFinal, codAgencia, moneda, estados, mercado, pais };
  }
  private tableFilters(): ControlPrepagosFiltro { return { ...this.general(), ...this.work }; }
  refresh(): void {
    this.validation = '';
    const next: ControlPrepagosFiltro = { ...this.filters };
    for (const key of ['fechaInicial', 'fechaFinal', 'fechaReferencia', 'fechaPrepagoInicial', 'fechaPrepagoFinal'] as const) {
      if (next[key]) {
        const iso = this.apiDate(next[key]);
        if (!iso) { this.validation = 'Revise el formato de las fechas.'; return; }
        next[key] = iso;
      }
    }
    if (next.fechaInicial && next.fechaFinal && next.fechaInicial > next.fechaFinal) this.validation = 'La fecha inicial no puede superar la fecha final.';
    else if (next.fechaPrepagoInicial && next.fechaPrepagoFinal && next.fechaPrepagoInicial > next.fechaPrepagoFinal) this.validation = 'Revise el rango de fechas límite de prepago.';
    else if (next.codReserva && next.codReserva.length > 20) this.validation = 'El código de reservación admite hasta 20 caracteres.';
    else if ((next.codAgencia?.length ?? 0) > 15 || (next.estados?.length ?? 0) > 100 || (next.mercado?.length ?? 0) > 20 || (next.pais?.length ?? 0) > 100 || (this.work.descripcion?.length ?? 0) > 200) this.validation = 'Uno de los filtros de texto supera la longitud permitida.';
    else if (next.saldoMinimo !== undefined && next.saldoMinimo < 0) this.validation = 'El saldo mínimo no puede ser negativo.';
    else if (next.moneda !== 'USD' && next.moneda !== 'COL') this.validation = 'Seleccione una moneda válida.';
    if (this.validation) return;
    this.applied = next;
    this.work = { ...this.work, codReserva: next.codReserva || undefined, soloConPrepago: next.soloConPrepago || undefined,
      soloConAlerta: next.soloConAlerta || undefined, saldoMinimo: next.saldoMinimo,
      incluirVencidos: next.incluirVencidos };
    if (this.work.soloConAlerta) this.work.estadoPago = 'TODAS';
    this.reservations.set([]); this.agencyRows.set([]);
    this.tableKeys.reservas = ''; this.tableKeys.agencias = '';
    this.loadIndicators(); this.loadTable();
  }
  clear(): void { this.filters = this.defaults(); this.work = { estadoPago: 'PENDIENTE' }; this.agencyLabel = ''; this.quickFilter.set(''); this.activeTab.set('reservas'); this.page.set(1); this.refresh(); }
  private loadIndicators(): void {
    this.loadingIndicators.set(true); this.indicatorError.set(''); this.indicators.set(null);
    this.indicatorRequest.next({ ...this.general(), estadoPago: 'TODAS' });
  }
  loadTable(): void {
    this.page.set(1); this.tableError.set('');
    this.tableKeys[this.activeTab()] = JSON.stringify(this.tableFilters());
    if (this.activeTab() === 'reservas') { this.loadingReservations.set(true); this.reservations.set([]); }
    else { this.loadingAgencies.set(true); this.agencyRows.set([]); }
    this.tableRequest.next({ tab: this.activeTab(), filters: this.tableFilters() });
  }
  setTab(tab: Tab): void {
    if (tab === this.activeTab()) return;
    this.activeTab.set(tab); this.page.set(1); this.tableError.set('');
    if (this.tableKeys[tab] !== JSON.stringify(this.tableFilters())) this.loadTable();
  }
  setPaymentState(state: string): void { this.work = { ...this.work, estadoPago: state, diasVencimiento: undefined, rangoVencimiento: undefined, incluirVencidos: undefined }; this.quickFilter.set(''); this.loadTable(); }
  setHorizon(days: 15 | 30 | 45 | 60): void { this.work = { ...this.work, estadoPago: 'PENDIENTE', diasVencimiento: days, incluirVencidos: false, rangoVencimiento: undefined }; this.quickFilter.set(`${days} días`); this.activeTab.set('reservas'); this.loadTable(); }
  setOverdue(): void { this.work = { ...this.work, estadoPago: 'PENDIENTE', diasVencimiento: undefined, incluirVencidos: undefined, rangoVencimiento: 'VENCIDO' }; this.quickFilter.set('Vencidos'); this.activeTab.set('reservas'); this.loadTable(); }
  setPending(): void { this.work = { ...this.work, estadoPago: 'PENDIENTE', diasVencimiento: undefined, incluirVencidos: undefined, rangoVencimiento: undefined }; this.quickFilter.set(''); this.activeTab.set('reservas'); this.loadTable(); }
  clearQuick(): void { this.work = { ...this.work, diasVencimiento: undefined, incluirVencidos: undefined, rangoVencimiento: undefined }; this.quickFilter.set(''); this.loadTable(); }
  search(): void { if ((this.work.descripcion?.length ?? 0) > 200) { this.validation = 'La búsqueda admite hasta 200 caracteres.'; return; } this.validation = ''; this.work = { ...this.work, descripcion: this.work.descripcion?.trim() || undefined }; this.loadTable(); }
  toggleAlerts(checked: boolean): void { this.filters.soloConAlerta = checked; this.work = { ...this.work, soloConAlerta: checked, estadoPago: checked ? 'TODAS' : 'PENDIENTE' }; this.loadTable(); }
  openAgencyPicker(): void { this.agencyPicker = true; this.searchAgency(); }
  searchAgency(): void { this.agencyLoading = true; this.agencySearch.next(this.agencyQuery.trim()); }
  chooseAgency(agency: WalkInAgenciaOption): void { this.filters.codAgencia = agency.codigo; this.agencyLabel = `${agency.codigo} · ${agency.descripcion}`; this.agencyPicker = false; }
  chooseAgencyCode(): void { const code = this.agencyQuery.trim(); if (!code || code.length > 15) { this.toast.warning('Ingrese un código de agencia de hasta 15 caracteres.'); return; } this.filters.codAgencia = code; this.agencyLabel = code; this.agencyPicker = false; }
  clearAgency(): void { this.filters.codAgencia = undefined; this.agencyLabel = ''; }
  drillAgency(row: ResumenPrepagosAgencia): void {
    if (!row.codAgencia) { this.toast.warning('Esta agencia no tiene código para consultar sus reservaciones.'); return; }
    this.filters.codAgencia = row.codAgencia; this.agencyLabel = `${row.codAgencia} · ${row.nombreAgencia ?? ''}`;
    this.activeTab.set('reservas'); this.refresh();
  }
  openDetail(row: EstadoPagoReserva): void { this.selected.set(row); this.history.set([]); this.historyError.set(''); this.loadingHistory.set(true); this.historyRequest.next(row.codReserva); }
  closeDetail(): void { this.selected.set(null); this.historyRequest.next(null); }
  pageTo(page: number): void { if (page >= 1 && page <= this.pageCount()) this.page.set(page); }
  amount(value: number | null | undefined, currency?: string | null): string {
    if (value === null || value === undefined) return 'Por revisar';
    return new Intl.NumberFormat('es-CR', { style: 'currency', currency: currency === 'COL' ? 'CRC' : 'USD', minimumFractionDigits: 2 }).format(value);
  }
  date(value: string | null | undefined): string { return value ? normalizePmsDateDDMMYYYY(value) || '—' : '—'; }
  private exportFilterSummary(): string {
    const dateFields = new Set(['fechaInicial', 'fechaFinal', 'fechaReferencia', 'fechaPrepagoInicial', 'fechaPrepagoFinal']);
    return Object.entries(this.tableFilters())
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .map(([key, value]) => `${key}: ${dateFields.has(key) ? this.date(String(value)) : value}`)
      .join(' · ');
  }
  status(row: EstadoPagoReserva): string {
    const payment: Record<string, string> = { REVISAR_MONEDA: 'Requiere revisión', REVISAR_IMPORTE: 'Requiere revisión', EXCEDENTE: 'Pago excedente', SINIMPORTE: 'Sin importe', PAGADA: 'Pagada' };
    if (payment[row.estadoPago]) return payment[row.estadoPago];
    const due: Record<string, string> = { VENCIDO: 'Vencido', VENCE_HOY: 'Vence hoy', '01_15': 'Próximo a vencer', SIN_FECHA: 'Sin fecha de pago' };
    return due[row.rangoVencimientoPrepago] || ({ PARCIAL: 'Pago parcial', SINPAGO: 'Sin pagos' }[row.estadoPago] ?? row.estadoPago);
  }
  alertText(row: EstadoPagoReserva): string {
    const reasons = [row.diferenciaTotalReserva && 'El importe histórico difiere del actual', row.tieneOtraMoneda && 'Existen pagos en otra moneda', row.tieneImporteNulo && 'Existen importes indeterminados', row.agenciaNoIdentificada && 'Agencia no identificada'].filter(Boolean);
    return reasons.join('. ') || 'Esta reservación requiere revisión financiera.';
  }
  async exportExcel(): Promise<void> {
    const rows = this.activeTab() === 'reservas' ? this.reservations() : this.agencyRows();
    if (!rows.length || this.exporting()) return;
    this.exporting.set(true);
    try {
      const XLSX = await import('xlsx-js-style');
      const header = this.activeTab() === 'reservas'
        ? ['Reserva', 'Descripción', 'Folio', 'Código agencia', 'Agencia', 'Llegada', 'Salida', 'Límite prepago', 'Moneda', 'Total reservado', 'Total pagado', 'Saldo pendiente', 'Estado de pago', 'Vencimiento', 'Días atraso', 'Alerta conciliación']
        : ['Código agencia', 'Agencia', 'Moneda', 'Reservaciones', 'Pendientes', 'Total reservado', 'Total recibido', 'Total pendiente', 'Saldo vencido', 'Proyección 15 días', 'Proyección 30 días', 'Proyección 45 días', 'Proyección 60 días'];
      const data = this.activeTab() === 'reservas'
        ? this.reservations().map(r => [r.codReserva, r.descripcion, r.folio, r.codAgencia, r.nombreAgencia, this.date(r.fechaIngreso), this.date(r.fechaSalida), this.date(r.fechaPrepago), r.moneda, r.totalReserva, r.totalPagado, r.saldoPendiente, r.estadoPago, r.rangoVencimientoPrepago, r.diasAtrasoPrepago, r.alertaConciliacion ? 'Sí' : 'No'])
        : this.agencyRows().map(r => [r.codAgencia, r.nombreAgencia, r.moneda, r.totalReservaciones, r.reservacionesPendientes, r.totalReservado, r.totalRecibido, r.totalPendiente, r.saldoVencido, r.proyeccion15Dias, r.proyeccion30Dias, r.proyeccion45Dias, r.proyeccion60Dias]);
      const sheet = XLSX.utils.aoa_to_sheet([['Control de Prepagos'], [`Moneda: ${this.applied.moneda} · Filtros: ${this.exportFilterSummary()}`], [], header, ...data]);
      sheet['!cols'] = header.map(h => ({ wch: Math.max(16, h.length + 2) }));
      sheet['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 3, c: 0 }, e: { r: 3 + data.length, c: header.length - 1 } }) };
      for (const row of [0, 3]) for (let col = 0; col < header.length; col++) {
        const cell = sheet[XLSX.utils.encode_cell({ r: row, c: col })];
        if (cell) cell.s = { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '245273' } } };
      }
      const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, sheet, this.activeTab() === 'reservas' ? 'Reservaciones' : 'Agencias');
      XLSX.writeFile(book, `ControlPrepagos_${this.activeTab() === 'reservas' ? 'Reservaciones' : 'Agencias'}_${this.applied.moneda}_${this.localIso(new Date()).replace(/-/g, '')}.xlsx`);
    } catch { this.toast.error('No fue posible exportar el archivo.'); }
    finally { this.exporting.set(false); }
  }
}
