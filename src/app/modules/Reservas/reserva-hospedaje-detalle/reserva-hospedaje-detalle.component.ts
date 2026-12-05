import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { distinctUntilChanged, finalize, firstValueFrom, map } from 'rxjs';
import Swal from 'sweetalert2';

import { OperationalAction } from 'src/app/core/models/operational-context.model';
import { OperationalPolicyService } from 'src/app/core/services/operational-policy.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { AuthService } from 'src/app/core/services/auth.service';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { normalizePmsDateDDMMYYYY } from 'src/app/core/utils/pms-date.util';
import { CalendarService } from '../calendar/services/calendar.service';
import { CalendarRoomAssignmentRequest } from '../calendar/interfaces/calendar.interface';
import { ReservationTagListComponent } from '../components/reservation-tags/reservation-tag-list.component';
import { ReservationTagSelectorComponent } from '../components/reservation-tags/reservation-tag-selector.component';
import { GuestPortalAdminCardComponent } from '../components/guest-portal-admin/guest-portal-admin-card.component';
import { RoomingListV2AdminDialogComponent } from '../rooming-list-v2/components/rooming-list-v2-admin-dialog/rooming-list-v2-admin-dialog.component';
import { GuestDigitalFileDialogComponent } from '../components/guest-digital-file-dialog/guest-digital-file-dialog.component';
import { RoomingListV2DialogContext } from '../rooming-list-v2/models/rooming-list-v2.model';
import {
  ApiResponse,
  ReservaTagAsignado,
  ReservaTagCatalogo,
  ReservaTagSeleccionado
} from '../models/reserva-tag.model';
import { ReservaTagsService } from '../services/reserva-tags.service';
import {
  ReservaHospedajeDesgloseHabitacion,
  ReservaHospedajeDetalle,
  ReservaHospedajeHabitacionDetalle,
  ReservaHospedajeInclusionDetalle,
  ReservaHospedajeServicioDetalle
} from './reserva-hospedaje-detalle.model';
import { ReservaHospedajeDetalleService } from './reserva-hospedaje-detalle.service';
import { ReservaLogEntry } from './reserva-log.model';
import { ReservaLogService } from './reserva-log.service';

@Component({
  selector: 'app-reserva-hospedaje-detalle',
  standalone: true,
  imports: [CommonModule, RouterModule, SharedModule, ReservationTagListComponent, ReservationTagSelectorComponent, GuestPortalAdminCardComponent, RoomingListV2AdminDialogComponent, GuestDigitalFileDialogComponent],
  templateUrl: './reserva-hospedaje-detalle.component.html',
  styleUrls: ['./reserva-hospedaje-detalle.component.scss']
})
export class ReservaHospedajeDetalleComponent implements OnInit {
  private readonly route                = inject(ActivatedRoute);
  private readonly router               = inject(Router);
  private readonly service              = inject(ReservaHospedajeDetalleService);
  private readonly reservationLogService = inject(ReservaLogService);
  private readonly tagsService          = inject(ReservaTagsService);
  private readonly toastService         = inject(ToastService);
  private readonly operationalPolicy    = inject(OperationalPolicyService);
  private readonly calendarService      = inject(CalendarService);
  private readonly auth                 = inject(AuthService);
  private readonly destroyRef           = inject(DestroyRef);
  private reservationRequestId          = 0;
  private assignedTagsRequestId         = 0;
  private reservationLogRequestId       = 0;
  private assignedTagsReservationCode   = '';
  private returnRoute                   = '/reservas/consulta-reservas';

  readonly codReserva                   = signal('');
  readonly reserva                      = signal<ReservaHospedajeDetalle | null>(null);
  readonly loading                      = signal(false);
  readonly errorMessage                 = signal('');
  readonly notFound                     = signal(false);
  readonly incompleteResponse            = signal(false);
  readonly assignedReservationTags      = signal<ReservaTagAsignado[]>([]);
  readonly isAssignedTagsLoading        = signal(false);
  readonly assignedTagsError            = signal('');
  readonly showReservationTagsModal     = signal(false);
  readonly reservationTagsDetailsOnly   = signal(false);
  readonly isSavingReservationTags      = signal(false);
  readonly savingObservationTagIds      = signal<ReadonlySet<number>>(new Set<number>());
  readonly reservationTagsSaveError     = signal('');
  readonly removingReservationTagIds    = signal<ReadonlySet<number>>(new Set<number>());
  readonly roomingDialogContext         = signal<RoomingListV2DialogContext | null>(null);
  readonly guestDigitalFileContext      = signal<{ codReserva: string; idDesglose: string; numHabita: string } | null>(null);
  readonly unassigningStayId            = signal<string | null>(null);
  readonly showReservationLogModal      = signal(false);
  readonly reservationLogEntries       = signal<ReservaLogEntry[]>([]);
  readonly reservationLogTotal         = signal(0);
  readonly isReservationLogLoading     = signal(false);
  readonly reservationLogError         = signal('');

