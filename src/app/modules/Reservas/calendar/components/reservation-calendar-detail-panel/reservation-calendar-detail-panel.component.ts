import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  signal
} from '@angular/core';
import { finalize, Subscription } from 'rxjs';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgbDatepickerModule, NgbDateStruct } from '@ng-bootstrap/ng-bootstrap';

import { OperationalAction } from 'src/app/core/models/operational-context.model';
import { OperationalPolicyService } from 'src/app/core/services/operational-policy.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { addPmsCalendarDays, differenceInPmsCalendarDays, normalizePmsDateDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { CalendarReservation } from '../../interfaces/calendar.interface';
import { isCheckedInCalendarReservation } from '../../utils/calendar-reservation.util';
import { ReservaTagAsignado } from '../../../models/reserva-tag.model';
import { ReservaTagsService } from '../../../services/reserva-tags.service';
import { ReservaContactoService } from '../../../services/reserva-contacto.service';
import { GuardarReservaContactoRequest } from '../../../models/reserva-contacto.model';
import { ReservationTagListComponent } from '../../../components/reservation-tags/reservation-tag-list.component';
import { GuestPortalAdminCardComponent } from '../../../components/guest-portal-admin/guest-portal-admin-card.component';
import { GuestDigitalFileDialogComponent } from '../../../components/guest-digital-file-dialog/guest-digital-file-dialog.component';
import { RoomingListV2AdminDialogComponent } from '../../../rooming-list-v2/components/rooming-list-v2-admin-dialog/rooming-list-v2-admin-dialog.component';
import { RoomingListV2DialogContext } from '../../../rooming-list-v2/models/rooming-list-v2.model';
import {
  ReservationCompleteDisplayEntry,
  ReservationCompleteRecord,
  ReservationCompleteResponse
} from './reservation-complete.model';
import { ReservationCompleteService } from './reservation-complete.service';

const BREAKDOWN_HIDDEN_FIELDS = new Set([
  'prV06_FechaIng',
  'prV06_FechaSal',
  'prV06_Procesado',
  'prV06_IDDesglose',
  'prV06_Orden',
  'prV06_HabOrigen',
  'prV06_Operador',
  'prV06_Cpl',
  'prV06_TipHabita'
]);

const DETAIL_HIDDEN_FIELDS = new Set([
  'prV01_CodAgencia',
  'prV01_CodTarifa',
  'prV01_TCambio',
  'prV01_Estado',
  'prV01_Procesado',
  'prV01_Directo'
]);

const HEADER_HIDDEN_FIELDS = new Set([
  'prV01_CodReserva',
  'mR01_NomAgencia',
  'prV01_CodPlan',
  'prV01_FecIngresa',
  'prV01_FecSalida',
  'prV01_FecConfirma',
  'prV01_FecPrepago',
  'prV01_FecAnulada'
]);

const HEADER_FIELD_ORDER = [
  'mR03_NomTarifa',
  'mR06_PlanAlimenticio',
  'prV01_FecCreacion',
  'prV01_FecConfirma',
  'prV01_FecPrepago',
  'prV01_FecAnulada',
  'prV01_NochesDias',
  'prV01_Descripcion',
  'prV01_Folio',
  'prV01_Moneda',
  'prV01_TotalRsv',
  'prV01_Observacion'
];

const BREAKDOWN_FIELD_ORDER = [
  'prV06_NumHabita',
  'prV06_CatHabita',
  'prV06_NumPax',
  'prV06_NumChild'
];

