import { CommonModule } from '@angular/common';
import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { EMPTY, Observable, catchError, debounceTime, distinctUntilChanged, exhaustMap, finalize, firstValueFrom, forkJoin, fromEvent, map, of, switchMap } from 'rxjs';
import Swal from 'sweetalert2';

import { OperationalAction } from 'src/app/core/models/operational-context.model';
import { AuthService } from 'src/app/core/services/auth.service';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { OperationalPolicyService } from 'src/app/core/services/operational-policy.service';
import { addPmsCalendarDays, normalizePmsDateDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { WalkInAgenciaOption, WalkInAgenciaPage } from 'src/app/modules/front-desk/walk-in/models/walk-in.model';
import { WalkInService } from 'src/app/modules/front-desk/walk-in/services/walk-in.service';
import { ReservaConsulta, ReservaConsultaPage, ReservaFiltro, ReservaTipoFecha } from '../models/reserva-consulta.model';
import { ReservationTagDetailsComponent } from '../components/reservation-tags/reservation-tag-details.component';
import { ReservationTagListComponent } from '../components/reservation-tags/reservation-tag-list.component';
import { ReservationPrepaymentsComponent } from '../reservation-prepayments/reservation-prepayments.component';
import { ReservationPrepaymentSummary, buildReservationPrepaymentSummary } from '../reservation-prepayments/models/reservation-prepayment.model';
import { ReservaHabitacionService } from '../services/reserva-habitacion.service';
import { ReservaTagsService } from '../services/reserva-tags.service';
import { ConsultaReservasExportFilters, ConsultaReservasExportService } from './consulta-reservas-export.service';
import { RoomingListV2AdminDialogComponent } from '../rooming-list-v2/components/rooming-list-v2-admin-dialog/rooming-list-v2-admin-dialog.component';
import { RoomingListV2DialogContext } from '../rooming-list-v2/models/rooming-list-v2.model';

interface ConsultaReservasFilterForm {
  tipoFecha: FormControl<ReservaTipoFecha>;
  fechaInicio: FormControl<string>;
  fechaFinal: FormControl<string>;
  agencia: FormControl<string>;
  estado: FormControl<string>;
}

interface EstadoReservaOption {
  valor: string;
  etiqueta: string;
}

type EstadoCambioReserva = 'WLT' | 'CCR';

@Component({
  selector: 'app-consulta-reservas',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterModule,
    SharedModule,
    ReservationPrepaymentsComponent,
    ReservationTagListComponent,
    ReservationTagDetailsComponent,
    RoomingListV2AdminDialogComponent
  ],
  templateUrl: './consulta-reservas.component.html',
  styleUrls: ['./consulta-reservas.component.scss']
})
export class ConsultaReservasComponent implements OnInit {
  private readonly quickSearchMinLength = 4;
  private readonly selectedAgencyStorageKey = 'consulta-reservas.selected-agency';
  private readonly selectedDatesStorageKey = 'consulta-reservas.selected-dates';
  private readonly selectedEstadosStorageKey = 'consulta-reservas.selected-estados';
  private agencyModalRequestId = 0;

  readonly estados: EstadoReservaOption[] = [
    { valor: 'ABI', etiqueta: 'Abierta' },
    { valor: 'CCR', etiqueta: 'Confirmada' },
    { valor: 'CHK', etiqueta: 'Check In' },
    { valor: 'WLT', etiqueta: 'Lista de espera' },
    { valor: 'ANU', etiqueta: 'Cancelada' }
  ];
  readonly estadosSeleccionados = signal<string[]>([]);
  readonly estadoFiltroAbierto = signal(false);

  readonly pageSizeOptions                 = [10, 15, 20];
  readonly pageSize                        = signal(10);
  readonly currentPage                     = signal(1);
  readonly totalRecords                    = signal(0);
  readonly totalPages                      = signal(1);
  readonly loading                         = signal(false);
  readonly cancellingReserva               = signal('');
  readonly changingEstadoReserva           = signal('');
  readonly changingEstadoDestino           = signal<EstadoCambioReserva | ''>('');
  readonly printingReserva                 = signal('');
  readonly exportingExcel                  = signal(false);
  readonly exportingPdf                    = signal(false);
  readonly exporting                       = computed(() => this.exportingExcel() || this.exportingPdf());
  readonly prepaymentsOpen                 = signal(false);
  readonly selectedPrepaymentReserva       = signal<ReservationPrepaymentSummary | null>(null);
  readonly errorMessage                    = signal('');
  readonly filtro                          = signal<ReservaFiltro>({
    tipoFecha     : 'ingreso',
    fechaInicio   : '',
    fechaFinal    : '',
    agencia       : '',
    estado        : '',
    busqueda      : ''
  });

  readonly filterForm               : FormGroup<ConsultaReservasFilterForm>;
  readonly agenciaSearchControl     = this.fb.control('');
  readonly agencyModalSearchControl = this.fb.control('');
  readonly quickSearchControl       = this.fb.control('');
  readonly reservas                 = signal<ReservaConsulta[]>([]);
  readonly pagedReservas            = this.reservas.asReadonly();
  readonly totalesPagina = computed(() => {
    const totales = new Map<string, number>();
    for (const reserva of this.reservas()) {
      const moneda = reserva.moneda.trim().toUpperCase() || 'USD';
      if (!totales.has(moneda)) totales.set(moneda, 0);
      if (this.normalizeEstadoCode(reserva.estado) !== 'ANU' && Number.isFinite(reserva.total)) {
        totales.set(moneda, totales.get(moneda)! + reserva.total);
      }
    }
    return Array.from(totales, ([moneda, total]) => ({ moneda, total }));
  });
  readonly selectedTagDetails       = signal<ReservaConsulta | null>(null);
  readonly roomingDialogContext    = signal<RoomingListV2DialogContext | null>(null);
  readonly roomingDetailsLoading   = signal('');
  agencyModalAgencies               : WalkInAgenciaOption[] = [];
  showAgencyModal                   = false;
  agencyModalLoading                = false;
  agencyModalError                  = '';
  agencyModalPage                   = 1;
  agencyModalTotalPages             = 0;
  agencyModalTotalRecords           = 0;