  readonly habitaciones                 = computed(() => this.reserva()?.habitaciones ?? []);
  readonly inclusiones                  = computed(() => this.reserva()?.inclusiones ?? []);
  readonly servicios                    = computed(() => this.reserva()?.servicios ?? []);
  readonly desgloseHabitaciones         = computed(() => this.reserva()?.desgloseHabitaciones ?? []);
  readonly contactos                    = computed(() => this.reserva()?.contactos ?? []);
  readonly registrosPrepago             = computed(() => this.reserva()?.registrosPrepago ?? []);
  readonly moneda                       = computed(() => this.reserva()?.moneda?.trim() || '');

  readonly cantidadHabitaciones         = computed(() => this.habitaciones().reduce((total, item) => total + this.toNumber(item.cantHab), 0));
  readonly totalHabitaciones            = computed(() => this.habitaciones().reduce((total, item) => total + this.toNumber(item.total), 0));
  readonly totalInclusiones             = computed(() => this.inclusiones().reduce((total, item) => total + this.toNumber(item.totServ), 0));
  readonly totalServicios               = computed(() => this.servicios().reduce((total, item) => total + this.serviceTotal(item), 0));
  readonly totalImpuestos               = computed(() => this.servicios().reduce((total, item) => total + this.toNumber(item.impuesto), 0));
  readonly totalPax                     = computed(() =>
    this.habitaciones().reduce((total, item) => total + this.toNumber(item.numPax), 0)
  );
  readonly totalNinos                   = computed(() => this.habitaciones().reduce((total, item) => total + this.toNumber(item.numChild), 0));
  readonly hayPax                       = computed(() => this.habitaciones().some((item) => item.numPax !== null));
  readonly hayNinos                     = computed(() => this.habitaciones().some((item) => item.numChild !== null));
  readonly financialSummary             = computed(() => [
    { label: 'Habitaciones', value: this.summarizeAmounts(this.habitaciones().map((item) => ({ amount: item.total, currency: item.moneda }))) },
    { label: 'Inclusiones', value: this.summarizeAmounts(this.inclusiones().map((item) => ({ amount: item.totServ, currency: item.moneda }))) },
    { label: 'Servicios adicionales', value: this.summarizeAmounts(this.servicios().map((item) => ({ amount: item.total, currency: item.moneda }))) },
    { label: 'Impuestos de servicios', value: this.summarizeAmounts(this.servicios().map((item) => ({ amount: item.impuesto, currency: item.moneda }))) }
  ]);
  readonly accionesBloqueadas           = computed(() => this.esEstadoBloqueado(this.reserva()?.estado));
  readonly gestionTagsBloqueada          = computed(() => this.esEstadoBloqueadoParaTags(this.reserva()?.estado));
  readonly puedeGestionarTags           = computed(() =>
    Boolean(this.codReserva() && this.reserva())
    && !this.gestionTagsBloqueada()
    && this.operationalPolicy.can(OperationalAction.UpdateOperation)
  );
  readonly puedeGestionarRooming        = computed(() =>
    Boolean(this.codReserva() && this.reserva())
    && !this.accionesBloqueadas()
    && this.operationalPolicy.can(OperationalAction.UpdateOperation)
  );
  readonly tagsReadOnlyReason = computed(() => {
    if (!this.codReserva() || !this.reserva()) return 'La reserva todavía no está disponible.';
    if (this.gestionTagsBloqueada()) return 'La reserva se encuentra en modo de solo lectura.';
    return this.operationalPolicy.can(OperationalAction.UpdateOperation)
      ? ''
      : this.operationalPolicy.decision(OperationalAction.UpdateOperation).reason;
  });