@Component({
  selector: 'app-reservation-calendar-detail-panel',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, NgbDatepickerModule, ReservationTagListComponent, GuestPortalAdminCardComponent, RoomingListV2AdminDialogComponent, GuestDigitalFileDialogComponent],
  templateUrl: './reservation-calendar-detail-panel.component.html',
  styleUrls: ['./reservation-calendar-detail-panel.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ReservationCalendarDetailPanelComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) reservation!: CalendarReservation;
  @Input() canEdit = false;
  @Input() canAssign = false;
  @Input() canMoveToTray = false;
  @Input() canUnassign = false;
  @Input() canChangeDeparture = false;
  @Input() departureChangeBusy = false;
  @Input() operationalDate = '';

  @Output() closed = new EventEmitter<void>();
  @Output() editRequested = new EventEmitter<void>();
  @Output() assignRequested = new EventEmitter<void>();
  @Output() moveToTrayRequested = new EventEmitter<void>();
  @Output() unassignRequested = new EventEmitter<void>();
  @Output() departureChangeRequested = new EventEmitter<string>();
  @Output() checkoutRequested = new EventEmitter<void>();

  readonly detail = signal<ReservationCompleteResponse | null>(null);
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly tags = signal<ReservaTagAsignado[]>([]);
  readonly tagsLoading = signal(false);
  readonly tagsError = signal(false);
  readonly roomingDialogContext = signal<RoomingListV2DialogContext | null>(null);
  readonly guestDigitalFileContext = signal<{ codReserva: string; idDesglose: string; numHabita: string } | null>(null);
  readonly editingContact = signal(false);
  readonly savingContact = signal(false);
  readonly contactPhonePrefix = signal('+506');
  readonly editingDeparture = signal(false);
  readonly proposedDeparture = signal('');
  readonly departureError = signal('');
  readonly contactPhoneCountries = [
    { label: 'Costa Rica (+506)', prefix: '+506' },
    { label: 'Estados Unidos / Canadá (+1)', prefix: '+1' },
    { label: 'México (+52)', prefix: '+52' },
    { label: 'Nicaragua (+505)', prefix: '+505' },
    { label: 'Panamá (+507)', prefix: '+507' },
    { label: 'El Salvador (+503)', prefix: '+503' },
    { label: 'Honduras (+504)', prefix: '+504' },
    { label: 'Guatemala (+502)', prefix: '+502' },
    { label: 'Colombia (+57)', prefix: '+57' },
    { label: 'Venezuela (+58)', prefix: '+58' },
    { label: 'Bolivia (+591)', prefix: '+591' },
    { label: 'Brasil (+55)', prefix: '+55' },
    { label: 'Argentina (+54)', prefix: '+54' },
    { label: 'Chile (+56)', prefix: '+56' },
    { label: 'Perú (+51)', prefix: '+51' },
    { label: 'Ecuador (+593)', prefix: '+593' },
    { label: 'Uruguay (+598)', prefix: '+598' },
    { label: 'Paraguay (+595)', prefix: '+595' },
    { label: 'Cuba (+53)', prefix: '+53' },
    { label: 'España (+34)', prefix: '+34' },
    { label: 'Portugal (+351)', prefix: '+351' },
    { label: 'Italia (+39)', prefix: '+39' },
    { label: 'Países Bajos (+31)', prefix: '+31' },
    { label: 'Suiza (+41)', prefix: '+41' },
    { label: 'Reino Unido (+44)', prefix: '+44' },
    { label: 'Francia (+33)', prefix: '+33' },
    { label: 'Alemania (+49)', prefix: '+49' },
    { label: 'Australia (+61)', prefix: '+61' },
    { label: 'Nueva Zelanda (+64)', prefix: '+64' },
    { label: 'Japón (+81)', prefix: '+81' },
    { label: 'China (+86)', prefix: '+86' },
    { label: 'India (+91)', prefix: '+91' },
    { label: 'Emiratos Árabes Unidos (+971)', prefix: '+971' },
    { label: 'Rusia (+7)', prefix: '+7' }
  ];
  readonly contactForm = new FormGroup({
    nombre: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(150)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.email, Validators.maxLength(254)] }),
    telefono: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(25), Validators.pattern(/^[0-9()\-\s]*$/)] })
  });

  private request?: Subscription;
  private tagsRequest?: Subscription;
  private contactSaveRequest?: Subscription;

  constructor(
    private readonly reservationCompleteService: ReservationCompleteService,
    private readonly reservaTagsService: ReservaTagsService,
    private readonly reservaContactoService: ReservaContactoService,
    private readonly operationalPolicy: OperationalPolicyService,
    private readonly toastService: ToastService
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['reservation']) {
      this.editingDeparture.set(false);
      this.proposedDeparture.set('');
      this.departureError.set('');
      this.loadDetail();
      this.loadTags();
    }
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
    this.tagsRequest?.unsubscribe();
    this.contactSaveRequest?.unsubscribe();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.departureChangeBusy) return;
    if (this.editingDeparture()) {
      this.cancelDepartureEdit();
      return;
    }
    this.close();
  }

  close(): void {
    if (this.departureChangeBusy) return;
    this.closed.emit();
  }

  startDepartureEdit(): void {
    if (!this.canChangeDeparture || this.departureChangeBusy) return;
    this.proposedDeparture.set(this.reservation.endDate);
    this.departureError.set('');
    this.editingDeparture.set(true);
  }

  cancelDepartureEdit(): void {
    if (this.departureChangeBusy) return;
    this.editingDeparture.set(false);
    this.proposedDeparture.set('');
    this.departureError.set('');
  }

  departureMinimum(): NgbDateStruct | null {
    const nextDate = addPmsCalendarDays(this.operationalDate, 1);
    const isoDate = toPmsDateInputValue(nextDate);
    return isoDate ? this.departureDateStruct(isoDate) : null;
  }

  departureDateStruct(value: string): NgbDateStruct {
    const [year, month, day] = value.split('-').map(Number);
    return { year, month, day };
  }

  formatDepartureDate(value: string): string {
    return normalizePmsDateDDMMYYYY(value);
  }

  selectDepartureDate(date: NgbDateStruct): void {
    this.proposedDeparture.set(`${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`);
    this.departureError.set('');
  }

  proposedNightsDifference(): number {
    return differenceInPmsCalendarDays(this.reservation.endDate, this.proposedDeparture()) ?? 0;
  }

  requestDepartureChange(): void {
    if (!this.canChangeDeparture || this.departureChangeBusy) return;
    const proposed = this.proposedDeparture();
    if (!proposed || proposed <= this.operationalDate) {
      this.departureError.set('La nueva salida debe ser posterior a la fecha operativa. Para salir hoy, utilice Check-out.');
      return;
    }
    if ((differenceInPmsCalendarDays(this.reservation.startDate, proposed) ?? 0) < 1) {
      this.departureError.set('La estancia debe conservar al menos una noche.');
      return;
    }
    if (proposed === this.reservation.endDate) {
      this.departureError.set('Seleccione una fecha distinta a la salida actual.');
      return;
    }
    this.departureChangeRequested.emit(proposed);
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.close();
    }
  }

  retry(): void {
    this.loadDetail();
  }

  requestMoveToTray(): void {
    this.moveToTrayRequested.emit();
  }

  requestUnassign(): void {
    if (this.canUnassign) {
      this.unassignRequested.emit();
    }
  }

  requestEdit(): void {
    if (this.canEditReservation()) {
      this.editRequested.emit();
    }
  }

  requestAssign(): void {
    if (this.canAssign) {
      this.assignRequested.emit();
    }
  }

  async manageGuests(record: ReservationCompleteRecord): Promise<void> {
    const state = (this.detail()?.encabezado?.['prV01_Estado']?.toString() || this.reservation?.reservationState || '').trim().toUpperCase();
    if (['ANU', 'CANCELADO', 'CHK', 'IN', 'CHECK IN'].includes(state)) {
      this.toastService.info('La reserva se encuentra en modo de solo lectura.', 4000, 'Rooming List');
      return;
    }
    if (!(await this.operationalPolicy.require(OperationalAction.UpdateOperation))) return;
    const codReserva = this.reservation?.reservationCode?.trim() ?? '';
    const idDesglose = this.breakdownId(record);
    if (!codReserva || !idDesglose) {
      this.toastService.error('No se puede administrar la estancia porque falta su IdDesglose.', 5000, 'Rooming List');
      return;
    }
    this.roomingDialogContext.set({
      codReserva,
      idDesglose,
      numHabita: this.recordValue(record, 'prV06_NumHabita'),
      categoria: this.recordValue(record, 'prV06_CatHabita'),
      tipoHabita: this.recordValue(record, 'prV06_TipHabita'),
      fechaIngreso: this.breakdownDate(record, 'prV06_FechaIng'),
      fechaSalida: this.breakdownDate(record, 'prV06_FechaSal'),
      numPax: this.numericRecordValue(record, 'prV06_NumPax'),
      numChild: this.numericRecordValue(record, 'prV06_NumChild')
    });
  }

  viewGuestFile(record: ReservationCompleteRecord): void {
    const codReserva = this.reservation?.reservationCode?.trim() ?? '';
    const idDesglose = this.breakdownId(record);
    if (!codReserva || !idDesglose) {
      this.toastService.error('No se puede abrir el expediente porque falta el identificador de la estancia.', 5000, 'Expediente digital');
      return;
    }
    this.guestDigitalFileContext.set({ codReserva, idDesglose, numHabita: this.recordValue(record, 'prV06_NumHabita') });
  }

  closeRoomingList(): void { this.roomingDialogContext.set(null); }
  closeGuestDigitalFile(): void { this.guestDigitalFileContext.set(null); }

  async editReservationContact(): Promise<void> {
    const code = this.reservation?.reservationCode?.trim();
    if (!code || this.savingContact() || !(await this.operationalPolicy.require(OperationalAction.UpdateOperation))) return;

    const contact = this.detail()?.contactos?.[0];
    const fullPhone = contact?.prV19_Telefono?.trim() ?? '';
    const matchingCountry = [...this.contactPhoneCountries]
      .sort((left, right) => right.prefix.length - left.prefix.length)
      .find((country) => fullPhone.startsWith(country.prefix));
    const unknownPrefix = fullPhone.match(/^(\+\d{1,3})(?:\s+|$)/)?.[1];
    const prefix = matchingCountry?.prefix ?? unknownPrefix ?? '+506';
    if (!matchingCountry && unknownPrefix && !this.contactPhoneCountries.some((country) => country.prefix === unknownPrefix)) {
      this.contactPhoneCountries.push({ label: `Otro país (${unknownPrefix})`, prefix: unknownPrefix });
    }

    this.contactPhonePrefix.set(prefix);
    this.contactForm.reset({
      nombre: contact?.prV19_Nombre?.trim() ?? '',
      email: contact?.prV19_Email?.trim() ?? '',
      telefono: matchingCountry
        ? fullPhone.slice(matchingCountry.prefix.length).trim()
        : unknownPrefix
          ? fullPhone.slice(unknownPrefix.length).trim()
          : fullPhone
    });
    this.editingContact.set(true);
  }

  cancelContactEdit(): void {
    if (this.savingContact()) return;
    this.contactForm.reset({ nombre: '', email: '', telefono: '' });
    this.editingContact.set(false);
  }

  selectContactPhonePrefix(event: Event): void {
    this.contactPhonePrefix.set((event.target as HTMLSelectElement).value || '+506');
  }

  saveReservationContact(): void {
    const code = this.reservation?.reservationCode?.trim();
    if (!code || this.savingContact()) return;
    const name = this.contactForm.controls.nombre.value.trim();
    if (!name) {
      this.contactForm.controls.nombre.markAsTouched();
      this.contactForm.controls.nombre.setErrors({ required: true });
    }
    this.contactForm.markAllAsTouched();
    if (!name || this.contactForm.invalid) return;

    const email = this.contactForm.controls.email.value.trim();
    const phoneDigits = this.contactForm.controls.telefono.value.trim();
    const request: GuardarReservaContactoRequest = {
      nombre: name,
      email: email || null,
      telefono: phoneDigits ? `${this.contactPhonePrefix()} ${phoneDigits}`.trim() : null
    };

    this.savingContact.set(true);
    this.contactSaveRequest = this.reservaContactoService
      .guardarContactoReserva(code, request)
      .pipe(finalize(() => this.savingContact.set(false)))
      .subscribe({
        next: (response) => {
          if (!response?.success) {
            this.toastService.error(response?.message || 'No se pudo actualizar el contacto de la reserva.', 5000, 'Contacto');
            return;
          }
          const savedContact = response.data;
          const updatedContact = {
            prV19_Nombre: savedContact?.nombre || request.nombre,
            prV19_Email: savedContact?.email ?? request.email,
            prV19_Telefono: savedContact?.telefono ?? request.telefono
          };
          this.detail.update((current) => current ? { ...current, contactos: [updatedContact] } : current);
          this.editingContact.set(false);
          this.toastService.success('Contacto de la reserva actualizado correctamente.', 4000, 'Contacto');
        },
        error: (error) => this.toastService.error(this.resolveErrorMessage(error), 5000, 'Contacto')
      });
  }

  canEditReservation(): boolean {
    const state = (
      this.detail()?.encabezado?.['prV01_Estado']?.toString() ||
      this.reservation?.reservationState ||
      ''
    ).trim().toUpperCase();

    return this.canEdit && !!this.reservation?.reservationCode?.trim() && !['CHK', 'ANU'].includes(state);
  }

  entries(record: ReservationCompleteRecord | null | undefined): ReservationCompleteDisplayEntry[] {
    if (!record) {
      return [];
    }

    return Object.entries(record).filter(([key]) => !DETAIL_HIDDEN_FIELDS.has(key)).map(([key, value]) => ({
      key,
      label: this.fieldLabel(key),
      value: this.formatValue(key, value),
      wide: /descripcion|observacion|comentario|rooming|email|direccion/i.test(key)
    }));
  }

  headerEntries(record: ReservationCompleteRecord | null | undefined): ReservationCompleteDisplayEntry[] {
    const entries = this.entries(record).filter((entry) =>
      !HEADER_HIDDEN_FIELDS.has(entry.key) && entry.label.trim().toLocaleLowerCase('es') !== 'operador'
    );
    const nightsKey = 'prV01_TotNoches';
    const daysKey = 'prV01_TotDias';
    const nightsIndex = entries.findIndex((entry) => entry.key === nightsKey);
    const daysIndex = entries.findIndex((entry) => entry.key === daysKey);
    let result = entries;
    if (nightsIndex >= 0 || daysIndex >= 0) {
      const nights = record?.[nightsKey];
      const days = record?.[daysKey];
      const combined: ReservationCompleteDisplayEntry = {
        key: 'prV01_NochesDias',
        label: 'Noches / días',
        value: `${nights === null || nights === undefined || nights === '' ? '—' : this.formatValue(nightsKey, nights)} / ${days === null || days === undefined || days === '' ? '—' : this.formatValue(daysKey, days)}`,
        wide: false
      };

      const insertAt = Math.min(...[nightsIndex, daysIndex].filter((index) => index >= 0));
      result = entries.filter((entry) => entry.key !== nightsKey && entry.key !== daysKey);
      result.splice(insertAt, 0, combined);
    }

    return result.sort((left, right) => {
      const leftIndex = HEADER_FIELD_ORDER.indexOf(left.key);
      const rightIndex = HEADER_FIELD_ORDER.indexOf(right.key);
      return (leftIndex < 0 ? Number.MAX_SAFE_INTEGER : leftIndex) - (rightIndex < 0 ? Number.MAX_SAFE_INTEGER : rightIndex);
    });
  }

  records(value: ReservationCompleteRecord[] | null | undefined): ReservationCompleteRecord[] {
    return Array.isArray(value) ? value : [];
  }

  breakdownEntries(record: ReservationCompleteRecord): ReservationCompleteDisplayEntry[] {
    return this.entries(record)
      .filter((entry) => !BREAKDOWN_HIDDEN_FIELDS.has(entry.key))
      .sort((left, right) => {
        const leftIndex = BREAKDOWN_FIELD_ORDER.indexOf(left.key);
        const rightIndex = BREAKDOWN_FIELD_ORDER.indexOf(right.key);
        return (leftIndex < 0 ? Number.MAX_SAFE_INTEGER : leftIndex) - (rightIndex < 0 ? Number.MAX_SAFE_INTEGER : rightIndex);
      });
  }

  trackEntry(_: number, entry: ReservationCompleteDisplayEntry): string {
    return entry.key;
  }

  trackRecord(index: number): number {
    return index;
  }

  reservationStateLabel(): string {
    const state = this.detail()?.encabezado?.['prV01_Estado']?.toString().trim() || this.reservation.reservationState || this.reservation.status;
    const labels: Record<string, string> = {
      ABI: 'Abierta',
      CON: 'Confirmada',
      CCR: 'Confirmada',
      CHK: 'Check-in',
      OUT: 'Check-out',
      ANU: 'Anulada'
    };
    return labels[state.toUpperCase()] || state;
  }

  reservationDescription(): string {
    return this.detail()?.encabezado?.['prV01_Descripcion']?.toString().trim() || this.reservation.guestName;
  }

  operatorLabel(): string {
    const header = this.detail()?.encabezado;
    return (header?.['prV01_Operador'] ?? header?.['operador'] ?? header?.['operator'])?.toString().trim() || '—';
  }

  agencyName(): string {
    return this.detail()?.encabezado?.['mR01_NomAgencia']?.toString().trim() || this.reservation.source || 'Directo';
  }

  roomNumberLabel(): string {
    return this.reservation?.roomNumber?.trim()
      || this.findRoomDetailValue('prV06_NumHabita')
      || 'Sin asignar';
  }

  roomCategoryLabel(): string {
    return this.reservation?.categoryCode?.trim()
      || this.findRoomDetailValue('prV06_CatHabita')
      || this.findRoomDetailValue('prV02_CatHabita')
      || 'Sin categoría';
  }

  arrivalDateLabel(): string {
    return isCheckedInCalendarReservation(this.reservation) ? normalizePmsDateDDMMYYYY(this.reservation.startDate) : this.summaryDate('prV01_FecIngresa', this.reservation.startDate);
  }

  departureDateLabel(): string {
    return isCheckedInCalendarReservation(this.reservation) ? normalizePmsDateDDMMYYYY(this.reservation.endDate) : this.summaryDate('prV01_FecSalida', this.reservation.endDate);
  }

  totalLabel(): string {
    const header = this.detail()?.encabezado;
    const total = Number(header?.['prV01_TotalRsv'] ?? 0);
    const currency = header?.['prV01_Moneda']?.toString().trim() || '';
    return `${currency} ${Number.isFinite(total) ? total.toLocaleString('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}`.trim();
  }

  private loadDetail(): void {
    const reservationCode = this.reservation?.reservationCode?.trim();
    this.request?.unsubscribe();
    this.detail.set(null);
    this.errorMessage.set('');

    if (!reservationCode) {
      this.loading.set(false);
      this.errorMessage.set('La reserva seleccionada no tiene un código válido para consultar el detalle completo.');
      return;
    }

    this.loading.set(true);
    this.request = this.reservationCompleteService
      .getByReservationCode(reservationCode)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (response) => this.detail.set(this.normalizeResponse(response)),
        error: (error) => {
          console.error('[RoomCalendar][RESERVATION_COMPLETE][HTTP_ERROR] No fue posible cargar el detalle completo.', {
            reservationCode,
            status: error?.status ?? null,
            statusText: error?.statusText ?? null,
            url: error?.url ?? null,
            backend: error?.error ?? null,
            rawError: error
          });
          this.errorMessage.set(this.resolveErrorMessage(error));
        }
      });
  }

  private loadTags(): void {
    const reservationCode = this.reservation?.reservationCode?.trim();
    this.tagsRequest?.unsubscribe();
    this.tags.set([]);
    this.tagsError.set(false);
    if (!reservationCode) {
      this.tagsLoading.set(false);
      return;
    }

    this.tagsLoading.set(true);
    this.tagsRequest = this.reservaTagsService.obtenerTagsReserva(reservationCode)
      .pipe(finalize(() => this.tagsLoading.set(false)))
      .subscribe({
        next: (response) => this.tags.set(response?.exito && Array.isArray(response.datos) ? response.datos : []),
        error: () => this.tagsError.set(true)
      });
  }

  breakdownId(record: ReservationCompleteRecord): string {
    return this.recordValue(record, 'prV06_IDDesglose', 'IdDesglose', 'idDesglose');
  }

  private recordValue(record: ReservationCompleteRecord, ...keys: string[]): string {
    for (const key of keys) {
      const value = record[key]?.toString().trim();
      if (value) return value;
    }
    return '';
  }

  private numericRecordValue(record: ReservationCompleteRecord, key: string): number | undefined {
    if (record[key] === null || record[key] === undefined || record[key] === '') return undefined;
    const value = Number(record[key]);
    return Number.isFinite(value) ? value : undefined;
  }

  private breakdownDate(record: ReservationCompleteRecord, key: string): string | null {
    const value = this.recordValue(record, key);
    return value ? normalizePmsDateDDMMYYYY(value) || value : null;
  }

  private summaryDate(key: string, fallback: string): string {
    const value = this.detail()?.encabezado?.[key]?.toString().trim() || fallback;
    return normalizePmsDateDDMMYYYY(value) || value || '—';
  }

  private findRoomDetailValue(key: string): string {
    const completeDetail = this.detail();
    const records = [
      ...(completeDetail?.desgloseHabitaciones ?? []),
      ...(completeDetail?.detalleHabitaciones ?? [])
    ];

    for (const record of records) {
      const value = record?.[key]?.toString().trim();
      if (value) {
        return value;
      }
    }

    return '';
  }

  private normalizeResponse(response: ReservationCompleteResponse | null | undefined): ReservationCompleteResponse {
    return {
      encabezado: response?.encabezado && typeof response.encabezado === 'object' ? response.encabezado : null,
      contactos: Array.isArray(response?.contactos) ? response.contactos : [],
      detalleHabitaciones: Array.isArray(response?.detalleHabitaciones) ? response.detalleHabitaciones : [],
      serviciosIncluidos: Array.isArray(response?.serviciosIncluidos) ? response.serviciosIncluidos : [],
      serviciosAdicionales: Array.isArray(response?.serviciosAdicionales) ? response.serviciosAdicionales : [],
      desgloseHabitaciones: Array.isArray(response?.desgloseHabitaciones) ? response.desgloseHabitaciones : []
    };
  }

  private resolveErrorMessage(error: unknown): string {
    if (!error || typeof error !== 'object') {
      return 'No fue posible consultar el detalle completo de la reserva.';
    }

    const httpError = error as { error?: unknown; message?: string; status?: number };
    if (httpError.error && typeof httpError.error === 'object') {
      const apiError = httpError.error as { message?: string; mensaje?: string; detail?: string };
      return apiError.message || apiError.mensaje || apiError.detail || `No fue posible consultar el detalle. Código HTTP ${httpError.status || 0}.`;
    }

    return httpError.message || 'No fue posible consultar el detalle completo de la reserva.';
  }

  private fieldLabel(key: string): string {
    const labels: Record<string, string> = {
      prV01_CodReserva: 'Código de reserva',
      prV01_CodAgencia: 'Código de agencia',
      mR01_NomAgencia: 'Agencia',
      prV01_CodTarifa: 'Código de tarifa',
      mR03_NomTarifa: 'Tarifa',
      prV01_CodPlan: 'Código de plan',
      mR06_PlanAlimenticio: 'Plan alimenticio',
      prV01_FecIngresa: 'Fecha de ingreso',
      prV01_FecSalida: 'Fecha de salida',
      prV01_FecCreacion: 'Fecha de creación',
      prV01_FecConfirma: 'Fecha de confirmación',
      prV01_FecPrepago: 'Fecha de prepago',
      prV01_FecAnulada: 'Fecha de anulación',
      prV01_TotNoches: 'Noches',
      prV01_TotDias: 'Días',
      prV01_Descripcion: 'Descripción',
      prV01_TCambio: 'Tipo de cambio',
      prV01_Folio: 'Folio',
      prV01_Estado: 'Estado',
      prV01_Moneda: 'Moneda',
      prV01_TotalRsv: 'Total de reserva',
      prV01_Observacion: 'Observación',
      prV01_Procesado: 'Procesado',
      prV01_Directo: 'Reserva directa',
      prV01_Operador: 'Operador',
      prV02_CatHabita: 'Categoría',
      prV02_TipHabita: 'Tipo de habitación',
      prV02_CantHab: 'Cantidad de habitaciones',
      prV02_Precio: 'Precio',
      prV02_Moneda: 'Moneda',
      prV02_PorDesc: 'Porcentaje de descuento',
      prV02_Total: 'Total',
      prV02_Cpl: 'Complemento',
      prV02_Impuesto: 'Impuesto',
      prV02_NumPax: 'Adultos',
      prV02_NumChild: 'Niños',
      prV02_TotChild: 'Total niños',
      prV02_CCosto: 'Centro de costo',
      prV02_Orden: 'Orden',
      prV02_Operador: 'Operador',
      prV06_NumHabita: 'Habitación asignada',
      prV06_CatHabita: 'Categoría',
      prV06_TipHabita: 'Tipo de habitación',
      prV06_FechaIng: 'Fecha de ingreso',
      prV06_FechaSal: 'Fecha de salida',
      prV06_Procesado: 'Procesado',
      prV06_NumPax: 'Adultos',
      prV06_NumChild: 'Niños',
      prV06_Cpl: 'Complemento',
      prV06_Orden: 'Orden',
      prV06_HabOrigen: 'Habitación origen',
      prV06_Operador: 'Operador'
    };

    if (labels[key]) {
      return labels[key];
    }

    return key
      .replace(/^[a-z]{2}V\d+_/i, '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/_/g, ' ')
      .replace(/^./, (value) => value.toUpperCase());
  }

  private formatValue(key: string, value: unknown): string {
    if (value === null || value === undefined || value === '') {
      return '—';
    }

    if (typeof value === 'string') {
      const cleanValue = value.trim();
      if (/fec|fecha/i.test(key)) {
        return normalizePmsDateDDMMYYYY(cleanValue) || cleanValue;
      }
      return this.maskSensitiveSequences(cleanValue);
    }

    if (typeof value === 'number') {
      return value.toLocaleString('es-CR', { maximumFractionDigits: 2 });
    }

    if (typeof value === 'boolean') {
      return value ? 'Sí' : 'No';
    }

    return this.maskSensitiveSequences(JSON.stringify(value));
  }

  private maskSensitiveSequences(value: string): string {
    return value.replace(/\b(\d{4})\d{5,11}(\d{4})\b/g, '$1********$2');
  }
}
