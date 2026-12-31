import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { NgbDatepickerModule, NgbDateStruct } from '@ng-bootstrap/ng-bootstrap';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CdkScrollable } from '@angular/cdk/scrolling';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Subject, TimeoutError, firstValueFrom, forkJoin, of } from 'rxjs';
import { catchError, debounceTime, finalize, switchMap, timeout } from 'rxjs/operators';
import Swal from 'sweetalert2';

import { AuthService } from 'src/app/core/services/auth.service';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ToastService } from 'src/app/core/services/toast.service';
import {
  addPmsCalendarDays,
  differenceInPmsCalendarDays,
  normalizePmsDateDDMMYYYY,
  normalizePmsDateInputDDMMYYYY,
  parsePmsDate,
  toPmsDateInputValue
} from 'src/app/core/utils/pms-date.util';
import { ClienteService, SelectOption } from 'src/app/demo/catalogos/agencias-comisionistas/cliente.service';
import { ClienteUI } from 'src/app/demo/catalogos/agencias-comisionistas/cliente.models';
import { ActividadComercialService } from 'src/app/demo/catalogos/agencias-comisionistas/actividad-comercial/actividad-comercial.service';
import { MonedaService, MonedaUI } from 'src/app/demo/administracion/monedas/moneda.service';
import { TipoCambio, TipoCambioService } from 'src/app/demo/administracion/tipo-cambio/tipo-cambio.service';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { ReservationTagListComponent } from 'src/app/modules/Reservas/components/reservation-tags/reservation-tag-list.component';
import { ReservationTagSelectorComponent } from 'src/app/modules/Reservas/components/reservation-tags/reservation-tag-selector.component';
import { GuestPortalAdminCardComponent } from 'src/app/modules/Reservas/components/guest-portal-admin/guest-portal-admin-card.component';
import { RoomingListDialogComponent, RoomingListDialogContext } from 'src/app/modules/front-desk/check-in-arrivals/components/rooming-list-dialog/rooming-list-dialog.component';
import { InHouseGuestsService } from 'src/app/modules/front-desk/in-house-guests/services/in-house-guests.service';
import { InHouseGuest } from 'src/app/modules/front-desk/in-house-guests/models/in-house-guest.model';
import {
  ApiResponse,
  ReservaTagAsignado,
  ReservaTagCatalogo,
  ReservaTagSeleccionado
} from 'src/app/modules/Reservas/models/reserva-tag.model';
import { ReservaTagsService } from 'src/app/modules/Reservas/services/reserva-tags.service';
import { Nationality } from '../../settings/nationalities/models/nationality.model';
import { NationalitiesService } from '../../settings/nationalities/services/nationalities.service';
import { PaxType } from '../../settings/pax-types/models/pax-type.model';
import { PaxTypesService } from '../../settings/pax-types/services/pax-types.service';
import { RoomRackNavigationState } from '../room-rack/models/room-rack-room.model';
import { buildRoomChargeUpdatePayload } from '../../shared/room-charges/room-charge-payload.util';
import { RoomChargePdfService } from './printing/room-charge-pdf.service';
import { DocumentPrintService } from 'src/app/core/printing/document-print.service';
import { RoomChargePosPrintService } from './printing/room-charge-pos-print.service';
import { RoomStatementPdfService } from './printing/room-statement-pdf.service';
import { RoomStatementPosService } from './printing/room-statement-pos.service';
import { RoomStatementDataService } from './printing/room-statement-data.service';
import { RoomStatementCharge, RoomStatementData, RoomStatementTotals } from './printing/room-statement.model';
import {
  DepartureDateChangePayload,
  PointOfSaleDocumentApi,
  PointOfSalePaymentMethodApi,
  RoomChargePayload,
  RoomChargeAnnulPayload,
  RoomChargeLookupDetail,
  RoomChargeLookupResponse,
  RoomChargePointOfSaleApi,
  RoomChargePriceListApiItem,
  RoomAvailabilityApiRoom,
  RoomInvoicePayload,
  RoomInvoiceResponse,
  RoomingListUpdatePayload,
  RoomChangePayload,
  RoomCheckoutPayload,
  RoomCheckoutResponse,
  RoomStayCommentsPayload,
  RoomStayApiCharge,
  RoomStayApiData,
  RoomCreditPayload,
  RoomStayManagementService
} from './services/room-stay-management.service';

function pmsDateInputValidator(control: AbstractControl<string>): ValidationErrors | null {
  const value = control.value?.trim();
  return !value || normalizePmsDateInputDDMMYYYY(value) ? null : { pmsDate: true };
}

type ActiveTab      = 'stay' | 'account' | 'operations' | 'timeline';
type AccountFilter  = 'all' | 'lodging' | 'extras';
type OperationKind  = 'workflow' | 'financial' | 'document' | 'critical';
type ChargeBucket   = 'lodging' | 'extras';
type RoomChangeMode = 'change' | 'upgrade';
type DocumentFormat = 'pdf' | 'print';
type StayActionId   =
  | 'change-room'
  | 'change-departure'
  | 'guest-portal'
  | 'register-prepayment'
  | 'new-charge'
  | 'print-statement'
  | 'invoice-room'
  | 'check-out';

interface Guest {
  name            : string;
  documentType    : string;
  document        : string;
  nationality     : string;
  birthDate       : string;
}

interface Charge {
  id                : string;
  tipCrgHab         : string;
  numCrgHab         : string;
  codRsv            : string;
  numHab            : string;
  date              : string;
  time              : string;
  concept           : string;
  reference         : string;
  charge            : number;
  payment           : number;
  balance           : number;
  invoiceSelected   : boolean;
}

interface StayOperation {
  id              : StayActionId;
  label           : string;
  icon            : string;
  kind            : OperationKind;
  description     : string;
  confirmText     : string;
  tone            ?: 'primary' | 'danger';
}

interface OperationGroup {
  title           : string;
  actions         : StayOperation[];
}

interface TimelineItem {
  time            : string;
  title           : string;
  detail          : string;
}

interface InvoiceClient {
  code            : string;
  name            : string;
  document        : string;
  address         : string;
  email           ?: string;
  enviarCorreo    : boolean;
  codigoActividad : string;
}

interface InvoicePaymentMethod {
  code            : string;
  description     : string;
  tipo            : string;
  tipPago         : string;
  ndias           : number;
}

interface InvoiceAppliedPayment {
  frmPago         : string;
  tipo            : string;
  numTarjeta      : string;
  moneda          : string;
  monto           : number;
  vencimiento     : string;
  mtoTotal        : number;
  tCambio         : number;
  rateDate        : string;
  orden           : number;
  description     : string;
}

interface RoomOption {
  number          : string;
  type            : string;
}

interface ActionModalDraft {
  targetRoom             : string;
  targetRoomType         : string;
  newCheckOut            : string;
  prepaymentAmount       : number;
  chargeConcept          : string;
  chargeAmount           : number;
  chargeBucket           : ChargeBucket;
  destinationFolio       : string;
  notes                  : string;
  documentFormat         : DocumentFormat;
}

interface InvoicePaymentDraft {
  methodCode              : string;
  moneda                  : string;
  amount                  : number | null;
  numTarjeta              : string;
  vencimiento             : string;
  tCambio                 : number;
}

interface RoomChargeGuestOption {
  name                    : string;
  document                : string;
  documentType            : string;
}

interface RoomChargePointOfSale {
  code          : string;
  name          : string;
  priceList     : string;
  currency      : string;
}

interface RoomChargeDraft {
  guestDocument   : string;
  pointOfSale     : string;
  priceList       : string;
  currency        : string;
  itemSearch      : string;
  comment         : string;
}

interface RoomChargeLine {
  id              : string;
  group           : string;
  category        : string;
  code            : string;
  name            : string;
  quantity        : number;
  price           : number;
  total           : number;
  currency        : string;
  order           : number;
  comment         : string;
}

interface ChargeDetailSelection {
  bucket          : ChargeBucket;
  charge          : Charge;
}

interface ChargeDetailActionState {
  orden           : number;
  action          : 'edit' | 'annul' | 'transfer';
}

interface RoomStay {
  roomNumber            : string;
  roomType              : string;
  roomCategory          : string;
  status                : 'OCCUPIED';
  agency                : string;
  rate                  : string;
  reservationNumber     : string;
  checkIn               : string;
  checkOut              : string;
  nights                : number;
  guestsCount           : number;
  childrenCount         : number;
  masterFolio           : string;
  plan                  : string;
  reservedAt            : string;
  observations          : string[];
  comments              : string;
  guests                : Guest[];
  lodgingCharges        : Charge[];
  extraCharges          : Charge[];
  prepaid               : number;
  creditEnabled         : boolean;
  creditLimit           : number;
  creditCardNumber      : string;
  creditExpiration      : string;
  operator              ?: string;
}

interface ExtraGuestForm {
  tipDocu           : FormControl<string>;
  numDocu           : FormControl<string>;
  codNacion         : FormControl<string>;
  nombre            : FormControl<string>;
  apellido          : FormControl<string>;
  fecNac            : FormControl<string>;
  sexo              : FormControl<string>;
  estCivil          : FormControl<string>;
  tiPax             : FormControl<string>;
  direccion         : FormControl<string>;
  email             : FormControl<string>;
  motivo            : FormControl<string>;
  procede           : FormControl<string>;
  mdoArribo         : FormControl<string>;
}

interface RoomGuestOption {
  codigo            : string;
  descripcion       : string;
}

const emptyRoomStay: RoomStay = {
  roomNumber            : '',
  roomType              : '',
  roomCategory          : '',
  status                : 'OCCUPIED',
  agency                : '',
  rate                  : '',
  reservationNumber     : '',
  checkIn               : '',
  checkOut              : '',
  nights                : 0,
  guestsCount           : 0,
  childrenCount         : 0,
  masterFolio           : '',
  plan                  : '',
  reservedAt            : '',
  observations          : [],
  comments              : '',
  guests                : [],
  lodgingCharges        : [],
  extraCharges          : [],
  prepaid               : 0,
  creditEnabled         : false,
  creditLimit           : 0,
  creditCardNumber      : '',
  creditExpiration      : ''
};