  ngOnInit(): void {

    this.route.queryParamMap.pipe(
      map((params) => params.get('returnTo')),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((returnTo) => {
      this.returnRoute = returnTo === 'arribos-dia'
        ? '/front-desk/arribos-dia'
        : '/reservas/consulta-reservas';
    });

    this.route.paramMap.pipe(
      map((params) => params.get('codReserva')?.trim() ?? ''),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((codReserva) => this.activateReservation(codReserva));

  }

  reload(): void {
    const codReserva = this.codReserva();
    if (codReserva) {
      this.loadReserva(codReserva);
      this.loadAssignedReservationTags(codReserva, true);
    }
  }

  openReservationLog(): void {
    const codReserva = this.cleanText(this.codReserva());
    if (!codReserva || !this.reserva()) return;
    this.showReservationLogModal.set(true);
    this.loadReservationLog(codReserva);
  }

  closeReservationLog(): void {
    this.reservationLogRequestId++;
    this.isReservationLogLoading.set(false);
    this.showReservationLogModal.set(false);
  }

  retryReservationLog(): void {
    if (this.showReservationLogModal()) this.loadReservationLog(this.codReserva());
  }

  @HostListener('document:keydown.escape')
  closeReservationLogOnEscape(): void {
    if (this.showReservationLogModal()) this.closeReservationLog();
  }

  async openReservationTagsManagement(): Promise<void> {
    if (this.gestionTagsBloqueada()) {
      this.toastService.info('La reserva se encuentra en modo de solo lectura.', 4000, 'Etiquetas');
      return;
    }
    if (!(await this.operationalPolicy.require(OperationalAction.UpdateOperation))) return;
    if (!this.codReserva() || !this.reserva()) return;

    this.reservationTagsDetailsOnly.set(false);
    this.reservationTagsSaveError.set('');
    this.showReservationTagsModal.set(true);
  }

  async openRoomingList(stay: ReservaHospedajeDesgloseHabitacion): Promise<void> {
    if (this.accionesBloqueadas()) {
      this.toastService.info('La reserva se encuentra en modo de solo lectura.', 4000, 'Rooming List');
      return;
    }
    if (!(await this.operationalPolicy.require(OperationalAction.UpdateOperation))) return;
    const codReserva = this.cleanText(this.codReserva());
    const idDesglose = stay.idDesglose;
    if (!codReserva || !idDesglose?.trim()) {
      this.toastService.error('No se puede administrar la estancia porque falta su IdDesglose.', 5000, 'Rooming List');
      return;
    }

    this.roomingDialogContext.set({
      codReserva,
      idDesglose,
      numHabita: stay.numHabita,
      categoria: stay.catHabita,
      tipoHabita: stay.tipHabita,
      fechaIngreso: stay.fechaIngreso,
      fechaSalida: stay.fechaSalida,
      numPax: stay.numPax ?? undefined,
      numChild: stay.numChild ?? undefined
    });
  }

  canUnassignStay(stay: ReservaHospedajeDesgloseHabitacion): boolean {
    return this.puedeGestionarRooming()
      && !!stay.idDesglose?.trim()
      && !!stay.numHabita?.trim()
      && stay.numHabita.trim() !== '0'
      && !!stay.habOrigen?.trim()
      && !!stay.catHabita?.trim()
      && this.unassigningStayId() !== stay.idDesglose;
  }

  async unassignStay(stay: ReservaHospedajeDesgloseHabitacion): Promise<void> {
    if (this.unassigningStayId()) return;
    if (this.accionesBloqueadas()) {
      this.toastService.info('La reserva se encuentra en modo de solo lectura.', 4000, 'Desasignar habitación');
      return;
    }
    if (!(await this.operationalPolicy.require(OperationalAction.UpdateOperation, { refresh: true }))) return;

    const codReserva = this.cleanText(this.codReserva());
    const currentRoom = stay.numHabita?.trim() ?? '';
    const sourceRoom = stay.habOrigen?.trim() ?? '';
    const categoryCode = stay.catHabita?.trim() ?? '';
    if (!codReserva || !stay.idDesglose?.trim() || !currentRoom || currentRoom === '0' || !sourceRoom || !categoryCode) {
      await Swal.fire({
        title: 'No se puede desasignar',
        text: !sourceRoom
          ? 'Esta asignación no tiene habitación de origen (habOrigen), por lo que no es seguro devolverla.'
          : !categoryCode
            ? 'Esta asignación no tiene una categoría de habitación válida.'
            : 'Faltan datos de la reserva o de la habitación asignada.',
        icon: 'warning',
        confirmButtonText: 'Aceptar',
        customClass: { container: 'swal-front-container' }
      });
      return;
    }

    const confirmation = await Swal.fire({
      title: 'Desasignar habitación',
      text: `La habitación ${currentRoom} volverá a ${sourceRoom} para la reserva ${codReserva}.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Desasignar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#d97706',
      customClass: { container: 'swal-front-container' }
    });
    if (!confirmation.isConfirmed) return;

    const request: CalendarRoomAssignmentRequest = {
      codReserva,
      oldHabita: currentRoom,
      newHabita: sourceRoom,
      categoria: categoryCode,
      operador: this.auth.getCurrentUser()?.usuario?.trim() || 'admin'
    };
    this.unassigningStayId.set(stay.idDesglose);
    try {
      const response = await firstValueFrom(this.calendarService.assignReservationRoom(request).pipe(takeUntilDestroyed(this.destroyRef)));
      if (!response || response.ok === false || response.success === false || (response.ok !== true && response.success !== true)) {
        throw new Error(response?.respuesta || response?.mensaje || response?.message || 'El endpoint no confirmó la desasignación.');
      }
      this.loadReserva(codReserva);
      await Swal.fire({
        title: 'Habitación desasignada',
        text: response.respuesta || response.mensaje || response.message || `La habitación volvió a ${sourceRoom}.`,
        icon: 'success',
        timer: 1800,
        showConfirmButton: false,
        customClass: { container: 'swal-front-container' }
      });
    } catch (error: unknown) {
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      const body = error instanceof HttpErrorResponse && error.error && typeof error.error === 'object'
        ? error.error as { respuesta?: string; mensaje?: string; message?: string }
        : null;
      const message = error instanceof Error ? error.message : '';
      await Swal.fire({
        title: 'Error al desasignar habitación',
        text: body?.respuesta || body?.mensaje || body?.message || (status ? `No fue posible completar la operación. Código HTTP ${status}.` : message || 'No se pudo desasignar la habitación. Intente nuevamente.'),
        icon: 'error',
        confirmButtonText: 'Aceptar',
        customClass: { container: 'swal-front-container' }
      });
    } finally {
      this.unassigningStayId.set(null);
    }
  }

  closeRoomingList(): void {
    this.roomingDialogContext.set(null);
  }

  openGuestDigitalFile(stay: ReservaHospedajeDesgloseHabitacion): void {
    const codReserva = this.cleanText(this.codReserva());
    const idDesglose = stay.idDesglose?.trim();
    if (!codReserva || !idDesglose) {
      this.toastService.error('No se puede abrir el expediente porque falta el identificador de la estancia.', 5000, 'Expediente digital');
      return;
    }
    this.guestDigitalFileContext.set({ codReserva, idDesglose, numHabita: stay.numHabita ?? '' });
  }

  closeGuestDigitalFile(): void {
    this.guestDigitalFileContext.set(null);
  }

  openReservationTagDetails(): void {
    if (!this.assignedReservationTags().length) return;
    this.reservationTagsDetailsOnly.set(true);
    this.reservationTagsSaveError.set('');
    this.showReservationTagsModal.set(true);
  }

  closeReservationTagsModal(): void {
    if (!this.isSavingReservationTags()) this.showReservationTagsModal.set(false);
  }

  retryAssignedReservationTags(): void {
    this.loadAssignedReservationTags(this.codReserva(), true);
  }

  saveReservationTags(selections: ReservaTagSeleccionado[]): void {
    if (this.isSavingReservationTags() || !this.puedeGestionarTags()) return;
    const codReserva = this.cleanText(this.codReserva());
    const normalizedSelections = this.normalizeReservationTagSelections(selections);

    if (!codReserva) {
      this.reservationTagsSaveError.set('No se pudo identificar la reserva activa.');
      return;
    }
    if (!normalizedSelections.length) {
      this.reservationTagsSaveError.set('Seleccione al menos una etiqueta nueva.');
      return;
    }

    const validationError = this.validateReservationTagSelections(normalizedSelections);
    if (validationError) {
      this.reservationTagsSaveError.set(validationError);
      return;
    }

    this.isSavingReservationTags.set(true);
    this.reservationTagsSaveError.set('');
    this.tagsService.guardarTagsBatch(codReserva, {
      tags: normalizedSelections.map((selection) => ({
        idTag: selection.tag.idTag,
        observacion: selection.observacion?.trim().slice(0, 1000) || null
      }))
    }).pipe(
      finalize(() => this.isSavingReservationTags.set(false)),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (response) => {
        if (!this.isSuccessfulTagResponse(response) || !Array.isArray(response.datos)) {
          this.reservationTagsSaveError.set(
            this.cleanTagApiMessage(response?.respuesta) || 'El servidor no confirmó el guardado de las etiquetas.'
          );
          return;
        }
        const byTagId = new Map(this.assignedReservationTags().map((tag) => [tag.idTag, tag]));
        response.datos.forEach((tag) => byTagId.set(tag.idTag, tag));
        this.assignedReservationTags.set([...byTagId.values()].sort((left, right) => this.compareAssignedTags(left, right)));
        this.showReservationTagsModal.set(false);
        this.toastService.success('Etiquetas agregadas correctamente.', 4000, 'Etiquetas');
      },
      error: (error: unknown) => {
        this.reservationTagsSaveError.set(
          this.getReservationTagErrorMessage(error, 'No se pudieron guardar las etiquetas. Intente nuevamente.')
        );
      }
    });
  }

  notifyReservationTagSelection(message: string): void {
    this.toastService.info(message, 3500, 'Etiquetas');
  }

  async editReservationTagObservation(tag: ReservaTagAsignado): Promise<void> {
    const idAsignacion = Number(tag.idAsignacion);
    if (tag.tipoAsignacion.toUpperCase() !== 'MANUAL' || !idAsignacion || !this.puedeGestionarTags()
      || this.savingObservationTagIds().has(idAsignacion)) {
      return;
    }

    let updated = false;
    await Swal.fire({
      title: 'Editar observación',
      html: `<div class="tag-observation-editor"><strong>${this.escapeHtml(tag.nombre)}</strong><label for="swal-detail-tag-observation">Observación</label><small id="swal-detail-tag-observation-count">0 / 1000 caracteres</small></div>`,
      input: 'textarea',
      inputValue: tag.observacion ?? '',
      inputAttributes: {
        id: 'swal-detail-tag-observation',
        maxlength: '1000',
        rows: '4',
        'aria-label': 'Observación del tag'
      },
      showCancelButton: true,
      confirmButtonText: 'Guardar cambios',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#0d6efd',
      customClass: { container: 'next-confirm-container' },
      showLoaderOnConfirm: true,
      focusConfirm: false,
      allowOutsideClick: () => !Swal.isLoading(),
      didOpen: (popup) => {
        const input = Swal.getInput();
        const counter = popup.querySelector<HTMLElement>('#swal-detail-tag-observation-count');
        const updateCounter = () => {
          if (counter && input) counter.textContent = `${input.value.length} / 1000 caracteres`;
        };
        input?.addEventListener('input', updateCounter);
        updateCounter();
      },
      preConfirm: async (value) => {
        const normalized = String(value ?? '').trim();
        if (normalized.length > 1000) {
          Swal.showValidationMessage('La observación no puede superar los 1000 caracteres.');
          return false;
        }
        if (normalized === (tag.observacion ?? '').trim()) return true;
        if (this.savingObservationTagIds().has(idAsignacion)) return false;

        this.savingObservationTagIds.update((ids) => new Set([...ids, idAsignacion]));
        try {
          const response = await firstValueFrom(this.tagsService.actualizarObservacionTag(
            this.cleanText(this.codReserva()), idAsignacion, normalized || null
          ));
          if (!this.isSuccessfulTagResponse(response)) {
            Swal.showValidationMessage('El servidor no confirmó la actualización de la observación.');
            return false;
          }
          this.assignedReservationTags.update((tags) => tags.map((assigned) => assigned.idAsignacion === idAsignacion
            ? { ...assigned, observacion: normalized || null }
            : assigned));
          updated = true;
          return true;
        } catch (error) {
          Swal.showValidationMessage(this.getTagObservationUpdateErrorMessage(error));
          return false;
        } finally {
          this.savingObservationTagIds.update((ids) => {
            const next = new Set(ids);
            next.delete(idAsignacion);
            return next;
          });
        }
      }
    });

    if (updated) this.toastService.success(`Observación de “${tag.nombre}” actualizada.`, 4000, 'Etiquetas');
  }

  async removeReservationTag(tag: ReservaTagAsignado): Promise<void> {
    if (tag.tipoAsignacion.toUpperCase() !== 'MANUAL') {
      this.toastService.info('Esta etiqueta es administrada automáticamente por el sistema.', 4000, 'Etiquetas');
      return;
    }
    if (!this.puedeGestionarTags() || this.removingReservationTagIds().has(tag.idTag)) return;

    const result = await Swal.fire<string>({
      title: 'Retirar etiqueta',
      text: `¿Desea retirar la etiqueta “${tag.nombre}” de esta reserva? Esta acción quedará registrada en el historial.`,
      input: 'text',
      inputValue: 'Retirada desde el detalle de la reserva.',
      inputLabel: 'Motivo (opcional)',
      inputAttributes: { maxlength: '200' },
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, retirar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#dc3545'
    });
    if (!result.isConfirmed) return;

    const codReserva = this.cleanText(this.codReserva());
    if (!codReserva) return;
    const motivo = this.cleanText(result.value).slice(0, 200) || 'Retirada desde el detalle de la reserva.';
    this.removingReservationTagIds.update((ids) => new Set([...ids, tag.idTag]));
    try {
      const response = await firstValueFrom(
        this.tagsService.retirarTag(codReserva, tag.idTag, motivo).pipe(takeUntilDestroyed(this.destroyRef))
      );
      if (!this.isSuccessfulTagResponse(response)) {
        throw new Error(this.cleanTagApiMessage(response?.respuesta) || 'El servidor no confirmó el retiro de la etiqueta.');
      }
      this.assignedReservationTags.update((tags) => tags.filter((assigned) => assigned.idTag !== tag.idTag));
      this.toastService.success('Etiqueta retirada correctamente.', 4000, 'Etiquetas');
    } catch (error: unknown) {
      this.toastService.error(this.getReservationTagErrorMessage(error, 'No se pudo retirar la etiqueta.'), 5000, 'Etiquetas');
    } finally {
      this.removingReservationTagIds.update((ids) => {
        const next = new Set(ids);
        next.delete(tag.idTag);
        return next;
      });
    }
  }

  volver(): void {
    void this.router.navigate([this.returnRoute]);
  }

  formatDate(value: string | null | undefined): string {
    return normalizePmsDateDDMMYYYY(value) || '—';
  }

  formatMoney(value: number | null | undefined, currency: string | null | undefined): string {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return 'No disponible';
    const amount = Number(value).toLocaleString('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return currency?.trim() ? `${currency.trim()} ${amount}` : `Moneda no disponible · ${amount}`;
  }

  contactEmailHref(email: string): string | null {
    return email.trim() ? `mailto:${email.trim()}` : null;
  }

  contactPhoneHref(phone: string): string | null {
    return phone.trim() ? `tel:${phone.trim()}` : null;
  }

  isCpl(value: number | null | undefined): boolean {
    return value === 1;
  }

  private summarizeAmounts(lines: Array<{ amount: number | null; currency: string }>): string {
    if (!lines.length) return 'Sin registros';
    const totals = new Map<string, { total: number; incomplete: boolean }>();
    const unknownCurrency: string[] = [];
    for (const line of lines) {
      if (!line.currency.trim()) {
        unknownCurrency.push(line.amount === null ? 'Moneda no disponible · importe no disponible' : `Moneda no disponible · ${Number(line.amount).toLocaleString('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
        continue;
      }
      const entry = totals.get(line.currency) ?? { total: 0, incomplete: false };
      if (line.amount === null) entry.incomplete = true;
      else entry.total += line.amount;
      totals.set(line.currency, entry);
    }
    const formatted = [...totals].map(([currency, entry]) => entry.incomplete
      ? `${currency} · importe incompleto`
      : `${currency} ${entry.total.toLocaleString('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    return [...formatted, ...unknownCurrency].join(' / ') || 'Importe no disponible';
  }

  editarReserva(): void {
    if (this.accionesBloqueadas()) {
      return;
    }

    const codReserva = this.codReserva();
    if (codReserva) {
      void this.router.navigate(['/reservas/editar-hospedaje', codReserva]);
    }
  }

  estadoLabel(estado: string | undefined): string {
    const normalized = (estado ?? '').trim().toUpperCase();
    const labels: Record<string, string> = {
      ABI   : 'Abierta',
      CON   : 'Confirmada',
      CCR   : 'Confirmada',
      CHK   : 'Check In',
      IN    : 'Check In',
      OUT   : 'Check Out',
      ANU   : 'Cancelada',
      WLI   : 'Lista interna',
      WLT   : 'Lista de espera'
    };

    return labels[normalized] ?? (normalized || 'Sin estado');
  }

  estadoClass(estado: string | undefined): string {
    const normalized = (estado ?? '').trim().toUpperCase();
    const classes: Record<string, string> = {
      ABI   : 'status-badge status-badge--primary',
      CON   : 'status-badge status-badge--success',
      CCR   : 'status-badge status-badge--success',
      CHK   : 'status-badge status-badge--info',
      IN    : 'status-badge status-badge--info',
      OUT   : 'status-badge status-badge--muted',
      ANU   : 'status-badge status-badge--danger',
      WLI   : 'status-badge status-badge--warning',
      WLT   : 'status-badge status-badge--warning'
    };

    return classes[normalized] ?? 'status-badge status-badge--muted';
  }

  roomDescription(item: ReservaHospedajeHabitacionDetalle): string {
    return (
      [item.catHabita, item.tipHabita]
        .map((value) => String(value ?? '').trim())
        .filter(Boolean)
        .join(' / ') || 'Habitacion'
    );
  }

  inclusionDescription(item: ReservaHospedajeInclusionDetalle): string {
    return String(item.desServ ?? item.codServ ?? '').trim() || 'Inclusion';
  }

  serviceDescription(item: ReservaHospedajeServicioDetalle): string {
    return String(item.descripcion ?? item.desServ ?? item.codSrv ?? item.codServ ?? '').trim() || 'Servicio';
  }

  serviceTotal(item: ReservaHospedajeServicioDetalle): number {
    if (item.total != null) {
      return this.toNumber(item.total);
    }

    if (item.totServ != null) {
      return this.toNumber(item.totServ);
    }

    return 0;
  }

  breakdownRoomDescription(item: ReservaHospedajeDesgloseHabitacion): string {
    return (
      [item.catHabita, item.tipHabita]
        .map((value) => String(value ?? '').trim())
        .filter(Boolean)
        .join(' / ') || 'Habitacion'
    );
  }

  processedLabel(value: unknown): string {
    if (value === null || value === undefined || value === '') return 'No disponible';
    return this.toNumber(value) === 1 ? 'Procesada' : 'Pendiente';
  }

  trackByReservationLogId(_index: number, entry: ReservaLogEntry): number {
    return entry.id;
  }

  toNumber(value: unknown): number {
    const numberValue = Number(value ?? 0);
    return Number.isFinite(numberValue) ? numberValue : 0;
  }

  private esEstadoBloqueado(estado: string | undefined): boolean {
    const normalized = (estado ?? '').trim().toUpperCase();
    return normalized === 'ANU' || normalized === 'CANCELADO' || normalized === 'CHK' || normalized === 'IN' || normalized === 'CHECK IN';
  }

  private esEstadoBloqueadoParaTags(estado: string | undefined): boolean {
    const normalized = (estado ?? '').trim().toUpperCase();
    return normalized === 'ANU' || normalized === 'CANCELADO';
  }

  private activateReservation(codReserva: string): void {
    if (!codReserva) {
      void this.router.navigate(['/reservas/consulta-reservas']);
      return;
    }

    this.codReserva.set(codReserva);
    this.reservationLogRequestId++;
    this.showReservationLogModal.set(false);
    this.reservationLogEntries.set([]);
    this.reservationLogTotal.set(0);
    this.isReservationLogLoading.set(false);
    this.reservationLogError.set('');
    this.reserva.set(null);
    this.errorMessage.set('');
    this.notFound.set(false);
    this.incompleteResponse.set(false);
    this.showReservationTagsModal.set(false);
    this.assignedReservationTags.set([]);
    this.assignedTagsError.set('');
    this.assignedTagsReservationCode = '';
    this.loadReserva(codReserva);
    this.loadAssignedReservationTags(codReserva);
  }

  private loadReservationLog(codReservaValue: string): void {
    const codReserva = this.cleanText(codReservaValue);
    if (!codReserva) return;
    const requestId = ++this.reservationLogRequestId;
    const normalizedCode = codReserva.toUpperCase();
    this.reservationLogEntries.set([]);
    this.reservationLogTotal.set(0);
    this.reservationLogError.set('');
    this.isReservationLogLoading.set(true);

    this.reservationLogService.getByReservationCode(codReserva).pipe(
      finalize(() => {
        if (requestId === this.reservationLogRequestId) this.isReservationLogLoading.set(false);
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (response) => {
        if (requestId !== this.reservationLogRequestId || normalizedCode !== this.codReserva().trim().toUpperCase()) return;
        if (!response?.success || !Array.isArray(response.data)) {
          this.reservationLogError.set(response?.message?.trim() || 'No se pudo cargar el historial de la reserva.');
          return;
        }
        // Conservar el orden establecido por el backend.
        this.reservationLogEntries.set(response.data);
        const totalRegistros = Number(response.totalRegistros);
        this.reservationLogTotal.set(Number.isFinite(totalRegistros) ? totalRegistros : response.data.length);
      },
      error: (error: unknown) => {
        if (requestId !== this.reservationLogRequestId) return;
        const status = error instanceof HttpErrorResponse ? error.status : 0;
        console.error('No se pudo cargar el historial de la reserva.', { status });
        this.reservationLogError.set('No se pudo cargar el historial. Verifique la conexión e intente nuevamente.');
      }
    });
  }

  private loadReserva(codReserva: string): void {
    const requestId = ++this.reservationRequestId;
    const normalizedCode = codReserva.trim().toUpperCase();
    this.loading.set(true);
    this.errorMessage.set('');
    this.notFound.set(false);
    this.incompleteResponse.set(false);

    this.service
      .getByReservationCode(codReserva)
      .pipe(
        finalize(() => {
          if (requestId === this.reservationRequestId) this.loading.set(false);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (detalle) => {
          if (requestId !== this.reservationRequestId || normalizedCode !== this.codReserva().trim().toUpperCase()) return;
          if (!detalle.codReserva) {
            this.incompleteResponse.set(true);
            return;
          }
          this.incompleteResponse.set(false);
          this.reserva.set(detalle);
        },
        error: (error: unknown) => {
          if (requestId !== this.reservationRequestId) return;
          const status = error instanceof HttpErrorResponse ? error.status : 0;
          console.error('No se pudo cargar el detalle de la reserva.', { status });
          this.reserva.set(null);
          this.notFound.set(status === 404);
          this.errorMessage.set(status === 404 ? '' : 'No se pudo cargar el detalle de la reserva. Verifique la conexión e intente actualizar.');
        }
      });
  }

  private loadAssignedReservationTags(codReservaValue: string, force = false): void {
    const codReserva = this.cleanText(codReservaValue);
    const normalizedCode = codReserva.toUpperCase();
    if (!codReserva) {
      this.assignedTagsReservationCode = '';
      this.assignedReservationTags.set([]);
      this.assignedTagsError.set('No se pudo identificar la reserva para consultar sus etiquetas.');
      return;
    }
    if (!force && normalizedCode === this.assignedTagsReservationCode) return;

    const requestId = ++this.assignedTagsRequestId;
    this.assignedTagsReservationCode = normalizedCode;
    this.assignedReservationTags.set([]);
    this.assignedTagsError.set('');
    this.isAssignedTagsLoading.set(true);

    this.tagsService.obtenerTagsReserva(codReserva).pipe(
      finalize(() => {
        if (requestId === this.assignedTagsRequestId) this.isAssignedTagsLoading.set(false);
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (response) => {
        if (requestId !== this.assignedTagsRequestId || normalizedCode !== this.assignedTagsReservationCode) return;
        if (!this.isSuccessfulTagResponse(response) || !Array.isArray(response.datos)) {
          this.assignedTagsError.set(
            this.cleanTagApiMessage(response?.respuesta) || 'No se pudieron cargar las etiquetas asignadas.'
          );
          return;
        }
        this.assignedReservationTags.set([...response.datos].sort((left, right) => this.compareAssignedTags(left, right)));
      },
      error: (error: unknown) => {
        if (requestId !== this.assignedTagsRequestId) return;
        this.assignedTagsError.set(
          this.getReservationTagErrorMessage(error, 'No se pudieron cargar las etiquetas asignadas.')
        );
      }
    });
  }

  private normalizeReservationTagSelections(selections: ReservaTagSeleccionado[]): ReservaTagSeleccionado[] {
    const unique = new Map<number, ReservaTagSeleccionado>();
    selections.forEach((selection) => {
      if (!unique.has(selection.tag.idTag)) {
        unique.set(selection.tag.idTag, {
          tag: selection.tag,
          observacion: selection.observacion?.trim().slice(0, 1000) || null
        });
      }
    });
    return [...unique.values()];
  }

  private validateReservationTagSelections(selections: ReservaTagSeleccionado[]): string {
    const assigned = this.assignedReservationTags();
    const assignedIds = new Set(assigned.map((tag) => tag.idTag));
    const localGroups = new Map<string, ReservaTagCatalogo>();

    for (const selection of selections) {
      const tag = selection.tag;
      if (!tag.activo || !tag.permiteAsignacionManual) {
        return `La etiqueta “${tag.nombre}” ya no está disponible para asignación manual.`;
      }
      if (assignedIds.has(tag.idTag)) {
        return `La etiqueta “${tag.nombre}” ya está asignada a la reserva.`;
      }
      const group = this.cleanText(tag.grupoExclusion).toUpperCase();
      if (!group) continue;
      const persistedConflict = assigned.find((item) =>
        item.idTag !== tag.idTag && this.cleanText(item.grupoExclusion).toUpperCase() === group
      );
      if (persistedConflict) {
        return `Retire primero la etiqueta existente “${persistedConflict.nombre}” antes de agregar “${tag.nombre}”.`;
      }
      const localConflict = localGroups.get(group);
      if (localConflict && localConflict.idTag !== tag.idTag) {
        return `Las etiquetas “${localConflict.nombre}” y “${tag.nombre}” son incompatibles.`;
      }
      localGroups.set(group, tag);
    }
    return '';
  }

  private compareAssignedTags(left: ReservaTagAsignado, right: ReservaTagAsignado): number {
    return Number(right.esAlerta) - Number(left.esAlerta)
      || right.prioridad - left.prioridad
      || left.ordenCategoria - right.ordenCategoria
      || left.nombre.localeCompare(right.nombre);
  }

  private isSuccessfulTagResponse<T>(response: ApiResponse<T> | null | undefined): boolean {
    return response?.exito === true && (response.respuesta?.startsWith('OK|') ?? false);
  }

  private cleanTagApiMessage(message: string | null | undefined): string {
    return (message ?? '').replace(/^(OK|ERROR)\|/i, '').replace(/\|/g, ' · ').trim();
  }

  private getReservationTagErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof Error && error.message) return this.cleanTagApiMessage(error.message);
    if (typeof error === 'object' && error !== null) {
      const candidate = error as { error?: { respuesta?: unknown; message?: unknown }; message?: unknown };
      const value = candidate.error?.respuesta ?? candidate.error?.message ?? candidate.message;
      if (typeof value === 'string' && value.trim()) return this.cleanTagApiMessage(value);
    }
    return fallback;
  }

  private getTagObservationUpdateErrorMessage(error: unknown): string {
    const details = error && typeof error === 'object'
      ? error as { status?: number; error?: { codigoHttp?: number } }
      : {};
    const status = Number(details.status ?? details.error?.codigoHttp ?? 0);
    if (status === 401) return 'Tu sesión no está autenticada. Inicia sesión nuevamente.';
    if (status === 403) return 'No tienes autorización para editar esta observación.';
    if (status === 404) return 'La asignación ya no existe o fue retirada. Actualiza las etiquetas.';
    if (status === 409) return 'Esta etiqueta ya no puede editarse manualmente.';
    if (status === 0) return 'No se pudo conectar con el servidor. Intenta nuevamente.';
    if (status >= 500) return 'El servidor no pudo actualizar la observación. Intenta nuevamente.';
    return 'No se pudo actualizar la observación. Verifica el contenido e intenta nuevamente.';
  }

  private escapeHtml(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  private cleanText(value: string | number | null | undefined): string {
    return (value ?? '').toString().trim();
  }
}