  constructor(
    private readonly fb                       : NonNullableFormBuilder,
    private readonly router                   : Router,
    private readonly reservaService           : ReservaHabitacionService,
    private readonly reservaTagsService       : ReservaTagsService,
    private readonly catalogService           : WalkInService,
    private readonly auth                     : AuthService,
    private readonly operationalDateService   : OperationalDateService,
    private readonly operationalPolicy        : OperationalPolicyService,
    private readonly reservasExportService    : ConsultaReservasExportService,
    private readonly destroyRef               : DestroyRef
  ) {
    const { inicio, salida } = this.defaultDateRange(this.operationalDateService.operationalDate());
    this.filterForm = this.fb.group({
      tipoFecha     : this.fb.control<ReservaTipoFecha>('ingreso'),
      fechaInicio   : this.fb.control(inicio),
      fechaFinal    : this.fb.control(salida),
      agencia       : this.fb.control(''),
      estado        : this.fb.control('')
    });

    this.filtro.set({
      tipoFecha     : 'ingreso',
      fechaInicio   : inicio,
      fechaFinal    : salida,
      agencia       : '',
      estado        : '',
      busqueda      : ''
    });
  }

  ngOnInit(): void {
    this.quickSearchControl.valueChanges.pipe(debounceTime(700), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.buscarDesdeBusquedaRapida());
    this.bindAgencyModalSearch();
    this.bindFocusRefresh();
    this.restoreSelectedAgency();
    this.restoreSelectedDates();
    this.restoreSelectedEstados();
    this.filterForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.persistSelectedDates());
    this.initializeOperationalDate();
  }

  async nuevaReserva(): Promise<void> {
    const allowed = await this.operationalPolicy.require(OperationalAction.CreateOperation);
    if (!allowed) {
      return;
    }

    void this.router.navigate(['/reservas/nueva-hospedaje']);
  }

  async editarReserva(reserva: ReservaConsulta): Promise<void> {
    if (!this.puedeEditarReserva(reserva)) {
      return;
    }

    const allowed = await this.operationalPolicy.require(OperationalAction.UpdateOperation);
    if (!allowed) {
      return;
    }

    const codReserva = reserva.reserva.trim();
    void this.router.navigate(['/reservas/editar-hospedaje', codReserva]);
  }

  puedeEditarReserva(reserva: ReservaConsulta): boolean {
    return !!reserva.reserva.trim() && this.normalizeEstadoCode(reserva.estado) !== 'CHK' && this.normalizeEstadoCode(reserva.estado) !== 'ANU';
  }

  async registrarHuespedes(reserva: ReservaConsulta): Promise<void> {
    if (!this.puedeEditarReserva(reserva) || this.roomingDetailsLoading()) return;
    const codReserva = reserva.reserva.trim();
    if (!codReserva) return;

    this.roomingDetailsLoading.set(codReserva);
    try {
      if (!(await this.operationalPolicy.require(OperationalAction.UpdateOperation))) return;
      this.roomingDialogContext.set({ codReserva });
    } finally {
      this.roomingDetailsLoading.set('');
    }
  }

  closeRoomingDialog(): void {
    this.roomingDialogContext.set(null);
  }

  async consultarReserva(reserva: ReservaConsulta): Promise<void> {
    const codReserva = reserva.reserva.trim();
    if (!codReserva) {
      return;
    }

    const allowed = await this.operationalPolicy.require(OperationalAction.View);
    if (!allowed) {
      return;
    }

    void this.router.navigate(['/reservas/detalle-hospedaje', codReserva]);
  }

  verObservaciones(reserva: ReservaConsulta): void {
    const observaciones = reserva.observaciones.trim();
    void Swal.fire({
      title: `Observaciones · ${this.escapeHtml(reserva.reserva)}`,
      html: `<div class="text-start" style="white-space: pre-wrap; overflow-wrap: anywhere">${observaciones ? this.escapeHtml(observaciones) : 'Sin observaciones registradas.'}</div>`,
      confirmButtonText: 'Cerrar',
      confirmButtonColor: '#0d6efd'
    });
  }

  async gestionarEtiquetas(reserva: ReservaConsulta): Promise<void> {
    if (!this.puedeEditarReserva(reserva)) return;
    if (!(await this.operationalPolicy.require(OperationalAction.UpdateOperation))) return;
    void this.router.navigate(['/reservas/detalle-hospedaje', reserva.reserva.trim()]);
  }

  openTagDetails(reserva: ReservaConsulta): void {
    if (reserva.tags.length) this.selectedTagDetails.set(reserva);
  }

  closeTagDetails(): void {
    this.selectedTagDetails.set(null);
  }

  async anularReserva(reserva: ReservaConsulta): Promise<void> {
    const codReserva = reserva.reserva.trim();
    if (!codReserva || !this.puedeAnularReserva(reserva)) {
      return;
    }

    const allowed = await this.operationalPolicy.require(OperationalAction.UpdateOperation, { refresh: true });
    if (!allowed) {
      return;
    }

    const motivoPredeterminado = 'ANULACION SOLICITADA DESDE CONSULTA DE RESERVAS';
    const result = await Swal.fire({
      title: 'Anular reserva',
      html: `¿Desea anular la reserva <strong>${this.escapeHtml(codReserva)}</strong>?
        <div class="form-check text-start mt-3">
          <input class="form-check-input" type="checkbox" id="anulacionConPenalidad">
          <label class="form-check-label" for="anulacionConPenalidad">Aplicar penalidad</label>
        </div>`,
      icon: 'warning',
      input: 'textarea',
      inputLabel: 'Motivo (opcional)',
      inputPlaceholder: 'Motivo de la anulación...',
      inputAttributes: {
        maxlength: '500',
        rows: '4',
        'aria-label': 'Motivo de la anulación'
      },
      showCancelButton: true,
      confirmButtonText: 'Sí, anular',
      cancelButtonText: 'No, volver',
      confirmButtonColor: '#dc3545',
      cancelButtonColor: '#6c757d',
      preConfirm: () => ({
        motivo: Swal.getInput()?.value ?? '',
        conPenalidad: Swal.getHtmlContainer()?.querySelector<HTMLInputElement>('#anulacionConPenalidad')?.checked ?? false
      })
    });

    if (!result.isConfirmed) {
      return;
    }

    const observaciones = String(result.value?.motivo ?? '').trim() || motivoPredeterminado;
    const procesa = result.value?.conPenalidad ? 1 : 0;
    const operador = this.auth.getCurrentUser()?.usuario?.trim() || reserva.operador?.trim() || 'admin';
    const fecAnulada = normalizePmsDateDDMMYYYY(this.operationalDateService.operationalDate());
    if (!fecAnulada) {
      await Swal.fire({
        title: 'Fecha operativa requerida',
        text: 'No se pudo obtener la fecha operativa para anular la reserva.',
        icon: 'warning',
        confirmButtonText: 'Aceptar',
        confirmButtonColor: '#0d6efd'
      });
      return;
    }
    this.cancellingReserva.set(codReserva);

    void Swal.fire({
      title: 'Anulando reserva',
      text: 'Enviando la anulación al servidor...',
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      didOpen: () => Swal.showLoading()
    });

    try {
      const response = await firstValueFrom(
        this.reservaService.anularReserva(codReserva, fecAnulada, operador, observaciones, procesa).pipe(
          finalize(() => {
            this.cancellingReserva.set('');
            Swal.close();
          })
        )
      );

      if (response?.ok === false) {
        await Swal.fire({
          title: 'No se pudo anular',
          text: response.respuesta || response.mensaje || 'El endpoint no confirmó la anulación.',
          icon: 'error',
          confirmButtonText: 'Aceptar',
          confirmButtonColor: '#dc3545'
        });
        return;
      }

      await Swal.fire({
        title: 'Reserva anulada',
        text: response?.respuesta || response?.mensaje || `La reserva ${codReserva} fue anulada correctamente.`,
        icon: 'success',
        timer: 1800,
        showConfirmButton: false
      });
      this.loadReservas();
    } catch (error) {
      console.error('No se pudo anular la reserva.', error);
      this.cancellingReserva.set('');
      Swal.close();
      await Swal.fire({
        title: 'Error al anular la reserva',
        text: this.getAnulacionErrorMessage(error),
        icon: 'error',
        confirmButtonText: 'Aceptar',
        confirmButtonColor: '#dc3545'
      });
    }
  }

  puedeAnularReserva(reserva: ReservaConsulta): boolean {
    const estado = this.normalizeEstadoCode(reserva.estado);
    return !!reserva.reserva.trim() && estado !== 'CHK' && estado !== 'ANU';
  }

  puedeCambiarEstadoReserva(reserva: ReservaConsulta, estadoDestino: EstadoCambioReserva): boolean {
    const estadoActual = this.normalizeEstadoCode(reserva.estado);
    return !!reserva.reserva.trim() && estadoActual !== estadoDestino && estadoActual !== 'CHK' && estadoActual !== 'ANU';
  }

  async cambiarEstadoReserva(reserva: ReservaConsulta, estadoDestino: EstadoCambioReserva): Promise<void> {
    const codReserva = reserva.reserva.trim();
    if (!codReserva || !this.puedeCambiarEstadoReserva(reserva, estadoDestino)) {
      return;
    }

    const allowed = await this.operationalPolicy.require(OperationalAction.UpdateOperation, { refresh: true });
    if (!allowed) {
      return;
    }

    const operador = this.auth.getCurrentUser()?.usuario?.trim();
    if (!operador) {
      await Swal.fire({
        title: 'Usuario requerido',
        text: 'No se pudo identificar el usuario autenticado para enviar el operador.',
        icon: 'warning',
        confirmButtonText: 'Aceptar',
        confirmButtonColor: '#0d6efd'
      });
      return;
    }

    const etiquetaDestino = this.estadoLabel(estadoDestino);
    const result = await Swal.fire({
      title: `Cambiar a ${etiquetaDestino}`,
      html: `¿Desea cambiar la reserva <strong>${this.escapeHtml(codReserva)}</strong> a <strong>${this.escapeHtml(etiquetaDestino)}</strong>?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, cambiar',
      cancelButtonText: 'No, volver',
      confirmButtonColor: estadoDestino === 'CCR' ? '#198754' : '#f59e0b',
      cancelButtonColor: '#6c757d'
    });

    if (!result.isConfirmed) {
      return;
    }

    this.changingEstadoReserva.set(codReserva);
    this.changingEstadoDestino.set(estadoDestino);

    void Swal.fire({
      title: 'Actualizando reserva',
      text: 'Enviando el cambio de estado al servidor...',
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      didOpen: () => Swal.showLoading()
    });

    try {
      const response = await firstValueFrom(
        this.reservaService.cambiarEstadoReserva(codReserva, estadoDestino, operador).pipe(
          finalize(() => {
            this.changingEstadoReserva.set('');
            this.changingEstadoDestino.set('');
            Swal.close();
          })
        )
      );

      if (response?.ok === false) {
        await Swal.fire({
          title: 'No se pudo actualizar',
          text: response.respuesta || response.mensaje || 'El endpoint no confirmó el cambio de estado.',
          icon: 'error',
          confirmButtonText: 'Aceptar',
          confirmButtonColor: '#dc3545'
        });
        return;
      }

      await Swal.fire({
        title: 'Reserva actualizada',
        text: response?.respuesta || response?.mensaje || `La reserva ${codReserva} fue cambiada a ${etiquetaDestino}.`,
        icon: 'success',
        timer: 1800,
        showConfirmButton: false
      });
      this.loadReservas();
    } catch (error) {
      console.error('No se pudo cambiar el estado de la reserva.', error);
      this.changingEstadoReserva.set('');
      this.changingEstadoDestino.set('');
      Swal.close();
      await Swal.fire({
        title: 'Error al cambiar estado',
        text: this.getOperacionReservaErrorMessage(error, 'No se pudo cambiar el estado de la reserva. Revise la conexión con el API o la respuesta del servidor.'),
        icon: 'error',
        confirmButtonText: 'Aceptar',
        confirmButtonColor: '#dc3545'
      });
    }
  }

  async imprimirConfirmacion(reserva: ReservaConsulta): Promise<void> {
    const codReserva = reserva.reserva.trim();
    if (!codReserva || this.printingReserva()) {
      return;
    }

    const allowed = await this.operationalPolicy.require(OperationalAction.View);
    if (!allowed) {
      return;
    }

    this.printingReserva.set(codReserva);
    this.reservaService
      .getConfirmacionPdf(codReserva)
      .pipe(finalize(() => this.printingReserva.set('')))
      .subscribe({
        next: (blob) => this.openPdfBlob(blob, `Confirmacion_Reserva_${codReserva}.pdf`),
        error: (error) => {
          console.error('No se pudo obtener la confirmación PDF.', error);
          void Swal.fire({
            title: 'Error',
            text: 'No se pudo obtener la confirmación en PDF.',
            icon: 'error',
            confirmButtonText: 'Aceptar',
            confirmButtonColor: '#dc3545'
          });
        }
      });
  }

  puedeAdministrarPrepagos(reserva: ReservaConsulta): boolean {
    const estado = this.normalizeEstadoCode(reserva.estado);
    return !!reserva.reserva.trim() && ['ABI', 'CCR', 'WLT', 'WLI', 'CHK'].includes(estado);
  }

  async abrirPrepagos(reserva: ReservaConsulta): Promise<void> {
    const codReserva = reserva.reserva.trim();
    if (!codReserva || !this.puedeAdministrarPrepagos(reserva)) {
      return;
    }

    const allowed = await this.operationalPolicy.require(OperationalAction.UpdateOperation, { refresh: true });
    if (!allowed) {
      return;
    }

    this.selectedPrepaymentReserva.set(buildReservationPrepaymentSummary(reserva));
    this.prepaymentsOpen.set(true);
  }

  cerrarPrepagos(): void {
    this.prepaymentsOpen.set(false);
    this.selectedPrepaymentReserva.set(null);
  }

  onPrepagosChanged(): void {
    this.loadReservas();
  }

  async buscar(): Promise<void> {
    const allowed = await this.operationalPolicy.require(OperationalAction.View);
    if (!allowed) {
      return;
    }

    const formValue = this.filterForm.getRawValue();
    this.filtro.set({
      ...formValue,
      agencia: this.getAgenciaFilterCode(),
      busqueda: this.quickSearchControl.value
    });
    this.currentPage.set(1);
    this.loadReservas();
  }

  toggleEstadoFiltro(): void {
    this.estadoFiltroAbierto.update((abierto) => !abierto);
  }

  toggleEstado(valor: string): void {
    this.estadosSeleccionados.update((seleccionados) =>
      seleccionados.includes(valor) ? seleccionados.filter((estado) => estado !== valor) : [...seleccionados, valor]
    );
    this.filterForm.controls.estado.setValue(this.estadosSeleccionados().join('-'));
    this.persistSelectedEstados();
  }

  seleccionarTodosEstados(): void {
    this.estadosSeleccionados.set([]);
    this.filterForm.controls.estado.setValue('');
    this.persistSelectedEstados();
  }

  get estadoFiltroLabel(): string {
    const seleccionados = this.estadosSeleccionados();
    if (!seleccionados.length) return 'Todos';
    if (seleccionados.length === 1) return this.estados.find((estado) => estado.valor === seleccionados[0])?.etiqueta ?? seleccionados[0];
    return `${seleccionados.length} estados`;
  }

  @HostListener('document:click', ['$event'])
  cerrarEstadoFiltroFuera(event: MouseEvent): void {
    if (!(event.target as Element | null)?.closest('.estado-multiselect')) this.estadoFiltroAbierto.set(false);
  }

  @HostListener('document:keydown.escape')
  cerrarEstadoFiltroConEscape(): void {
    this.estadoFiltroAbierto.set(false);
  }

  buscarDesdeBusquedaRapida(): void {
    const term = this.quickSearchControl.value.trim();
    if (term.length > 0 && term.length < this.quickSearchMinLength) {
      return;
    }

    void this.buscar();
  }

  limpiar(): void {
    const { inicio, salida } = this.defaultDateRange(this.operationalDateService.operationalDate());
    if (!inicio || !salida) {
      this.handleOperationalDateError();
      return;
    }

    this.filterForm.reset({ tipoFecha: 'ingreso', fechaInicio: inicio, fechaFinal: salida, agencia: '', estado: '' });
    this.estadosSeleccionados.set([]);
    this.estadoFiltroAbierto.set(false);
    this.agenciaSearchControl.setValue('', { emitEvent: false });
    sessionStorage.removeItem(this.selectedAgencyStorageKey);
    sessionStorage.removeItem(this.selectedDatesStorageKey);
    sessionStorage.removeItem(this.selectedEstadosStorageKey);
    this.closeAgencyModal();
    this.quickSearchControl.setValue('', { emitEvent: false });
    this.filtro.set({
      tipoFecha: 'ingreso',
      fechaInicio: inicio,
      fechaFinal: salida,
      agencia: '',
      estado: '',
      busqueda: ''
    });
    this.currentPage.set(1);
    this.loadReservas();
  }

  async actualizar(): Promise<void> {
    const allowed = await this.operationalPolicy.require(OperationalAction.View, { refresh: true });
    if (!allowed) {
      return;
    }

    this.loadReservas();
  }

  async exportarExcel(): Promise<void> {
    if (this.exporting() || this.loading() || !(await this.operationalPolicy.require(OperationalAction.View))) return;
    this.exportingExcel.set(true);
    try {
      const filters = this.buildExportFilters(this.filtro());
      const reservas = await this.cargarTodasLasReservas(filters);
      if (!reservas.length) {
        await Swal.fire({ title: 'Sin reservas', text: 'No hay resultados para exportar con los filtros actuales.', icon: 'info', confirmButtonText: 'Aceptar' });
        return;
      }
      await this.reservasExportService.exportExcel(filters, reservas);
      await Swal.fire({ title: 'Excel generado', text: `Se exportaron ${reservas.length} reservas.`, icon: 'success', timer: 1800, showConfirmButton: false });
    } catch (error) {
      console.error('No se pudo exportar la consulta de reservas a Excel.', error);
      await Swal.fire({ title: 'No se pudo exportar', text: 'Ocurrió un error al generar el archivo Excel.', icon: 'error', confirmButtonText: 'Aceptar' });
    } finally {
      this.exportingExcel.set(false);
    }
  }

  async imprimirPdf(): Promise<void> {
    if (this.exporting() || this.loading() || !(await this.operationalPolicy.require(OperationalAction.View))) return;
    this.exportingPdf.set(true);
    try {
      const filters = this.buildExportFilters(this.filtro());
      const reservas = await this.cargarTodasLasReservas(filters);
      if (!reservas.length) {
        await Swal.fire({ title: 'Sin reservas', text: 'No hay resultados para imprimir con los filtros actuales.', icon: 'info', confirmButtonText: 'Aceptar' });
        return;
      }
      const result = await this.reservasExportService.openPdf(filters, reservas);
      if (result === 'downloaded') {
        await Swal.fire({ title: 'PDF generado', text: `Se preparó el reporte de ${reservas.length} reservas para descarga.`, icon: 'success', timer: 1800, showConfirmButton: false });
      }
    } catch (error) {
      console.error('No se pudo generar el PDF de la consulta de reservas.', error);
      await Swal.fire({ title: 'No se pudo generar el PDF', text: 'Ocurrió un error al preparar el reporte.', icon: 'error', confirmButtonText: 'Aceptar' });
    } finally {
      this.exportingPdf.set(false);
    }
  }

  setPageSize(value: string): void {
    this.pageSize.set(Number(value) || 5);
    this.currentPage.set(1);
    this.loadReservas();
  }

  onPageSizeChange(event: Event): void {
    const target = event.target;
    this.setPageSize(target instanceof HTMLSelectElement ? target.value : '');
  }

  goToPage(page: number): void {
    const normalizedPage = Math.min(Math.max(page, 1), Math.max(this.totalPages(), 1));
    if (normalizedPage === this.currentPage()) {
      return;
    }

    this.currentPage.set(normalizedPage);
    this.loadReservas();
  }

  statusClass(estado: string): string {
    const normalizedEstado = this.normalizeEstadoCode(estado);
    const classes: Record<string, string> = {
      ABI: 'bg-primary-subtle text-primary border-primary-subtle',
      CCR: 'bg-success-subtle text-success border-success-subtle',
      CHK: 'bg-info-subtle text-info border-info-subtle',
      WLT: 'bg-warning-subtle text-warning border-warning-subtle',
      ANU: 'bg-danger-subtle text-danger border-danger-subtle'
    };

    return classes[normalizedEstado] ?? 'bg-light text-dark border-light';
  }

  estadoLabel(estado: string): string {
    const normalizedEstado = this.normalizeEstadoCode(estado);
    return this.estados.find((item) => item.valor === normalizedEstado)?.etiqueta ?? estado;
  }

  openAgencyModal(): void {
    this.showAgencyModal = true;
    this.agencyModalSearchControl.setValue('', { emitEvent: false });
    this.loadAgencyModalPage(1);
  }

  closeAgencyModal(): void {
    this.showAgencyModal = false;
    this.agencyModalError = '';
  }

  loadAgencyModalPage(page: number): void {
    const normalizedPage = Math.max(1, page);
    const term = this.agencyModalSearchControl.value.trim();
    const pageSize = term.length >= 2 ? 50 : 10;
    const requestId = ++this.agencyModalRequestId;
    this.agencyModalLoading = true;
    this.agencyModalError = '';

    const request = term.length >= 2
      ? this.catalogService.buscarAgenciasPorNombre(term, normalizedPage, pageSize)
      : this.catalogService.buscarAgenciasPorNombre('', normalizedPage, pageSize).pipe(
          switchMap((response) => response.datos.length
            ? of(response)
            : this.catalogService.getAgenciasPaginadas(normalizedPage, pageSize)),
          catchError(() => this.catalogService.getAgenciasPaginadas(normalizedPage, pageSize))
        );

    request.pipe(
      finalize(() => {
        if (requestId === this.agencyModalRequestId) this.agencyModalLoading = false;
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (response: WalkInAgenciaPage) => {
        if (requestId !== this.agencyModalRequestId) return;
        this.agencyModalAgencies = response.datos;
        this.agencyModalPage = response.paginaActual || normalizedPage;
        this.agencyModalTotalRecords = response.totalRegistros || response.datos.length;
        this.agencyModalTotalPages = response.totalPaginas || (response.datos.length ? 1 : 0);
      },
      error: () => {
        if (requestId !== this.agencyModalRequestId) return;
        this.agencyModalAgencies = [];
        this.agencyModalTotalRecords = 0;
        this.agencyModalTotalPages = 0;
        this.agencyModalError = 'No se pudo cargar la lista de agencias.';
      }
    });
  }

  goToAgencyModalPage(page: number): void {
    if (this.agencyModalLoading || page < 1 || page > this.agencyModalTotalPages) return;
    this.loadAgencyModalPage(page);
  }

  selectAgencia(agencia: WalkInAgenciaOption): void {
    this.filterForm.controls.agencia.setValue(agencia.codigo, { emitEvent: false });
    this.agenciaSearchControl.setValue(this.buildAgenciaLabel(agencia), { emitEvent: false });
    this.filtro.update((current) => ({ ...current, agencia: agencia.codigo }));
    if (agencia.codigo) {
      sessionStorage.setItem(this.selectedAgencyStorageKey, JSON.stringify({ codigo: agencia.codigo, etiqueta: this.buildAgenciaLabel(agencia) }));
    }
    this.closeAgencyModal();
  }

  trackByReserva(_: number, reserva: ReservaConsulta): string {
    return reserva.reserva;
  }

  trackByCode(_: number, item: { codigo?: string }): string {
    return item.codigo ?? '';
  }

  formatDate(value: string | null | undefined): string {
    return normalizePmsDateDDMMYYYY(value) || 'N/D';
  }

  private loadReservas(): void {
    if (!this.operationalPolicy.can(OperationalAction.View)) {
      this.errorMessage.set('El contexto operativo actual no permite consultar reservas.');
      return;
    }

    const filtro = this.filtro();
    const busqueda = filtro.busqueda.trim();
    const fechaInicio = this.normalizeDateForApi(filtro.fechaInicio);
    const fechaFinal = this.normalizeDateForApi(filtro.fechaFinal);

    if (!busqueda && (!fechaInicio || !fechaFinal)) {
      this.errorMessage.set('Ingrese Fecha Inicio y Fecha Final en formato dd/MM/yyyy.');
      this.reservas.set([]);
      this.totalRecords.set(0);
      this.totalPages.set(1);
      return;
    }

    this.loading.set(true);
    this.errorMessage.set('');

    const request$ = this.requestReservasPage(filtro, this.currentPage(), this.pageSize());

    request$
      .pipe(
        switchMap((response) => this.loadReservationTags(response)),
        catchError((error) => {
          console.error('No se pudieron consultar las reservas.', error);
          this.errorMessage.set('No se pudieron consultar las reservas.');
          this.reservas.set([]);
          this.totalRecords.set(0);
          this.totalPages.set(1);
          return EMPTY;
        }),
        finalize(() => this.loading.set(false))
      )
      .subscribe((response) => {
        this.reservas.set(response.reservas);
        this.totalRecords.set(response.totalRegistros || response.reservas.length);
        this.currentPage.set(response.paginaActual || this.currentPage());
        this.pageSize.set(response.tamanoPagina || this.pageSize());
        this.totalPages.set(Math.max(response.totalPaginas || 1, 1));
      });
  }

  private requestReservasPage(filtro: ReservaFiltro, pagina: number, tamanoPagina: number): Observable<ReservaConsultaPage> {
    const busqueda = filtro.busqueda.trim();
    if (busqueda) return this.reservaService.buscarReservas(busqueda, pagina, tamanoPagina);

    const fechaInicio = this.normalizeDateForApi(filtro.fechaInicio);
    const fechaFinal = this.normalizeDateForApi(filtro.fechaFinal);
    return this.reservaService.consultarReservas({
      tipoFecha: filtro.tipoFecha,
      fecIngreso: fechaInicio,
      fecSalida: fechaFinal,
      pagina,
      tamanoPagina,
      agencia: filtro.agencia,
      estado: filtro.estado
    });
  }

  private async cargarTodasLasReservas(filtro: ReservaFiltro): Promise<ReservaConsulta[]> {
    const pageSize = 50;
    const firstPage = await firstValueFrom(this.requestReservasPage(filtro, 1, pageSize));
    const pageCount = Math.max(firstPage.totalPaginas || 1, 1);
    const pages: ReservaConsultaPage[] = [firstPage];

    for (let start = 2; start <= pageCount; start += 4) {
      const pageNumbers = Array.from({ length: Math.min(4, pageCount - start + 1) }, (_, index) => start + index);
      const responses = await firstValueFrom(forkJoin(pageNumbers.map((page) => this.requestReservasPage(filtro, page, pageSize))));
      pages.push(...responses);
    }

    const enrichedPages: ReservaConsultaPage[] = [];
    for (const page of pages) enrichedPages.push(await firstValueFrom(this.loadReservationTags(page)));
    return enrichedPages.flatMap((page) => page.reservas);
  }

  private buildExportFilters(filtro: ReservaFiltro): ConsultaReservasExportFilters {
    const estadoLabel = filtro.estado.split('-').filter(Boolean).map((codigo) =>
      this.estados.find((item) => item.valor === this.normalizeEstadoCode(codigo))?.etiqueta ?? codigo
    ).join(', ');
    return {
      ...filtro,
      agenciaDescripcion: this.agenciaSearchControl.value.trim() || filtro.agencia,
      estadoDescripcion: estadoLabel
    };
  }

  private loadReservationTags(response: ReservaConsultaPage): Observable<ReservaConsultaPage> {
    if (!response.reservas.length) {
      return of(response);
    }

    const reservationsWithTags$ = response.reservas.map((reserva) => {
      const codReserva = reserva.reserva.trim();
      if (!codReserva) {
        return of(reserva);
      }

      return this.reservaTagsService.obtenerTagsReserva(codReserva).pipe(
        map((tagResponse) => {
          const tags = tagResponse.exito && Array.isArray(tagResponse.datos)
            ? tagResponse.datos
            : reserva.tags;

          return {
            ...reserva,
            tags: [...tags],
            cantidadTags: tags.length,
            tieneAlertas: tags.some((tag) => tag.esAlerta)
          };
        }),
        catchError((error) => {
          console.warn(`No se pudieron consultar los tags de la reserva ${codReserva}.`, error);
          return of(reserva);
        })
      );
    });

    return forkJoin(reservationsWithTags$).pipe(
      map((reservas) => ({ ...response, reservas }))
    );
  }

  private defaultDateRange(operationalDate: string): { inicio: string; salida: string } {
    const inicio = toPmsDateInputValue(operationalDate);
    const departureDate = addPmsCalendarDays(operationalDate, 2);

    return {
      inicio,
      salida: departureDate ? toPmsDateInputValue(departureDate) : ''
    };
  }

  private initializeOperationalDate(): void {
    this.loading.set(true);
    this.operationalDateService
      .ensureLoaded()
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (operationalDate) => {
          const { inicio, salida } = this.defaultDateRange(operationalDate);
          if (!inicio || !salida) {
            this.handleOperationalDateError();
            return;
          }

          this.applyDefaultDateRange(inicio, salida);
          this.restoreSelectedDates();
          if (!this.operationalPolicy.can(OperationalAction.View)) {
            this.errorMessage.set('El contexto operativo actual no permite consultar reservas.');
            return;
          }
          this.loadReservas();
        },
        error: () => this.handleOperationalDateError()
      });
  }

  private bindFocusRefresh(): void {
    fromEvent(window, 'focus')
      .pipe(
        exhaustMap(() =>
          this.operationalDateService.refresh().pipe(
            catchError(() => {
              this.errorMessage.set('No se pudo actualizar la fecha operativa al recuperar el foco.');
              return EMPTY;
            })
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        if (this.operationalPolicy.can(OperationalAction.View)) {
          this.loadReservas();
        }
      });
  }

  private applyDefaultDateRange(inicio: string, salida: string): void {
    this.filterForm.patchValue({ fechaInicio: inicio, fechaFinal: salida }, { emitEvent: false });
    this.filtro.update((current) => ({ ...current, fechaInicio: inicio, fechaFinal: salida }));
  }

  private handleOperationalDateError(): void {
    this.loading.set(false);
    this.errorMessage.set('No se pudo obtener la fecha operativa para consultar las reservas.');
    this.reservas.set([]);
    this.totalRecords.set(0);
    this.totalPages.set(1);
  }

  private normalizeDateForApi(value: string): string {
    return normalizePmsDateDDMMYYYY(value);
  }

  private normalizeEstadoCode(estado: string | null | undefined): string {
    const code = (estado ?? '').trim().toUpperCase();
    const aliases: Record<string, string> = {
      ABIERTO: 'ABI',
      ABIERTA: 'ABI',
      CON: 'CCR',
      CONFIRMADA: 'CCR',
      CONFIRMADO: 'CCR',
      IN: 'CHK',
      'CHECK IN': 'CHK',
      CHECKIN: 'CHK',
      WAITLIST: 'WLT',
      'LISTA DE ESPERA': 'WLT',
      CANCELADA: 'ANU',
      CANCELADO: 'ANU',
      ANULADA: 'ANU',
      ANULADO: 'ANU'
    };

    return aliases[code] ?? code;
  }

  private getAnulacionErrorMessage(error: unknown): string {
    return this.getOperacionReservaErrorMessage(error, 'No se pudo anular la reserva. Revise la conexión con el API o la respuesta del servidor.');
  }

  private getOperacionReservaErrorMessage(error: unknown, fallback: string): string {
    if (!error || typeof error !== 'object') {
      return fallback;
    }

    const httpError = error as { error?: unknown; message?: string; status?: number; statusText?: string };
    const statusDetail = httpError.status ? ` Código HTTP ${httpError.status}${httpError.statusText ? `: ${httpError.statusText}` : ''}.` : '';
    if (typeof httpError.error === 'string' && httpError.error.trim()) {
      return `${httpError.error}${statusDetail}`;
    }

    if (httpError.error && typeof httpError.error === 'object') {
      const apiError = httpError.error as { respuesta?: string; mensaje?: string; message?: string };
      const apiMessage = apiError.respuesta || apiError.mensaje || apiError.message;
      return apiMessage ? `${apiMessage}${statusDetail}` : `${fallback}${statusDetail}`;
    }

    return httpError.message ? `${httpError.message}${statusDetail}` : `${fallback}${statusDetail}`;
  }

  private openPdfBlob(blob: Blob, filename: string): void {
    try {
      const pdfBlob = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
      const objectUrl = URL.createObjectURL(pdfBlob);
      const openedWindow = window.open(objectUrl, '_blank', 'noopener');

      if (!openedWindow) {
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = filename;
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        link.remove();
      }

      setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    } catch (error) {
      console.error('No se pudo abrir la confirmación PDF.', error);
      void Swal.fire({
        title: 'Error',
        text: 'No se pudo abrir la confirmación en PDF.',
        icon: 'error',
        confirmButtonText: 'Aceptar',
        confirmButtonColor: '#dc3545'
      });
    }
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private bindAgencyModalSearch(): void {
    this.agencyModalSearchControl.valueChanges
      .pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.showAgencyModal) this.loadAgencyModalPage(1);
      });
  }

  private restoreSelectedAgency(): void {
    const storedValue = sessionStorage.getItem(this.selectedAgencyStorageKey);
    if (!storedValue) return;

    try {
      const stored = JSON.parse(storedValue) as { codigo?: string; etiqueta?: string };
      const codigo = stored.codigo?.trim() ?? '';
      if (!codigo) return;

      const etiqueta = stored.etiqueta?.trim() || codigo;
      this.filterForm.controls.agencia.setValue(codigo, { emitEvent: false });
      this.agenciaSearchControl.setValue(etiqueta, { emitEvent: false });
      this.filtro.update((current) => ({ ...current, agencia: codigo }));
    } catch {
      sessionStorage.removeItem(this.selectedAgencyStorageKey);
    }
  }

  private restoreSelectedDates(): void {
    const storedValue = sessionStorage.getItem(this.selectedDatesStorageKey);
    if (!storedValue) return;

    try {
      const stored = JSON.parse(storedValue) as { tipoFecha?: string; fechaInicio?: string; fechaFinal?: string };
      const tipoFecha = stored.tipoFecha === 'creacion' ? 'creacion' : stored.tipoFecha === 'ingreso' ? 'ingreso' : null;
      const fechaInicio = stored.fechaInicio ?? '';
      const fechaFinal = stored.fechaFinal ?? '';
      if (!tipoFecha || !/^\d{4}-\d{2}-\d{2}$/.test(fechaInicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fechaFinal)) return;

      this.filterForm.patchValue({ tipoFecha, fechaInicio, fechaFinal }, { emitEvent: false });
      this.filtro.update((current) => ({ ...current, tipoFecha, fechaInicio, fechaFinal }));
    } catch {
      sessionStorage.removeItem(this.selectedDatesStorageKey);
    }
  }

  private persistSelectedDates(): void {
    const { tipoFecha, fechaInicio, fechaFinal } = this.filterForm.getRawValue();
    sessionStorage.setItem(this.selectedDatesStorageKey, JSON.stringify({ tipoFecha, fechaInicio, fechaFinal }));
  }

  private restoreSelectedEstados(): void {
    const storedValue = sessionStorage.getItem(this.selectedEstadosStorageKey);
    if (!storedValue) return;

    try {
      const stored: unknown = JSON.parse(storedValue);
      if (!Array.isArray(stored) || !stored.every((valor) => typeof valor === 'string' && this.estados.some((estado) => estado.valor === valor))) {
        sessionStorage.removeItem(this.selectedEstadosStorageKey);
        return;
      }

      const seleccionados = [...new Set(stored as string[])];
      const estado = seleccionados.join('-');
      this.estadosSeleccionados.set(seleccionados);
      this.filterForm.controls.estado.setValue(estado, { emitEvent: false });
      this.filtro.update((current) => ({ ...current, estado }));
    } catch {
      sessionStorage.removeItem(this.selectedEstadosStorageKey);
    }
  }

  private persistSelectedEstados(): void {
    sessionStorage.setItem(this.selectedEstadosStorageKey, JSON.stringify(this.estadosSeleccionados()));
  }

  private getAgenciaFilterCode(): string {
    const selectedCode = this.filterForm.controls.agencia.value.trim();
    return selectedCode || this.filtro().agencia.trim();
  }

  private buildAgenciaLabel(agencia: WalkInAgenciaOption): string {
    return [agencia.codigo, agencia.descripcion].filter(Boolean).join(' - ');
  }

}