@Component({
  selector: 'app-room-stay-management',
  standalone: true,
  imports: [
    CommonModule,
    NgbDatepickerModule,
    ReactiveFormsModule,
    SharedModule,
    CdkScrollable,
    ReservationTagListComponent,
    ReservationTagSelectorComponent,
    GuestPortalAdminCardComponent,
    RoomingListDialogComponent
  ],
  templateUrl: './room-stay-management.component.html',
  styleUrls: [
    './room-stay-management.component.scss',
    './room-stay-management-invoice.component.scss',
    './room-stay-management-modals.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RoomStayManagementComponent implements OnInit {
  private readonly fb                             = inject(NonNullableFormBuilder);
  private readonly destroyRef                     = inject(DestroyRef);
  private readonly authService                    = inject(AuthService);
  private readonly operationalDateService         = inject(OperationalDateService);
  private readonly roomStayManagementService      = inject(RoomStayManagementService);
  private readonly inHouseGuestsService           = inject(InHouseGuestsService);
  private readonly documentPrintService            = inject(DocumentPrintService);
  private readonly roomChargePdfService           = inject(RoomChargePdfService);
  private readonly roomChargePosPrintService      = inject(RoomChargePosPrintService);
  private readonly roomStatementPdfService        = inject(RoomStatementPdfService);
  private readonly roomStatementPosService        = inject(RoomStatementPosService);
  private readonly roomStatementDataService       = inject(RoomStatementDataService);
  private readonly clienteService                 = inject(ClienteService);
  private readonly actividadComercialService      = inject(ActividadComercialService);
  private readonly nationalitiesService           = inject(NationalitiesService);
  private readonly paxTypesService                = inject(PaxTypesService);
  private readonly monedaService                  = inject(MonedaService);
  private readonly tipoCambioService              = inject(TipoCambioService);
  private readonly reservaTagsService             = inject(ReservaTagsService);
  private readonly invoiceBaseCurrency            = 'USD';
  private readonly roomChargeCatalogPageSize      = 8;
  private readonly invoiceClientSearchChanges     = new Subject<{ page: number; query: string }>();
  private requestedRoomNumber                     = '';
  private requestedReservationNumber              = '';
  private invoiceExchangeRateRequestId            = 0;
  private invoiceActivityRequestId                = 0;
  private assignedTagsRequestId                   = 0;
  private accountStatementRequestId               = 0;
  private availableRoomsRequestId                 = 0;
  private assignedTagsReservationCode             = '';

  private readonly invoiceConsumerFinal: InvoiceClient = {
    code          : '000000000',
    name          : 'CLIENTE EN GENERAL',
    document      : '0000000000',
    address       : 'S/D',
    email         : '',
    enviarCorreo  : false,
    codigoActividad: ''
  };

  readonly activeTab                             = signal<ActiveTab>('stay');
  readonly room                                  = signal<RoomStay>({ ...emptyRoomStay });
  readonly creditLimitDraft                      = signal('');
  readonly creditCardNumberDraft                 = signal('');
  readonly creditExpirationDraft                 = signal('');
  readonly creditSaving                          = signal(false);
  readonly creditErrorMessage                    = signal('');
  readonly creditSuccessMessage                  = signal('');
  readonly isStayLoading                         = signal(false);
  readonly stayErrorMessage                      = signal('');
  readonly isCommentsEditing                     = signal(false);
  readonly isCommentsSaving                      = signal(false);
  readonly commentsDraft                         = signal('');
  readonly commentsErrorMessage                  = signal('');
  readonly assignedReservationTags               = signal<ReservaTagAsignado[]>([]);
  readonly isAssignedTagsLoading                 = signal(false);
  readonly assignedTagsError                     = signal('');
  readonly showReservationTagsModal              = signal(false);
  readonly isSavingReservationTags               = signal(false);
  readonly reservationTagsSaveError              = signal('');
  readonly removingReservationTagIds             = signal<ReadonlySet<number>>(new Set<number>());
  readonly availableRoomOptions                  = signal<RoomOption[]>([]);
  readonly roomChangeMode                        = signal<RoomChangeMode>('change');
  readonly availableRoomSearch                  = signal('');
  readonly isAvailableRoomsLoading               = signal(false);
  readonly availableRoomsLoaded                  = signal(false);
  readonly isRoomChangeSubmitting                = signal(false);
  readonly isDepartureChangeSubmitting           = signal(false);
  readonly isCheckoutSubmitting                  = signal(false);
  readonly isCriticalStayRefreshing              = signal(false);
  readonly isStatementGenerating                 = signal(false);
  readonly accountStatement                     = signal<RoomStatementData | null>(null);
  readonly isAccountStatementLoading            = signal(false);
  readonly accountStatementError                = signal('');
  readonly isChargeTransferModalOpen             = signal(false);
  readonly isChargeTransferRoomsLoading          = signal(false);
  readonly isChargeTransferSubmitting            = signal(false);
  readonly chargeTransferRooms                   = signal<InHouseGuest[]>([]);
  readonly chargeTransferSearch                  = signal('');
  readonly selectedTransferCharge                = signal<RoomStatementCharge | null>(null);
  readonly selectedTransferRoom                  = signal('');
  readonly chargeTransferError                   = signal('');
  readonly filteredChargeTransferRooms           = computed(() => {
    const query = this.chargeTransferSearch().trim().toLocaleLowerCase();
    const rooms = this.chargeTransferRooms();
    if (!query) return rooms;
    return rooms.filter((room) => [room.numHabita, room.codReserva, room.nomAgencia, room.paxIn]
      .some((value) => this.cleanText(value).toLocaleLowerCase().includes(query)));
  });
  readonly accountFilter                        = signal<AccountFilter>('all');
  readonly expandedAccountCharges               = signal<ReadonlySet<string>>(new Set<string>());
  readonly isRoomChargeCatalogLoading            = signal(false);
  readonly isRoomChargeItemsLoading              = signal(false);
  readonly isRoomChargeSubmitting                = signal(false);
  readonly roomChargeDocumentJobs                = signal<Record<string, 'pdf' | 'pos'>>({});
  readonly masterFolioTransferJobs               = signal<ReadonlySet<string>>(new Set<string>());
  readonly isChargeDetailOpen                    = signal(false);
  readonly isChargeDetailLoading                 = signal(false);
  readonly chargeDetailErrorMessage              = signal('');
  readonly selectedChargeDetail                  = signal<RoomChargeLookupResponse | null>(null);
  private readonly originalSelectedChargeDetail  = signal<RoomChargeLookupResponse | null>(null);
  readonly selectedChargeDetailSource            = signal<ChargeDetailSelection | null>(null);
  readonly chargeDetailAction                    = signal<ChargeDetailActionState | null>(null);
  readonly isChargeDetailSubmitting              = signal(false);
  readonly showExtraGuestModal                   = signal(false);
  readonly roomingListDialogContext              = signal<RoomingListDialogContext | null>(null);
  readonly canOpenRoomingList                    = computed(() => {
    const reservation = this.cleanText(this.room().reservationNumber).toUpperCase();
    return !!reservation && !['S/D', 'N/D', '0'].includes(reservation) && !!this.cleanText(this.room().roomNumber);
  });
  readonly isExtraGuestCatalogLoading            = signal(false);
  readonly isExtraGuestSaving                    = signal(false);
  readonly extraGuestValidationMessage           = signal('');
  readonly extraGuestNationalitySearch           = signal('');
  readonly isExtraGuestNationalitySearchOpen     = signal(false);
  readonly extraGuestDocumentTypes               = signal<RoomGuestOption[]>([]);
  readonly extraGuestNationalities               = signal<Nationality[]>([]);
  readonly extraGuestPaxTypes                    = signal<PaxType[]>([]);
  readonly activeAction                          = signal<StayOperation | null>(null);
  readonly actionDraft                           = signal<ActionModalDraft>(this.buildActionDraft());
  // Keep date object references stable: NgModel schedules another render when its model changes.
  readonly departureCalendarSelection            = computed(() => this.departureCalendarDate(this.actionDraft().newCheckOut));
  readonly departureCalendarMinimum              = computed(() => this.departureCalendarDate(normalizePmsDateDDMMYYYY(addPmsCalendarDays(this.todayDisplayDate(), 1))));
  readonly departureCalendarStart                = computed(() => this.departureCalendarSelection() || this.departureCalendarMinimum());
  readonly roomChargeDraft                       = signal<RoomChargeDraft>(this.buildRoomChargeDraft());
  readonly roomChargePointOfSales                = signal<RoomChargePointOfSale[]>([]);
  readonly roomChargeItems                       = signal<RoomChargePriceListApiItem[]>([]);
  readonly roomChargeLines                       = signal<RoomChargeLine[]>([]);
  readonly roomChargeCatalogPage                 = signal(1);
  readonly roomChargeValidationMessage           = signal('');
  readonly timeline                              = signal<TimelineItem[]>([]);
  readonly invoiceClientSearch                   = signal('');
  readonly invoiceCatalogClients                 = signal<InvoiceClient[]>([]);
  readonly isInvoiceClientSearchLoading          = signal(false);
  readonly invoiceClientSearchError              = signal('');
  readonly selectedInvoiceClient                 = signal<InvoiceClient | null>(null);
  readonly invoiceGeneralClientName              = signal('');
  readonly showInvoiceClientPicker               = signal(false);
  readonly invoiceClientPage                     = signal(1);
  readonly invoiceClientTotalPages              = signal(1);
  readonly invoiceClientTotalRecords            = signal(0);
  readonly invoiceReservationVoucher              = signal('');
  readonly invoiceReservationObservation          = signal('');
  readonly invoiceReservationProvider             = signal('');
  readonly invoiceReservationActivity             = signal('0000.0');
  readonly isInvoiceActivityLoading               = signal(false);
  readonly invoiceActivityLoadError               = signal('');
  readonly invoiceAppliedPayments                = signal<InvoiceAppliedPayment[]>([]);
  readonly invoicePaymentDraft                   = signal<InvoicePaymentDraft>({
    methodCode      : '',
    moneda          : this.invoiceBaseCurrency,
    amount          : null,
    numTarjeta      : '00000',
    vencimiento     : '00/00',
    tCambio         : 1
  });
  readonly isInvoicePaymentAmountEditing    = signal(false);
  readonly invoicePaymentAmountText         = signal('');
  readonly invoiceValidationMessage         = signal('');
  readonly invoiceExchangeRateLoadError      = signal('');
  readonly invoiceCurrencies                = signal<MonedaUI[]>([]);
  readonly invoiceUsdExchangeRate           = signal<TipoCambio | null>(null);
  readonly roomStayExchangeRate             = signal<TipoCambio | null>(null);
  readonly isRoomStayExchangeRateLoading    = signal(false);
  readonly roomStayExchangeRateError        = signal('');
  readonly invoiceSelectedExchangeRate      = signal<TipoCambio | null>(null);
  readonly invoicePointOfSaleDocuments      = signal<PointOfSaleDocumentApi[]>([]);
  readonly isInvoiceDocumentsLoading        = signal(false);
  readonly invoiceDocumentSelectionError    = signal('');
  readonly invoiceCatalogLoadError           = signal('');
  readonly isInvoiceCatalogLoading          = signal(false);
  readonly isInvoiceExchangeRateLoading     = signal(false);
  readonly isInvoiceSubmitting              = signal(false);
  readonly roomOptions                      = computed(() =>
    this.availableRoomsLoaded() || this.isAvailableRoomsLoading() ? this.availableRoomOptions() : this.buildRoomOptions(this.room().roomNumber)
  );
  readonly filteredRoomOptions              = computed(() => {
    const query = this.availableRoomSearch().trim().toLocaleLowerCase();
    const options = this.roomOptions();
    if (!query) return options;
    return options.filter((option) => `${option.number} ${option.type}`.toLocaleLowerCase().includes(query));
  });
  readonly activeActionKind                 = computed(() => this.activeAction()?.kind ?? 'workflow');
  readonly invoicePaymentMethods            = signal<InvoicePaymentMethod[]>([]);
  readonly invoiceCurrencyOptions           = computed(() =>
    this.invoiceCurrencies().length
      ? this.invoiceCurrencies()
      : [
          {
            codMoneda     : this.invoiceBaseCurrency,
            moneda        : 'DOLAR',
            simbolo       : '$',
            activo        : 1,
            primario      : 0,
            secundario    : 1,
            orden         : 1
          }
        ]
  );
  readonly filteredExtraGuestNationalities = computed(() => {
    const term = this.normalizeSearchTerm(this.extraGuestNationalitySearch());
    const nationalities = this.extraGuestNationalities();

    if (!term) {
      return nationalities.slice(0, 12);
    }

    return nationalities
      .filter((nationality) =>
        [nationality.CR06_Codigo, nationality.CR06_Descripcion]
          .map((value) => this.normalizeSearchTerm(value))
          .some((value) => value.includes(term))
      )
      .slice(0, 12);
  });

  readonly extraGuestForm: FormGroup<ExtraGuestForm> = this.fb.group({
    tipDocu         : this.fb.control('', { validators: [Validators.required] }),
    numDocu         : this.fb.control('', { validators: [Validators.required, Validators.maxLength(30)] }),
    codNacion       : this.fb.control('', { validators: [Validators.required] }),
    nombre          : this.fb.control('', { validators: [Validators.required, Validators.maxLength(80)] }),
    apellido        : this.fb.control('', { validators: [Validators.required, Validators.maxLength(120)] }),
    fecNac          : this.fb.control('', { validators: [Validators.required, pmsDateInputValidator] }),
    sexo            : this.fb.control(''),
    estCivil        : this.fb.control(''),
    tiPax           : this.fb.control('', { validators: [Validators.required] }),
    direccion       : this.fb.control('', { validators: [Validators.maxLength(220)] }),
    email           : this.fb.control('', { validators: [Validators.email, Validators.maxLength(120)] }),
    motivo          : this.fb.control(''),
    procede         : this.fb.control(''),
    mdoArribo       : this.fb.control('')
  });

  readonly tabs: { id: ActiveTab; label: string }[] = [
    { id: 'stay', label: 'Estancia' },
    { id: 'account', label: 'Cuenta' },
    { id: 'operations', label: 'Operaciones' },
    { id: 'timeline', label: 'Timeline' }
  ];

  readonly operationGroups: OperationGroup[] = [
    {
      title: 'Gestion de Estancia',
      actions: [
        {
          id              : 'change-room',
          label           : 'Cambiar Habitacion',
          icon            : 'hotel',
          kind            : 'workflow',
          description     : 'Prepara el cambio operativo de la estancia hacia otra habitacion disponible.',
          confirmText     : 'Preparar cambio',
          tone            : 'primary'
        },
        {
          id              : 'change-departure',
          label           : 'Cambiar Fecha Salida',
          icon            : 'event',
          kind            : 'workflow',
          description     : 'Permite extender o ajustar la salida de la reserva con una vista previa del impacto.',
          confirmText     : 'Actualizar salida'
        },
        {
          id              : 'guest-portal',
          label           : 'Guest Portal',
          icon            : 'language',
          kind            : 'workflow',
          description     : 'Administra el acceso de pre check-in digital de la reserva.',
          confirmText     : 'Cerrar'
        },
        {             
          id              : 'register-prepayment',
          label           : 'Registrar Prepago',
          icon            : 'attach_money',
          kind            : 'financial',
          description     : 'Registra un prepago operativo para dejar trazabilidad del abono recibido.',
          confirmText     : 'Registrar prepago'
        }
      ]
    },
    {
      title: 'Gestion de Cargos',
      actions: [
        {
          id              : 'new-charge',
          label           : 'Nuevo Cargo',
          icon            : 'add_circle',
          kind            : 'financial',
          description     : 'Registra un cargo manual y lo agrega al bloque correspondiente del folio.',
          confirmText     : 'Agregar cargo',
          tone            : 'danger'
        },
      ]
    },
    {
      title: 'Documentos',
      actions: [
        {
          id            : 'print-statement',
          label         : 'Imprimir Estado Cuenta',
          icon          : 'receipt',
          kind          : 'document',
          description   : 'Previsualiza un estado de cuenta resumido antes de imprimir o exportar.',
          confirmText   : 'Emitir estado'
        },
        {               
          id            : 'invoice-room',
          label         : 'Facturar Habitacion',
          icon          : 'description',
          kind          : 'document',
          description   : 'Prepara la emision del documento fiscal de la estancia con un resumen previo.',
          confirmText   : 'Confirmar factura',
          tone          : 'primary'
        }
      ]
    },
    {
      title: 'Salida',
      actions: [
        {
          id            : 'check-out',
          label         : 'Check Out',
          icon          : 'logout',
          kind          : 'critical',
          description   : 'Abre una confirmacion operativa de salida con saldo y alertas antes de ejecutar.',
          confirmText   : 'Confirmar salida',
          tone          : 'danger'
        }
      ]
    }
  ];

  readonly stayFields = computed(() => {
    const room = this.room();

    return [
      { label: 'Agencia', value: room.agency },
      { label: 'Tarifa', value: room.rate },
      { label: 'Numero reserva', value: room.reservationNumber },
      { label: 'Check In', value: room.checkIn },
      { label: 'Check Out', value: room.checkOut },
      { label: 'Noches', value: room.nights },
      { label: 'Folio Master', value: room.masterFolio },
      { label: 'Plan', value: room.plan },
      { label: 'Reservada', value: room.reservedAt }
    ];
  });

  readonly lodgingSubtotal          = computed(() => this.sumCharges(this.room().lodgingCharges));
  readonly extrasSubtotal           = computed(() => this.sumCharges(this.room().extraCharges));
  readonly hasPendingExtraCharges   = computed(() => this.extrasSubtotal() > 0.009);
  readonly hasPendingLodgingCharges = computed(() => this.lodgingSubtotal() > 0.009);
  readonly totalToCharge            = computed(() => this.lodgingSubtotal() + this.extrasSubtotal());
  readonly lodgingInvoiceSubtotal   = computed(() => this.sumSelectedCharges(this.room().lodgingCharges));
  readonly extrasInvoiceSubtotal    = computed(() => this.sumSelectedCharges(this.room().extraCharges));
  readonly totalToInvoice           = computed(() => this.lodgingInvoiceSubtotal() + this.extrasInvoiceSubtotal());
  readonly currentBalance           = computed(() => this.totalToCharge() - this.room().prepaid);
  readonly headerBalance            = computed(() => this.currentBalance());
  readonly accountVisibleCharges    = computed(() => {
    const statement = this.accountStatement();
    const filter = this.accountFilter();

    return (statement?.charges ?? []).filter((charge) => filter === 'all' || charge.bucket === filter);
  });
  readonly accountVisibleTotals     = computed(() => this.calculateAccountTotals(this.accountVisibleCharges()));
  readonly accountVisibleCurrency   = computed(() => this.accountStatement()?.currency || 'USD');
  readonly modalHighlights          = computed(() => {
    const room = this.room();

    return [
      { label: 'Habitacion', value: room.roomNumber },
      { label: 'Reserva', value: room.reservationNumber },
      { label: 'Folio', value: room.masterFolio },
      { label: 'Saldo actual', value: this.currentBalance().toLocaleString('en-US', { style: 'currency', currency: 'USD' }) }
    ];
  });
  readonly invoiceClients = computed<InvoiceClient[]>(() => {
    const guestClients = this.room().guests.map((guest, index) => ({
      code        : `HSP-${index + 1}`,
      name        : guest.name,
      document    : guest.document,
      address     : `Habitacion ${this.room().roomNumber}`,
      email       : '',
      enviarCorreo: false,
      codigoActividad: ''
    }));

    return [
      this.invoiceConsumerFinal,
      {
        code        : `RSV-${this.room().reservationNumber}`,
        name        : `${this.room().agency} / ${this.room().reservationNumber}`,
        document    : this.room().reservationNumber,
        address     : `Reserva de habitacion ${this.room().roomNumber}`,
        email       : '',
        enviarCorreo: false,
        codigoActividad: ''
      },
      ...guestClients
    ];
  });
  readonly filteredInvoiceClients = computed(() => {
    const term = this.normalizeSearchTerm(this.invoiceClientSearch());
    const localClients = this.invoiceClients().filter((client) => client.code !== this.invoiceConsumerFinal.code);
    const matches = [...localClients, ...this.invoiceCatalogClients()].filter((client) =>
      !term ||
      [client.name, client.code, client.document].some((field) => this.normalizeSearchTerm(field).includes(term))
    );

    return [...new Map(matches.map((client) => [client.code, client])).values()];
  });
  readonly invoiceClient       = computed(() => {
    const selected = this.selectedInvoiceClient();
    return selected ?? { ...this.invoiceConsumerFinal, name: this.cleanText(this.invoiceGeneralClientName()) };
  });
  readonly selectedInvoiceDocument = computed(() => {
    const documents = this.invoicePointOfSaleDocuments();
    const principal = documents.find((document) => document.MPV31_Principal === 1) ?? documents[0] ?? null;
    const prefix = this.invoiceClient().enviarCorreo ? 'F' : 'T';
    const matches = documents.filter((document) => document.MPV31_CodDocu.startsWith(prefix));

    return matches.find((document) => document.MPV31_Principal === 1) ?? matches[0] ?? principal;
  });
  readonly selectedInvoiceDocumentIsInvoice = computed(() =>
    this.cleanText(this.selectedInvoiceDocument()?.MPV31_CodDocu).toUpperCase().startsWith('F')
  );
  readonly selectedInvoiceDocumentLabel = computed(() =>
    this.selectedInvoiceDocumentIsInvoice() ? 'Factura Electronica' : 'Tiquete Electronico'
  );
  readonly invoiceSubtotal     = computed(() => this.roundCurrency(this.totalToInvoice() / 1.18));
  readonly invoiceTaxes        = computed(() => this.roundCurrency(this.totalToInvoice() - this.invoiceSubtotal()));
  readonly invoiceTip          = computed(() => 0);
  readonly invoiceTotal        = computed(() => this.roundCurrency(this.invoiceSubtotal() + this.invoiceTaxes() + this.invoiceTip()));
  readonly invoicePaid         = computed(() =>
    this.roundCurrency(this.invoiceAppliedPayments().reduce((sum, payment) => sum + payment.mtoTotal, 0))
  );
  readonly invoicePending                = computed(() => this.roundCurrency(Math.max(this.invoiceTotal() - this.invoicePaid(), 0)));
  readonly invoiceChange                 = computed(() => this.roundCurrency(Math.max(this.invoicePaid() - this.invoiceTotal(), 0)));
  readonly invoiceCanConfirm             = computed(() => this.invoiceAppliedPayments().length > 0 && this.invoicePaid() >= this.invoiceTotal());
  readonly invoiceActionStatus            = computed(() => {
    if (this.isInvoiceSubmitting()) return 'La factura se está enviando. Espere la respuesta antes de volver a intentar.';
    if (this.isInvoiceExchangeRateLoading()) return 'Consultando el tipo de cambio. El botón se habilitará al terminar la consulta.';
    return this.invoiceExchangeRateLoadError() || this.invoicePreconditionMessage() || this.invoiceValidationMessage();
  });
  readonly invoiceDraftConvertedAmount   = computed(() => {
    const draft = this.invoicePaymentDraft();
    return this.roundCurrency(this.convertPaymentToInvoiceCurrency(Number(draft.amount || 0), draft.moneda, draft.tCambio));
  });
  readonly invoicePaymentAmountDisplay = computed(() =>
    this.isInvoicePaymentAmountEditing()
      ? this.invoicePaymentAmountText()
      : this.formatInvoicePaymentAmount(this.invoicePaymentDraft().amount)
  );
  readonly invoiceDraftExchangeRateLabel = computed(() => {
    const currency = this.cleanText(this.invoicePaymentDraft().moneda).toUpperCase();
    const rate = this.getInvoiceDraftExchangeRate(this.invoicePaymentDraft());

    if (!currency || currency === this.invoiceBaseCurrency) {
      return 'El pago se aplicará directamente en USD, sin conversión.';
    }

    return rate > 0
      ? `1 USD = ${this.formatExchangeRate(rate)} ${currency}`
      : `Tipo de cambio de ${currency} no disponible.`;
  });
  readonly roomChargeGuests = computed<RoomChargeGuestOption[]>(() =>
    this.room().guests.map((guest, index) => ({
      name: guest.name,
      document: guest.document,
      documentType: guest.documentType || `H${index + 1}`
    }))
  );
  readonly selectedRoomChargeGuest = computed(() => {
    const draft = this.roomChargeDraft();
    return this.roomChargeGuests().find((guest) => guest.document === draft.guestDocument) ?? this.roomChargeGuests()[0] ?? null;
  });
  readonly selectedRoomChargePointOfSale = computed(() => {
    const draft = this.roomChargeDraft();
    return this.roomChargePointOfSales().find((pointOfSale) => pointOfSale.code === draft.pointOfSale) ?? null;
  });
  readonly filteredRoomChargeItems = computed(() => {
    const term = this.normalizeSearchTerm(this.roomChargeDraft().itemSearch);
    const category = this.selectedRoomChargeCategory();
    const items = this.roomChargeItems();

    return items.filter((item) => {
      const itemCategory = this.cleanText(item.MPV00_NomCategoria || item.MPV01_CodCategoria);
      const matchesCategory = !category || itemCategory === category;
      const matchesSearch = !term || [
          item.MPV05_CodProducto,
          item.MPV05_DesProducto,
          item.MPV05_NomCorto,
          item.MPV00_NomCategoria,
          item.MPV01_CodGrupo
        ]
          .map((value) => this.normalizeSearchTerm(value))
          .some((value) => value.includes(term));
      return matchesCategory && matchesSearch;
    });
  });
  readonly roomChargeCatalogTotalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredRoomChargeItems().length / this.roomChargeCatalogPageSize))
  );
  readonly selectedRoomChargeCategory = signal('');
  readonly roomChargeCategories = computed(() =>
    Array.from(new Set(this.roomChargeItems()
      .map((item) => this.cleanText(item.MPV00_NomCategoria || item.MPV01_CodCategoria))
      .filter(Boolean)))
      .sort((left, right) => left.localeCompare(right, 'es'))
  );
  readonly paginatedRoomChargeItems = computed(() => {
    const totalPages  = this.roomChargeCatalogTotalPages();
    const safePage    = Math.min(Math.max(this.roomChargeCatalogPage(), 1), totalPages);
    const startIndex  = (safePage - 1) * this.roomChargeCatalogPageSize;

    return this.filteredRoomChargeItems().slice(startIndex, startIndex + this.roomChargeCatalogPageSize);
  });
  readonly roomChargeTotal = computed(() =>
    this.roundCurrency(this.roomChargeLines().reduce((sum, line) => sum + line.total, 0))
  );
  readonly selectedChargeDetailTotal = computed(() =>
    this.roundCurrency((this.selectedChargeDetail()?.detalles ?? []).reduce((sum, detail) => sum + Number(detail.total ?? 0), 0))
  );
  readonly hasChargeDetailChanges = computed(() =>
    this.chargeDetailFingerprint(this.selectedChargeDetail()) !== this.chargeDetailFingerprint(this.originalSelectedChargeDetail())
  );
  readonly canManageReservationTags = computed(() =>
    Boolean(this.cleanText(this.room().reservationNumber)) && !this.isCheckoutSubmitting()
  );

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly toastService: ToastService
  ) {
    const roomNumber = this.route.snapshot.paramMap.get('roomNumber') ?? '';
    const navigationRoom = this.getNavigationRoom();

    this.requestedRoomNumber = roomNumber;
    this.requestedReservationNumber = navigationRoom?.RSV ?? '';

    if (navigationRoom) {
      this.room.set(this.buildRoomFromRackData(navigationRoom, roomNumber));
      return;
    }

    this.room.set(this.buildRoomFromNumber(roomNumber));
  }

  ngOnInit(): void {
    this.loadOperationalDate();
    this.setupInvoiceClientSearch();
    this.loadRoomStay();
  }

  updateCreditLimitDraft(value: string): void {
    this.creditLimitDraft.set(value);
    this.clearCreditMessages();
  }

  updateCreditCardNumberDraft(value: string): void {
    this.creditCardNumberDraft.set(value);
    this.clearCreditMessages();
  }

  updateCreditExpirationDraft(value: string): void {
    this.creditExpirationDraft.set(value);
    this.clearCreditMessages();
  }

  saveRoomCredit(): void {
    const amount = this.parseCreditAmount(this.creditLimitDraft());
    const cardNumber = this.cleanText(this.creditCardNumberDraft());
    const expiration = this.cleanText(this.creditExpirationDraft());

    if (!amount || amount <= 0) {
      this.creditErrorMessage.set('Indica un monto de crédito mayor que cero.');
      this.creditSuccessMessage.set('');
      return;
    }

    if (!cardNumber) {
      this.creditErrorMessage.set('Indica el número de tarjeta asociado al crédito.');
      this.creditSuccessMessage.set('');
      return;
    }

    if (!this.isValidCreditExpiration(expiration)) {
      this.creditErrorMessage.set('El vencimiento debe tener el formato MM/AA.');
      this.creditSuccessMessage.set('');
      return;
    }

    this.submitRoomCredit({
      numHabitacion: this.cleanText(this.room().roomNumber),
      lCredito: 1,
      mtoCredito: amount,
      numTarjeta: cardNumber,
      vence: expiration
    }, 'La línea de crédito fue activada correctamente.', true);
  }

  disableRoomCredit(): void {
    const roomNumber = this.cleanText(this.room().roomNumber);
    const amount = this.parseCreditAmount(this.creditLimitDraft()) || this.room().creditLimit;

    if (!roomNumber) {
      this.creditErrorMessage.set('No se pudo identificar la habitación.');
      return;
    }

    this.submitRoomCredit({
      numHabitacion: roomNumber,
      lCredito: 0,
      mtoCredito: amount > 0 ? amount : 0,
      numTarjeta: this.cleanText(this.creditCardNumberDraft()),
      vence: this.cleanText(this.creditExpirationDraft())
    }, 'La línea de crédito fue desactivada correctamente.', false);
  }

  private submitRoomCredit(payload: RoomCreditPayload, successMessage: string, enabled: boolean): void {
    if (this.creditSaving()) {
      return;
    }

    if (!payload.numHabitacion) {
      this.creditErrorMessage.set('No se pudo identificar la habitación.');
      return;
    }

    this.creditSaving.set(true);
    this.clearCreditMessages();

    this.roomStayManagementService
      .updateRoomCredit(payload)
      .pipe(
        finalize(() => this.creditSaving.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          if (this.isFailedApiResponse(response)) {
            this.creditErrorMessage.set(response.message || 'El servidor no confirmó el cambio de la línea de crédito.');
            return;
          }

          this.room.update((currentRoom) => ({
            ...currentRoom,
            creditEnabled: enabled,
            creditLimit: payload.mtoCredito,
            creditCardNumber: payload.numTarjeta,
            creditExpiration: payload.vence
          }));
          this.creditSuccessMessage.set(successMessage);
          this.toastService.success(successMessage, 4000, 'Línea de crédito');
        },
        error: (error) => {
          console.error('No se pudo actualizar la línea de crédito de la habitación.', error);
          this.creditErrorMessage.set('No se pudo actualizar la línea de crédito. Intenta nuevamente.');
        }
      });
  }

  private clearCreditMessages(): void {
    this.creditErrorMessage.set('');
    this.creditSuccessMessage.set('');
  }

  private parseCreditAmount(value: string): number {
    const amount = Number(this.cleanText(value).replace(/,/g, ''));
    return Number.isFinite(amount) ? Math.round((amount + Number.EPSILON) * 100) / 100 : 0;
  }

  private isValidCreditExpiration(value: string): boolean {
    return /^(0[1-9]|1[0-2])\/\d{2}$/.test(value);
  }

  setActiveTab(tab: ActiveTab): void {
    this.activeTab.set(tab);

    if (tab === 'account' && !this.accountStatement()) {
      this.loadAccountStatement();
    }
  }

  refreshAccountStatement(): void {
    this.loadAccountStatement(true);
  }

  setAccountFilter(filter: AccountFilter): void {
    this.accountFilter.set(filter);
  }

  toggleAccountCharge(charge: RoomStatementCharge): void {
    const key = `${charge.type}|${charge.number}`;

    this.expandedAccountCharges.update((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  isAccountChargeExpanded(charge: RoomStatementCharge): boolean {
    return this.expandedAccountCharges().has(`${charge.type}|${charge.number}`);
  }

  openChargeTransfer(charge: RoomStatementCharge): void {
    this.selectedTransferCharge.set(charge);
    this.selectedTransferRoom.set('');
    this.chargeTransferSearch.set('');
    this.chargeTransferError.set('');
    this.isChargeTransferModalOpen.set(true);
    this.isChargeTransferRoomsLoading.set(true);
    const date = this.todayDisplayDate();
    if (!date) {
      this.chargeTransferError.set('No se pudo obtener la fecha operativa para consultar las habitaciones ocupadas.');
      this.isChargeTransferRoomsLoading.set(false);
      return;
    }

    this.inHouseGuestsService.getInHouseGuests(date, date, this.getOperador()).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.isChargeTransferRoomsLoading.set(false))
    ).subscribe({
      next: (response) => {
        const currentRoom = this.cleanText(this.room().roomNumber);
        const uniqueRooms = new Map<string, InHouseGuest>();
        for (const guest of response.pax ?? []) {
          const roomNumber = this.cleanText(guest.numHabita);
          const reservation = this.cleanText(guest.codReserva);
          if (!roomNumber || !reservation || (roomNumber === currentRoom && reservation === this.cleanText(this.room().reservationNumber))) continue;
          uniqueRooms.set(`${reservation}|${roomNumber}`, guest);
        }
        this.chargeTransferRooms.set([...uniqueRooms.values()].sort((a, b) => a.numHabita.localeCompare(b.numHabita, undefined, { numeric: true })));
        if (!uniqueRooms.size) this.chargeTransferError.set('No hay otras habitaciones ocupadas disponibles para recibir el cargo.');
      },
      error: (error) => {
        console.error('No se pudieron consultar las habitaciones ocupadas.', error);
        this.chargeTransferError.set('No se pudieron cargar las habitaciones ocupadas. Intente nuevamente.');
      }
    });
  }

  closeChargeTransfer(): void {
    if (this.isChargeTransferSubmitting()) return;
    this.isChargeTransferModalOpen.set(false);
    this.selectedTransferCharge.set(null);
  }

  selectChargeTransferRoom(room: InHouseGuest): void {
    this.selectedTransferRoom.set(`${room.codReserva}|${room.numHabita}`);
    this.chargeTransferError.set('');
  }

  async confirmChargeTransfer(): Promise<void> {
    const charge = this.selectedTransferCharge();
    const target = this.chargeTransferRooms().find((room) => `${room.codReserva}|${room.numHabita}` === this.selectedTransferRoom());
    if (!charge || !target || this.isChargeTransferSubmitting()) return;

    this.isChargeTransferSubmitting.set(true);
    this.chargeTransferError.set('');
    try {
      const response = await firstValueFrom(this.roomStayManagementService.transferRoomCharge({
        tipCrgHab: this.cleanText(charge.type),
        numCrgHab: this.cleanText(charge.number),
        nuevoCodRsv: this.cleanText(target.codReserva),
        nuevoNumHab: this.cleanText(target.numHabita)
      }));
      if (this.isFailedApiResponse(response)) {
        throw new Error(this.normalizeApiMessage(response.message) || 'El sistema rechazó el traslado del cargo.');
      }
      this.toastService.success('El cargo se trasladó correctamente.', 3500, 'Cuenta');
      this.isChargeTransferModalOpen.set(false);
      this.selectedTransferCharge.set(null);
      await this.loadAccountStatement(true);
    } catch (error) {
      console.error('No se pudo trasladar el cargo.', error);
      this.chargeTransferError.set(this.getApiErrorMessage(error, 'No se pudo trasladar el cargo. Intente nuevamente.'));
    } finally {
      this.isChargeTransferSubmitting.set(false);
    }
  }

  private getApiErrorMessage(error: unknown, fallback: string): string {
    if (typeof error === 'string') {
      return this.extractApiMessage(error) || fallback;
    }

    if (error instanceof Error && error.message) {
      return this.extractApiMessage(error.message) || fallback;
    }

    if (typeof error === 'object' && error !== null) {
      const payload = error as { error?: unknown; message?: unknown; mensaje?: unknown; respuesta?: unknown };
      const message = this.extractApiMessage(payload.error) ||
        this.extractApiMessage(payload.message) ||
        this.extractApiMessage(payload.mensaje) ||
        this.extractApiMessage(payload.respuesta);
      if (message) return message;
    }

    return fallback;
  }

  private extractApiMessage(value: unknown): string {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) return '';
      if (trimmed.startsWith('{') || trimmed.startsWith('"{')) {
        try {
          return this.extractApiMessage(JSON.parse(trimmed) as unknown);
        } catch {
          // The body may be plain text that happens to begin with a brace.
        }
      }
      return this.normalizeApiMessage(trimmed);
    }

    if (typeof value === 'object' && value !== null) {
      const body = value as { message?: unknown; mensaje?: unknown; respuesta?: unknown; error?: unknown };
      return this.extractApiMessage(body.message) ||
        this.extractApiMessage(body.mensaje) ||
        this.extractApiMessage(body.respuesta) ||
        this.extractApiMessage(body.error);
    }

    return '';
  }

  private normalizeApiMessage(message: string | undefined): string {
    return (message ?? '').trim().replace(/^(?:ERROR\s*\|\s*)+/i, '').trim();
  }

  openAccountChargeDetail(charge: RoomStatementCharge): void {
    const sourceCharges = charge.bucket === 'lodging' ? this.room().lodgingCharges : this.room().extraCharges;
    const source = sourceCharges.find((item) => this.cleanText(item.numCrgHab || item.reference) === charge.number);

    if (!source) {
      this.toastService.warning('No se encontró el cargo original para abrir su detalle.', 4000, 'Cuenta');
      return;
    }

    this.viewChargeDetail(charge.bucket, source);
  }

  private async loadAccountStatement(force = false): Promise<void> {
    const roomNumber = this.cleanText(this.room().roomNumber || this.requestedRoomNumber);
    const reservationNumber = this.cleanText(this.room().reservationNumber || this.requestedReservationNumber);

    if (!roomNumber) {
      this.accountStatementError.set('No se pudo identificar la habitación para consultar la cuenta.');
      return;
    }

    if (this.isAccountStatementLoading() || (!force && this.accountStatement())) {
      return;
    }

    const requestId = ++this.accountStatementRequestId;
    this.isAccountStatementLoading.set(true);
    this.accountStatementError.set('');

    try {
      const statement = await this.roomStatementDataService.load(roomNumber, reservationNumber);

      if (requestId !== this.accountStatementRequestId) {
        return;
      }

      this.accountStatement.set(statement);
      this.expandedAccountCharges.set(new Set<string>());
    } catch (error) {
      if (requestId !== this.accountStatementRequestId) {
        return;
      }

      console.error('No se pudo cargar el detalle de la cuenta.', error);
      this.accountStatementError.set('No se pudo cargar el detalle de la cuenta. Revise la conexión con el API.');
    } finally {
      if (requestId === this.accountStatementRequestId) {
        this.isAccountStatementLoading.set(false);
      }
    }
  }

  private calculateAccountTotals(charges: RoomStatementCharge[]): RoomStatementTotals {
    const lines = charges.flatMap((charge) => charge.lines);

    return {
      subtotal: this.roundCurrency(lines.reduce((sum, line) => sum + line.subtotal, 0)),
      discount: this.roundCurrency(lines.reduce((sum, line) => sum + line.discount, 0)),
      net: this.roundCurrency(lines.reduce((sum, line) => sum + line.net, 0)),
      taxes: this.roundCurrency(lines.reduce((sum, line) => sum + line.taxes, 0)),
      total: this.roundCurrency(charges.reduce((sum, charge) => sum + charge.total, 0))
    };
  }

  startCommentsEditing(): void {
    if (this.isCommentsSaving()) {
      return;
    }

    this.commentsDraft.set(this.room().comments);
    this.commentsErrorMessage.set('');
    this.isCommentsEditing.set(true);
  }

  cancelCommentsEditing(): void {
    if (this.isCommentsSaving()) {
      return;
    }

    this.commentsDraft.set(this.room().comments);
    this.commentsErrorMessage.set('');
    this.isCommentsEditing.set(false);
  }

  updateCommentsDraft(value: string): void {
    this.commentsDraft.set(value);
    this.commentsErrorMessage.set('');
  }

  saveStayComments(): void {
    if (this.isCommentsSaving()) {
      return;
    }

    const room = this.room();
    const codReserva = this.cleanText(room.reservationNumber);
    const roomNumber = this.cleanText(room.roomNumber);
    const payload: RoomStayCommentsPayload = {
      comentarios: this.cleanText(this.commentsDraft()),
      operador: this.getOperador()
    };

    if (!codReserva || !roomNumber) {
      this.commentsErrorMessage.set('No se pudo identificar la reserva o la habitación para guardar el comentario.');
      return;
    }

    this.isCommentsSaving.set(true);
    this.commentsErrorMessage.set('');

    this.roomStayManagementService
      .updateStayComments(codReserva, roomNumber, payload)
      .pipe(
        finalize(() => this.isCommentsSaving.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.room.update((currentRoom) => ({ ...currentRoom, comments: payload.comentarios }));
          this.commentsDraft.set(payload.comentarios);
          this.isCommentsEditing.set(false);
          this.toastService.success(
            payload.comentarios ? 'Comentario actualizado correctamente.' : 'Comentario eliminado correctamente.',
            3500,
            'Comentarios'
          );
        },
        error: (error: unknown) => {
          console.error('No se pudo actualizar el comentario de la estancia.', error);
          this.commentsErrorMessage.set('No se pudo guardar el comentario. Intente nuevamente.');
        }
      });
  }

  openReservationTagsModal(): void {
    if (!this.canManageReservationTags()) {
      this.toastService.info('La reserva todavía no está disponible para gestionar etiquetas.', 3500, 'Etiquetas');
      return;
    }
    this.reservationTagsSaveError.set('');
    this.showReservationTagsModal.set(true);
  }

  closeReservationTagsModal(): void {
    if (!this.isSavingReservationTags()) this.showReservationTagsModal.set(false);
  }

  retryAssignedReservationTags(): void {
    this.loadAssignedReservationTags(this.room().reservationNumber, true);
  }

  saveReservationTags(selections: ReservaTagSeleccionado[]): void {
    if (this.isSavingReservationTags()) return;
    const codReserva = this.cleanText(this.room().reservationNumber);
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
    this.reservaTagsService.guardarTagsBatch(codReserva, {
      tags: normalizedSelections.map((selection) => ({
        idTag: selection.tag.idTag,
        observacion: selection.observacion?.trim().slice(0, 200) || null
      }))
    }).pipe(
      finalize(() => this.isSavingReservationTags.set(false)),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (response) => {
        if (!this.isSuccessfulTagResponse(response) || !Array.isArray(response.datos)) {
          this.reservationTagsSaveError.set(this.cleanTagApiMessage(response?.respuesta) || 'El servidor no confirmó el guardado de las etiquetas.');
          return;
        }
        const byTagId = new Map(this.assignedReservationTags().map((tag) => [tag.idTag, tag]));
        response.datos.forEach((tag) => byTagId.set(tag.idTag, tag));
        this.assignedReservationTags.set([...byTagId.values()].sort((left, right) => this.compareAssignedTags(left, right)));
        this.showReservationTagsModal.set(false);
        this.toastService.success('Etiquetas agregadas correctamente.', 4000, 'Etiquetas');
      },
      error: (error: unknown) => {
        this.reservationTagsSaveError.set(this.getReservationTagErrorMessage(error, 'No se pudieron guardar las etiquetas. Intente nuevamente.'));
      }
    });
  }

  notifyReservationTagSelection(message: string): void {
    this.toastService.info(message, 3500, 'Etiquetas');
  }

  async removeReservationTag(tag: ReservaTagAsignado): Promise<void> {
    if (tag.tipoAsignacion.toUpperCase() !== 'MANUAL') {
      this.toastService.info('Esta etiqueta es administrada automáticamente por el sistema.', 4000, 'Etiquetas');
      return;
    }
    if (!this.canManageReservationTags() || this.removingReservationTagIds().has(tag.idTag)) return;

    const result = await Swal.fire<string>({
      title: 'Retirar etiqueta',
      text: `¿Desea retirar la etiqueta “${tag.nombre}” de esta reserva? Esta acción quedará registrada en el historial.`,
      input: 'text',
      inputValue: 'Retirada desde la gestión de estadía.',
      inputLabel: 'Motivo (opcional)',
      inputAttributes: { maxlength: '200' },
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, retirar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#dc3545'
    });
    if (!result.isConfirmed) return;

    const codReserva = this.cleanText(this.room().reservationNumber);
    if (!codReserva) return;
    const motivo = this.cleanText(result.value).slice(0, 200) || 'Retirada desde la gestión de estadía.';
    this.removingReservationTagIds.update((ids) => new Set([...ids, tag.idTag]));
    try {
      const response = await firstValueFrom(
        this.reservaTagsService.retirarTag(codReserva, tag.idTag, motivo).pipe(takeUntilDestroyed(this.destroyRef))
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

  backToRoomRack(): void {
    void this.router.navigate(['/front-desk/room-rack']);
  }

  private refreshRoomRackAfterCheckout(): void {
    void this.router.navigate(['/front-desk/room-rack'], {
      replaceUrl: true,
      state: {
        refreshRoomRack: true,
        checkoutCompleted: true,
        checkedOutRoom: this.room().roomNumber
      }
    });
  }

  openActionModal(action: StayOperation): void {
    if (action.id === 'change-departure' && !this.todayDisplayDate() && !this.operationalDateService.loading()) {
      this.loadOperationalDate();
    }

    if (action.id !== 'change-departure' && this.actionRequiresOperationalDate(action.id) && !this.todayDisplayDate()) {
      const message = this.operationalDateService.loading()
        ? 'La fecha operativa todavía se está cargando.'
        : 'No se puede ejecutar esta operación sin una fecha operativa válida.';
      this.toastService.warning(message, 4000, 'Fecha operativa');
      return;
    }

    if (action.id !== 'change-room') {
      this.availableRoomsRequestId += 1;
      this.isAvailableRoomsLoading.set(false);
      this.availableRoomsLoaded.set(false);
      this.availableRoomOptions.set([]);
    }

    this.actionDraft.set(this.buildActionDraft(action.id));

    if (action.id === 'change-room') {
      this.roomChangeMode.set('change');
      this.availableRoomSearch.set('');
      this.loadAvailableRoomsForChange('change');
    }

    if (action.id === 'invoice-room') {
      this.resetInvoiceDraft();
      this.loadInvoiceCatalogs();
    }

    if (action.id === 'new-charge') {
      this.resetRoomChargeDraft();
      this.loadRoomChargePointOfSales();
    }
    this.activeAction.set(action);
  }

  closeActionModal(): void {
    if (this.isActionSelected('change-room')) {
      this.availableRoomsRequestId += 1;
      this.isAvailableRoomsLoading.set(false);
    }
    this.invoiceValidationMessage.set('');
    this.roomChargeValidationMessage.set('');
    this.activeAction.set(null);
  }

  updateActionDraft(patch: Partial<ActionModalDraft>): void {
    this.actionDraft.update((currentDraft) => ({ ...currentDraft, ...patch }));
  }

  onTargetRoomChange(targetRoom: string): void {
    const selectedRoom = this.roomOptions().find((option) => option.number === targetRoom);

    this.updateActionDraft({
      targetRoom,
      targetRoomType: selectedRoom?.type ?? this.actionDraft().targetRoomType
    });
  }

  setRoomChangeMode(mode: RoomChangeMode): void {
    if (this.roomChangeMode() === mode) return;
    this.roomChangeMode.set(mode);
    this.availableRoomSearch.set('');
    this.updateActionDraft({ targetRoom: '', targetRoomType: '' });
    this.loadAvailableRoomsForChange(mode);
  }

  canExecuteActiveAction(): boolean {
    const actionId = this.activeAction()?.id;

    if (actionId && this.actionRequiresOperationalDate(actionId) && !this.todayDisplayDate()) {
      return false;
    }

    if (this.isActionSelected('change-room')) {
      return (
        this.availableRoomsLoaded() &&
        !this.isAvailableRoomsLoading() &&
        !this.isRoomChangeSubmitting() &&
        this.roomOptions().length > 0 &&
        Boolean(this.actionDraft().targetRoom)
      );
    }

    if (this.isActionSelected('change-departure')) {
      return !this.departureDateValidationMessage() && !this.isDepartureChangeSubmitting();
    }

    if (this.isActionSelected('new-charge')) {
      return (
        Boolean(this.selectedRoomChargeGuest()) &&
        Boolean(this.roomChargeDraft().pointOfSale) &&
        this.roomChargeLines().length > 0 &&
        this.roomChargeTotal() > 0 &&
        !this.isRoomChargeSubmitting()
      );
    }

    if (this.isActionSelected('invoice-room')) {
      return (
        !this.isInvoiceSubmitting() &&
        !this.isCriticalStayRefreshing() &&
        !this.isInvoiceExchangeRateLoading()
      );
    }

    if (this.isActionSelected('print-statement')) {
      return !this.isStatementGenerating();
    }

    if (this.isActionSelected('check-out')) {
      return !this.hasPendingExtraCharges() && !this.isCheckoutSubmitting() && !this.isCriticalStayRefreshing();
    }

    return true;
  }

  executeActiveAction(): void {
    const action = this.activeAction();

    if (!action) {
      return;
    }

    if (!this.canExecuteActiveAction()) {
      const message = action.id === 'change-room'
        ? 'Espera a que carguen las habitaciones disponibles.'
        : 'Completa los datos requeridos antes de continuar.';
      this.toastService.info(message, 3000, 'Estancia');
      return;
    }

    let shouldClose = true;

    switch (action.id) {
      case 'change-room':
        shouldClose = false;
        void this.confirmRoomChange();
        break;
      case 'change-departure':
        shouldClose = false;
        void this.submitDepartureChange();
        break;
      case 'register-prepayment':
        this.applyPrepaymentRegistration();
        break;
      case 'new-charge':
        shouldClose = false;
        void this.submitRoomCharge();
        break;
      case 'print-statement':
        shouldClose = false;
        void this.generateRoomStatement();
        break;
      case 'invoice-room':
        shouldClose = false;
        void this.submitRoomInvoice();
        break;
      case 'check-out':
        shouldClose = false;
        void this.submitCheckOut();
        break;
      default:
        break;
    }

    if (shouldClose) {
      this.closeActionModal();
    }
  }

  isActionSelected(actionId: StayActionId): boolean {
    return this.activeAction()?.id === actionId;
  }

  trackByLabel(_: number, item: { label: string }): string {
    return item.label;
  }

  trackByCharge(_: number, item: Charge): string {
    return item.id;
  }

  formatHeaderDate(date: string): string {
    return normalizePmsDateDDMMYYYY(date) || '-';
  }

  formatCurrency(amount: number): string {
    return amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  }

  onInvoiceClientSearchChange(value: string): void {
    this.invoiceClientSearch.set(value);
    this.invoiceClientPage.set(1);
    this.invoiceCatalogClients.set([]);
    this.isInvoiceClientSearchLoading.set(true);
    this.invoiceClientSearchError.set('');
    this.invoiceClientSearchChanges.next({ page: 1, query: value.trim() });
  }

  openInvoiceClientPicker(): void {
    this.showInvoiceClientPicker.set(true);
    this.invoiceClientSearch.set('');
    this.invoiceClientPage.set(1);
    this.invoiceCatalogClients.set([]);
    this.invoiceClientTotalRecords.set(0);
    this.invoiceClientTotalPages.set(1);
    this.invoiceClientSearchError.set('');
    this.isInvoiceClientSearchLoading.set(true);
    this.invoiceClientSearchChanges.next({ page: 1, query: '' });
  }

  closeInvoiceClientPicker(): void {
    this.showInvoiceClientPicker.set(false);
    this.invoiceClientSearch.set('');
    this.invoiceValidationMessage.set('');
  }

  changeInvoiceClientPage(page: number): void {
    const nextPage = Math.max(1, Math.min(page, this.invoiceClientTotalPages()));
    if (nextPage === this.invoiceClientPage()) return;
    this.invoiceClientPage.set(nextPage);
    this.isInvoiceClientSearchLoading.set(true);
    this.invoiceClientSearchChanges.next({ page: nextPage, query: this.invoiceClientSearch().trim() });
  }

  selectInvoiceClient(client: InvoiceClient): void {
    this.selectedInvoiceClient.set(client);
    this.loadInvoiceClientActivity(client);
    this.invoiceClientSearch.set(client.name);
    this.showInvoiceClientPicker.set(false);
    this.invoiceValidationMessage.set('');
  }

  clearInvoiceClient(): void {
    this.selectedInvoiceClient.set(null);
    this.invoiceGeneralClientName.set(this.getDefaultInvoicePaxName());
    this.invoiceReservationActivity.set('0000.0');
    this.invoiceClientSearch.set('');
    this.showInvoiceClientPicker.set(false);
    this.invoiceValidationMessage.set('');
  }

  updateInvoicePaymentDraft(patch: Partial<InvoicePaymentDraft>): void {
    if (patch.moneda !== undefined) {
      const currency = this.cleanText(patch.moneda).toUpperCase() || this.invoiceBaseCurrency;
      this.invoiceValidationMessage.set('');
      this.invoicePaymentDraft.update((currentDraft) => ({
        ...currentDraft,
        ...patch,
        moneda: currency,
        amount: currency === this.invoiceBaseCurrency ? this.invoicePending() : null,
        tCambio: currency === this.invoiceBaseCurrency ? 1 : 0
      }));
      this.loadInvoiceExchangeRateForCurrency(currency);
      return;
    }

    this.invoicePaymentDraft.update((currentDraft) => ({ ...currentDraft, ...patch }));
  }

  onInvoicePaymentAmountFocus(): void {
    this.isInvoicePaymentAmountEditing.set(true);
    this.invoicePaymentAmountText.set(
      this.formatInvoicePaymentAmount(this.invoicePaymentDraft().amount)
    );
  }

  onInvoicePaymentAmountChange(value: string | number | null | undefined): void {
    const formattedValue = this.normalizeInvoicePaymentAmountText(value);
    const numericValue = this.parseInvoicePaymentAmount(formattedValue);

    this.invoicePaymentAmountText.set(formattedValue);
    this.invoicePaymentDraft.update((draft) => ({
      ...draft,
      amount: numericValue
    }));
  }

  onInvoicePaymentAmountBlur(): void {
    const amount = this.invoicePaymentDraft().amount;
    this.invoicePaymentDraft.update((draft) => ({
      ...draft,
      amount: amount === null ? null : this.roundCurrency(amount)
    }));
    this.isInvoicePaymentAmountEditing.set(false);
    this.invoicePaymentAmountText.set('');
  }

  toggleChargeInvoiceSelection(bucket: ChargeBucket, chargeId: string, selected: boolean): void {
    this.room.update((currentRoom) => {
      const updateCharges = (charges: Charge[]) =>
        charges.map((charge) => (charge.id === chargeId ? { ...charge, invoiceSelected: selected } : charge));

      return {
        ...currentRoom,
        lodgingCharges: bucket === 'lodging' ? updateCharges(currentRoom.lodgingCharges) : currentRoom.lodgingCharges,
        extraCharges: bucket === 'extras' ? updateCharges(currentRoom.extraCharges) : currentRoom.extraCharges
      };
    });

    this.resetInvoicePaymentsForSelectionChange();
  }

  addInvoicePayment(): void {
    const draft = this.invoicePaymentDraft();
    const method = this.invoicePaymentMethods().find((item) => item.code === draft.methodCode);
    const moneda = this.cleanText(draft.moneda).toUpperCase();
    const amount = this.roundCurrency(Number(draft.amount || 0));
    const exchangeRate = this.getInvoiceDraftExchangeRate(draft);
    const convertedAmount = this.roundCurrency(this.convertPaymentToInvoiceCurrency(amount, moneda, exchangeRate));

    this.invoiceValidationMessage.set('');

    if (this.isInvoiceExchangeRateLoading()) {
      this.invoiceValidationMessage.set('Espera a que termine la consulta del tipo de cambio.');
      return;
    }

    if (!method) {
      this.invoiceValidationMessage.set('Selecciona una forma de pago.');
      return;
    }

    if (!moneda) {
      this.invoiceValidationMessage.set('Selecciona la moneda del pago.');
      return;
    }

    if (amount <= 0) {
      this.invoiceValidationMessage.set('El monto debe ser mayor a 0.');
      return;
    }

    if (moneda !== this.invoiceBaseCurrency && exchangeRate <= 0) {
      this.invoiceValidationMessage.set('No se pudo determinar el tipo de cambio para la moneda seleccionada.');
      return;
    }

    this.invoiceAppliedPayments.update((payments) => [
      ...payments,
      {
        frmPago: method.code,
        tipo: method.tipo || method.tipPago,
        numTarjeta: this.cleanText(draft.numTarjeta),
        moneda,
        monto: amount,
        vencimiento: this.cleanText(draft.vencimiento),
        mtoTotal: convertedAmount,
        tCambio: exchangeRate,
        rateDate: this.todayDisplayDate(),
        orden: payments.length + 1,
        description: method.description,
      }
    ]);

    const nextPendingAmount = this.roundCurrency(
      this.convertPaymentFromInvoiceCurrency(this.invoicePending(), moneda, exchangeRate)
    );

    this.invoicePaymentDraft.set({
      methodCode: draft.methodCode,
      moneda,
      amount: nextPendingAmount > 0 ? nextPendingAmount : null,
      numTarjeta: '00000',
      vencimiento: '00/00',
      tCambio: exchangeRate
    });
  }

  removeInvoicePayment(order: number): void {
    this.invoiceAppliedPayments.update((payments) =>
      payments
        .filter((payment) => payment.orden !== order)
        .map((payment, index) => ({ ...payment, orden: index + 1 }))
    );
    this.invoicePaymentDraft.update((draft) => ({
      ...draft,
      amount: this.roundCurrency(
        this.convertPaymentFromInvoiceCurrency(
          this.invoicePending(),
          draft.moneda,
          this.getInvoiceDraftExchangeRate(draft)
        )
      )
    }));
  }

  viewInvoiceChargeDetail(): void {
    this.setActiveTab('account');
    this.toastService.info('Se abrio el detalle financiero de la estancia.', 3000, 'Facturacion');
  }

  viewChargeDetail(bucket: ChargeBucket, charge: Charge): void {
    const numCrgHab = this.cleanText(charge.numCrgHab || charge.reference);

    if (!numCrgHab) {
      this.toastService.warning('El cargo no tiene un numero de documento para consultar.', 3500, 'Cargos');
      return;
    }

    this.selectedChargeDetailSource.set({ bucket, charge });
    this.selectedChargeDetail.set(null);
    this.originalSelectedChargeDetail.set(null);
    this.chargeDetailErrorMessage.set('');
    this.chargeDetailAction.set(null);
    this.isChargeDetailSubmitting.set(false);
    this.isChargeDetailOpen.set(true);
    this.isChargeDetailLoading.set(true);

    this.roomStayManagementService
      .getRoomChargeDetailByNumber(numCrgHab)
      .pipe(
        finalize(() => this.isChargeDetailLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (detail) => {
          this.originalSelectedChargeDetail.set(this.cloneRoomChargeDetail(detail));
          this.selectedChargeDetail.set(this.cloneRoomChargeDetail(detail));
        },
        error: (error) => {
          console.error('No se pudo consultar el detalle del cargo.', error);
          this.chargeDetailErrorMessage.set(this.getApiErrorMessage(error, 'No se pudo consultar el detalle del cargo. Revise la conexión con el API.'));
        }
      });
  }

  async printRoomChargePdf(charge: Charge): Promise<void> {
    const numCrgHab = this.cleanText(charge.numCrgHab || charge.reference);
    if (!numCrgHab) {
      this.toastService.warning('El cargo no tiene un numero de documento para generar el PDF.', 4000, 'Cargos');
      return;
    }
    if (this.isRoomChargeDocumentBusy(charge)) {
      return;
    }

    this.setRoomChargeDocumentJob(charge, 'pdf');

    try {
      const result = await this.roomChargePdfService.openByOperation(numCrgHab);
      this.toastService.success(
        result === 'opened'
          ? 'El comprobante PDF se abrio en una nueva pestana.'
          : 'El navegador bloqueo la vista previa; el PDF fue descargado.',
        4500,
        'Cargo a habitacion'
      );
    } catch (error: unknown) {
      console.error('No se pudo generar el PDF del cargo de habitacion.', error);
      this.toastService.warning(this.documentErrorMessage(error, 'No se pudo generar el PDF del cargo.'), 5000, 'Cargo a habitacion');
    } finally {
      this.setRoomChargeDocumentJob(charge, null);
    }
  }

  async printRoomChargePos(charge: Charge): Promise<void> {
    const tipCrgHab = this.cleanText(charge.tipCrgHab) || 'CHB';
    const numCrgHab = this.cleanText(charge.numCrgHab || charge.reference);

    if (!numCrgHab) {
      this.toastService.warning('El cargo no tiene un numero de documento para imprimir.', 4000, 'Cargos');
      return;
    }
    if (this.isRoomChargeDocumentBusy(charge)) {
      return;
    }

    this.setRoomChargeDocumentJob(charge, 'pos');

    try {
      await this.roomChargePosPrintService.printByOperation(
        tipCrgHab,
        numCrgHab,
        'TIQUETE',
        'REIMPRESION'
      );
      this.toastService.success('Cargo enviado a la impresora TIQUETE.', 4000, 'Cargo a habitacion');
    } catch (error: unknown) {
      console.error('No se pudo imprimir el cargo de habitacion en TIQUETE.', error);
      this.toastService.warning(this.documentErrorMessage(error, 'No se pudo imprimir el cargo en TIQUETE.'), 5000, 'Cargo a habitacion');
    } finally {
      this.setRoomChargeDocumentJob(charge, null);
    }
  }

  isRoomChargeDocumentBusy(charge: Charge, job?: 'pdf' | 'pos'): boolean {
    const activeJob = this.roomChargeDocumentJobs()[this.roomChargeDocumentKey(charge)];
    return job ? activeJob === job : Boolean(activeJob);
  }

  isMasterFolioTransferBusy(charge: Charge): boolean {
    return this.masterFolioTransferJobs().has(this.roomChargeDocumentKey(charge));
  }

  async transferExtraChargeToMasterFolio(charge: Charge): Promise<void> {
    const key = this.roomChargeDocumentKey(charge);
    if (this.isMasterFolioTransferBusy(charge)) return;

    const payload = {
      tipCrgHab: this.cleanText(charge.tipCrgHab),
      numCrgHab: this.cleanText(charge.numCrgHab || charge.reference),
      codRsv: this.cleanText(charge.codRsv || this.room().reservationNumber),
      nuevoFolio: this.cleanText(this.room().masterFolio)
    };
    if (!payload.tipCrgHab || !payload.numCrgHab || !payload.codRsv || !payload.nuevoFolio) {
      this.toastService.warning('No se pudo identificar el cargo, la reserva o el Folio Master para realizar el traslado.', 5000, 'Cargos');
      return;
    }

    const confirmation = await Swal.fire({
      title: 'Trasladar al Folio Master',
      text: `El cargo ${payload.numCrgHab} se trasladará al Folio Master ${payload.nuevoFolio}.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Trasladar cargo',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      customClass: { container: 'next-confirm-container' }
    });
    if (!confirmation.isConfirmed) return;

    this.masterFolioTransferJobs.update((jobs) => new Set([...jobs, key]));
    try {
      const response = await firstValueFrom(this.roomStayManagementService.transferRoomChargeToMasterFolio(payload));
      if (this.isFailedApiResponse(response)) {
        this.toastService.warning(this.getApiErrorMessage(response, 'No se pudo trasladar el cargo al Folio Master.'), 5000, 'Cargos');
        return;
      }
      this.toastService.success('El cargo se trasladó al Folio Master correctamente.', 4000, 'Cargos');
      this.loadRoomStay();
    } catch (error) {
      console.error('No se pudo trasladar el cargo al Folio Master.', error);
      this.toastService.warning(this.getApiErrorMessage(error, 'No se pudo trasladar el cargo al Folio Master. Intente nuevamente.'), 5000, 'Cargos');
    } finally {
      this.masterFolioTransferJobs.update((jobs) => {
        const next = new Set(jobs);
        next.delete(key);
        return next;
      });
    }
  }

  closeChargeDetailModal(): void {
    this.isChargeDetailOpen.set(false);
    this.isChargeDetailLoading.set(false);
    this.isChargeDetailSubmitting.set(false);
    this.chargeDetailErrorMessage.set('');
    this.selectedChargeDetail.set(null);
    this.originalSelectedChargeDetail.set(null);
    this.selectedChargeDetailSource.set(null);
    this.chargeDetailAction.set(null);
  }

  async requestCloseChargeDetailModal(): Promise<void> {
    if (!this.hasChargeDetailChanges()) {
      this.closeChargeDetailModal();
      return;
    }

    const confirmation = await Swal.fire({
      title: 'Hay cambios sin guardar',
      text: 'Los cambios realizados en el detalle se perderan al cerrar.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Cerrar y descartar',
      cancelButtonText: 'Continuar editando',
      reverseButtons: true,
      focusCancel: true,
      customClass: { container: 'next-confirm-container' }
    });

    if (confirmation.isConfirmed) {
      this.closeChargeDetailModal();
    }
  }

  async refreshSelectedChargeDetail(): Promise<void> {
    const source = this.selectedChargeDetailSource();

    if (!source) {
      return;
    }

    if (this.hasChargeDetailChanges()) {
      const confirmation = await Swal.fire({
        title: 'Descartar cambios',
        text: 'Se volvera a consultar el cargo y se perderan los cambios locales.',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Actualizar y descartar',
        cancelButtonText: 'Cancelar',
        reverseButtons: true,
        focusCancel: true,
        customClass: { container: 'next-confirm-container' }
      });

      if (!confirmation.isConfirmed) {
        return;
      }
    }

    this.viewChargeDetail(source.bucket, source.charge);
  }

  trackByChargeDetail(_: number, item: RoomChargeLookupDetail): string {
    return `${item.numCrgHab}-${item.orden}-${item.codConsumo}`;
  }

  chargeBucketLabel(bucket: ChargeBucket | undefined): string {
    return bucket === 'extras' ? 'Cargos Extras' : 'Cargos de la Estancia';
  }

  formatDetailDate(value: string | null | undefined): string {
    return this.formatApiDate(value) || '-';
  }

  formatDetailTime(value: string | null | undefined): string {
    return this.formatApiTime(value) || '-';
  }

  canMutateChargeDetail(detail: RoomChargeLookupDetail): boolean {
    const estado = this.cleanText(detail.estado).toUpperCase();
    const cierre = this.cleanText(this.selectedChargeDetail()?.encabezado?.cierre).toUpperCase();

    return estado !== 'ANU' && estado !== '1' && cierre !== '1' && cierre !== 'S';
  }

  async editChargeDetailLine(detail: RoomChargeLookupDetail): Promise<void> {
    if (!this.canMutateChargeDetail(detail)) {
      this.toastService.info('Este item no se puede editar porque esta cerrado o anulado.', 3500, 'Cargos');
      return;
    }

    this.chargeDetailAction.set({ orden: detail.orden, action: 'edit' });
    const result = await Swal.fire({
      title: 'Editar item del cargo',
      html: `
        <div style="display:grid;gap:12px;text-align:left">
          <label style="display:grid;gap:6px;font-weight:700">Descripcion
            <input id="charge-detail-name" class="swal2-input" value="${this.escapeHtml(detail.nomConsumo)}" style="margin:0;width:100%">
          </label>
          <label style="display:grid;gap:6px;font-weight:700">Cantidad
            <input id="charge-detail-quantity" type="number" min="0" step="1" class="swal2-input" value="${Number(detail.cantidad || 0)}" style="margin:0;width:100%">
          </label>
          <label style="display:grid;gap:6px;font-weight:700">Precio
            <input id="charge-detail-price" type="number" min="0" step="0.01" class="swal2-input" value="${Number(detail.precio || 0)}" style="margin:0;width:100%">
          </label>
          <label style="display:grid;gap:6px;font-weight:700">Comentario
            <textarea id="charge-detail-comment" class="swal2-textarea" style="margin:0;width:100%">${this.escapeHtml(detail.comentario)}</textarea>
          </label>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'Aplicar al borrador',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      customClass: { container: 'next-confirm-container' },
      preConfirm: () => {
        const name = this.cleanText((document.getElementById('charge-detail-name') as HTMLInputElement | null)?.value);
        const quantity = Number((document.getElementById('charge-detail-quantity') as HTMLInputElement | null)?.value);
        const price = Number((document.getElementById('charge-detail-price') as HTMLInputElement | null)?.value);
        const comment = this.cleanText((document.getElementById('charge-detail-comment') as HTMLTextAreaElement | null)?.value);

        if (!name) {
          Swal.showValidationMessage('La descripcion es requerida.');
          return null;
        }

        if (!Number.isFinite(quantity) || quantity <= 0) {
          Swal.showValidationMessage('La cantidad debe ser mayor a 0.');
          return null;
        }

        if (!Number.isFinite(price) || price < 0) {
          Swal.showValidationMessage('El precio no es valido.');
          return null;
        }

        return { name, quantity, price, comment };
      }
    });

    this.chargeDetailAction.set(null);

    if (!result.isConfirmed || !result.value) {
      return;
    }

    this.updateSelectedChargeDetailLine(detail, {
      nomConsumo: result.value.name,
      cantidad: result.value.quantity,
      precio: result.value.price,
      total: this.roundCurrency(result.value.quantity * result.value.price),
      comentario: result.value.comment
    });
    this.toastService.info('Cambio preparado. Presione Guardar cambios para actualizar el cargo.', 4000, 'Cargos');
  }

  async transferChargeDetailLine(detail: RoomChargeLookupDetail): Promise<void> {
    if (!this.canMutateChargeDetail(detail)) {
      this.toastService.info('Este item no se puede trasladar porque esta cerrado o anulado.', 3500, 'Cargos');
      return;
    }

    this.chargeDetailAction.set({ orden: detail.orden, action: 'transfer' });
    const result = await Swal.fire({
      title: 'Trasladar item',
      input: 'text',
      inputLabel: 'Habitacion destino',
      inputPlaceholder: 'Ej. 711',
      inputValue: '',
      showCancelButton: true,
      confirmButtonText: 'Aplicar al borrador',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      customClass: { container: 'next-confirm-container' },
      inputValidator: (value) => {
        if (!this.cleanText(value)) {
          return 'Indique la habitacion destino.';
        }

        if (this.cleanText(value) === this.cleanText(detail.numHab)) {
          return 'La habitacion destino debe ser distinta.';
        }

        return null;
      }
    });

    this.chargeDetailAction.set(null);

    if (!result.isConfirmed) {
      return;
    }

    this.updateSelectedChargeDetailLine(detail, {
      numHab: this.cleanText(result.value),
      comentario: [detail.comentario, `Traslado preparado hacia habitacion ${this.cleanText(result.value)}.`].filter(Boolean).join(' | ')
    });
    this.toastService.info('Traslado preparado. Presione Guardar cambios para actualizar el cargo.', 4000, 'Cargos');
  }

  async annulChargeDetailLine(detail: RoomChargeLookupDetail): Promise<void> {
    if (!this.canMutateChargeDetail(detail)) {
      this.toastService.info('Este item ya esta cerrado o anulado.', 3500, 'Cargos');
      return;
    }

    if ((this.selectedChargeDetail()?.detalles.length ?? 0) <= 1) {
      this.toastService.info('El cargo debe conservar al menos un item. Para eliminarlo utilice Anular cargo completo.', 4000, 'Cargos');
      return;
    }

    this.chargeDetailAction.set({ orden: detail.orden, action: 'annul' });
    const confirmation = await Swal.fire({
      title: 'Anular item',
      text: `Se marcara como anulado "${detail.nomConsumo}" por ${this.formatCurrency(Number(detail.total || 0))}.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Anular item',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      customClass: { container: 'next-confirm-container' }
    });

    this.chargeDetailAction.set(null);

    if (!confirmation.isConfirmed) {
      return;
    }

    this.selectedChargeDetail.update((currentDetail) => {
      if (!currentDetail) {
        return currentDetail;
      }

      return {
        ...currentDetail,
        detalles: currentDetail.detalles.filter((item) =>
          !(item.orden === detail.orden && item.codConsumo === detail.codConsumo)
        )
      };
    });
    this.toastService.warning('Item retirado del borrador. Presione Guardar cambios para actualizar el cargo.', 4000, 'Cargos');
  }

  async annulCharge(bucket: ChargeBucket, requestedCharge: Charge): Promise<void> {
    const refreshedRoom = await this.refreshStayForCriticalOperation('anular el cargo');
    if (!refreshedRoom) {
      return;
    }

    const refreshedCharges = bucket === 'lodging' ? refreshedRoom.lodgingCharges : refreshedRoom.extraCharges;
    const charge = refreshedCharges.find(
      (item) => this.chargeBusinessKey(item) === this.chargeBusinessKey(requestedCharge)
    );

    if (!charge) {
      this.toastService.warning(
        'El cargo cambió o ya no está disponible. Se actualizó la estancia para mostrar la información vigente.',
        5000,
        'Cargos'
      );
      return;
    }

    const payloadBase = this.buildAnnulRoomChargePayload(bucket, charge, '');

    if (!payloadBase) {
      this.toastService.warning('El cargo no tiene la informacion necesaria para anularse.', 4000, 'Cargos');
      return;
    }

    const confirmation = await Swal.fire({
      title: 'Anular cargo',
      text: `Se anulara el cargo "${charge.concept}" por ${this.formatCurrency(charge.charge)}.${this.hasChargeDetailChanges() ? ' Los cambios sin guardar se descartaran.' : ''}`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Si, anular',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      customClass: { container: 'next-confirm-container' }
    });

    if (!confirmation.isConfirmed) {
      return;
    }

    const reasonResult = await Swal.fire({
      title: 'Motivo de anulacion',
      input: 'textarea',
      inputLabel: 'Indica el motivo de la anulacion',
      inputPlaceholder: 'Ej. Cargo duplicado, consumo no reconocido...',
      inputAttributes: {
        maxlength: '250',
        rows: '4'
      },
      showCancelButton: true,
      confirmButtonText: 'Aplicar anulacion',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      customClass: { container: 'next-confirm-container' },
      inputValidator: (value) => {
        const reason = this.cleanText(value);

        if (reason.length < 5) {
          return 'El motivo debe tener al menos 5 caracteres.';
        }

        return null;
      }
    });

    if (!reasonResult.isConfirmed) {
      return;
    }

    const payload = this.buildAnnulRoomChargePayload(bucket, charge, reasonResult.value);

    if (!payload) {
      this.toastService.warning('No se pudo preparar la anulacion del cargo.', 4000, 'Cargos');
      return;
    }

    this.roomStayManagementService
      .annulRoomCharge(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (this.isFailedApiResponse(response)) {
            this.toastService.warning(this.getApiErrorMessage(response, 'No se pudo anular el cargo.'), 5000, 'Cargos');
            return;
          }

          this.applyAnnulledCharge(bucket, charge, payload.motivo);
        },
        error: (error) => {
          console.error('No se pudo anular el cargo de habitacion.', error);
          this.toastService.warning(this.getApiErrorMessage(error, 'No se pudo anular el cargo. Intente nuevamente.'), 5000, 'Cargos');
        }
      });
  }

  private applyAnnulledCharge(bucket: ChargeBucket, charge: Charge, reason: string): void {
    this.room.update((currentRoom) => {
      const nextLodgingCharges = bucket === 'lodging'
        ? currentRoom.lodgingCharges.filter((item) => item.id !== charge.id)
        : currentRoom.lodgingCharges;
      const nextExtraCharges = bucket === 'extras'
        ? currentRoom.extraCharges.filter((item) => item.id !== charge.id)
        : currentRoom.extraCharges;

      return {
        ...currentRoom,
        lodgingCharges: nextLodgingCharges,
        extraCharges: nextExtraCharges,
        observations: [`Cargo anulado: ${charge.concept} (${this.formatCurrency(charge.charge)}). Motivo: ${reason}`, ...currentRoom.observations]
      };
    });

    this.resetInvoicePaymentsForSelectionChange();
    this.addTimelineEntry('Cargo anulado', `${charge.concept} fue anulado por ${this.formatCurrency(charge.charge)}. Motivo: ${reason}`);
    this.toastService.success('Cargo de habitacion anulado correctamente.', 4000, 'Cargos');

    if (this.isChargeDetailOpen()) {
      this.closeChargeDetailModal();
    }
  }

  private updateSelectedChargeDetailLine(
    detail: RoomChargeLookupDetail,
    patch: Partial<RoomChargeLookupDetail>
  ): void {
    this.selectedChargeDetail.update((currentDetail) => {
      if (!currentDetail) {
        return currentDetail;
      }

      return {
        ...currentDetail,
        detalles: currentDetail.detalles.map((item) =>
          item.orden === detail.orden && item.codConsumo === detail.codConsumo
            ? { ...item, ...patch }
            : item
        )
      };
    });
  }

  async saveChargeDetailChanges(): Promise<void> {
    if (!this.hasChargeDetailChanges() || this.isChargeDetailSubmitting()) {
      return;
    }

    const payload = this.buildUpdateRoomChargePayload();

    if (!payload) {
      this.toastService.warning('No se pudo preparar la actualizacion. Verifique el encabezado y los items del cargo.', 4500, 'Cargos');
      return;
    }

    const confirmation = await Swal.fire({
      title: 'Guardar cambios del cargo',
      text: `Se actualizara el cargo ${payload.numCrgHab} con ${payload.detalle.length} item(s) por ${this.formatCurrency(payload.mtoTotal)}.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Si, actualizar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      focusCancel: true,
      customClass: { container: 'next-confirm-container' }
    });

    if (!confirmation.isConfirmed) {
      return;
    }

    this.isChargeDetailSubmitting.set(true);

    this.roomStayManagementService
      .updateRoomCharge(payload)
      .pipe(
        finalize(() => this.isChargeDetailSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          if (this.isFailedApiResponse(response)) {
            this.toastService.warning(this.getApiErrorMessage(response, 'No se pudo actualizar el cargo de habitación.'), 5000, 'Cargos');
            return;
          }

          this.toastService.success('Cargo de habitacion actualizado correctamente.', 4000, 'Cargos');
          this.closeChargeDetailModal();
          this.loadRoomStay();
        },
        error: (error) => {
          console.error('No se pudo actualizar el cargo de habitacion.', error);
          this.toastService.warning(this.getApiErrorMessage(error, 'No se pudo actualizar el cargo de habitación. Intente nuevamente.'), 5000, 'Cargos');
        }
      });
  }

  private buildUpdateRoomChargePayload(): RoomChargePayload | null {
    const chargeDetail = this.selectedChargeDetail();
    const source = this.selectedChargeDetailSource();

    if (!chargeDetail || !source || !chargeDetail.detalles.length) {
      return null;
    }

    return buildRoomChargeUpdatePayload(
      chargeDetail.encabezado,
      chargeDetail.detalles,
      this.getOperador(),
      {
        tipCrgHab: source.charge.tipCrgHab,
        numCrgHab: source.charge.numCrgHab || source.charge.reference,
        codRsv: source.charge.codRsv || this.room().reservationNumber,
        numHab: source.charge.numHab || this.room().roomNumber,
        moneda: this.invoiceBaseCurrency
      }
    );
  }

  private cloneRoomChargeDetail(detail: RoomChargeLookupResponse): RoomChargeLookupResponse {
    return {
      encabezado: { ...detail.encabezado },
      detalles: detail.detalles.map((item) => ({ ...item }))
    };
  }

  private chargeDetailFingerprint(detail: RoomChargeLookupResponse | null): string {
    return detail ? JSON.stringify(detail) : '';
  }

  private buildAnnulRoomChargePayload(bucket: ChargeBucket, charge: Charge, reason: string): RoomChargeAnnulPayload | null {
    const numHab = bucket === 'lodging' ? this.cleanText(this.room().masterFolio) : this.cleanText(this.room().roomNumber);

    const payload: RoomChargeAnnulPayload = {
      tipCrgHab     : 'CHB',
      numCrgHab     : this.cleanText(charge.numCrgHab || charge.reference),
      codRsv        : this.cleanText(charge.codRsv || this.room().reservationNumber),
      numHab        : numHab,
      motivo        : this.cleanText(reason),
      operador      : this.getOperador()
    };

    const hasRequiredChargeData = Boolean(payload.tipCrgHab && payload.numCrgHab && payload.codRsv && payload.numHab && payload.operador);

    if (!hasRequiredChargeData) {
      return null;
    }

    return payload;
  }

  updateRoomChargeDraft(patch: Partial<RoomChargeDraft>): void {
    this.roomChargeValidationMessage.set('');
    this.roomChargeDraft.update((currentDraft) => ({ ...currentDraft, ...patch }));

    if (patch.itemSearch !== undefined) {
      this.roomChargeCatalogPage.set(1);
    }
  }

  setRoomChargeCatalogPage(page: number): void {
    const nextPage = Math.min(Math.max(Math.trunc(Number(page) || 1), 1), this.roomChargeCatalogTotalPages());
    this.roomChargeCatalogPage.set(nextPage);
  }

  setRoomChargeCategory(category: string): void {
    this.selectedRoomChargeCategory.set(category);
    this.roomChargeCatalogPage.set(1);
  }

  onRoomChargePointOfSaleChange(pointOfSaleCode: string): void {
    const selectedPointOfSale = this.roomChargePointOfSales().find((pointOfSale) => pointOfSale.code === pointOfSaleCode);

    this.roomChargeLines.set([]);
    this.roomChargeItems.set([]);
    this.roomChargeCatalogPage.set(1);
    this.selectedRoomChargeCategory.set('');
    this.updateRoomChargeDraft({
      pointOfSale     : pointOfSaleCode,
      priceList       : selectedPointOfSale?.priceList ?? '',
      currency        : selectedPointOfSale?.currency ?? this.invoiceBaseCurrency,
      itemSearch      : ''
    });

    if (selectedPointOfSale?.priceList) {
      this.loadRoomChargePriceListItems(selectedPointOfSale.priceList);
    }
  }

  addRoomChargeItem(item: RoomChargePriceListApiItem): void {
    const code = this.cleanText(item.MPV05_CodProducto);

    if (!code) {
      return;
    }

    this.roomChargeLines.update((lines) => {
      const existingLine = lines.find((line) => line.code === code);

      if (existingLine) {
        return lines.map((line) => (line.code === code ? this.recalculateRoomChargeLine({ ...line, quantity: line.quantity + 1 }) : line));
      }

      const currency = this.cleanText(item.MPV05_Moneda) || this.roomChargeDraft().currency || this.invoiceBaseCurrency;
      const line: RoomChargeLine = {
        id            : `${code}|${Date.now()}|${lines.length}`,
        group         : this.cleanText(item.MPV01_CodGrupo),
        category      : this.cleanText(item.MPV01_CodCategoria || item.MPV00_NomCategoria),
        code          ,
        name          : this.cleanText(item.MPV05_DesProducto || item.MPV05_NomCorto || code),
        quantity      : 1,
        price         : this.roundCurrency(Number(item.MPV05_PrecioTotal ?? 0)),
        total         : this.roundCurrency(Number(item.MPV05_PrecioTotal ?? 0)),
        currency      ,
        order         : lines.length + 1,
        comment       : ''
      };

      return [...lines, line];
    });

    this.updateRoomChargeDraft({ itemSearch: '' });
  }

  updateRoomChargeLine(lineId: string, patch: Partial<RoomChargeLine>): void {
    this.roomChargeValidationMessage.set('');
    this.roomChargeLines.update((lines) =>
      lines.map((line) => (line.id === lineId ? this.recalculateRoomChargeLine({ ...line, ...patch }) : line))
    );
  }

  removeRoomChargeLine(lineId: string): void {
    this.roomChargeLines.update((lines) =>
      lines.filter((line) => line.id !== lineId).map((line, index) => ({ ...line, order: index + 1 }))
    );
  }

  removeAllRoomChargeLines(): void {
    this.roomChargeLines.set([]);
    this.roomChargeValidationMessage.set('');
  }

  openAddGuestModal(): void {
    this.extraGuestValidationMessage.set('');
    this.resetExtraGuestForm();
    this.showExtraGuestModal.set(true);
    this.loadExtraGuestCatalogs();
  }

  openRoomingListDialog(): void {
    const room = this.room();
    const reservation = this.cleanText(room.reservationNumber);
    const roomNumber = this.cleanText(room.roomNumber);
    if (!reservation || ['S/D', 'N/D', '0'].includes(reservation.toUpperCase()) || !roomNumber) return;
    this.roomingListDialogContext.set({ codReserva: reservation, numHabita: roomNumber, categoria: room.roomCategory });
  }

  closeRoomingListDialog(): void {
    this.roomingListDialogContext.set(null);
    this.loadRoomStay();
  }

  closeExtraGuestModal(): void {
    if (this.isExtraGuestSaving()) {
      return;
    }

    this.showExtraGuestModal.set(false);
    this.extraGuestValidationMessage.set('');
    this.extraGuestNationalitySearch.set('');
    this.isExtraGuestNationalitySearchOpen.set(false);
    this.extraGuestForm.markAsUntouched();
  }

  openExtraGuestNationalitySearch(): void {
    this.isExtraGuestNationalitySearchOpen.set(true);
  }

  onExtraGuestNationalitySearchChange(value: string): void {
    this.extraGuestNationalitySearch.set(value);
    this.extraGuestForm.controls.codNacion.setValue('');
    this.extraGuestForm.controls.codNacion.markAsDirty();
    this.isExtraGuestNationalitySearchOpen.set(true);
  }

  closeExtraGuestNationalitySearch(): void {
    setTimeout(() => this.isExtraGuestNationalitySearchOpen.set(false), 120);
  }

  selectExtraGuestNationality(nationality: Nationality): void {
    this.extraGuestForm.controls.codNacion.setValue(nationality.CR06_Codigo);
    this.extraGuestForm.controls.codNacion.markAsDirty();
    this.extraGuestForm.controls.codNacion.markAsTouched();
    this.extraGuestNationalitySearch.set(nationality.CR06_Descripcion);
    this.isExtraGuestNationalitySearchOpen.set(false);
  }

  isExtraGuestFieldInvalid(field: keyof ExtraGuestForm): boolean {
    const control = this.extraGuestForm.controls[field];
    return control.invalid && (control.dirty || control.touched);
  }

  getExtraGuestFieldError(field: keyof ExtraGuestForm): string {
    const control = this.extraGuestForm.controls[field];

    if (control.errors?.['required']) return 'Campo requerido';
    if (control.errors?.['pmsDate']) return 'Ingresa una fecha válida en formato dd/mm/yyyy';
    if (control.errors?.['email']) return 'Correo invalido';
    if (control.errors?.['maxlength']) return 'Longitud maxima excedida';

    return '';
  }

  normalizeExtraGuestBirthDate(): void {
    const control = this.extraGuestForm.controls.fecNac;
    const normalized = normalizePmsDateInputDDMMYYYY(control.value);

    if (normalized) {
      control.setValue(normalized);
    }
    control.markAsTouched();
  }

  async saveExtraGuest(): Promise<void> {
    const operationalDate = this.todayDisplayDate();
    if (!operationalDate) {
      this.extraGuestValidationMessage.set('No se puede agregar el huesped sin una fecha operativa valida.');
      return;
    }
    if (this.extraGuestForm.invalid) {
      this.extraGuestForm.markAllAsTouched();
      this.extraGuestValidationMessage.set('Completa los campos obligatorios del huesped.');
      return;
    }

    const payload = this.buildExtraGuestPayload();

    if (!payload) {
      this.extraGuestValidationMessage.set('Faltan datos de reserva o habitacion para agregar el huesped.');
      return;
    }

    const confirmation = await Swal.fire({
      title: 'Agregar huesped',
      text: `Se agregara ${payload.nombre} ${payload.apellido} a la habitacion ${payload.numHabita}.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Si, guardar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true
    });

    if (!confirmation.isConfirmed) {
      return;
    }

    this.isExtraGuestSaving.set(true);
    this.extraGuestValidationMessage.set('');

    this.roomStayManagementService
      .createRoomingListGuest(payload)
      .pipe(
        finalize(() => this.isExtraGuestSaving.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          if (this.isFailedApiResponse(response)) {
            this.extraGuestValidationMessage.set(response.message || 'No se pudo agregar el huesped.');
            return;
          }

          this.applyExtraGuest(payload);
          this.showExtraGuestModal.set(false);
          this.toastService.success('Huesped agregado correctamente.', 4000, 'Rooming list');
          this.loadRoomStay();
        },
        error: (error) => {
          console.error('No se pudo agregar el huesped.', error);
          this.extraGuestValidationMessage.set('No se pudo agregar el huesped.');
        }
      });
  }

  private resetRoomChargeDraft(): void {
    const firstGuest = this.roomChargeGuests()[0];
    const firstPointOfSale = this.roomChargePointOfSales()[0];

    this.roomChargeDraft.set({
      guestDocument: firstGuest?.document ?? '',
      pointOfSale: firstPointOfSale?.code ?? '',
      priceList: firstPointOfSale?.priceList ?? '',
      currency: firstPointOfSale?.currency ?? this.invoiceBaseCurrency,
      itemSearch: '',
      comment: ''
    });
    this.roomChargeItems.set([]);
    this.roomChargeLines.set([]);
    this.roomChargeCatalogPage.set(1);
    this.selectedRoomChargeCategory.set('');
    this.roomChargeValidationMessage.set('');
  }

  private resetExtraGuestForm(): void {
    this.extraGuestForm.reset({
      tipDocu           : this.extraGuestDocumentTypes()[0]?.codigo ?? '',
      numDocu           : '',
      codNacion         : '',
      nombre            : '',
      apellido          : '',
      fecNac            : '',
      sexo              : '',
      estCivil          : '',
      tiPax             : this.extraGuestPaxTypes()[0]?.CR03_CodTipo ?? '',
      direccion         : '',
      email             : '',
      motivo            : '',
      procede           : '',
      mdoArribo         : ''
    });
    this.extraGuestNationalitySearch.set('');
    this.isExtraGuestNationalitySearchOpen.set(false);
  }

  private loadExtraGuestCatalogs(): void {
    if (this.extraGuestDocumentTypes().length && this.extraGuestNationalities().length && this.extraGuestPaxTypes().length) {
      this.applyExtraGuestCatalogDefaults();
      return;
    }

    this.isExtraGuestCatalogLoading.set(true);

    forkJoin({
      documentTypes: this.clienteService.getTipoIdentificacionOptions().pipe(
        catchError((error) => {
          console.error('No se pudieron cargar los tipos de documento.', error);
          return of([] as SelectOption[]);
        })
      ),
      nationalities: this.nationalitiesService.getNationalities().pipe(
        catchError((error) => {
          console.error('No se pudieron cargar las nacionalidades.', error);
          return of([] as Nationality[]);
        })
      ),
      paxTypes: this.paxTypesService.getPaxTypes().pipe(
        catchError((error) => {
          console.error('No se pudieron cargar los tipos de pax.', error);
          return of([] as PaxType[]);
        })
      )
    })
      .pipe(
        finalize(() => this.isExtraGuestCatalogLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ documentTypes, nationalities, paxTypes }) => {
        this.extraGuestDocumentTypes.set(
          documentTypes.map((item) => ({
            codigo: this.cleanText(item.value),
            descripcion: this.cleanText(item.label)
          }))
        );
        this.extraGuestNationalities.set(nationalities);
        this.extraGuestPaxTypes.set(paxTypes);
        this.applyExtraGuestCatalogDefaults();
      });
  }

  private applyExtraGuestCatalogDefaults(): void {
    if (!this.extraGuestForm.controls.tipDocu.value) {
      this.extraGuestForm.controls.tipDocu.setValue(this.extraGuestDocumentTypes()[0]?.codigo ?? '');
    }

    if (!this.extraGuestForm.controls.tiPax.value) {
      this.extraGuestForm.controls.tiPax.setValue(this.extraGuestPaxTypes()[0]?.CR03_CodTipo ?? '');
    }
  }

  private buildExtraGuestPayload(): RoomingListUpdatePayload | null {
    const raw          = this.extraGuestForm.getRawValue();
    const room         = this.room();
    const operador     = this.getOperador();
    const codRsv       = this.cleanText(room.reservationNumber);
    const numHabita    = this.cleanText(room.roomNumber);

    if (!codRsv || !numHabita) {
      return null;
    }

    return {
      proceso       : 6,
      idOpe         : operador,
      codRsv        ,
      numHabita     ,
      codNacion     : this.cleanText(raw.codNacion),
      tipDocu       : this.cleanText(raw.tipDocu),
      numDocu       : this.cleanText(raw.numDocu),
      nombre        : this.cleanText(raw.nombre),
      apellido      : this.cleanText(raw.apellido),
      fecNac        : normalizePmsDateInputDDMMYYYY(raw.fecNac),
      sexo          : this.cleanText(raw.sexo),
      estCivil      : this.cleanText(raw.estCivil),
      tiPax         : this.cleanText(raw.tiPax),
      direccion     : this.cleanText(raw.direccion),
      email         : this.cleanText(raw.email),
      motivo        : this.cleanText(raw.motivo),
      procede       : this.cleanText(raw.procede),
      mdoArribo     : this.cleanText(raw.mdoArribo),
      orden         : this.room().guests.length + 1,
      operador          
    };
  }

  private applyExtraGuest(payload: RoomingListUpdatePayload): void {
    const guest: Guest = {
      name            : [payload.nombre, payload.apellido].map((item) => this.cleanText(item)).filter(Boolean).join(' ') || 'S/D',
      documentType    : payload.tipDocu || 'S/D',
      document        : payload.numDocu || 'S/D',
      nationality     : payload.codNacion || 'S/D',
      birthDate       : payload.fecNac
    };

    this.room.update((currentRoom) => ({
      ...currentRoom,
      guestsCount: currentRoom.guestsCount + 1,
      guests: [...currentRoom.guests, guest],
      observations: [`Huesped agregado al rooming list: ${guest.name}.`, ...currentRoom.observations]
    }));

    this.addTimelineEntry('Huesped agregado', `${guest.name} fue agregado a la habitacion ${payload.numHabita}.`);
  }

  private loadRoomChargePointOfSales(): void {
    this.isRoomChargeCatalogLoading.set(true);
    this.roomChargePointOfSales.set([]);
    this.roomChargeItems.set([]);
    this.roomChargeCatalogPage.set(1);

    this.roomStayManagementService
      .getRoomChargePointOfSales('PF')
      .pipe(
        catchError((error) => {
          console.error('No se pudieron cargar los puntos de venta.', error);
          this.toastService.warning('No se pudieron cargar los puntos de venta del operador.', 3500, 'Cargo habitacion');
          return of([] as RoomChargePointOfSaleApi[]);
        }),
        finalize(() => this.isRoomChargeCatalogLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((pointOfSales) => {
        const mappedPointOfSales = pointOfSales
          .map((pointOfSale) => this.mapRoomChargePointOfSale(pointOfSale))
          .filter((pointOfSale) => pointOfSale.code.length > 0);

        this.roomChargePointOfSales.set(mappedPointOfSales);

        const selectedPointOfSale = mappedPointOfSales[0];
        this.roomChargeDraft.update((draft) => ({
          ...draft,
          pointOfSale: selectedPointOfSale?.code ?? '',
          priceList: selectedPointOfSale?.priceList ?? '',
          currency: selectedPointOfSale?.currency ?? draft.currency
        }));

        if (selectedPointOfSale?.priceList) {
          this.loadRoomChargePriceListItems(selectedPointOfSale.priceList);
        } else if (!mappedPointOfSales.length) {
          this.roomChargeValidationMessage.set('No hay puntos de venta asignados para este operador.');
        }
      });
  }

  private loadRoomChargePriceListItems(priceList: string): void {
    const normalizedPriceList = this.cleanText(priceList);

    if (!normalizedPriceList) {
      this.roomChargeItems.set([]);
      this.roomChargeCatalogPage.set(1);
      this.roomChargeValidationMessage.set('El punto de venta no tiene lista de precios configurada.');
      return;
    }

    this.isRoomChargeItemsLoading.set(true);

    this.roomStayManagementService
      .getRoomChargePriceListItems(normalizedPriceList)
      .pipe(
        catchError((error) => {
          console.error('No se pudo cargar la lista de precios del punto de venta.', error);
          this.toastService.warning('No se pudo cargar la lista de precios del punto de venta.', 3500, 'Cargo habitacion');
          return of([] as RoomChargePriceListApiItem[]);
        }),
        finalize(() => this.isRoomChargeItemsLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((items) => {
        this.roomChargeItems.set(items);
        this.roomChargeCatalogPage.set(1);

        if (!items.length) {
          this.roomChargeValidationMessage.set('La lista de precios no tiene consumos disponibles.');
        }
      });
  }

  private mapRoomChargePointOfSale(pointOfSale: RoomChargePointOfSaleApi): RoomChargePointOfSale {
    const pointOfSaleCode = this.cleanText(pointOfSale.MPV10_CodPntVenta || pointOfSale.MPV07_CodPntVenta);
    const priceList = this.cleanText(
      pointOfSale.MPV04_CodLstPrecio || pointOfSale.MPV10_CodLstPrecio || pointOfSale.MPV07_CodLstPrecio
    );

    return {
      code: pointOfSaleCode,
      name: this.cleanText(pointOfSale.MPV07_NomPntVenta) || pointOfSaleCode,
      priceList,
      currency: this.cleanText(pointOfSale.MPV04_Moneda).toUpperCase() || this.invoiceBaseCurrency
    };
  }

  private recalculateRoomChargeLine(line: RoomChargeLine): RoomChargeLine {
    const quantity = Math.max(Number(line.quantity || 0), 0);
    const price = this.roundCurrency(Math.max(Number(line.price || 0), 0));

    return {
      ...line,
      quantity,
      price,
      total: this.roundCurrency(quantity * price)
    };
  }

  private async submitRoomCharge(): Promise<void> {
    if (!this.todayDisplayDate()) {
      this.roomChargeValidationMessage.set('No se puede registrar el cargo sin una fecha operativa válida.');
      return;
    }

    const payload = this.buildRoomChargePayload();

    if (!payload) {
      this.roomChargeValidationMessage.set('Completa huesped, punto de venta y al menos un consumo con monto mayor a 0.');
      return;
    }

    const confirmation = await Swal.fire({
      title: 'Confirmar cargo de habitacion',
      text: `Se registrara un cargo por ${this.formatCurrency(payload.mtoTotal)} a la habitacion ${payload.numHab}.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Si, registrar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true
    });

    if (!confirmation.isConfirmed) {
      return;
    }

    this.isRoomChargeSubmitting.set(true);
    this.roomChargeValidationMessage.set('');

    this.roomStayManagementService
      .createRoomCharge(payload)
      .pipe(
        finalize(() => this.isRoomChargeSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          if (this.isFailedApiResponse(response)) {
            this.roomChargeValidationMessage.set(response.message || 'No se pudo registrar el cargo de habitacion.');
            return;
          }

          this.applySubmittedRoomCharge(payload);
          this.closeActionModal();
          this.loadRoomStay();
        },
        error: (error) => {
          console.error('No se pudo registrar el cargo de habitacion.', error);
          this.roomChargeValidationMessage.set('No se pudo registrar el cargo de habitacion.');
          this.toastService.warning('No se pudo registrar el cargo de habitacion.', 4000, 'Cargo habitacion');
        }
      });
  }

  private buildRoomChargePayload(): RoomChargePayload | null {
    const room             = this.room();
    const draft            = this.roomChargeDraft();
    const guest            = this.selectedRoomChargeGuest();
    const pointOfSale      = this.selectedRoomChargePointOfSale();
    const operator         = this.getOperador();
    const fecha            = this.todayDisplayDate();
    const hora             = this.currentTimeLabel();
    const currency         = this.cleanText(pointOfSale?.currency || draft.currency || this.roomChargeLines()[0]?.currency || this.invoiceBaseCurrency);
    const validLines       = this.roomChargeLines().filter((line) => line.quantity > 0 && line.price >= 0 && line.total > 0);

    if (
      !fecha ||
      !guest ||
      !draft.pointOfSale ||
      !room.reservationNumber ||
      !room.roomNumber ||
      !validLines.length ||
      this.roomChargeTotal() <= 0
    ) {
      return null;
    }

    return {
      proceso       : 1,
      tipCrgHab     : 'CH',
      numCrgHab     : '',
      codRsv        : this.cleanText(room.reservationNumber),
      numHab        : this.cleanText(room.roomNumber),
      pntVenta      : this.cleanText(draft.pointOfSale),
      fecha         ,
      hora          ,
      numDocu       : this.cleanText(guest.document),
      nombrePax     : this.cleanText(guest.name),
      mtoTotal      : this.roomChargeTotal(),
      moneda        : currency,
      cierre        : 0,
      numCierre     : 0,
      operador      : operator,
      detalle       : validLines.map((line, index) => ({
        codRsv        : this.cleanText(room.reservationNumber),
        numHab        : this.cleanText(room.roomNumber),
        pntVenta      : this.cleanText(draft.pointOfSale),
        fecha         ,
        hora          ,
        grupo         : this.cleanText(line.group),
        categoria     : this.cleanText(line.category),
        codConsumo    : this.cleanText(line.code),
        nomConsumo    : this.cleanText(line.name),
        cantidad      : Number(line.quantity || 0),
        precio        : this.roundCurrency(Number(line.price || 0)),
        total         : this.roundCurrency(Number(line.total || 0)),
        moneda        : this.cleanText(line.currency || currency),
        tipNPedido    : '',
        numNPedido    : '',
        codMozo       : '',
        incluido      : 0,
        exonerado     : 0,
        orden         : index + 1,
        comentario    : this.cleanText(line.comment || draft.comment),
        operador      : operator
      }))
    };
  }

  private applySubmittedRoomCharge(payload: RoomChargePayload): void {
    const numCrgHab = this.cleanText(payload.numCrgHab) || this.cleanText(payload.pntVenta);
    const charge: Charge = {
      id                : this.buildChargeId(numCrgHab, payload.fecha, payload.hora, this.room().extraCharges.length),
      tipCrgHab         : this.cleanText(payload.tipCrgHab) || 'CH',
      numCrgHab         ,
      codRsv            : this.cleanText(payload.codRsv),
      numHab            : this.cleanText(payload.numHab),
      date              : payload.fecha,
      time              : payload.hora,
      concept           : payload.detalle.length === 1 ? payload.detalle[0].nomConsumo : `Cargo habitacion ${payload.pntVenta}`,
      reference         : numCrgHab,
      charge            : payload.mtoTotal,
      payment           : 0,
      balance           : this.totalToCharge() + payload.mtoTotal,
      invoiceSelected   : true
    };

    this.room.update((currentRoom) => ({
      ...currentRoom,
      extraCharges: [charge, ...currentRoom.extraCharges],
      observations: [
        `Cargo de habitacion registrado a ${payload.nombrePax} por ${this.formatCurrency(payload.mtoTotal)}.`,
        ...currentRoom.observations
      ]
    }));

    this.addTimelineEntry('Cargo de habitacion', `${payload.detalle.length} consumo(s) registrados desde ${payload.pntVenta}.`);
    this.toastService.success('Cargo de habitacion registrado correctamente.', 4000, 'Cargo habitacion');
  }

  private loadAvailableRoomsForChange(mode: RoomChangeMode = this.roomChangeMode()): void {
    const room = this.room();
    const category = mode === 'upgrade' ? '' : this.cleanText(room.roomCategory);
    const requestId = ++this.availableRoomsRequestId;

    if (!room.checkIn || !room.checkOut || (mode === 'change' && !category)) {
      this.isAvailableRoomsLoading.set(false);
      this.availableRoomsLoaded.set(true);
      this.availableRoomOptions.set([]);
      this.toastService.warning('No hay datos suficientes para consultar disponibilidad.', 3500, 'Habitaciones');
      return;
    }

    this.isAvailableRoomsLoading.set(true);
    this.availableRoomsLoaded.set(false);
    this.availableRoomOptions.set([]);

    this.roomStayManagementService
      .getAvailableRooms(room.checkIn, room.checkOut, category)
      .pipe(
        catchError((error) => {
          console.error('No se pudo cargar la disponibilidad de habitaciones.', error);
          this.toastService.warning('No se pudo cargar habitaciones disponibles.', 3500, 'Habitaciones');
          return of([] as RoomAvailabilityApiRoom[]);
        }),
        finalize(() => {
          if (requestId === this.availableRoomsRequestId) this.isAvailableRoomsLoading.set(false);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((availableRooms) => {
        if (requestId !== this.availableRoomsRequestId) return;
        const options = availableRooms
          .filter((item) => Number(item.cantidadDisponible ?? 0) > 0)
          .map((item) => this.mapAvailableRoomOption(item))
          .filter((item) => item.number !== this.cleanText(room.roomNumber));

        this.availableRoomOptions.set(options);
        this.availableRoomsLoaded.set(true);

        const firstOption = options[0];
        if (firstOption) {
          this.updateActionDraft({
            targetRoom: firstOption.number,
            targetRoomType: firstOption.type
          });
        } else {
          this.toastService.info(
            mode === 'upgrade'
              ? 'No hay habitaciones disponibles para realizar un upgrade en estas fechas.'
              : 'No hay habitaciones disponibles para la categoria y fechas seleccionadas.',
            3500,
            'Habitaciones'
          );
        }
      });
  }

  private mapAvailableRoomOption(room: RoomAvailabilityApiRoom): RoomOption {
    const description = this.cleanText(room.descripcion) || this.cleanText(room.cateHab) || 'Habitacion';
    const type = this.cleanText(room.tipoHab);

    return {
      number: this.cleanText(room.numHab),
      type: type ? `${description} / ${type}` : description
    };
  }

  private loadRoomStay(): void {
    const roomNumber = this.requestedRoomNumber || this.room().roomNumber;

    if (!roomNumber) {
      return;
    }

    this.isStayLoading.set(true);
    this.stayErrorMessage.set('');

    this.roomStayManagementService
      .getRoomStay(roomNumber, this.requestedReservationNumber)
      .pipe(
        catchError((error) => {
          console.error('No se pudo cargar la estancia de la habitacion.', error);
          this.stayErrorMessage.set('No se pudo cargar la informacion real de la estancia.');
          this.toastService.warning('Se mantiene la informacion disponible del Room Rack.', 3500, 'Estancia');
          return of(null);
        }),
        finalize(() => this.isStayLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((stay) => {
        if (!stay) {
          this.loadAssignedReservationTags(this.room().reservationNumber);
          return;
        }

        this.room.set(this.mapApiStayToRoomStay(stay));
        this.accountStatement.set(null);
        this.accountStatementError.set('');
        this.expandedAccountCharges.set(new Set<string>());
        this.syncCreditDraftFromRoom(this.room());
        this.requestedReservationNumber = stay.codReserva;
        this.loadAssignedReservationTags(stay.codReserva);
        if (this.activeTab() === 'account') {
          this.loadAccountStatement(true);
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

    this.reservaTagsService.obtenerTagsReserva(codReserva).pipe(
      finalize(() => {
        if (requestId === this.assignedTagsRequestId) this.isAssignedTagsLoading.set(false);
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (response) => {
        if (requestId !== this.assignedTagsRequestId || normalizedCode !== this.assignedTagsReservationCode) return;
        if (!this.isSuccessfulTagResponse(response) || !Array.isArray(response.datos)) {
          this.assignedTagsError.set(this.cleanTagApiMessage(response?.respuesta) || 'No se pudieron cargar las etiquetas asignadas.');
          return;
        }
        this.assignedReservationTags.set([...response.datos].sort((left, right) => this.compareAssignedTags(left, right)));
      },
      error: (error: unknown) => {
        if (requestId !== this.assignedTagsRequestId) return;
        this.assignedTagsError.set(this.getReservationTagErrorMessage(error, 'No se pudieron cargar las etiquetas asignadas.'));
      }
    });
  }

  private mapApiStayToRoomStay(stay: RoomStayApiData): RoomStay {
    const checkIn = this.formatApiDate(stay.fechaIng);
    const checkOut = this.formatApiDate(stay.fechaSal);
    const observations = [stay.observacion]
      .map((item) => this.cleanText(item))
      .filter((item) => item.length > 0);

    return {
      roomNumber            : this.cleanText(stay.numHabita) || this.room().roomNumber,
      roomType              : [stay.catHabi, stay.tipHabi].map((item) => this.cleanText(item)).filter(Boolean).join(' / ') || this.room().roomType,
      roomCategory          : this.cleanText(stay.catHabi) || this.room().roomCategory,
      status                : 'OCCUPIED',
      agency                : this.cleanText(stay.nombreAgencia) || this.cleanText(stay.codAgencia) || 'S/D',
      rate                  : this.cleanText(stay.codTarifa) || 'S/D',
      reservationNumber     : this.cleanText(stay.codReserva) || this.room().reservationNumber,
      checkIn               ,
      checkOut              ,
      nights                : Number(stay.noches ?? 0),
      guestsCount           : Number(stay.numPax ?? stay.roomingList?.length ?? 0),
      childrenCount         : Number(stay.numChild ?? 0),
      masterFolio           : this.cleanText(stay.folio) || 'S/F',
      plan                  : this.cleanText(stay.codPlan) || 'S/D',
      reservedAt            : '',
      observations          ,
      comments              : this.cleanText(stay.comentarios),
      guests                : Array.isArray(stay.roomingList)
        ? stay.roomingList
            .slice()
            .sort((left, right) => Number(left.orden ?? 0) - Number(right.orden ?? 0))
            .map((guest) => ({
              name            : [guest.nombre, guest.apellidos].map((item) => this.cleanText(item)).filter(Boolean).join(' ') || 'S/D',
              documentType    : this.cleanText(guest.tipDocu) || 'S/D',
              document        : this.cleanText(guest.numDocu) || this.cleanText(guest.numInterno) || 'S/D',
              nationality     : this.cleanText(guest.nacionalidad) || 'S/D',
              birthDate       : this.formatApiDate(guest.fecNaci)
            }))
        : [],
      lodgingCharges        : this.mapApiCharges(stay.cargosFolioMaster),
      extraCharges          : this.mapApiCharges(stay.cargosExtras),
      prepaid               : 0,
      creditEnabled         : Number(stay.credito ?? 0) === 1,
      creditLimit           : Number(stay.limiteCre ?? 0) > 0 ? Number(stay.limiteCre) : 0,
      creditCardNumber      : this.cleanText(stay.tarjeta),
      creditExpiration      : this.cleanText(stay.vence),
      operator              :
        this.cleanText(stay.roomingList?.[0]?.operador) ||
        this.cleanText(stay.cargosFolioMaster?.[0]?.operador) ||
        this.cleanText(stay.cargosExtras?.[0]?.operador) ||
        this.room().operator
    };
  }

  private mapApiCharges(charges: RoomStayApiCharge[] | null | undefined): Charge[] {
    let balance = 0;

    if (!Array.isArray(charges)) {
      return [];
    }

    return charges.map((charge, index) => {
      const amount      = Number(charge.totCargo ?? 0);
      balance           += amount;
      const date        = this.formatApiDate(charge.fecCargo);
      const time        = this.formatApiTime(charge.horaCargo);
      const reference   = this.cleanText(charge.numCrgHab) || this.cleanText(charge.folio);
      const apiCharge   = charge as RoomStayApiCharge & { tipCrgHab?: string; tipoCrgHab?: string; tipCargo?: string };

      return {
        id                : this.buildChargeId(reference, date, time, index),
        tipCrgHab         : this.cleanText(apiCharge.tipCrgHab) || this.cleanText(apiCharge.tipoCrgHab) || this.cleanText(apiCharge.tipCargo) || 'CHB',
        numCrgHab         : this.cleanText(charge.numCrgHab) || reference,
        codRsv            : this.cleanText(charge.codReserva) || this.cleanText(this.room().reservationNumber),
        numHab            : this.cleanText(charge.numHab) || this.cleanText(this.room().roomNumber),
        date              ,
        time              ,
        concept           : this.cleanText(charge.nombreHuesped) || 'Cargo',
        reference         ,
        charge            : amount,
        payment           : 0,
        balance           ,
        invoiceSelected   : true
      };
    });
  }

  private syncCreditDraftFromRoom(room: RoomStay): void {
    this.creditLimitDraft.set(room.creditLimit ? String(room.creditLimit) : '');
    this.creditCardNumberDraft.set(room.creditCardNumber);
    this.creditExpirationDraft.set(room.creditExpiration);
    this.clearCreditMessages();
  }

  private formatApiTime(value: string | null | undefined): string {
    const [hour, minute] = this.cleanText(value).split(':');

    if (!hour || !minute) {
      return this.cleanText(value);
    }

    return `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
  }

  private formatApiDate(value: string | null | undefined): string {
    return normalizePmsDateDDMMYYYY(value);
  }

  private normalizeReservationTagSelections(selections: ReservaTagSeleccionado[]): ReservaTagSeleccionado[] {
    const unique = new Map<number, ReservaTagSeleccionado>();
    selections.forEach((selection) => {
      if (!unique.has(selection.tag.idTag)) {
        unique.set(selection.tag.idTag, {
          tag: selection.tag,
          observacion: selection.observacion?.trim().slice(0, 200) || null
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

  private cleanText(value: string | number | null | undefined): string {
    return (value ?? '').toString().trim();
  }

  private roomChargeDocumentKey(charge: Charge): string {
    return this.cleanText(charge.numCrgHab || charge.reference || charge.id);
  }

  private setRoomChargeDocumentJob(charge: Charge, job: 'pdf' | 'pos' | null): void {
    const key = this.roomChargeDocumentKey(charge);
    this.roomChargeDocumentJobs.update((jobs) => {
      const next = { ...jobs };
      if (job) {
        next[key] = job;
      } else {
        delete next[key];
      }
      return next;
    });
  }

  private documentErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof Error && error.message.trim()) {
      return error.message.trim();
    }
    if (typeof error === 'string' && error.trim()) {
      return error.trim();
    }
    return fallback;
  }

  private normalizeSearchTerm(value: string | number | null | undefined): string {
    return this.cleanText(value)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  private sumCharges(charges: Charge[]): number {
    return charges.reduce((total, item) => total + item.charge - item.payment, 0);
  }

  private sumSelectedCharges(charges: Charge[]): number {
    return this.sumCharges(charges.filter((charge) => charge.invoiceSelected));
  }

  private getSelectedInvoiceCharges(): Charge[] {
    const room = this.room();

    return [...room.lodgingCharges, ...room.extraCharges].filter((charge) => charge.invoiceSelected);
  }

  private chargeBusinessKey(charge: Charge): string {
    return [
      this.cleanText(charge.tipCrgHab).toUpperCase(),
      this.cleanText(charge.numCrgHab || charge.reference)
    ].join('|');
  }

  private invoiceChargeSnapshot(charges: Charge[]): string {
    return charges
      .map((charge) => `${this.chargeBusinessKey(charge)}|${this.roundCurrency(charge.charge)}|${this.roundCurrency(charge.payment)}`)
      .sort()
      .join('||');
  }

  private applyInvoiceSelection(selectedChargeKeys: ReadonlySet<string>): void {
    this.room.update((currentRoom) => {
      const applySelection = (charges: Charge[]) =>
        charges.map((charge) => ({
          ...charge,
          invoiceSelected: selectedChargeKeys.has(this.chargeBusinessKey(charge))
        }));

      return {
        ...currentRoom,
        lodgingCharges: applySelection(currentRoom.lodgingCharges),
        extraCharges: applySelection(currentRoom.extraCharges)
      };
    });
  }

  private async refreshStayForCriticalOperation(operationLabel: string): Promise<RoomStay | null> {
    if (this.isCriticalStayRefreshing()) {
      return null;
    }

    const currentRoom = this.room();
    const roomNumber = this.cleanText(this.requestedRoomNumber || currentRoom.roomNumber);
    const reservationNumber = this.cleanText(this.requestedReservationNumber || currentRoom.reservationNumber);

    if (!roomNumber) {
      this.toastService.warning('No se pudo identificar la habitación que debe actualizarse.', 4000, 'Estancia');
      return null;
    }

    this.isCriticalStayRefreshing.set(true);

    try {
      const stay = await firstValueFrom(
        this.roomStayManagementService.getRoomStay(roomNumber, reservationNumber)
      );

      if (!stay) {
        throw new Error('El backend no devolvió la estancia solicitada.');
      }

      const refreshedRoom = this.mapApiStayToRoomStay(stay);
      const refreshedReservation = this.cleanText(refreshedRoom.reservationNumber);
      const reservationChanged = Boolean(
        reservationNumber &&
        refreshedReservation &&
        reservationNumber !== refreshedReservation
      );

      this.room.set(refreshedRoom);
      this.syncCreditDraftFromRoom(refreshedRoom);
      this.requestedRoomNumber = refreshedRoom.roomNumber;
      this.requestedReservationNumber = refreshedReservation;
      this.stayErrorMessage.set('');
      this.loadAssignedReservationTags(refreshedReservation);

      if (reservationChanged) {
        this.toastService.warning(
          'La habitación ahora pertenece a otra reserva. La operación fue cancelada y la vista fue actualizada.',
          5500,
          'Estancia'
        );
        return null;
      }

      return refreshedRoom;
    } catch (error) {
      console.error(`No se pudo actualizar la estancia antes de ${operationLabel}.`, error);
      this.toastService.warning(
        `No se pudo actualizar la estancia antes de ${operationLabel}. La operación fue cancelada.`,
        5000,
        'Estancia'
      );
      return null;
    } finally {
      this.isCriticalStayRefreshing.set(false);
    }
  }

  private buildChargeId(reference: string, date: string, time: string, index: number): string {
    return [reference || 'SIN-REF', date || 'SIN-FECHA', time || 'SIN-HORA', index].join('|');
  }

  private resetInvoicePaymentsForSelectionChange(): void {
    this.invoiceAppliedPayments.set([]);
    this.invoiceValidationMessage.set('');
    this.invoicePaymentDraft.update((draft) => ({
      ...draft,
      amount: this.roundCurrency(this.convertPaymentFromInvoiceCurrency(this.invoiceTotal(), draft.moneda, this.getInvoiceDraftExchangeRate(draft)))
    }));
  }

  private resetInvoiceDraft(): void {
    const defaultMethod = this.invoicePaymentMethods()[0]?.code ?? '';
    const defaultCurrency = this.getDefaultInvoiceCurrency();

    this.selectedInvoiceClient.set(null);
    this.invoiceGeneralClientName.set(this.getDefaultInvoicePaxName());
    this.showInvoiceClientPicker.set(false);
    this.invoiceClientPage.set(1);
    this.invoiceClientTotalPages.set(1);
    this.invoiceClientTotalRecords.set(0);
    this.invoiceReservationVoucher.set('');
    this.invoiceReservationObservation.set('');
    this.invoiceReservationProvider.set('');
    this.invoiceReservationActivity.set('0000.0');
    this.isInvoiceActivityLoading.set(false);
    this.invoiceActivityLoadError.set('');
    this.invoiceClientSearch.set('');
    this.invoiceCatalogClients.set([]);
    this.invoiceClientSearchError.set('');
    this.isInvoiceClientSearchLoading.set(false);
    this.invoiceAppliedPayments.set([]);
    this.invoiceUsdExchangeRate.set(null);
    this.invoiceSelectedExchangeRate.set(null);
    this.invoiceValidationMessage.set('');
    this.invoiceExchangeRateLoadError.set('');
    this.invoicePaymentDraft.set({
      methodCode      : defaultMethod,
      moneda          : defaultCurrency,
      amount          : this.invoiceTotal(),
      numTarjeta      : '00000',
      vencimiento     : '00/00',
      tCambio         : defaultCurrency === this.invoiceBaseCurrency ? 1 : 0
    });

    this.loadInvoiceExchangeRateForCurrency(defaultCurrency);
  }

  private getDefaultInvoicePaxName(): string {
    return this.cleanText(this.room().guests.find((guest) => this.cleanText(guest.name))?.name);
  }

  private setupInvoiceClientSearch(): void {
    this.invoiceClientSearchChanges
      .pipe(
        debounceTime(300),
        switchMap(({ page, query: rawQuery }) => {
          const query = this.cleanText(rawQuery);
          this.invoiceClientSearchError.set('');

          if (query.length === 1) {
            this.invoiceCatalogClients.set([]);
            this.invoiceClientTotalRecords.set(0);
            this.invoiceClientTotalPages.set(1);
            this.isInvoiceClientSearchLoading.set(false);
            return of(null);
          }

          this.isInvoiceClientSearchLoading.set(true);

          return this.clienteService.getClientes(page, 10, query || undefined).pipe(
            catchError((error) => {
              console.error('No se pudieron buscar los clientes para facturación.', error);
              this.invoiceClientSearchError.set('No se pudieron consultar los clientes.');
              return of({ data: [] as ClienteUI[], totalRegistros: 0, paginaActual: page, pageSize: 10, totalPages: 1 });
            }),
            finalize(() => this.isInvoiceClientSearchLoading.set(false))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response) => {
        this.invoiceCatalogClients.set(response?.data?.map((client) => this.mapInvoiceClient(client)) ?? []);
        this.invoiceClientPage.set(response?.paginaActual ?? 1);
        this.invoiceClientTotalPages.set(response?.totalPages ?? 1);
        this.invoiceClientTotalRecords.set(response?.totalRegistros ?? 0);
      });
  }

  private mapInvoiceClient(client: ClienteUI): InvoiceClient {
    return {
      code: this.cleanText(client.codigo),
      name: this.cleanText(client.nombre) || 'CLIENTE SIN NOMBRE',
      document: this.cleanText(client.ruc),
      address: this.cleanText(client.direccion) || 'S/D',
      email: this.cleanText(client.email || client.emailPrincipal),
      enviarCorreo: client.enviarCorreo === true,
      codigoActividad: this.cleanText(client.codigoActividad)
    };
  }

  private loadInvoiceClientActivity(client: InvoiceClient): void {
    const requestId = ++this.invoiceActivityRequestId;
    this.invoiceActivityLoadError.set('');
    if (!client.enviarCorreo || !client.document) {
      this.invoiceReservationActivity.set('0000.0');
      this.isInvoiceActivityLoading.set(false);
      return;
    }
    this.invoiceReservationActivity.set('');
    this.isInvoiceActivityLoading.set(true);
    this.actividadComercialService.getActividades(client.document).pipe(
      timeout(20000),
      catchError((error) => {
        console.error('No se pudo cargar la actividad comercial del cliente.', error);
        if (requestId === this.invoiceActivityRequestId) {
          this.invoiceActivityLoadError.set(error instanceof TimeoutError
            ? 'La consulta de actividad comercial no respondió en 20 segundos. Revise la conexión de este equipo.'
            : error instanceof HttpErrorResponse
              ? `No se pudo consultar la actividad comercial (HTTP ${error.status}). Revise la conexión o la sesión de este equipo.`
              : 'No se pudo consultar la actividad comercial del cliente.');
        }
        return of([]);
      }),
      finalize(() => {
        if (requestId === this.invoiceActivityRequestId) this.isInvoiceActivityLoading.set(false);
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((activities) => {
      if (requestId !== this.invoiceActivityRequestId || this.selectedInvoiceClient()?.code !== client.code) return;
      const primary = activities.find((item) => Number(item.MPV32_Principal) === 1) ?? activities[0];
      this.invoiceReservationActivity.set(this.cleanText(primary?.MPV32_CodigoAMH) || client.codigoActividad);
    });
  }

  private loadInvoiceCatalogs(): void {
    this.isInvoiceCatalogLoading.set(true);
    this.invoiceCatalogLoadError.set('');

    this.roomStayManagementService
      .getPointOfSalePaymentMethods('PF')
      .pipe(
        timeout(20000),
        catchError((error) => {
          console.error('No se pudo cargar formas de pago de punto de venta.', error);
          const message = error instanceof TimeoutError
            ? 'La consulta de formas de pago no respondió en 20 segundos. Revise la conexión de este equipo.'
            : error instanceof HttpErrorResponse
              ? `No se pudieron cargar las formas de pago (HTTP ${error.status}). Revise la conexión o la sesión de este equipo.`
              : 'No se pudieron cargar las formas de pago. Revise la conexión de este equipo.';
          this.invoiceCatalogLoadError.set(message);
          this.toastService.warning(message, 5000, 'Facturación');
          return of([] as PointOfSalePaymentMethodApi[]);
        }),
        finalize(() => this.isInvoiceCatalogLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((methods) => {
        const mappedMethods = methods.map((method) => this.mapInvoicePaymentMethod(method));
        this.invoicePaymentMethods.set(mappedMethods);
        if (!mappedMethods.length && !this.invoiceCatalogLoadError()) {
          this.invoiceCatalogLoadError.set('No hay formas de pago configuradas para el punto de venta PF.');
        }

        const currentMethod = this.invoicePaymentDraft().methodCode;
        if (!currentMethod || !mappedMethods.some((method) => method.code === currentMethod)) {
          this.updateInvoicePaymentDraft({ methodCode: mappedMethods[0]?.code ?? '' });
        }
      });

    this.loadInvoicePointOfSaleDocuments();

    if (!this.invoiceCurrencies().length) {
      this.monedaService
        .getAll()
        .pipe(
          catchError((error) => {
            console.error('No se pudo cargar monedas.', error);
            this.toastService.warning('No se pudo cargar el catalogo de monedas.', 3500, 'Facturacion');
            return of([] as MonedaUI[]);
          }),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe((currencies) => {
          const activeCurrencies = currencies
            .filter((currency) => Number(currency.activo ?? 0) !== 0)
            .sort((a, b) => Number(a.orden ?? 0) - Number(b.orden ?? 0));

          this.invoiceCurrencies.set(activeCurrencies);

          const defaultCurrency = this.getDefaultInvoiceCurrency();
          const draft = this.invoicePaymentDraft();
          if (!draft.moneda || !this.invoiceCurrencyOptions().some((currency) => currency.codMoneda === draft.moneda)) {
            this.updateInvoicePaymentDraft({ moneda: defaultCurrency, tCambio: defaultCurrency === this.invoiceBaseCurrency ? 1 : 0 });
          }
        });
    }
  }

  private loadInvoicePointOfSaleDocuments(): void {
    this.isInvoiceDocumentsLoading.set(true);
    this.invoiceDocumentSelectionError.set('');
    this.invoicePointOfSaleDocuments.set([]);

    this.roomStayManagementService
      .getPointOfSaleDocuments('PF')
      .pipe(
        timeout(20000),
        catchError((error) => {
          console.error('No se pudieron cargar los documentos del punto de venta PF.', error);
          this.invoiceDocumentSelectionError.set(
            error instanceof TimeoutError
              ? 'La consulta de tipos de documento no respondió en 20 segundos. Revise la conexión de este equipo.'
              : error instanceof HttpErrorResponse
                ? `No se pudieron cargar los tipos de documento (HTTP ${error.status}). Revise la conexión o la sesión de este equipo.`
                : 'No se pudieron cargar los tipos de documento.'
          );
          return of([] as PointOfSaleDocumentApi[]);
        }),
        finalize(() => this.isInvoiceDocumentsLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((documents) => {
        this.invoicePointOfSaleDocuments.set(
          documents.map((document) => ({
            ...document,
            MPV31_CodPntVenta: this.cleanText(document.MPV31_CodPntVenta).toUpperCase(),
            MPV31_CodDocu: this.cleanText(document.MPV31_CodDocu).toUpperCase(),
            MPV31_Descripcion: this.cleanText(document.MPV31_Descripcion),
            MPV31_Principal: Number(document.MPV31_Principal || 0),
            MPV31_Operador: this.cleanText(document.MPV31_Operador)
          }))
        );

        if (!this.selectedInvoiceDocument() && !this.invoiceDocumentSelectionError()) {
          this.invoiceDocumentSelectionError.set('No hay documentos configurados para el punto de venta PF.');
        }
      });
  }

  private mapInvoicePaymentMethod(method: PointOfSalePaymentMethodApi): InvoicePaymentMethod {
    return {
      code            : this.cleanText(method.CA05_Codigo),
      description     : this.cleanText(method.CA05_Descripcion) || this.cleanText(method.CA05_Codigo),
      tipo            : this.cleanText(method.CA05_Tipo),
      tipPago         : this.cleanText(method.CA05_TipPago),
      ndias           : Number(method.CA05_NDias ?? 0)
    };
  }

  retryInvoiceExchangeRate(): void {
    this.invoiceValidationMessage.set('');
    this.loadInvoiceExchangeRateForCurrency(this.invoicePaymentDraft().moneda);
  }

  private loadInvoiceExchangeRateForCurrency(currency: string): void {
    const moneda = this.cleanText(currency).toUpperCase();
    const operationalDate = this.todayDisplayDate();
    this.invoiceExchangeRateLoadError.set('');

    if (!operationalDate) {
      this.invoiceValidationMessage.set('No se puede consultar el tipo de cambio sin una fecha operativa válida.');
      return;
    }

    const selectedCurrency = moneda || this.invoiceBaseCurrency;
    const requestId = ++this.invoiceExchangeRateRequestId;
    let requestError = '';
    const selectedCurrencyRequest =
      selectedCurrency === this.invoiceBaseCurrency || selectedCurrency === 'COL'
        ? of([] as TipoCambio[])
        : this.tipoCambioService.fetchTipoCambio(operationalDate, selectedCurrency.toLowerCase()).pipe(
            catchError((error) => {
              console.error(`No se pudo cargar el tipo de cambio de ${selectedCurrency}.`, error);
              requestError = this.invoiceRateLoadErrorMessage(error, selectedCurrency);
              return of([] as TipoCambio[]);
            })
          );

    this.isInvoiceExchangeRateLoading.set(true);

    forkJoin({
      usdItems: this.tipoCambioService.fetchTipoCambio(operationalDate, this.invoiceBaseCurrency.toLowerCase()).pipe(
        catchError((error) => {
          console.error('No se pudo cargar el tipo de cambio de USD.', error);
          requestError = this.invoiceRateLoadErrorMessage(error, this.invoiceBaseCurrency);
          return of([] as TipoCambio[]);
        })
      ),
      selectedItems: selectedCurrencyRequest
    })
      .pipe(
        timeout(20000),
        catchError((error) => {
          console.error('La consulta del tipo de cambio no terminó.', error);
          requestError = error instanceof TimeoutError
            ? 'La consulta del tipo de cambio no respondió en 20 segundos. Revise la conexión de este equipo e intente de nuevo.'
            : this.invoiceRateLoadErrorMessage(error, selectedCurrency);
          return of({ usdItems: [] as TipoCambio[], selectedItems: [] as TipoCambio[] });
        }),
        finalize(() => {
          if (requestId === this.invoiceExchangeRateRequestId) {
            this.isInvoiceExchangeRateLoading.set(false);
          }
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ usdItems, selectedItems }) => {
        if (requestId !== this.invoiceExchangeRateRequestId) {
          return;
        }

        const usdQuote = usdItems[0] ?? null;
        const selectedQuote = selectedCurrency === this.invoiceBaseCurrency
          ? usdQuote
          : selectedCurrency === 'COL'
            ? this.buildLocalCurrencyQuote(operationalDate)
            : selectedItems[0] ?? null;
        const exchangeRate = this.calculateInvoicePaymentExchangeRate(
          selectedCurrency,
          usdQuote,
          selectedQuote
        );

        this.invoiceUsdExchangeRate.set(usdQuote);
        this.invoiceSelectedExchangeRate.set(selectedQuote);
        this.invoicePaymentDraft.update((draft) => ({
          ...draft,
          moneda: selectedCurrency,
          amount: exchangeRate > 0
            ? this.roundCurrency(this.convertPaymentFromInvoiceCurrency(this.invoicePending(), selectedCurrency, exchangeRate))
            : null,
          tCambio: exchangeRate
        }));

        if (requestError) {
          this.invoiceExchangeRateLoadError.set(requestError);
          this.invoiceValidationMessage.set(requestError);
        } else if (!usdQuote) {
          const message = selectedCurrency === this.invoiceBaseCurrency
            ? 'No se pudo mostrar el tipo de cambio de USD para la fecha operativa.'
            : 'No se pudo obtener el tipo de cambio de USD requerido para convertir el pago.';
          this.invoiceExchangeRateLoadError.set(message);
          this.invoiceValidationMessage.set(message);
        } else if (selectedCurrency !== this.invoiceBaseCurrency && exchangeRate <= 0) {
          const message = `No hay un tipo de cambio válido para recibir pagos en ${selectedCurrency}.`;
          this.invoiceExchangeRateLoadError.set(message);
          this.invoiceValidationMessage.set(message);
        }
      });
  }

  private invoiceRateLoadErrorMessage(error: unknown, currency: string): string {
    if (error instanceof TimeoutError) {
      return `La consulta del tipo de cambio de ${currency} no respondió en 20 segundos. Revise la conexión de este equipo e intente de nuevo.`;
    }
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return typeof navigator !== 'undefined' && !navigator.onLine
          ? `Este equipo aparece sin conexión. No se pudo consultar el tipo de cambio de ${currency}.`
          : `El navegador no pudo conectar con el servicio de tipo de cambio de ${currency}. Revise la red, el proxy y los certificados de este equipo.`;
      }
      if (error.status === 401 || error.status === 403) {
        return `El servicio de tipo de cambio de ${currency} rechazó la sesión o los permisos (HTTP ${error.status}). Vuelva a iniciar sesión.`;
      }
      return `No se pudo consultar el tipo de cambio de ${currency} (HTTP ${error.status}).`;
    }
    return `No se pudo consultar el tipo de cambio de ${currency}. Revise la conexión e intente de nuevo.`;
  }

  private async validateInvoiceExchangeRatesBeforeSubmit(): Promise<boolean> {
    const payments = this.invoiceAppliedPayments();
    const draftCurrency = this.cleanText(this.invoicePaymentDraft().moneda).toUpperCase();
    const requestedCurrencies = [
      ...new Set(
        [...payments.map((payment) => payment.moneda), draftCurrency]
          .map((currency) => this.cleanText(currency).toUpperCase())
          .filter((currency) => currency && currency !== this.invoiceBaseCurrency && currency !== 'COL')
      )
    ];

    this.isInvoiceExchangeRateLoading.set(true);
    const requestId = ++this.invoiceExchangeRateRequestId;

    try {
      const operationalDate = normalizePmsDateDDMMYYYY(
        await firstValueFrom(this.operationalDateService.refresh().pipe(timeout(20000)))
      );
      if (!operationalDate) {
        throw new Error('El backend no devolvió una fecha operativa válida.');
      }

      const responses = await firstValueFrom(
        forkJoin([
          this.tipoCambioService.fetchTipoCambio(operationalDate, this.invoiceBaseCurrency.toLowerCase()),
          ...requestedCurrencies.map((currency) =>
            this.tipoCambioService.fetchTipoCambio(operationalDate, currency.toLowerCase())
          )
        ]).pipe(timeout(20000))
      );
      const usdQuote = responses[0]?.[0] ?? null;
      const quoteByCurrency = new Map<string, TipoCambio>();

      requestedCurrencies.forEach((currency, index) => {
        const quote = responses[index + 1]?.[0];
        if (quote) {
          quoteByCurrency.set(currency, quote);
        }
      });

      this.invoiceUsdExchangeRate.set(usdQuote);

      const invoiceSellingExchangeRate = this.getInvoiceSellingExchangeRate(usdQuote);
      if (invoiceSellingExchangeRate <= 0) {
        this.invoiceValidationMessage.set(
          'No se pudo determinar el tipo de cambio de venta vigente. La facturación fue bloqueada.'
        );
        return false;
      }

      const invalidPayment = payments.find((payment) => {
        const currency = this.cleanText(payment.moneda).toUpperCase();
        if (currency === this.invoiceBaseCurrency) {
          return false;
        }

        const quote = currency === 'COL'
          ? this.buildLocalCurrencyQuote(operationalDate)
          : quoteByCurrency.get(currency) ?? null;
        const currentRate = this.calculateInvoicePaymentExchangeRate(currency, usdQuote, quote);

        return (
          currentRate <= 0 ||
          Math.abs(currentRate - Number(payment.tCambio || 0)) > 0.000001 ||
          normalizePmsDateDDMMYYYY(payment.rateDate) !== operationalDate
        );
      });

      const selectedQuote = draftCurrency === this.invoiceBaseCurrency
        ? usdQuote
        : draftCurrency === 'COL'
          ? this.buildLocalCurrencyQuote(operationalDate)
          : quoteByCurrency.get(draftCurrency) ?? null;
      const draftRate = this.calculateInvoicePaymentExchangeRate(draftCurrency, usdQuote, selectedQuote);

      this.invoiceSelectedExchangeRate.set(selectedQuote);

      if (invalidPayment) {
        this.invoiceAppliedPayments.set([]);
        this.invoicePaymentDraft.update((draft) => ({
          ...draft,
          amount: draftRate > 0
            ? this.roundCurrency(this.convertPaymentFromInvoiceCurrency(this.invoiceTotal(), draftCurrency, draftRate))
            : null,
          tCambio: draftRate
        }));
        this.invoiceValidationMessage.set(
          'La fecha operativa o el tipo de cambio cambió. Las formas de pago fueron limpiadas; vuelva a agregarlas con la tasa vigente.'
        );
        return false;
      }

      this.invoicePaymentDraft.update((draft) => ({ ...draft, tCambio: draftRate }));
      return true;
    } catch (error) {
      console.error('No se pudo revalidar el tipo de cambio antes de facturar.', error);
      this.invoiceValidationMessage.set(
        error instanceof TimeoutError
          ? 'La validación de la fecha operativa o el tipo de cambio no respondió en 20 segundos. Revise la conexión de este equipo; la factura no fue enviada.'
          : error instanceof HttpErrorResponse && error.status === 0
            ? 'El navegador no pudo conectar con el servicio de validación. Revise la red, el proxy y los certificados de este equipo; la factura no fue enviada.'
            : `No se pudo validar el tipo de cambio vigente${error instanceof HttpErrorResponse ? ` (HTTP ${error.status})` : ''}. La factura no fue enviada.`
      );
      return false;
    } finally {
      if (requestId === this.invoiceExchangeRateRequestId) {
        this.isInvoiceExchangeRateLoading.set(false);
      }
    }
  }

  private buildLocalCurrencyQuote(operationalDate: string): TipoCambio {
    return {
      fecha: toPmsDateInputValue(operationalDate),
      monedaBase: 'COL',
      monedaReferencia: 'COL',
      compra: 1,
      venta: 1
    };
  }

  private calculateInvoicePaymentExchangeRate(
    currency: string,
    usdQuote: TipoCambio | null,
    paymentQuote: TipoCambio | null
  ): number {
    const paymentCurrency = this.cleanText(currency).toUpperCase();
    if (!paymentCurrency || paymentCurrency === this.invoiceBaseCurrency) {
      return 1;
    }

    const usdSellingRate = Number(usdQuote?.venta ?? 0);
    const paymentBuyingRate = paymentCurrency === 'COL'
      ? 1
      : Number(paymentQuote?.compra ?? 0);

    if (
      !Number.isFinite(usdSellingRate) ||
      usdSellingRate <= 0 ||
      !Number.isFinite(paymentBuyingRate) ||
      paymentBuyingRate <= 0
    ) {
      return 0;
    }

    return this.roundExchangeRate(usdSellingRate / paymentBuyingRate);
  }

  private getInvoiceSellingExchangeRate(quote: TipoCambio | null = this.invoiceUsdExchangeRate()): number {
    const sellingRate = Number(quote?.venta ?? 0);

    return Number.isFinite(sellingRate) && sellingRate > 0
      ? this.roundExchangeRate(sellingRate)
      : 0;
  }

  /**
   * Presenta el equivalente en colones de un importe expresado en USD.
   * Se utiliza la misma tasa de venta aplicada por el flujo de facturación.
   */
  formatColonesEquivalent(amountUsd: number): string {
    const exchangeRate = this.getInvoiceSellingExchangeRate(this.roomStayExchangeRate() ?? this.invoiceUsdExchangeRate());

    if (!Number.isFinite(amountUsd) || exchangeRate <= 0) {
      return '₡—';
    }

    const amountColones = this.roundCurrency(amountUsd * exchangeRate);

    return `≈ ₡${new Intl.NumberFormat('es-CR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(amountColones)}`;
  }

  private getDefaultInvoiceCurrency(): string {
    const currencies = this.invoiceCurrencyOptions();
    const usdCurrency = currencies.find((currency) => this.cleanText(currency.codMoneda).toUpperCase() === this.invoiceBaseCurrency);

    return this.cleanText(usdCurrency?.codMoneda || currencies[0]?.codMoneda || this.invoiceBaseCurrency).toUpperCase();
  }

  private getInvoiceDraftExchangeRate(draft: InvoicePaymentDraft): number {
    const moneda = this.cleanText(draft.moneda).toUpperCase();

    if (!moneda || moneda === this.invoiceBaseCurrency) {
      return 1;
    }

    const rate = Number(draft.tCambio ?? 0);
    return Number.isFinite(rate) && rate > 0 ? rate : 0;
  }

  private convertPaymentToInvoiceCurrency(amount: number, currency: string, rate: number): number {
    const paymentCurrency = this.cleanText(currency).toUpperCase();

    if (!amount || !paymentCurrency) {
      return 0;
    }

    if (paymentCurrency === this.invoiceBaseCurrency) {
      return amount;
    }

    return rate > 0 ? amount / rate : 0;
  }

  private convertPaymentFromInvoiceCurrency(amount: number, currency: string, rate: number): number {
    const paymentCurrency = this.cleanText(currency).toUpperCase();

    if (!amount || !paymentCurrency) {
      return 0;
    }

    if (paymentCurrency === this.invoiceBaseCurrency) {
      return amount;
    }

    return rate > 0 ? amount * rate : 0;
  }

  private buildActionDraft(actionId?: StayActionId): ActionModalDraft {
    const room = this.room();
    const roomOptions = this.buildRoomOptions(room.roomNumber);
    const firstOption = actionId === 'change-room' ? null : roomOptions[0];
    const currentBalance = this.sumCharges(room.lodgingCharges) + this.sumCharges(room.extraCharges) - room.prepaid;

    return {
      targetRoom                : firstOption?.number ?? room.roomNumber,
      targetRoomType            : firstOption?.type ?? room.roomType,
      newCheckOut               : normalizePmsDateDDMMYYYY(room.checkOut),
      prepaymentAmount          : Math.max(Math.round(currentBalance * 0.35), 25),
      chargeConcept             : actionId === 'new-charge' ? 'Cargo operativo manual' : 'Ajuste operativo',
      chargeAmount              : 45,
      chargeBucket              : actionId === 'new-charge' ? 'extras' : 'lodging',
      destinationFolio          : `${room.masterFolio}-AUX`,
      notes                     : '',
      documentFormat            : 'pdf'
    };
  }

  private buildRoomChargeDraft(): RoomChargeDraft {
    const firstGuest = this.room().guests[0];

    return {
      guestDocument     : firstGuest?.document ?? '',
      pointOfSale       : '',
      priceList         : '',
      currency          : this.invoiceBaseCurrency,
      itemSearch        : '',
      comment           : ''
    };
  }

  private buildRoomOptions(_currentRoomNumber: string): RoomOption[] {
    return [];
  }

  private applyRoomChange(): void {
    const draft = this.actionDraft();
    const isUpgrade = this.roomChangeMode() === 'upgrade';

    this.room.update((currentRoom) => ({
      ...currentRoom,
      roomNumber: draft.targetRoom,
      roomType: draft.targetRoomType,
      observations: [
        `${isUpgrade ? 'Upgrade' : 'Cambio de habitacion'} preparado hacia ${draft.targetRoom} (${draft.targetRoomType}).`,
        ...currentRoom.observations
      ]
    }));

    this.addTimelineEntry(isUpgrade ? 'Upgrade de habitación' : 'Cambio de habitacion', `Se preparo el traslado a la habitacion ${draft.targetRoom}.`);
    this.toastService.success(`${isUpgrade ? 'Upgrade' : 'Cambio de habitación'} preparado para ${draft.targetRoom}.`, 4000, 'Estancia');
  }

  private async confirmRoomChange(): Promise<void> {
    const payload = this.buildRoomChangePayload();

    if (!payload) {
      this.toastService.warning('Faltan datos para preparar el cambio de habitacion.', 3500, 'Habitaciones');
      return;
    }

    if (payload.oldHab === payload.newHab) {
      this.toastService.info('Selecciona una habitacion distinta a la actual.', 3000, 'Habitaciones');
      return;
    }

    this.isRoomChangeSubmitting.set(true);

    const confirmation = await Swal.fire({
      title: this.roomChangeMode() === 'upgrade' ? 'Confirmar upgrade' : 'Confirmar cambio de habitación',
      text: this.roomChangeMode() === 'upgrade'
        ? `La reserva ${payload.codReserva} pasará de la habitación ${payload.oldHab} a la ${payload.newHab} (${this.actionDraft().targetRoomType}).`
        : `Se cambiará la reserva ${payload.codReserva} de la habitación ${payload.oldHab} a la ${payload.newHab}.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Si, cambiar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true
    });

    if (!confirmation.isConfirmed) {
      this.isRoomChangeSubmitting.set(false);
      return;
    }

    this.roomStayManagementService
      .changeRoom(payload)
      .pipe(
        finalize(() => this.isRoomChangeSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          if (this.isFailedApiResponse(response)) {
            this.toastService.warning(this.getApiErrorMessage(response, 'No se pudo preparar el cambio de habitación.'), 5000, 'Habitaciones');
            return;
          }

          this.applyRoomChange();
          this.requestedRoomNumber = payload.newHab;
          this.closeActionModal();
          this.router.navigate(['/front-desk/room-rack']);
        },
        error: (error) => {
          console.error('No se pudo preparar el cambio de habitacion.', error);
          this.toastService.warning(this.getApiErrorMessage(error, 'No se pudo preparar el cambio de habitación. Intente nuevamente.'), 5000, 'Habitaciones');
        }
      });
  }

  private buildRoomChangePayload(): RoomChangePayload | null {
    const room = this.room();
    const draft = this.actionDraft();
    const payload: RoomChangePayload = {
      codReserva    : this.cleanText(room.reservationNumber),
      oldHab        : this.cleanText(room.roomNumber),
      newHab        : this.cleanText(draft.targetRoom),
      folio         : this.cleanText(room.masterFolio),
      operador      : this.getOperador()
    };

    return Object.values(payload).every((value) => value.length > 0) ? payload : null;
  }

  private getOperador(): string {
    const user = this.authService.getCurrentUser();
    return this.cleanText(user?.usuario || user?.nombre || this.room().operator || 'SISTEMA');
  }

  private isFailedApiResponse(response: unknown): response is { success: false; message?: string } {
    return (
      typeof response === 'object' &&
      response !== null &&
      Object.prototype.hasOwnProperty.call(response, 'success') &&
      (response as { success?: boolean }).success === false
    );
  }

  private async submitDepartureChange(): Promise<void> {
    if (this.isDepartureChangeSubmitting()) {
      return;
    }

    this.isDepartureChangeSubmitting.set(true);

    try {
      await firstValueFrom(this.operationalDateService.refresh());
    } catch (error) {
      console.error('No se pudo actualizar la fecha operativa antes de cambiar la salida.', error);
      this.toastService.warning(
        'No se pudo validar la fecha operativa actual. El cambio de salida fue bloqueado.',
        4500,
        'Fecha operativa'
      );
      this.isDepartureChangeSubmitting.set(false);
      return;
    }

    const validationMessage = this.departureDateValidationMessage();
    if (validationMessage) {
      this.toastService.warning(validationMessage, 4000, 'Reserva');
      this.isDepartureChangeSubmitting.set(false);
      return;
    }

    const payload = this.buildDepartureDateChangePayload();
    if (!payload) {
      this.toastService.warning('Faltan datos para actualizar la fecha de salida.', 3500, 'Reserva');
      this.isDepartureChangeSubmitting.set(false);
      return;
    }

    const confirmation = await Swal.fire({
      title: 'Confirmar cambio de salida',
      text: `Se actualizara la salida de la reserva ${payload.codReserva} para el ${payload.fechaSalida}.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Si, actualizar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true
    });

    if (!confirmation.isConfirmed) {
      this.isDepartureChangeSubmitting.set(false);
      return;
    }

    this.executeDepartureChange(payload);
  }

  private executeDepartureChange(payload: DepartureDateChangePayload): void {
    this.isDepartureChangeSubmitting.set(true);

    this.roomStayManagementService
      .changeDepartureDate(payload)
      .pipe(
        finalize(() => this.isDepartureChangeSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          if (this.isFailedApiResponse(response)) {
            this.toastService.warning(response.message || 'No se pudo actualizar la fecha de salida.', 4000, 'Reserva');
            return;
          }

          this.applyDepartureChange();
          this.closeActionModal();
          this.loadRoomStay();
        },
        error: (error) => {
          console.error('No se pudo actualizar la fecha de salida.', error);
          this.toastService.warning('No se pudo actualizar la fecha de salida.', 4000, 'Reserva');
        }
      });
  }

  private buildDepartureDateChangePayload(): DepartureDateChangePayload | null {
    const room = this.room();
    const fechaSalida = this.formatInputDateForApi(this.actionDraft().newCheckOut);
    const payload: DepartureDateChangePayload = {
      codReserva: this.cleanText(room.reservationNumber),
      habitacion: this.cleanText(room.roomNumber),
      fechaSalida,
      operador: this.getOperador()
    };

    return Object.values(payload).every((value) => value.length > 0) ? payload : null;
  }

  private applyDepartureChange(): void {
    const draft = this.actionDraft();
    const formattedCheckOut = this.formatInputDateForApi(draft.newCheckOut);

    if (!formattedCheckOut) {
      this.toastService.warning('La fecha de salida no tiene un formato valido.', 3500, 'Reserva');
      return;
    }

    this.room.update((currentRoom) => ({
      ...currentRoom,
      checkOut: formattedCheckOut,
      nights: this.calculateNights(currentRoom.checkIn, formattedCheckOut),
      observations: [`Salida ajustada para ${formattedCheckOut}.`, ...currentRoom.observations]
    }));

    this.addTimelineEntry('Salida reprogramada', `Nueva fecha de salida: ${formattedCheckOut}.`);
    this.toastService.info(`La salida fue actualizada a ${formattedCheckOut}.`, 4000, 'Reserva');
  }

  private applyPrepaymentRegistration(): void {
    const draft = this.actionDraft();

    this.room.update((currentRoom) => ({
      ...currentRoom,
      prepaid: currentRoom.prepaid + draft.prepaymentAmount,
      observations: [
        `Prepago registrado por ${this.formatCurrency(draft.prepaymentAmount)}. ${draft.notes || 'Pendiente conciliacion operativa.'}`,
        ...currentRoom.observations
      ]
    }));

    this.addTimelineEntry('Prepago registrado', `Abono manual por ${this.formatCurrency(draft.prepaymentAmount)} aplicado a la estancia.`);
    this.toastService.success('Prepago registrado en la estancia.', 4000, 'Caja');
  }

  private applyChargeRefresh(): void {
    const refreshCharge: Charge = {
      id                  : this.buildChargeId(this.room().masterFolio, this.todayDisplayDate(), this.currentTimeLabel(), this.room().lodgingCharges.length),
      tipCrgHab           : 'CH',
      numCrgHab           : this.cleanText(this.room().masterFolio),
      codRsv              : this.cleanText(this.room().reservationNumber),
      numHab              : this.cleanText(this.room().roomNumber),
      date                : this.todayDisplayDate(),
      time                : this.currentTimeLabel(),
      concept             : 'Sincronizacion de folio',
      reference           : this.room().masterFolio,
      charge              : 0,
      payment             : 0,
      balance             : this.totalToCharge(),
      invoiceSelected     : false
    };

    this.room.update((currentRoom) => ({
      ...currentRoom,
      lodgingCharges: [refreshCharge, ...currentRoom.lodgingCharges],
      observations: ['Folio operativo sincronizado manualmente desde acciones.', ...currentRoom.observations]
    }));

    this.addTimelineEntry('Cargos actualizados', 'Se ejecuto una sincronizacion operativa del folio.');
    this.toastService.info('Folio sincronizado correctamente.', 3500, 'Cargos');
  }

  private applyNewCharge(): void {
    const draft = this.actionDraft();
    const currentBalance = this.totalToCharge() + draft.chargeAmount;
      const newCharge: Charge = {
        id: this.buildChargeId(
          draft.chargeBucket === 'lodging' ? this.room().masterFolio : `EXT-${this.room().roomNumber}`,
          this.todayDisplayDate(),
          this.currentTimeLabel(),
          draft.chargeBucket === 'lodging' ? this.room().lodgingCharges.length : this.room().extraCharges.length
        ),
        tipCrgHab   : 'CH',
        numCrgHab   : draft.chargeBucket === 'lodging' ? this.cleanText(this.room().masterFolio) : `EXT-${this.cleanText(this.room().roomNumber)}`,
        codRsv      : this.cleanText(this.room().reservationNumber),
        numHab      : this.cleanText(this.room().roomNumber),
        date        : this.todayDisplayDate(),
        time        : this.currentTimeLabel(),
        concept     : draft.chargeConcept,
        reference           : draft.chargeBucket === 'lodging' ? this.room().masterFolio : `EXT-${this.room().roomNumber}`,
        charge              : draft.chargeAmount,
        payment             : 0,
        balance             : currentBalance,
        invoiceSelected     : true
    };

    this.room.update((currentRoom) => ({
      ...currentRoom,
      lodgingCharges: draft.chargeBucket === 'lodging' ? [newCharge, ...currentRoom.lodgingCharges] : currentRoom.lodgingCharges,
      extraCharges: draft.chargeBucket === 'extras' ? [newCharge, ...currentRoom.extraCharges] : currentRoom.extraCharges,
      observations: [
        `Cargo manual agregado: ${draft.chargeConcept} por ${this.formatCurrency(draft.chargeAmount)}.`,
        ...currentRoom.observations
      ]
    }));

    this.addTimelineEntry('Nuevo cargo manual', `${draft.chargeConcept} agregado al folio por ${this.formatCurrency(draft.chargeAmount)}.`);
    this.toastService.success('Cargo manual agregado al folio.', 4000, 'Cargos');
  }

  private async generateRoomStatement(): Promise<void> {
    if (this.isStatementGenerating()) {
      return;
    }

    const room = this.room();
    const roomNumber = this.cleanText(room.roomNumber);
    const reservationNumber = this.cleanText(room.reservationNumber);
    const format = this.actionDraft().documentFormat;

    if (!roomNumber || !reservationNumber) {
      this.toastService.warning(
        'La habitación o la reserva no están disponibles para generar el Estado de Cuenta.',
        4500,
        'Estado de Cuenta'
      );
      return;
    }

    this.isStatementGenerating.set(true);

    try {
      if (format === 'print') {
        await this.roomStatementPosService.print(roomNumber, reservationNumber, 'TIQUETE');
        this.toastService.success(
          'Estado de Cuenta enviado a la impresora TIQUETE.',
          4000,
          'Estado de Cuenta'
        );
      } else {
        await this.roomStatementPdfService.open(roomNumber, reservationNumber);
        this.toastService.success(
          'El PDF del Estado de Cuenta fue descargado.',
          4500,
          'Estado de Cuenta'
        );
      }

      this.addTimelineEntry(
        'Estado de Cuenta generado',
        `Documento informativo generado en formato ${format === 'print' ? 'POS' : 'PDF'}.`
      );
      this.closeActionModal();
    } catch (error) {
      console.error('No se pudo generar el Estado de Cuenta.', error);
      this.toastService.warning(
        this.documentErrorMessage(error, 'No se pudo generar el Estado de Cuenta.'),
        5500,
        'Estado de Cuenta'
      );
    } finally {
      this.isStatementGenerating.set(false);
    }
  }

  private invoicePreconditionMessage(): string {
    if (!this.todayDisplayDate()) {
      return 'No se puede facturar sin una fecha operativa válida.';
    }

    const selectedCharges = this.getSelectedInvoiceCharges();
    const chargesWithoutDocument = selectedCharges.filter((charge) => !this.cleanText(charge.numCrgHab || charge.reference));

    if (!selectedCharges.length) {
      return 'Selecciona al menos un cargo para facturar.';
    }

    if (chargesWithoutDocument.length) {
      return 'Uno o más cargos seleccionados no tienen número de cargo de habitación.';
    }

    if (!this.selectedInvoiceDocument()) {
      return this.isInvoiceDocumentsLoading()
        ? 'Se están consultando los tipos de documento del punto de venta PF.'
        : this.invoiceDocumentSelectionError() || 'No hay un tipo de documento configurado para el punto de venta PF.';
    }

    if (!this.selectedInvoiceClient() && !this.invoiceGeneralClientName().trim()) {
      return 'Ingresa el nombre de un huésped o un nombre personalizado para la factura.';
    }

    if (this.invoiceClient().enviarCorreo && (this.isInvoiceActivityLoading() || !this.invoiceReservationActivity().trim())) {
      return this.isInvoiceActivityLoading()
        ? 'Se está consultando la actividad comercial principal del cliente.'
        : this.invoiceActivityLoadError() || 'El cliente requiere factura electrónica y no tiene una actividad comercial principal disponible.';
    }

    if (!this.invoiceAppliedPayments().length && this.isInvoiceCatalogLoading()) {
      return 'Se están consultando las formas de pago del punto de venta PF.';
    }

    if (!this.invoiceAppliedPayments().length && this.invoiceCatalogLoadError()) {
      return this.invoiceCatalogLoadError();
    }

    if (!this.invoiceCanConfirm()) {
      return this.invoiceAppliedPayments().length === 0
        ? 'Agrega al menos una forma de pago para confirmar la facturación.'
        : 'El total pagado debe cubrir el total de la cuenta.';
    }

    return '';
  }

  private async submitRoomInvoice(): Promise<void> {
    const preconditionMessage = this.invoicePreconditionMessage();
    if (preconditionMessage) {
      this.invoiceValidationMessage.set(preconditionMessage);
      return;
    }

    const selectedCharges = this.getSelectedInvoiceCharges();

    const pdfPreviewWindow = this.documentPrintService.reservePdfWindow();

    if (!(await this.validateInvoiceExchangeRatesBeforeSubmit())) {
      this.closeInvoicePdfPreview(pdfPreviewWindow);
      return;
    }

    const selectedChargeKeys = new Set(selectedCharges.map((charge) => this.chargeBusinessKey(charge)));
    const selectedChargeSnapshot = this.invoiceChargeSnapshot(selectedCharges);
    const refreshedRoom = await this.refreshStayForCriticalOperation('facturar la habitación');

    if (!refreshedRoom) {
      this.closeInvoicePdfPreview(pdfPreviewWindow);
      this.invoiceValidationMessage.set('No se pudo actualizar la estancia antes de facturar.');
      return;
    }

    this.applyInvoiceSelection(selectedChargeKeys);
    const refreshedSelectedCharges = this.getSelectedInvoiceCharges();

    if (this.invoiceChargeSnapshot(refreshedSelectedCharges) !== selectedChargeSnapshot) {
      this.closeInvoicePdfPreview(pdfPreviewWindow);
      this.resetInvoicePaymentsForSelectionChange();
      this.invoiceValidationMessage.set(
        'Los cargos cambiaron desde que se abrió la factura. La estancia fue actualizada; revise la selección y las formas de pago.'
      );
      return;
    }

    const payload = this.buildRoomInvoicePayload(refreshedSelectedCharges);

    console.log('[RoomStayManagement] POST /facturacion-fdesk payload', payload);

    this.isInvoiceSubmitting.set(true);
    this.invoiceValidationMessage.set('');

    this.roomStayManagementService
      .invoiceRoom(payload)
      .pipe(
        finalize(() => this.isInvoiceSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          if (this.isFailedApiResponse(response)) {
            this.closeInvoicePdfPreview(pdfPreviewWindow);
            this.invoiceValidationMessage.set(response.message || 'No se pudo facturar la habitacion.');
            return;
          }

          this.applyRoomInvoiceAction(payload);
          this.closeActionModal();
          this.loadRoomStay();
          this.openInvoicedDocumentPdf(response, pdfPreviewWindow);
        },
        error: (error) => {
          this.closeInvoicePdfPreview(pdfPreviewWindow);
          console.error('No se pudo facturar la habitacion.', error);
          this.invoiceValidationMessage.set('No se pudo facturar la habitacion. Revise la conexion con el API.');
          this.toastService.warning('No se pudo facturar la habitacion.', 4000, 'Documentos');
        }
      });
  }

  private openInvoicedDocumentPdf(response: RoomInvoiceResponse, previewWindow: Window | null): void {
    const tipoDocu = this.cleanText(response.data?.tipoDocumento);
    const numeroDocu = this.cleanText(response.data?.numeroDocumento);

    if (!tipoDocu || !numeroDocu) {
      this.closeInvoicePdfPreview(previewWindow);
      this.toastService.warning(
        'La factura se generó, pero el servidor no devolvió el tipo y número necesarios para abrir el PDF.',
        5500,
        'Documento generado'
      );
      return;
    }

    this.documentPrintService.getInvoicePdf(
      { tipoDocu, serieDocu: '000', numDocu: numeroDocu },
      'cost-center'
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          const result = this.documentPrintService.openPdf(
            blob,
            `Factura_CCosto_${tipoDocu}_${numeroDocu}.pdf`,
            previewWindow
          );
          if (result === 'opened') {
            this.toastService.success('El PDF de la factura se abrió en una nueva pestaña.', 4000, 'Documento generado');
            return;
          }
          this.toastService.info('El navegador no permitió abrir una pestaña; el PDF se descargó.', 5000, 'Documento generado');
        },
        error: (error) => {
          this.closeInvoicePdfPreview(previewWindow);
          console.error('La factura se generó, pero no se pudo obtener su PDF.', error);
          if (!(error instanceof HttpErrorResponse)) {
            this.toastService.warning(
              'La factura se generó correctamente, pero no se pudo abrir el PDF.',
              5000,
              'Documento generado'
            );
          }
        }
      });
  }

  private closeInvoicePdfPreview(previewWindow: Window | null): void {
    if (previewWindow && !previewWindow.closed) {
      previewWindow.close();
    }
  }

  private buildRoomInvoicePayload(selectedCharges: Charge[]): RoomInvoicePayload {
    const room          = this.room();
    const billedClient  = this.invoiceClient();
    const payments      = this.invoiceAppliedPayments();
    const firstPayment  = payments[0];
    const fecha         = this.todayDisplayDate();
    const operador      = this.getOperador();
    const moneda        = this.invoiceBaseCurrency;
    const pntVenta      = 'PF';

    return {
      proceso       : 1,
      tipDocu       : this.cleanText(this.selectedInvoiceDocument()?.MPV31_CodDocu),
      serieDocu     : '',
      numDocu       : 'GENERA',
      codCliente    : this.cleanText(billedClient.code),
      rucClie       : this.cleanText(billedClient.document) || '0000000000',
      nomClie       : this.cleanText(billedClient.name) || 'CLIENTE EN GENERAL',
      direccion     : this.cleanText(billedClient.address) || 'S/D',
      numInterno    : '',
      codReserva    : this.cleanText(room.reservationNumber),
      habita        : this.cleanText(room.roomNumber),
      master        : this.cleanText(room.masterFolio),
      fechaDocu     : fecha,
      fechaPago     : fecha,
      fechaVen      : fecha,
      subTotal      : this.invoiceSubtotal(),
      descuento     : 0,
      neto          : this.invoiceSubtotal(),
      impuesto      : this.invoiceTaxes(),
      exonera       : 0,
      totDocumento  : this.invoiceTotal(),
      totPago       : this.invoicePaid(),
      totPropina    : this.invoiceTip(),
      pntVenta,
      codVendedor   : operador,
      moneda,
      tCambio       : this.getInvoiceSellingExchangeRate(),
      estado        : 'P',
      formaPago     : this.cleanText(firstPayment?.frmPago),
      numCuenta     : 0,
      tipo          : firstPayment ? 'CONTADO' : '',
      tipNdp        : '',
      numeroNdp     : '',
      operador,
      detDocumento  : selectedCharges.map((charge, index) => ({
        orden         : index + 1,
        fecha         : this.normalizeInvoiceDetailDate(charge.date, fecha),
        grupo         : '',
        codConsumo    : '',
        nomConsumo    : '',
        cantidad      : 0,
        precio        : 0,
        subTotal      : 0,
        porDescuento  : 0,
        descuento     : 0,
        neto          : 0,
        impuest       : 0,
        total         : 0,
        tipNPedido    : this.cleanText(charge.tipCrgHab),
        numNPedido    : this.cleanText(charge.numCrgHab || charge.reference),
        codMozo       : '',
        pntVenta      : '',
        almacen       : '',
        incluido      : '',
        moneda        : '',
        operador      : ''
      })),
      frmPago       : payments.map((payment, index) => ({
        orden       : index + 1,
        frmPago     : this.cleanText(payment.frmPago),
        tipo        : this.cleanText(payment.tipo),
        numTarjeta  : this.cleanText(payment.numTarjeta),
        moneda      : this.cleanText(payment.moneda),
        monto       : this.roundCurrency(payment.monto),
        vencimiento : this.cleanText(payment.vencimiento),
        mtoTotal    : this.roundCurrency(payment.mtoTotal),
        tCambio     : this.roundExchangeRate(payment.tCambio)
      })),
      infoReserva   : [{
        ppV14_TipoDocu    : '',
        ppV14_Serie       : '',
        ppV14_NumDocu     : '',
        ppV14_CodReserva  : this.cleanText(room.reservationNumber),
        ppV14_FechaIni    : this.normalizeInvoiceDetailDate(room.checkIn, fecha),
        ppV14_FechaFin    : this.normalizeInvoiceDetailDate(room.checkOut, fecha),
        ppV14_VoucherRsv  : this.cleanText(this.invoiceReservationVoucher()),
        ppV14_Observacion : this.cleanText(this.invoiceReservationObservation()),
        ppV14_NProveedor  : this.cleanText(this.invoiceReservationProvider()),
        ppV14_CActividad  : this.cleanText(this.invoiceReservationActivity()) || '0000.0'
      }]
    };
  }

  private normalizeInvoiceDetailDate(value: string | null | undefined, fallback: string): string {
    return normalizePmsDateDDMMYYYY(value) || normalizePmsDateDDMMYYYY(fallback);
  }

  private applyRoomInvoiceAction(payload: RoomInvoicePayload): void {
    const billedClient = this.invoiceClient();

    this.room.update((currentRoom) => ({
      ...currentRoom,
      observations: [
        `Facturacion confirmada para ${billedClient.name} por ${this.formatCurrency(payload.totDocumento)}.`,
        ...currentRoom.observations
      ]
    }));

    this.addTimelineEntry(
      'Facturacion confirmada',
      `Documento enviado para ${billedClient.name} con ${payload.frmPago.length} forma(s) de pago.`
    );
    this.toastService.success('Facturacion de habitacion confirmada correctamente.', 4000, 'Documentos');
  }

  private async submitCheckOut(): Promise<void> {
    const operationalDate = this.todayDisplayDate();

    if (!operationalDate) {
      this.toastService.warning(
        'No se puede procesar el Check Out sin una fecha operativa válida.',
        4500,
        'Check Out'
      );
      return;
    }

    const room = await this.refreshStayForCriticalOperation('procesar el Check Out');
    if (!room) {
      return;
    }

    if (this.hasPendingExtraCharges()) {
      this.toastService.warning(
        `Debe cancelar los Cargos Extras pendientes (${this.formatCurrency(this.extrasSubtotal())}) antes del Check Out.`,
        5000,
        'Check Out'
      );
      return;
    }

    if (this.hasPendingLodgingCharges()) {
      const confirmation = await Swal.fire({
        title: 'Cargos de estancia pendientes',
        html: `La estancia mantiene cargos por <strong>${this.escapeHtml(this.formatCurrency(this.lodgingSubtotal()))}</strong>. Estos cargos no bloquean el Check Out. ¿Desea continuar?`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Sí, procesar Check Out',
        cancelButtonText: 'Volver',
        confirmButtonColor: '#dc3545',
        reverseButtons: true
      });

      if (!confirmation.isConfirmed) {
        return;
      }
    }

    const operador = this.cleanText(this.authService.getCurrentUser()?.usuario || room.operator);
    if (!operador) {
      this.toastService.warning('No se pudo identificar el operador autenticado.', 4000, 'Check Out');
      return;
    }

    const payload: RoomCheckoutPayload = {
      proceso: 1,
      fecCheckout: operationalDate,
      codReserva: this.cleanText(room.reservationNumber),
      numHabitacion: this.cleanText(room.roomNumber),
      folio: 'N',
      operador
    };

    if (!payload.codReserva || !payload.numHabitacion) {
      this.toastService.warning('La reserva o la habitación no están disponibles para procesar el Check Out.', 4500, 'Check Out');
      return;
    }

    this.isCheckoutSubmitting.set(true);
    this.roomStayManagementService.checkoutRoom(payload)
      .pipe(
        finalize(() => this.isCheckoutSubmitting.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response: RoomCheckoutResponse) => {
          this.closeActionModal();
          this.addTimelineEntry('Check Out realizado', response.mensaje || 'Checkout realizado exitosamente');
          void Swal.fire({
            title: 'Check Out completado',
            text: response.mensaje || 'Checkout realizado exitosamente',
            icon: 'success',
            confirmButtonText: 'Aceptar',
            confirmButtonColor: '#198754'
          }).then(() => this.refreshRoomRackAfterCheckout());
        },
        error: (error) => {
          console.error('No se pudo procesar el Check Out.', error);
          const apiMessage = error?.error?.mensaje || error?.error?.message || error?.message;
          void Swal.fire({
            title: 'No se pudo realizar el Check Out',
            text: apiMessage || 'Revise la conexión con el API e inténtelo nuevamente.',
            icon: 'error',
            confirmButtonText: 'Aceptar',
            confirmButtonColor: '#dc3545'
          });
        }
      });
  }

  private addTimelineEntry(title: string, detail: string): void {
    this.timeline.update((currentTimeline) => [{ time: this.currentTimeLabel(), title, detail }, ...currentTimeline]);
  }

  private currentTimeLabel(): string {
    return new Intl.DateTimeFormat('es-DO', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
  }

  todayDisplayDate(): string {
    return normalizePmsDateDDMMYYYY(this.operationalDateService.operationalDate());
  }

  private loadOperationalDate(): void {
    this.operationalDateService
      .ensureLoaded()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.loadRoomStayExchangeRate(),
        error: (error) => {
          console.error('No se pudo cargar la fecha operativa para gestionar la estancia.', error);
          this.toastService.warning(
            'No se pudo obtener la fecha operativa. Las operaciones financieras permanecerán bloqueadas.',
            5000,
            'Fecha operativa'
          );
        }
      });
  }

  private loadRoomStayExchangeRate(): void {
    const operationalDate = this.todayDisplayDate();
    if (!operationalDate) {
      return;
    }

    this.isRoomStayExchangeRateLoading.set(true);
    this.roomStayExchangeRateError.set('');

    this.tipoCambioService
      .fetchTipoCambio(operationalDate, this.invoiceBaseCurrency.toLowerCase())
      .pipe(
        catchError((error) => {
          console.error('No se pudo cargar el tipo de cambio para la estancia.', error);
          this.roomStayExchangeRateError.set('No disponible');
          return of([] as TipoCambio[]);
        }),
        finalize(() => this.isRoomStayExchangeRateLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((items) => {
        this.roomStayExchangeRate.set(items[0] ?? this.tipoCambioService.getActual() ?? null);
      });
  }

  private actionRequiresOperationalDate(actionId: StayActionId): boolean {
    return (
      actionId === 'change-departure' ||
      actionId === 'new-charge' ||
      actionId === 'print-statement' ||
      actionId === 'invoice-room' ||
      actionId === 'check-out'
    );
  }

  departureDateValidationMessage(): string {
    const selectedDate = normalizePmsDateInputDDMMYYYY(this.actionDraft().newCheckOut);
    const operationalDate = this.todayDisplayDate();

    if (!selectedDate) {
      return 'Selecciona una fecha de salida válida.';
    }

    if (!operationalDate) {
      return 'No hay una fecha operativa válida para comprobar la salida.';
    }

    const daysFromOperationalDate = differenceInPmsCalendarDays(operationalDate, selectedDate);
    if (daysFromOperationalDate === null) {
      return 'No fue posible comparar la fecha de salida con la fecha operativa.';
    }

    if (daysFromOperationalDate <= 0) {
      return `La nueva salida debe ser posterior a la fecha operativa ${operationalDate}. Para salir hoy, utilice Check-out.`;
    }

    if (selectedDate === normalizePmsDateDDMMYYYY(this.room().checkOut)) {
      return 'Selecciona una fecha de salida distinta a la actual.';
    }

    return '';
  }

  private formatInputDateForApi(date: string): string {
    return normalizePmsDateInputDDMMYYYY(date);
  }

  departureCalendarDate(value: string): NgbDateStruct | null {
    const normalized = normalizePmsDateInputDDMMYYYY(value);
    if (!normalized) {
      return null;
    }

    const [day, month, year] = normalized.split('/').map(Number);
    return { day, month, year };
  }

  selectDepartureDate(date: NgbDateStruct): void {
    const newCheckOut = normalizePmsDateInputDDMMYYYY(`${date.day}/${date.month}/${date.year}`);
    this.updateActionDraft({ newCheckOut });
  }

  normalizeDepartureDateInput(): void {
    const normalized = normalizePmsDateInputDDMMYYYY(this.actionDraft().newCheckOut);
    if (normalized) {
      this.updateActionDraft({ newCheckOut: normalized });
    }
  }

  private escapeHtml(value: string | number | null | undefined): string {
    return this.cleanText(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private calculateNights(checkIn: string, checkOut: string): number {
    const checkInDate = this.parseDisplayDate(checkIn);
    const checkOutDate = this.parseDisplayDate(checkOut);

    if (!checkInDate || !checkOutDate) {
      return this.room().nights;
    }

    const diffInMs = checkOutDate.getTime() - checkInDate.getTime();
    const diffInDays = Math.round(diffInMs / 86400000);

    return diffInDays > 0 ? diffInDays : this.room().nights;
  }

  private parseDisplayDate(date: string): Date | null {
    return parsePmsDate(date);
  }

  private roundCurrency(amount: number): number {
    return Math.round((amount + Number.EPSILON) * 100) / 100;
  }

  private formatInvoicePaymentAmount(amount: number | null): string {
    if (amount === null || !Number.isFinite(Number(amount))) {
      return '';
    }

    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(Number(amount));
  }

  private normalizeInvoicePaymentAmountText(value: string | number | null | undefined): string {
    const rawValue = this.cleanText(value).replace(/,/g, '').replace(/[^\d.]/g, '');
    if (!rawValue) {
      return '';
    }

    const hasDecimalPoint = rawValue.includes('.');
    const [rawInteger = '', ...decimalParts] = rawValue.split('.');
    const integerDigits = rawInteger.replace(/^0+(?=\d)/, '') || '0';
    const decimalDigits = decimalParts.join('').slice(0, 2);
    const groupedInteger = integerDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

    return hasDecimalPoint
      ? `${groupedInteger}.${decimalDigits}`
      : groupedInteger;
  }

  private parseInvoicePaymentAmount(value: string): number | null {
    const normalizedValue = value.replace(/,/g, '');
    if (!normalizedValue || normalizedValue === '.') {
      return null;
    }

    const amount = Number(normalizedValue);
    return Number.isFinite(amount) && amount >= 0 ? amount : null;
  }

  private roundExchangeRate(rate: number): number {
    return Math.round((rate + Number.EPSILON) * 1_000_000) / 1_000_000;
  }

  private formatExchangeRate(rate: number): string {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 6
    }).format(rate);
  }

  private getNavigationRoom(): RoomRackNavigationState | null {
    const currentNavigationState = this.router.getCurrentNavigation()?.extras.state?.['roomRackRoom'] as
      | RoomRackNavigationState
      | undefined;
    const historyNavigationState = history.state?.roomRackRoom as RoomRackNavigationState | undefined;

    return currentNavigationState ?? historyNavigationState ?? null;
  }

  private buildRoomFromRackData(roomData: RoomRackNavigationState, fallbackRoomNumber: string): RoomStay {
    const roomNumber           = String(roomData.CR05_NumHab || fallbackRoomNumber);
    const fallback             = this.buildRoomFromNumber(roomNumber);
    const roomType             = roomData.CR05_Descripcion || roomData.CR05_TipoHab || roomData.CR05_CateHab || fallback.roomType;
    const guestsCount          = Number(roomData.CR05_NumPax) || fallback.guestsCount;
    const rate                 = roomData.CR05_CateHab || roomData.CR05_TipoHab || fallback.rate;
    const reservationNumber    = roomData.RSV || fallback.reservationNumber;

    return {
      ...fallback,
      roomNumber,
      roomType,
      roomCategory: roomData.CR05_CateHab || fallback.roomCategory,
      agency: roomData.CR05_CodGrp || fallback.agency,
      rate,
      reservationNumber,
      guestsCount,
      observations: this.buildRackObservations(roomData, roomType, guestsCount, reservationNumber)
    };
  }

  private buildRackObservations(
    roomData: RoomRackNavigationState,
    roomType: string,
    guestsCount: number,
    reservationNumber: string
  ): string[] {
    return [
      `Tipo asignado: ${roomType}.`,
      `Estado actual en rack: ${this.mapRackStatus(roomData.CR05_EstHab)}.`,
      `Condicion de limpieza: ${this.mapRackCleanStatus(roomData.CR05_Clean)}.`,
      `Capacidad/Pax registrados: ${guestsCount}.`,
      reservationNumber ? `Reserva asociada: ${reservationNumber}.` : '',
      roomData.CR05_Anexo ? `Anexo o ubicacion operativa: ${roomData.CR05_Anexo}.` : '',
      roomData.CR05_Activo ? `Habitacion ${roomData.CR05_Activo === 'S' ? 'activa' : 'inactiva'} en el inventario.` : ''
    ].filter((item) => item.length > 0);
  }

  private mapRackStatus(status: string): string {
    switch (status) {
      case 'O':
        return 'Ocupada';
      case 'D':
        return 'Disponible';
      case 'B':
        return 'Bloqueada';
      default:
        return status || 'No definido';
    }
  }

  private mapRackCleanStatus(status: string): string {
    switch (status) {
      case 'S':
        return 'Sucia';
      case 'L':
        return 'Limpia';
      default:
        return status || 'No definida';
    }
  }

  private buildRoomFromNumber(roomNumber: string): RoomStay {
    return {
      ...emptyRoomStay,
      roomNumber
    };
  }
}
