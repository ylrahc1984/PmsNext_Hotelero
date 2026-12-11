import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { EMPTY, exhaustMap, firstValueFrom, forkJoin, from, fromEvent, of } from 'rxjs';
import { catchError, finalize, map, mergeMap } from 'rxjs/operators';
import Swal from 'sweetalert2';

import { AuthService } from 'src/app/core/services/auth.service';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { EmpresaContextService } from 'src/app/core/services/empresa-context.service';
import { HotelLogoService } from 'src/app/core/services/hotel-logo.service';
import { normalizePmsDateDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { ReservaTagAsignado } from 'src/app/modules/Reservas/models/reserva-tag.model';
import { ReservaTagsService } from 'src/app/modules/Reservas/services/reserva-tags.service';
import { ReservationTagListComponent } from 'src/app/modules/Reservas/components/reservation-tags/reservation-tag-list.component';

import {
  CheckInArrival,
  CheckInArrivalKpi,
  CheckInArrivalSortColumn,
  CheckInArrivalSortDirection,
  RoomingListGuest
} from './models/check-in-arrival.model';
import { CheckInArrivalsService } from './services/check-in-arrivals.service';
import { GuestRegistrationPdfService } from './services/guest-registration-pdf.service';
import { PoliticasHojaRegistroService } from '../services/politicas-hoja-registro.service';
import { RegistrationSheetLanguage } from '../models/politica-hoja-registro.model';
import { Nationality } from '../settings/nationalities/models/nationality.model';
import { WalkInOption } from '../walk-in/models/walk-in.model';
import { WalkInService } from '../walk-in/services/walk-in.service';
import {
  GuestSelfCheckinDialogComponent,
  SelfCheckInGuestSave,
  SelfCheckInOption
} from './components/guest-self-checkin-dialog/guest-self-checkin-dialog.component';
import { RoomingListDialogComponent, RoomingListDialogContext } from './components/rooming-list-dialog/rooming-list-dialog.component';

interface CheckInArrivalFilterForm {
  fechaIngreso      : string;
  agencia           : string;
  soloPendientes    : boolean;
  busqueda          : string;
}

interface PaginationOption {
  label     : string;
  value     : number;
}

type RoomingListStatus = 'LOADING' | 'COMPLETE' | 'MISSING' | 'ERROR';

@Component({
  selector: 'app-check-in-arrivals',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule, GuestSelfCheckinDialogComponent, RoomingListDialogComponent, ReservationTagListComponent],
  templateUrl: './check-in-arrivals.component.html',
  styleUrls: ['./check-in-arrivals.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CheckInArrivalsComponent implements OnInit {
  private readonly pageStorageKey = 'check-in-arrivals.current-page';
  private readonly arrivalsService = inject(CheckInArrivalsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly walkInService = inject(WalkInService);
  private readonly operationalDateService = inject(OperationalDateService);
  private readonly empresaContext = inject(EmpresaContextService);
  private readonly hotelLogoService = inject(HotelLogoService);
  private hotelLogoAttempt = 0;
  private hotelLogoKey = '';
  private readonly guestRegistrationPdf = inject(GuestRegistrationPdfService);
  private readonly politicasHojaRegistroService = inject(PoliticasHojaRegistroService);
  private readonly reservaTagsService = inject(ReservaTagsService);
  private operationalDateInput = '';

  readonly pageSizeOptions: PaginationOption[] = [
    { label: '10', value: 10 },
    { label: '20', value: 20 },
    { label: '50', value: 50 }
  ];

  readonly columns: { label: string; key: CheckInArrivalSortColumn }[] = [
    { label: 'Habitacion', key: 'numHabita' },
    { label: 'Categoria', key: 'catHabita' },
    { label: 'Reserva', key: 'codReserva' },
    { label: 'Agencia', key: 'nomAgencia' },
    { label: 'Descripcion', key: 'descripcion' },
    { label: 'Entrada', key: 'fechaIng' },
    { label: 'Salida', key: 'fechaSal' },
    { label: 'Noches', key: 'totNoches' },
    { label: 'Adultos', key: 'numPax' },
    { label: 'Ninos', key: 'numChild' },
    { label: 'Plan', key: 'codPlan' },
    { label: 'Estado', key: 'estado' }
  ];

  readonly filtersForm = this.fb.nonNullable.group<CheckInArrivalFilterForm>({
    fechaIngreso      : this.getOperationalDateInput(),
    agencia           : '',
    soloPendientes    : true,
    busqueda          : ''
  });

  readonly roomingGuestForm = this.fb.nonNullable.group({
    codNacion       : ['', Validators.required],
    tipDocu         : ['', Validators.required],
    numDocu         : ['', Validators.required],
    nombre          : ['', Validators.required],
    apellido        : ['', Validators.required],
    fecNac          : [this.formatDateInput(new Date()), Validators.required],
    sexo            : [''],
    estCivil        : [''],
    tiPax           : ['PAX', Validators.required],
    direccion       : [''],
    email           : ['', Validators.email],
    motivo          : [''],
    procede         : [''],
    mdoArribo       : ['']
  });

  readonly nationalitySearchControl = this.fb.nonNullable.control('');

  arrivals: CheckInArrival[] = [];
  filteredArrivals: CheckInArrival[] = [];
  pagedArrivals: CheckInArrival[] = [];
  kpis: CheckInArrivalKpi[] = [];
  selectedArrival: CheckInArrival | null = null;

  loading = false;
  reloading = false;
  errorMessage = '';
  page = 1;
  pageSize = 10;
  totalPages = 1;
  sortColumn: CheckInArrivalSortColumn = 'fechaIng';
  sortDirection: CheckInArrivalSortDirection = 'asc';
  activeDetailKey: string | null = null;
  activeActionsMenuKey: string | null = null;
  roomingArrival: CheckInArrival | null = null;
  roomingDialogContext: RoomingListDialogContext | null = null;
  roomingGuests: RoomingListGuest[] = [];
  roomingLoading = false;
  roomingSaving = false;
  roomingError = '';
  showRoomingForm = false;
  checkingInKey: string | null = null;
  readonly roomingStatusByRoom = new Map<string, RoomingListStatus>();
  readonly tagsByReservation = new Map<string, ReservaTagAsignado[]>();
  readonly tagLoadingReservations = new Set<string>();
  readonly tagErrorReservations = new Set<string>();
  private readonly roomingGuestsByRoom = new Map<string, RoomingListGuest[]>();
  private roomingStatusLoadId = 0;
  private tagLoadId = 0;
  documentTypes: WalkInOption[] = [];
  nationalities: Nationality[] = [];
  selfCheckinNationalities: SelfCheckInOption[] = [];
  nationalitySearchOpen = false;
  selfCheckinArrival: CheckInArrival | null = null;
  selfCheckinGuests: RoomingListGuest[] = [];
  selfCheckinSaving = false;
  selfCheckinError = '';
  private selfCheckinSavedAny = false;
  registrationPrintingKey: string | null = null;

  get hotelLogoUrl(): string {
    const candidates = this.hotelLogoService.getLogoAssetCandidates(
      this.empresaContext.empresa(),
      this.hotelLogoService.defaultSelfCheckinLogo
    );
    if (candidates[0] !== this.hotelLogoKey) {
      this.hotelLogoKey = candidates[0];
      this.hotelLogoAttempt = 0;
    }
    return candidates[Math.min(this.hotelLogoAttempt, candidates.length - 1)];
  }

  onHotelLogoError(): void {
    const candidates = this.hotelLogoService.getLogoAssetCandidates(
      this.empresaContext.empresa(),
      this.hotelLogoService.defaultSelfCheckinLogo
    );
    if (this.hotelLogoAttempt < candidates.length - 1) {
      this.hotelLogoAttempt++;
    }
  }

  ngOnInit(): void {
    this.restorePage();
    this.loadRoomingCatalogs();
    this.bindFocusRefresh();
    this.initializeOperationalDate();
  }

  buscar(preservePage = false): void {
    const filters = this.filtersForm.getRawValue();
    const fechaApi = this.formatDateApi(filters.fechaIngreso);

    this.loading = this.arrivals.length === 0;
    this.reloading = this.arrivals.length > 0;
    this.errorMessage = '';

    this.arrivalsService
      .getPendientes(fechaApi, filters.soloPendientes)
      .pipe(
        catchError((error) => {
          console.error('No se pudieron cargar los arribos pendientes.', error);
          this.errorMessage = 'No se pudieron cargar los arribos para la fecha seleccionada.';
          return of([] as CheckInArrival[]);
        }),
        finalize(() => {
          this.loading = false;
          this.reloading = false;
          this.cdr.markForCheck();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((arrivals) => {
        this.arrivals = arrivals.map((arrival) => this.normalizeArrival(arrival));
        this.loadReservationTags(this.arrivals);
        this.selectedArrival = this.arrivals[0] ?? null;
        this.activeDetailKey = null;
        if (!preservePage) this.page = 1;
        this.refreshView();
      });
  }

  limpiar(): void {
    const operationalDate = this.getOperationalDateInput();
    if (!operationalDate) {
      this.handleOperationalDateError();
      return;
    }

    this.filtersForm.setValue({
      fechaIngreso: operationalDate,
      agencia: '',
      soloPendientes: true,
      busqueda: ''
    });
    this.page = 1;
    this.buscar();
  }

  aplicarBusqueda(): void {
    this.page = 1;
    this.refreshView();
  }

  get agenciasDisponibles(): Array<{ codigo: string; etiqueta: string }> {
    const agencies = new Map<string, string>();
    for (const arrival of this.arrivals) {
      const codigo = arrival.codAgencia.trim();
      const nombre = arrival.nomAgencia.trim();
      const key = codigo || nombre;
      if (key && !agencies.has(key)) agencies.set(key, nombre ? `${codigo ? `${codigo} - ` : ''}${nombre}` : codigo);
    }
    return [...agencies].map(([codigo, etiqueta]) => ({ codigo, etiqueta }))
      .sort((left, right) => left.etiqueta.localeCompare(right.etiqueta, undefined, { sensitivity: 'base' }));
  }

  seleccionarArrival(arrival: CheckInArrival): void {
    this.selectedArrival = arrival;
    this.closeActionsMenu();
  }

  toggleObservacion(arrival: CheckInArrival): void {
    if (!this.hasObservacion(arrival)) {
      return;
    }

    this.toggleReservationDetail(arrival);
  }

  toggleReservationTags(arrival: CheckInArrival): void {
    if (!this.getReservationTags(arrival).length) {
      return;
    }

    this.toggleReservationDetail(arrival);
  }

  toggleActionsMenu(arrival: CheckInArrival): void {
    const key = this.getArrivalKey(arrival);
    this.activeActionsMenuKey = this.activeActionsMenuKey === key ? null : key;
  }

  isActionsMenuOpen(arrival: CheckInArrival): boolean {
    return this.activeActionsMenuKey === this.getArrivalKey(arrival);
  }

  closeActionsMenu(): void {
    this.activeActionsMenuKey = null;
  }

  ordenar(column: CheckInArrivalSortColumn): void {
    if (this.sortColumn === column) {
      this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortColumn = column;
      this.sortDirection = 'asc';
    }

    this.refreshView();
  }

  cambiarPageSize(value: string): void {
    this.pageSize = Number(value) || 10;
    this.page = 1;
    this.refreshView();
  }

  paginaAnterior(): void {
    if (this.page <= 1) {
      return;
    }

    this.page -= 1;
    this.persistPage();
    this.refreshPage();
  }

  paginaSiguiente(): void {
    if (this.page >= this.totalPages) {
      return;
    }

    this.page += 1;
    this.persistPage();
    this.refreshPage();
  }

  getSortIcon(column: CheckInArrivalSortColumn): string {
    if (this.sortColumn !== column) {
      return 'unfold_more';
    }

    return this.sortDirection === 'asc' ? 'keyboard_arrow_up' : 'keyboard_arrow_down';
  }

  getRangeLabel(): string {
    if (this.filteredArrivals.length === 0) {
      return '0 de 0';
    }

    const start = (this.page - 1) * this.pageSize + 1;
    const end = Math.min(this.page * this.pageSize, this.filteredArrivals.length);

    return `${start}-${end} de ${this.filteredArrivals.length}`;
  }

  isSelected(arrival: CheckInArrival): boolean {
    return !!this.selectedArrival && this.getArrivalKey(this.selectedArrival) === this.getArrivalKey(arrival);
  }

  isReservationDetailOpen(arrival: CheckInArrival): boolean {
    return this.activeDetailKey === this.getArrivalKey(arrival);
  }

  hasObservacion(arrival: CheckInArrival): boolean {
    return arrival.observacion.trim().length > 0;
  }

  getReservationTags(arrival: CheckInArrival): ReservaTagAsignado[] {
    return this.tagsByReservation.get(this.getReservationCodeKey(arrival.codReserva)) ?? [];
  }

  isReservationTagsLoading(arrival: CheckInArrival): boolean {
    return this.tagLoadingReservations.has(this.getReservationCodeKey(arrival.codReserva));
  }

  hasReservationTagsError(arrival: CheckInArrival): boolean {
    return this.tagErrorReservations.has(this.getReservationCodeKey(arrival.codReserva));
  }

  getHabitacionLabel(arrival: CheckInArrival): string {
    return this.hasHabitacion(arrival) ? arrival.numHabita : 'Sin Habitacion';
  }

  getHabitacionBadgeClass(arrival: CheckInArrival): string {
    return this.hasHabitacion(arrival) ? 'text-bg-success' : 'text-bg-danger';
  }

  getHabitacionBadgeLabel(arrival: CheckInArrival): string {
    return this.hasHabitacion(arrival) ? 'Habitacion Asignada' : 'Sin Habitacion';
  }

  getRoomingListStatus(arrival: CheckInArrival): RoomingListStatus | null {
    if (!this.hasHabitacion(arrival) || Number(arrival.procesado) === 1) return null;
    return this.roomingStatusByRoom.get(this.getRoomingKey(arrival)) ?? 'LOADING';
  }

  getRoomingListBadgeLabel(arrival: CheckInArrival): string {
    const status = this.getRoomingListStatus(arrival);
    if (status === 'COMPLETE') return 'Rooming registrado';
    if (status === 'MISSING') return 'Rooming pendiente';
    if (status === 'ERROR') return 'Rooming no verificado';
    return 'Verificando rooming';
  }

  getRoomingListBadgeClass(arrival: CheckInArrival): string {
    const status = this.getRoomingListStatus(arrival);
    if (status === 'COMPLETE') return 'rooming-status--complete';
    if (status === 'MISSING') return 'rooming-status--missing';
    if (status === 'ERROR') return 'rooming-status--error';
    return 'rooming-status--loading';
  }

  isRoomingListComplete(arrival: CheckInArrival): boolean {
    return this.getRoomingListStatus(arrival) === 'COMPLETE';
  }

  getCheckInDisabledReason(arrival: CheckInArrival): string {
    if (Number(arrival.procesado) === 1) return 'Check-In realizado';
    if (this.checkingInKey === this.getArrivalKey(arrival)) return 'Check-In en proceso';
    const dateReason = this.getCheckInDateReason(arrival);
    if (dateReason) return dateReason;
    if (!this.hasHabitacion(arrival)) return 'Debe asignar una habitación antes del Check-In';
    const roomingStatus = this.getRoomingListStatus(arrival);
    if (roomingStatus === 'MISSING') return 'Debe ingresar al menos un huésped en el rooming list';
    if (roomingStatus === 'ERROR') return 'No fue posible verificar el rooming list';
    if (roomingStatus !== 'COMPLETE') return 'Verificando el rooming list';
    return '';
  }

  formatDisplayDate(value: string): string {
    return normalizePmsDateDDMMYYYY(value) || '-';
  }

  getProcesadoBadgeClass(arrival: CheckInArrival): string {
    return Number(arrival.procesado) === 1 ? 'text-bg-primary' : 'text-bg-warning';
  }

  getProcesadoBadgeLabel(arrival: CheckInArrival): string {
    return Number(arrival.procesado) === 1 ? 'Check In realizado' : 'Pendiente';
  }

  isCheckInDisabled(arrival: CheckInArrival | null): boolean {
    return !arrival || !!this.getCheckInDisabledReason(arrival);
  }

  isCheckingIn(arrival: CheckInArrival): boolean {
    return this.checkingInKey === this.getArrivalKey(arrival);
  }

  async realizarCheckIn(reserva: CheckInArrival): Promise<void> {
    this.closeActionsMenu();
    if (Number(reserva.procesado) === 1 || this.checkingInKey === this.getArrivalKey(reserva)) return;
    const dateReason = this.getCheckInDateReason(reserva);
    if (dateReason) {
      await Swal.fire({ title: 'Fecha de ingreso no permitida', text: dateReason, icon: 'warning' });
      return;
    }
    if (!this.hasHabitacion(reserva)) {
      await Swal.fire({ title: 'Habitación requerida', text: 'Asigne una habitación antes de realizar el Check-In.', icon: 'warning' });
      return;
    }
    if (!this.isRoomingListComplete(reserva)) {
      const status = this.getRoomingListStatus(reserva);
      await Swal.fire({
        title: status === 'ERROR' ? 'Rooming list no verificado' : 'Rooming list requerido',
        text:
          status === 'ERROR'
            ? 'No fue posible verificar el rooming list. Intente consultarlo nuevamente antes del Check-In.'
            : 'Debe ingresar al menos un huésped en el rooming list antes de realizar el Check-In.',
        icon: 'warning'
      });
      return;
    }

    const fecIngreso = this.formatCheckInDate(reserva.fechaIng);
    const fecSalida = this.formatCheckInDate(reserva.fechaSal);
    if (!fecIngreso || !fecSalida) {
      await Swal.fire({ title: 'Fechas inválidas', text: 'No fue posible preparar las fechas de ingreso y salida.', icon: 'error' });
      return;
    }

    this.checkingInKey = this.getArrivalKey(reserva);
    this.cdr.markForCheck();
    let operationalDate: string;
    try {
      operationalDate = await firstValueFrom(this.operationalDateService.refresh());
    } catch {
      this.checkingInKey = null;
      this.cdr.markForCheck();
      await Swal.fire({ title: 'Fecha operativa no disponible', text: 'No se pudo verificar la fecha operativa. Intente nuevamente.', icon: 'error' });
      return;
    }

    const refreshedDateReason = this.getCheckInDateReason(reserva, operationalDate);
    if (refreshedDateReason) {
      this.checkingInKey = null;
      this.cdr.markForCheck();
      await Swal.fire({ title: 'Fecha de ingreso no permitida', text: refreshedDateReason, icon: 'warning' });
      return;
    }

    this.arrivalsService.checkIn({
      proceso: 0,
      numHabitacion: reserva.numHabita,
      categoria: reserva.catHabita,
      tipo: reserva.tipHabita,
      codReserva: reserva.codReserva,
      codAgencia: reserva.codAgencia,
      codTarifa: reserva.codTarifa,
      codPlan: reserva.codPlan,
      fecIngreso,
      fecSalida,
      totNoches: Number(reserva.totNoches) || 0,
      numPax: Number(reserva.numPax) || 0,
      numChild: Number(reserva.numChild) || 0,
      folio: reserva.folio,
      comentarios: reserva.observacion,
      operador: this.authService.getCurrentUser()?.usuario?.trim() || 'admin'
    }).pipe(
      finalize(() => { this.checkingInKey = null; this.cdr.markForCheck(); }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => {
        this.buscar(true);
      },
      error: (error) => {
        console.error('No se pudo realizar el Check-In.', error);
        void Swal.fire({ title: 'No se pudo realizar el Check-In', text: error?.error?.respuesta || error?.error?.mensaje || 'Intente nuevamente.', icon: 'error' });
      }
    });
  }

  verReserva(reserva: CheckInArrival): void {
    const codReserva = reserva.codReserva.trim();
    if (!codReserva) return;
    this.persistPage();
    void this.router.navigate(['/reservas/detalle-hospedaje', codReserva], {
      queryParams: { returnTo: 'arribos-dia' }
    });
  }

  roomingList(reserva: CheckInArrival): void {
    this.closeActionsMenu();
    this.roomingArrival = reserva;
    this.roomingGuests = [];
    this.roomingError = '';
    this.roomingDialogContext = { codReserva: reserva.codReserva, numHabita: reserva.numHabita, categoria: reserva.catHabita };
    this.cdr.markForCheck();
  }

  onRoomingGuestsLoaded(guests: RoomingListGuest[]): void {
    const arrival = this.roomingArrival;
    if (!arrival) return;
    this.roomingGuests = guests;
    this.roomingGuestsByRoom.set(this.getRoomingKey(arrival), guests);
    this.setRoomingStatus(arrival, guests.length ? 'COMPLETE' : 'MISSING');
    this.cdr.markForCheck();
  }

  openSelfCheckIn(reserva: CheckInArrival): void {
    this.closeActionsMenu();
    this.selfCheckinArrival = reserva;
    this.selfCheckinGuests = [];
    this.selfCheckinError = '';
    this.selfCheckinSavedAny = false;
    this.arrivalsService.getRoomingList(reserva.codReserva, reserva.numHabita).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (guests) => {
        if (this.selfCheckinArrival && this.getRoomingKey(this.selfCheckinArrival) === this.getRoomingKey(reserva)) {
          this.selfCheckinGuests = guests;
          this.roomingGuestsByRoom.set(this.getRoomingKey(reserva), guests);
          this.cdr.markForCheck();
        }
      },
      error: () => {
        this.selfCheckinError = 'We could not retrieve the previously registered information. Please try again.';
        this.cdr.markForCheck();
      }
    });
  }

  closeSelfCheckIn(): void {
    if (this.selfCheckinSaving) return;
    if (this.selfCheckinArrival) {
      this.setRoomingStatus(this.selfCheckinArrival, this.selfCheckinGuests.length || this.selfCheckinSavedAny ? 'COMPLETE' : 'MISSING');
    }
    this.selfCheckinArrival = null;
    this.selfCheckinGuests = [];
    this.selfCheckinError = '';
    this.selfCheckinSavedAny = false;
    this.cdr.markForCheck();
  }

  saveSelfCheckInGuest(guest: SelfCheckInGuestSave): void {
    const arrival = this.selfCheckinArrival;
    if (!arrival) return;
    const existingGuestId = guest.existingGuestId?.trim() || '';
    if (!existingGuestId) {
      this.selfCheckinError = 'We could not sync the saved guest identifier. Please reopen the registration.';
      this.cdr.markForCheck();
      return;
    }
    const request = {
      proceso: 0,
      idOpe: existingGuestId,
      codRsv: arrival.codReserva,
      numHabita: arrival.numHabita,
      codNacion: guest.codigoNacionalidad,
      tipDocu: guest.tipoDocumento,
      numDocu: guest.numeroDocumento,
      nombre: guest.nombre,
      apellido: guest.apellidos,
      fecNac: '',
      sexo: '',
      estCivil: '',
      tiPax: guest.tipoPax,
      direccion: '',
      email: guest.email,
      motivo: guest.telefono,
      procede: guest.procede,
      mdoArribo: '',
      orden: guest.orden,
      operador: this.authService.getCurrentUser()?.usuario?.trim() || 'admin'
    };

    this.selfCheckinError = '';
    this.selfCheckinSavedAny = true;
    this.applySelfCheckInGuestMutation(guest, request, { success: true, data: { idOpe: existingGuestId } });
    this.roomingGuestsByRoom.set(this.getRoomingKey(arrival), this.selfCheckinGuests);
    this.setRoomingStatus(arrival, 'COMPLETE');
    this.cdr.markForCheck();
  }

  private applySelfCheckInGuestMutation(guest: SelfCheckInGuestSave, request: {
    codRsv: string;
    numHabita: string;
    codNacion: string;
    tipDocu: string;
    numDocu: string;
    nombre: string;
    apellido: string;
    fecNac: string;
    sexo: string;
    estCivil: string;
    tiPax: string;
    direccion: string;
    email: string;
    motivo: string;
    procede: string;
    mdoArribo: string;
    orden: number;
    operador: string;
  }, response: unknown): void {
    const existingGuestId = guest.existingGuestId?.trim() || '';
    const savedGuestId = existingGuestId || this.extractRoomingMutationId(response);

    if (!savedGuestId) {
      this.roomingGuestsByRoom.delete(this.getRoomingKey(this.selfCheckinArrival!));
      return;
    }

    const updatedGuest: RoomingListGuest = {
      numInterno: savedGuestId,
      codReserva: request.codRsv,
      numHabita: request.numHabita,
      nacionalidad: request.codNacion,
      tipDocu: request.tipDocu,
      numDocu: request.numDocu,
      nombre: request.nombre,
      apellidos: request.apellido,
      fecNaci: request.fecNac,
      sexo: request.sexo,
      estCivil: request.estCivil,
      tipoPax: request.tiPax,
      direccion: request.direccion,
      email: request.email,
      motivo: request.motivo,
      procede: request.procede,
      mdoArribo: request.mdoArribo,
      orden: request.orden,
      operador: request.operador
    };

    const currentIndex = this.selfCheckinGuests.findIndex((item) =>
      item.numInterno === savedGuestId || Number(item.orden) === Number(request.orden)
    );

    if (currentIndex >= 0) {
      this.selfCheckinGuests = this.selfCheckinGuests.map((item, index) => index === currentIndex ? updatedGuest : item);
    } else {
      this.selfCheckinGuests = [...this.selfCheckinGuests, updatedGuest].sort((left, right) => Number(left.orden) - Number(right.orden));
    }
  }

  private extractRoomingMutationId(response: unknown): string {
    if (!response) return '';
    if (typeof response === 'string') {
      try {
        return this.extractRoomingMutationId(JSON.parse(response));
      } catch {
        return '';
      }
    }
    if (typeof response !== 'object') return '';
    const data = (response as { data?: { idOpe?: unknown } | null }).data;
    return typeof data?.idOpe === 'string' ? data.idOpe.trim() : '';
  }

  finishSelfCheckIn(): void {
    if (this.selfCheckinArrival) this.setRoomingStatus(this.selfCheckinArrival, 'COMPLETE');
    this.cdr.markForCheck();
  }

  get selfCheckInHotelName(): string {
    const empresa = this.empresaContext.getSnapshot();
    return empresa?.MA04_Nombre?.trim() || empresa?.MA04_RazonSocial?.trim() || 'Casa Lamia Boutique Hotel';
  }

  closeRoomingList(): void {
    if (this.roomingSaving) return;
    this.roomingDialogContext = null;
    this.roomingArrival = null;
    this.showRoomingForm = false;
    this.nationalitySearchOpen = false;
  }

  openRoomingGuestForm(): void {
    this.roomingGuestForm.reset({
      codNacion: '', tipDocu: '', numDocu: '', nombre: '', apellido: '',
      fecNac: this.formatDateInput(new Date()), sexo: '', estCivil: '', tiPax: 'PAX',
      direccion: '', email: '', motivo: '', procede: '', mdoArribo: ''
    });
    this.nationalitySearchControl.setValue('', { emitEvent: false });
    this.nationalitySearchOpen = false;
    this.showRoomingForm = true;
  }

  openNationalitySearch(): void {
    this.nationalitySearchOpen = true;
  }

  onNationalitySearchChange(value: string): void {
    this.nationalitySearchControl.setValue(value, { emitEvent: false });
    this.roomingGuestForm.controls.codNacion.setValue('');
    this.nationalitySearchOpen = true;
  }

  closeNationalitySearch(): void {
    setTimeout(() => {
      this.nationalitySearchOpen = false;
      this.cdr.markForCheck();
    }, 120);
  }

  selectNationality(nationality: Nationality): void {
    this.roomingGuestForm.controls.codNacion.setValue(nationality.CR06_Codigo);
    this.roomingGuestForm.controls.codNacion.markAsDirty();
    this.roomingGuestForm.controls.codNacion.markAsTouched();
    this.nationalitySearchControl.setValue(nationality.CR06_Descripcion, { emitEvent: false });
    this.nationalitySearchOpen = false;
  }

  filteredNationalities(): Nationality[] {
    const term = this.normalizeText(this.nationalitySearchControl.value);

    if (!term) {
      return this.nationalities.slice(0, 25);
    }

    return this.nationalities
      .filter((nationality) =>
        [nationality.CR06_Codigo, nationality.CR06_Descripcion]
          .some((field) => this.normalizeText(field).includes(term))
      )
      .slice(0, 25);
  }

  saveRoomingGuest(): void {
    const arrival = this.roomingArrival;
    if (!arrival || this.roomingGuestForm.invalid || this.roomingSaving) {
      this.roomingGuestForm.markAllAsTouched();
      return;
    }
    const value = this.roomingGuestForm.getRawValue();
    const operador = this.authService.getCurrentUser()?.usuario?.trim() || 'admin';
    this.roomingSaving = true;
    this.roomingError = '';
    this.arrivalsService.addRoomingListGuest({
      proceso: 0, idOpe: '', codRsv: arrival.codReserva, numHabita: arrival.numHabita,
      ...value, fecNac: this.formatDateApi(value.fecNac), orden: this.roomingGuests.length + 1, operador
    }).pipe(
      finalize(() => { this.roomingSaving = false; this.cdr.markForCheck(); }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => { this.openRoomingGuestForm(); this.loadRoomingList(); },
      error: () => { this.roomingError = 'No se pudo guardar el huésped.'; this.cdr.markForCheck(); }
    });
  }

  async deleteRoomingGuest(guest: RoomingListGuest): Promise<void> {
    if (!this.roomingArrival || this.roomingSaving) return;
    const result = await Swal.fire({
      title: 'Eliminar huésped', text: `${guest.nombre} ${guest.apellidos}`, icon: 'warning',
      showCancelButton: true, confirmButtonText: 'Eliminar', cancelButtonText: 'Cancelar', confirmButtonColor: '#dc3545',
      customClass: { container: 'next-confirm-container' }
    });
    if (!result.isConfirmed || !this.roomingArrival) return;
    this.roomingSaving = true;
    this.arrivalsService.deleteRoomingListGuest(guest.numInterno, this.roomingArrival.codReserva).pipe(
      finalize(() => { this.roomingSaving = false; this.cdr.markForCheck(); }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => this.loadRoomingList(),
      error: () => { this.roomingError = 'No se pudo eliminar el huésped.'; this.cdr.markForCheck(); }
    });
  }

  trackByRoomingGuest(_: number, guest: RoomingListGuest): string {
    return guest.numInterno;
  }

  private loadRoomingList(): void {
    const arrival = this.roomingArrival;
    if (!arrival) return;
    this.roomingLoading = true;
    this.roomingError = '';
    this.arrivalsService.getRoomingList(arrival.codReserva, arrival.numHabita).pipe(
      finalize(() => { this.roomingLoading = false; this.cdr.markForCheck(); }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (guests) => {
        this.roomingGuests = guests;
        this.roomingGuestsByRoom.set(this.getRoomingKey(arrival), guests);
        this.setRoomingStatus(arrival, guests.length > 0 ? 'COMPLETE' : 'MISSING');
        this.cdr.markForCheck();
      },
      error: () => {
        this.roomingError = 'No se pudo consultar el rooming list.';
        this.setRoomingStatus(arrival, 'ERROR');
        this.cdr.markForCheck();
      }
    });
  }

  private loadRoomingStatuses(arrivals: CheckInArrival[]): void {
    const loadId = ++this.roomingStatusLoadId;
    this.roomingStatusByRoom.clear();
    this.roomingGuestsByRoom.clear();
    const uniqueRooms = [
      ...new Map(
        arrivals
          .filter((arrival) => this.hasHabitacion(arrival) && Number(arrival.procesado) !== 1)
          .map((arrival) => [this.getRoomingKey(arrival), arrival])
      ).values()
    ];
    uniqueRooms.forEach((arrival) => this.setRoomingStatus(arrival, 'LOADING'));
    if (!uniqueRooms.length) {
      this.cdr.markForCheck();
      return;
    }

    from(uniqueRooms)
      .pipe(
        mergeMap(
          (arrival) =>
            this.arrivalsService.getRoomingList(arrival.codReserva, arrival.numHabita, true).pipe(
              map((guests) => ({ arrival, guests, status: guests.length > 0 ? 'COMPLETE' : 'MISSING' }) as const),
              catchError(() => of({ arrival, guests: null, status: 'ERROR' } as const))
            ),
          5
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ arrival, guests, status }) => {
        if (loadId !== this.roomingStatusLoadId) return;
        if (guests) this.roomingGuestsByRoom.set(this.getRoomingKey(arrival), guests);
        this.setRoomingStatus(arrival, status);
        this.cdr.markForCheck();
      });
  }

  private loadReservationTags(arrivals: CheckInArrival[]): void {
    const loadId = ++this.tagLoadId;
    this.tagsByReservation.clear();
    this.tagLoadingReservations.clear();
    this.tagErrorReservations.clear();

    const reservationCodes = [...new Map(
      arrivals
        .map((arrival) => arrival.codReserva.trim())
        .filter(Boolean)
        .map((code) => [this.getReservationCodeKey(code), code])
    ).values()];

    reservationCodes.forEach((code) => this.tagLoadingReservations.add(this.getReservationCodeKey(code)));
    if (!reservationCodes.length) {
      this.cdr.markForCheck();
      return;
    }

    from(reservationCodes)
      .pipe(
        mergeMap(
          (code) => this.reservaTagsService.obtenerTagsReserva(code).pipe(
            map((response) => ({
              code,
              tags: response?.exito && Array.isArray(response.datos)
                ? [...response.datos].sort((left, right) => this.compareReservationTags(left, right))
                : null
            })),
            catchError(() => of({ code, tags: null }))
          ),
          5
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ code, tags }) => {
        if (loadId !== this.tagLoadId) return;
        const key = this.getReservationCodeKey(code);
        this.tagLoadingReservations.delete(key);
        if (tags) {
          this.tagsByReservation.set(key, tags);
        } else {
          this.tagErrorReservations.add(key);
        }
        this.cdr.markForCheck();
      });
  }

  private setRoomingStatus(arrival: CheckInArrival, status: RoomingListStatus): void {
    this.roomingStatusByRoom.set(this.getRoomingKey(arrival), status);
  }

  private loadRoomingCatalogs(): void {
    forkJoin({
      documentTypes: this.walkInService.getTiposDocumento().pipe(catchError(() => of([] as WalkInOption[]))),
      nationalities: this.walkInService.getNacionalidades().pipe(catchError(() => of([] as Nationality[])))
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(({ documentTypes, nationalities }) => {
      this.documentTypes = documentTypes;
      this.nationalities = nationalities;
      this.selfCheckinNationalities = nationalities.map((item) => ({
        codigo: item.CR06_Codigo,
        descripcion: item.CR06_Descripcion
      }));
      this.cdr.markForCheck();
    });
  }

  async generarHojaRegistro(reserva: CheckInArrival): Promise<void> {
    this.closeActionsMenu();
    if (this.registrationPrintingKey === this.getArrivalKey(reserva)) return;

    const language = await this.seleccionarIdiomaHojaRegistro();
    if (!language) return;

    await this.generarHojaRegistroIdioma(reserva, language);
  }

  private async seleccionarIdiomaHojaRegistro(): Promise<RegistrationSheetLanguage | null> {
    const result = await Swal.fire({
      title: 'Idioma de la hoja de registro',
      text: 'Seleccione el idioma del documento que desea generar.',
      icon: 'question',
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: 'Español',
      denyButtonText: 'English',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#0d6efd',
      denyButtonColor: '#64748b',
      cancelButtonColor: '#94a3b8',
      reverseButtons: true
    });

    if (result.isConfirmed) return 'ES';
    if (result.isDenied) return 'EN';
    return null;
  }

  private async generarHojaRegistroIdioma(
    reserva: CheckInArrival,
    language: RegistrationSheetLanguage
  ): Promise<void> {
    const arrivalKey = this.getArrivalKey(reserva);
    if (this.registrationPrintingKey === arrivalKey) return;

    const printWindow = this.guestRegistrationPdf.reservePrintWindow();
    this.registrationPrintingKey = arrivalKey;
    this.cdr.markForCheck();

    try {
      const roomKey = this.getRoomingKey(reserva);
      const cachedGuests = this.roomingGuestsByRoom.get(roomKey);
      const [guests, policies] = await Promise.all([
        cachedGuests
          ? Promise.resolve(cachedGuests)
          : firstValueFrom(
            this.arrivalsService.getRoomingList(reserva.codReserva, reserva.numHabita).pipe(
              takeUntilDestroyed(this.destroyRef)
            )
          ),
        firstValueFrom(this.politicasHojaRegistroService.getActive(language))
      ]);
      if (!cachedGuests) this.roomingGuestsByRoom.set(roomKey, guests);

      await this.guestRegistrationPdf.printRegistrationForm(language, reserva, guests, policies, { printWindow });
    } catch (error) {
      console.error('No se pudo imprimir la hoja de registro.', error);
      if (printWindow && !printWindow.closed) printWindow.close();
      await Swal.fire({
        title: 'No se pudo imprimir',
        text: 'No fue posible preparar la hoja de registro. Intente nuevamente.',
        icon: 'error',
        confirmButtonText: 'Aceptar'
      });
    } finally {
      this.registrationPrintingKey = null;
      this.cdr.markForCheck();
    }
  }

  isRegistrationPrinting(arrival: CheckInArrival): boolean {
    return this.registrationPrintingKey === this.getArrivalKey(arrival);
  }

  imprimirArribos(): void {
    console.log('Imprimir Arribos', this.filteredArrivals);
  }

  asignarHabitacion(reserva: CheckInArrival): void {
    console.log('Asignar Habitacion', reserva);
  }

  volverRoomRack(): void {
    this.router.navigate(['/front-desk/room-rack']);
  }

  trackByReserva(_: number, arrival: CheckInArrival): string {
    return this.getArrivalKey(arrival);
  }

  trackByKpi(_: number, kpi: CheckInArrivalKpi): string {
    return kpi.label;
  }

  trackByColumn(_: number, column: { key: CheckInArrivalSortColumn }): string {
    return column.key;
  }

  private refreshView(): void {
    this.closeActionsMenu();
    this.filteredArrivals = this.sortArrivals(this.filterArrivals(this.arrivals));
    this.kpis = this.buildKpis(this.filteredArrivals);
    this.totalPages = Math.max(1, Math.ceil(this.filteredArrivals.length / this.pageSize));
    this.page = Math.min(this.page, this.totalPages);
    this.persistPage();
    this.refreshPage();
    this.syncSelectedArrival();
  }

  private refreshPage(): void {
    const start = (this.page - 1) * this.pageSize;
    this.pagedArrivals = this.filteredArrivals.slice(start, start + this.pageSize);
    this.loadRoomingStatuses(this.pagedArrivals);
  }

  private restorePage(): void {
    const storedPage = Number(sessionStorage.getItem(this.pageStorageKey));
    if (Number.isInteger(storedPage) && storedPage > 0) this.page = storedPage;
  }

  private persistPage(): void {
    sessionStorage.setItem(this.pageStorageKey, String(this.page));
  }

  private syncSelectedArrival(): void {
    if (!this.selectedArrival) {
      this.selectedArrival = this.filteredArrivals[0] ?? null;
      return;
    }

    const selectedKey = this.getArrivalKey(this.selectedArrival);
    this.selectedArrival = this.filteredArrivals.find((arrival) => this.getArrivalKey(arrival) === selectedKey) ?? this.filteredArrivals[0] ?? null;
  }

  private getArrivalKey(arrival: CheckInArrival): string {
    return `${arrival.codReserva}-${arrival.numHabita}-${arrival.folio}`;
  }

  private getReservationCodeKey(codReserva: string): string {
    return codReserva.trim().toUpperCase();
  }

  private toggleReservationDetail(arrival: CheckInArrival): void {
    const key = this.getArrivalKey(arrival);
    this.activeDetailKey = this.activeDetailKey === key ? null : key;
  }

  private compareReservationTags(left: ReservaTagAsignado, right: ReservaTagAsignado): number {
    return Number(right.esAlerta) - Number(left.esAlerta)
      || right.prioridad - left.prioridad
      || left.ordenCategoria - right.ordenCategoria
      || left.nombre.localeCompare(right.nombre);
  }

  private getRoomingKey(arrival: CheckInArrival): string {
    return `${arrival.codReserva.trim().toUpperCase()}-${arrival.numHabita.trim().toUpperCase()}`;
  }

  private filterArrivals(arrivals: CheckInArrival[]): CheckInArrival[] {
    const term = this.normalizeText(this.filtersForm.controls.busqueda.value);
    const selectedAgency = this.filtersForm.controls.agencia.value.trim();

    if (!term && !selectedAgency) {
      return arrivals;
    }

    return arrivals.filter((arrival) => {
      const arrivalAgency = arrival.codAgencia.trim() || arrival.nomAgencia.trim();
      if (selectedAgency && arrivalAgency !== selectedAgency) return false;
      if (!term) return true;

      const searchable = [
        arrival.numHabita,
        arrival.codReserva,
        arrival.codAgencia,
        arrival.nomAgencia,
        arrival.descripcion
      ].map((value) => this.normalizeText(value));

      return searchable.some((value) => value.includes(term));
    });
  }

  private sortArrivals(arrivals: CheckInArrival[]): CheckInArrival[] {
    return [...arrivals].sort((left, right) => {
      const leftValue = this.getSortValue(left, this.sortColumn);
      const rightValue = this.getSortValue(right, this.sortColumn);
      const result = leftValue.localeCompare(rightValue, undefined, { numeric: true, sensitivity: 'base' });

      return this.sortDirection === 'asc' ? result : result * -1;
    });
  }

  private getSortValue(arrival: CheckInArrival, column: CheckInArrivalSortColumn): string {
    if (column === 'fechaIng' || column === 'fechaSal') {
      return toPmsDateInputValue(arrival[column]);
    }
    const value = arrival[column];
    return value == null ? '' : String(value);
  }

  private buildKpis(arrivals: CheckInArrival[]): CheckInArrivalKpi[] {
    const habitacionesAsignadas = arrivals.filter((arrival) => this.hasHabitacion(arrival)).length;
    const habitacionesPendientes = arrivals.length - habitacionesAsignadas;

    return [
      { label: 'Arribos del dia', value: arrivals.length, icon: 'flight_land', accent: 'primary' },
      { label: 'Habitaciones asignadas', value: habitacionesAsignadas, icon: 'hotel', accent: 'green' },
      { label: 'Habitaciones pendientes', value: habitacionesPendientes, icon: 'meeting_room', accent: 'amber' },
      { label: 'Pax Adultos', value: this.sumNumeric(arrivals, 'numPax'), icon: 'groups', accent: 'blue' },
      { label: 'Ninos', value: this.sumNumeric(arrivals, 'numChild'), icon: 'child_care', accent: 'burgundy' },
      { label: 'Reservas sin habitacion', value: habitacionesPendientes, icon: 'event_busy', accent: 'muted' }
    ];
  }

  private sumNumeric(arrivals: CheckInArrival[], key: 'numPax' | 'numChild'): number {
    return arrivals.reduce((total, arrival) => total + (Number(arrival[key]) || 0), 0);
  }

  private hasHabitacion(arrival: CheckInArrival): boolean {
    const habitacion = arrival.numHabita.trim().toUpperCase();
    return habitacion.length > 0 && !habitacion.startsWith('HB');
  }

  private normalizeArrival(arrival: CheckInArrival): CheckInArrival {
    return {
      ...arrival,
      numHabita: this.toStringValue(arrival.numHabita),
      catHabita: this.toStringValue(arrival.catHabita),
      tipHabita: this.toStringValue(arrival.tipHabita),
      codReserva: this.toStringValue(arrival.codReserva),
      codTarifa: this.toStringValue(arrival.codTarifa),
      codPlan: this.toStringValue(arrival.codPlan),
      descripcion: this.toStringValue(arrival.descripcion),
      fechaIng: normalizePmsDateDDMMYYYY(arrival.fechaIng),
      fechaSal: normalizePmsDateDDMMYYYY(arrival.fechaSal),
      procesado: Number(arrival.procesado) || 0,
      numPax: Number(arrival.numPax) || 0,
      numChild: Number(arrival.numChild) || 0,
      cpl: Number(arrival.cpl) || 0,
      totNoches: Number(arrival.totNoches) || 0,
      totDias: Number(arrival.totDias) || 0,
      folio: this.toStringValue(arrival.folio),
      estado: this.toStringValue(arrival.estado),
      codAgencia: this.toStringValue(arrival.codAgencia),
      nomAgencia: this.toStringValue(arrival.nomAgencia),
      observacion: this.toStringValue(arrival.observacion)
    };
  }

  private toStringValue(value: unknown): string {
    return value == null ? '' : String(value).trim();
  }

  private normalizeText(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  private formatDateInput(date: Date): string {
    return toPmsDateInputValue(date);
  }

  private formatDateApi(value: string): string {
    return normalizePmsDateDDMMYYYY(value);
  }

  private formatCheckInDate(value: string): string {
    return normalizePmsDateDDMMYYYY(value);
  }

  private getCheckInDateReason(reserva: CheckInArrival, operationalDate = this.operationalDateService.operationalDate()): string {
    const arrivalDate = this.formatCheckInDate(reserva.fechaIng);
    const currentDate = this.formatCheckInDate(operationalDate);
    if (!currentDate) return 'No se puede realizar el Check-In sin una fecha operativa válida.';
    if (!arrivalDate) return 'La fecha de ingreso de la reserva no es válida.';
    if (arrivalDate !== currentDate) {
      return `La fecha de ingreso de la reserva (${arrivalDate}) debe coincidir con la fecha operativa (${currentDate}).`;
    }
    return '';
  }

  private initializeOperationalDate(): void {
    this.loading = true;
    this.operationalDateService
      .ensureLoaded()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (operationalDate) => {
          const inputDate = toPmsDateInputValue(operationalDate);
          if (!inputDate) {
            this.handleOperationalDateError();
            return;
          }

          this.operationalDateInput = inputDate;
          this.filtersForm.controls.fechaIngreso.setValue(inputDate, { emitEvent: false });
          this.buscar(true);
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
              this.errorMessage = 'No se pudo actualizar la fecha operativa al recuperar el foco.';
              this.cdr.markForCheck();
              return EMPTY;
            })
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((operationalDate) => {
        const refreshedInputDate = toPmsDateInputValue(operationalDate);
        if (!refreshedInputDate) {
          this.handleOperationalDateError();
          return;
        }

        const selectedDate = this.filtersForm.controls.fechaIngreso.value;
        if (!selectedDate || selectedDate === this.operationalDateInput) {
          this.filtersForm.controls.fechaIngreso.setValue(refreshedInputDate, { emitEvent: false });
        }
        this.operationalDateInput = refreshedInputDate;
        this.buscar(true);
      });
  }

  private getOperationalDateInput(): string {
    return toPmsDateInputValue(this.operationalDateService.operationalDate());
  }

  private handleOperationalDateError(): void {
    this.loading = false;
    this.reloading = false;
    this.errorMessage = 'No se pudo obtener la fecha operativa para consultar los arribos.';
    this.arrivals = [];
    this.selectedArrival = null;
    this.refreshView();
    this.cdr.markForCheck();
  }

  private escapeHtml(value: string): string {
    return (value || '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character] || character);
  }
}
