import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition, Overlay } from '@angular/cdk/overlay';
import { CdkScrollable } from '@angular/cdk/scrolling';
import { Router, NavigationExtras } from '@angular/router';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { firstValueFrom, forkJoin, fromEvent, interval, merge, Observable, of } from 'rxjs';
import { catchError, distinctUntilChanged, filter, finalize } from 'rxjs/operators';
import Swal from 'sweetalert2';

import { OperationalAction } from 'src/app/core/models/operational-context.model';
import { AuthService } from 'src/app/core/services/auth.service';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { OperationalPolicyService } from 'src/app/core/services/operational-policy.service';
import {
  addPmsCalendarDays,
  differenceInPmsCalendarDays,
  normalizePmsDateDDMMYYYY,
  parsePmsDate,
  toPmsDateInputValue
} from 'src/app/core/utils/pms-date.util';
import { TipoCambio, TipoCambioService } from 'src/app/demo/administracion/tipo-cambio/tipo-cambio.service';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { CheckInArrival } from '../../check-in-arrivals/models/check-in-arrival.model';
import { CheckInArrivalsService } from '../../check-in-arrivals/services/check-in-arrivals.service';
import {
  getRoomOperationalStateLabel,
  resolveRackOperationalState,
  RoomOperationalVisualState
} from 'src/app/shared/models/room-operational-visual-state';
import { RoomRackNavigationState, RoomRackRoom } from './models/room-rack-room.model';
import { RoomGroup } from '../../settings/room-groups/models/room-group.model';
import { RoomGroupsService } from '../../settings/room-groups/services/room-groups.service';
import { GuestRegistrationSheetPdfService } from './printing/guest-registration-sheet-pdf.service';
import { PoliticasHojaRegistroService } from '../../services/politicas-hoja-registro.service';
import { RegistrationSheetLanguage } from '../../models/politica-hoja-registro.model';
import { RoomBlockRequest, RoomRackService } from './services/room-rack.service';
import { RoomRackDensity, roomColumnsForWidth } from './room-rack-layout';

type EstadoHabitacion =
  | 'Disponible'
  | 'Ocupada'
  | 'Entrada hoy'
  | 'Salida Hoy'
  | 'Salida Mañana'
  | 'Bloqueada'
  | 'Sucia'
  | 'Limpia'
  | 'Requiere atención';

type EstadoOperacional = Exclude<EstadoHabitacion, 'Limpia' | 'Sucia'>;
type EstadoLimpieza = 'Limpia' | 'Sucia';
type RoomRackOrder = 'room-number';

const SHORT_OPERATIONAL_LABELS: Partial<Record<EstadoHabitacion, string>> = {
  Disponible: 'Libre',
  'Entrada hoy': 'Entra hoy',
  'Salida Hoy': 'Sale hoy',
  'Salida Mañana': 'Sale mañana',
  'Requiere atención': 'Atención'
};

interface HabitacionRack {
  numero       : string;
  categoria    : string;
  estado       : EstadoHabitacion;
  entraHoy     : boolean;
  saleHoy      : boolean;
  data          : RoomRackRoom;
  // Presentation values only; the original DTO stays in data.
  cardClass     : string;
  stateClass    : string;
  ariaLabel     : string;
  turnoverToday : boolean;
  cleanCode     : string;
  cleanLabel    : string;
}

interface RoomRackSnapshot {
  rooms    : RoomRackRoom[];
  arrivals : CheckInArrival[];
}

interface EstadoKpi<T extends EstadoHabitacion = EstadoHabitacion> {
  label       : string;
  estado      : T | 'Todas';
  cantidad    : number;
  className   : string;
}

interface AccionOperativa {
  label     : string;
  icon      : string;
  accent    ?: 'primary' | 'muted';
}

interface BloqueoHabitacionForm {
  fechaInicial  : string;
  fechaFin      : string;
  descripcion   : string;
  observaciones : string;
}

@Component({
  selector: 'app-room-rack',
  standalone: true,
  imports: [CommonModule, FormsModule, SharedModule, CdkConnectedOverlay, CdkOverlayOrigin, CdkScrollable],
  templateUrl: './room-rack.component.html',
  styleUrls: ['./room-rack.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RoomRackComponent implements OnInit, AfterViewInit {
  private static readonly automaticRefreshIntervalMs = 30_000;
  private static readonly operationalStateStorageKey = 'pmsnext:room-rack:operational-state';
  private readonly router               = inject(Router);
  private readonly roomRackService      = inject(RoomRackService);
  private readonly roomGroupsService    = inject(RoomGroupsService);
  private readonly roomNumberCollator   = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
  private readonly checkInArrivalsService = inject(CheckInArrivalsService);
  private readonly tipoCambioService    = inject(TipoCambioService);
  private readonly authService          = inject(AuthService);
  private readonly operationalDateService = inject(OperationalDateService);
  private readonly operationalPolicy    = inject(OperationalPolicyService);
  private readonly guestRegistrationPdf = inject(GuestRegistrationSheetPdfService);
  private readonly politicasHojaRegistroService = inject(PoliticasHojaRegistroService);
  private readonly destroyRef           = inject(DestroyRef);
  private readonly cdr                  = inject(ChangeDetectorRef);
  private readonly overlay              = inject(Overlay);
  @ViewChild('roomsGrid') private roomsGrid?: ElementRef<HTMLElement>;
  @ViewChild('rackWorkspace') private rackWorkspace?: ElementRef<HTMLElement>;
  private roomGridObserver?: ResizeObserver;
  private workspaceObserver?: ResizeObserver;
  private roomGridWidth = 0;
  private menuTrigger: HTMLElement | null = null;
  readonly roomMenuScrollStrategy = this.overlay.scrollStrategies.reposition();
  readonly roomMenuPositions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -4 },
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 }
  ];
  private readonly operationalDate$     = toObservable(this.operationalDateService.operationalDate);
  private isRackRefreshInProgress        = false;
  private pendingRackRefresh             = false;
  private isOperationalRefreshInProgress = false;

  readonly hotelActual                  = 'Hotel PMSNext Central';
  readonly ultimaActualizacion          = new Date();
  fechaOperacion                        = '';

  readonly estadosOperacionales: EstadoOperacional[] = [
    'Disponible',
    'Entrada hoy',
    'Ocupada',
    'Salida Hoy',
    'Salida Mañana',
    'Bloqueada',
    'Requiere atención'
  ];
  readonly estadosLimpieza: EstadoLimpieza[] = ['Limpia', 'Sucia'];
  readonly estados: EstadoHabitacion[] = [...this.estadosOperacionales, ...this.estadosLimpieza];

  habitaciones                    : HabitacionRack[] = [];
  habitacionesVisibles            : HabitacionRack[] = [];
  kpis                            = this.generarKpis(this.estadosOperacionales);
  kpisLimpieza                    = this.generarKpis(this.estadosLimpieza);
  resumen                         = this.generarResumen();
  busqueda                        = '';
  grupoSeleccionado               = '';
  categoriaSeleccionada           = '';
  tipoSeleccionado                = '';
  estadoOperacionalSeleccionado   : EstadoOperacional | 'Todas' = 'Todas';
  estadoLimpiezaSeleccionado      : EstadoLimpieza | 'Todas' = 'Todas';
  ordenSeleccionado               : RoomRackOrder = 'room-number';
  densidad                        : RoomRackDensity = 'compact';
  roomColumns                     = 1;
  menuRoom                        : HabitacionRack | null = null;
  menuOrigin                      : CdkOverlayOrigin | null = null;
  hayFiltrosActivos               = false;
  grupos                          : RoomGroup[] = [];
  gruposLoading                   = true;
  gruposError                     = '';
  categorias                      : string[] = [];
  tipos                           : string[] = [];
  isLoading                       = false;
  errorMessage                    = '';
  cleanActionMessage              = '';
  tipoCambio                      : TipoCambio | null = null;
  tipoCambioLoading               = false;
  tipoCambioError                 = '';
  updatingCleanRooms              = new Set<string>();
  bloqueandoHabitacion            = false;
  bloqueoModalRoom                : HabitacionRack | null = null;
  bloqueoErrorMessage             = '';
  isRegistrationSheetGenerating   = false;
  bloqueoForm                     : BloqueoHabitacionForm = this.createDefaultBloqueoForm();

  readonly acciones: AccionOperativa[] = [
    { label: 'Asignar Habitacion', icon: 'home', accent: 'primary' },
    { label: 'Ingresar Arribos', icon: 'flight_land' },
    { label: 'Lista de Pax In House', icon: 'groups' },
    { label: 'Imprimir Hoja Registro', icon: 'print' } 
  ];

  ngOnInit(): void {
    this.restoreOperationalStateSelection();
    const navigationState = history.state as { checkoutCompleted?: boolean; checkedOutRoom?: string };
    if (navigationState.checkoutCompleted) {
      this.cleanActionMessage = navigationState.checkedOutRoom
        ? `Check Out de la habitación ${navigationState.checkedOutRoom} completado. Inventario actualizado.`
        : 'Check Out completado. Inventario actualizado.';
    }

    this.cargarGrupos();
    this.bindOperationalDate();
    this.bindAutomaticRefresh();
  }

  ngAfterViewInit(): void {
    const grid = this.roomsGrid?.nativeElement;
    if (grid) {
      this.roomGridObserver = new ResizeObserver((entries) => {
        this.roomGridWidth = entries[0]?.contentRect.width ?? 0;
        this.updateRoomColumns();
      });
      this.roomGridObserver.observe(grid);
    }

    const workspace = this.rackWorkspace?.nativeElement;
    if (workspace) {
      this.workspaceObserver = new ResizeObserver(() => this.updateWorkspaceHeight());
      let sibling = workspace.previousElementSibling;
      while (sibling) {
        this.workspaceObserver.observe(sibling);
        sibling = sibling.previousElementSibling;
      }
      const footer = document.querySelector<HTMLElement>('.pc-footer');
      if (footer) this.workspaceObserver.observe(footer);
      window.addEventListener('resize', this.updateWorkspaceHeight);
      this.updateWorkspaceHeight();
    }

    this.destroyRef.onDestroy(() => {
      this.roomGridObserver?.disconnect();
      this.workspaceObserver?.disconnect();
      window.removeEventListener('resize', this.updateWorkspaceHeight);
    });
  }

  private readonly updateWorkspaceHeight = (): void => {
    const workspace = this.rackWorkspace?.nativeElement;
    if (!workspace) return;
    const top = workspace.getBoundingClientRect().top + window.scrollY;
    const footerHeight = document.querySelector<HTMLElement>('.pc-footer')?.getBoundingClientRect().height ?? 0;
    const gap = Number.parseFloat(window.getComputedStyle(workspace.parentElement!).rowGap) || 0;
    const availableHeight = Math.max(0, window.innerHeight - top - footerHeight - gap);
    const height = `${Math.round(availableHeight)}px`;
    if (workspace.style.getPropertyValue('--rack-workspace-height') !== height) {
      workspace.style.setProperty('--rack-workspace-height', height);
    }
  };

  setDensity(density: RoomRackDensity): void {
    this.densidad = density;
    this.updateRoomColumns();
    this.closeRoomMenu(false);
  }

  private updateRoomColumns(): void {
    this.roomColumns = roomColumnsForWidth(this.habitaciones.length, this.densidad, this.roomGridWidth);
    this.cdr.markForCheck();
  }

  toggleRoomMenu(event: Event, room: HabitacionRack, origin: CdkOverlayOrigin): void {
    event.stopPropagation();
    if (this.menuRoom?.numero === room.numero) {
      this.closeRoomMenu();
      return;
    }
    this.menuRoom = room;
    this.menuOrigin = origin;
    this.menuTrigger = event.currentTarget as HTMLElement;
  }

  closeRoomMenu(restoreFocus = true): void {
    const trigger = this.menuTrigger;
    this.menuRoom = null;
    this.menuOrigin = null;
    this.menuTrigger = null;
    if (restoreFocus) trigger?.focus();
  }

  focusRoomMenu(): void {
    queueMicrotask(() => document.querySelector<HTMLButtonElement>('.room-action-menu button:not(:disabled)')?.focus());
  }

  onRoomMenuKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeRoomMenu();
    }
  }

  runRoomMenuAction(action: 'clean' | 'refresh' | 'block'): void {
    const room = this.menuRoom;
    if (!room) return;
    this.closeRoomMenu();
    if (action === 'clean') this.onLimpiarHabitacion(room);
    else if (action === 'refresh') this.onRepasarHabitacion(room);
    else void this.onBloquearHabitacion(room);
  }

  displayRoomStatus(state: EstadoHabitacion): string {
    return this.densidad === 'compact' ? SHORT_OPERATIONAL_LABELS[state] ?? state : state;
  }

  displayKpiLabel(state: EstadoHabitacion | 'Todas'): string {
    return state === 'Todas' ? state : SHORT_OPERATIONAL_LABELS[state] ?? state;
  }

  async seleccionarHabitacion(habitacion: HabitacionRack): Promise<void> {
    if (this.isTurnoverToday(habitacion)) {
      await this.navigateToRoomStay(habitacion);
      return;
    }

    if (habitacion.entraHoy) {
      const result = await Swal.fire({
        title: 'Habitación reservada',
        html: `La habitación <strong>${this.escapeHtml(habitacion.numero)}</strong> está pendiente de ingreso o de realizar el Check In.`,
        icon: 'info',
        showCancelButton: true,
        confirmButtonText: 'Ir a Ingresar Arribos',
        cancelButtonText: 'Cerrar',
        confirmButtonColor: '#0d6efd',
        cancelButtonColor: '#64748b',
        reverseButtons: true,
        focusCancel: true
      });

      if (result.isConfirmed) {
        await this.router.navigate(['/front-desk/arribos-dia']);
      }
      return;
    }

    if (habitacion.estado === 'Disponible') {
      const allowed = await this.operationalPolicy.require(OperationalAction.CreateOperation);
      if (!allowed) return;

      const refreshedRoom = await this.revalidateAvailableRoom(habitacion, 'iniciar el Walk In');
      if (!refreshedRoom) return;

      const extras: NavigationExtras = {
        state: { roomRackRoom: { ...refreshedRoom.data } satisfies RoomRackNavigationState }
      };
      await this.router.navigate(['/front-desk/walk-in'], extras);
      return;
    }

    await this.navigateToRoomStay(habitacion);
  }

  private async navigateToRoomStay(habitacion: HabitacionRack): Promise<void> {
    const navigationState: RoomRackNavigationState = { ...habitacion.data };
    const extras: NavigationExtras = { state: { roomRackRoom: navigationState } };
    await this.router.navigate(['/front-desk/habitaciones/room-stay-management', habitacion.numero], extras);
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  onLimpiarHabitacion(room: HabitacionRack): void {
    this.actualizarLimpiezaHabitacion(room, 'L');
  }

  onRepasarHabitacion(room: HabitacionRack): void {
    this.actualizarLimpiezaHabitacion(room, 'S');
  }

  async onBloquearHabitacion(room: HabitacionRack): Promise<void> {
    const allowed = await this.operationalPolicy.require(OperationalAction.CreateOperation);
    if (!allowed) return;

    const refreshedRoom = await this.revalidateAvailableRoom(room, 'bloquear la habitación');
    if (!refreshedRoom) return;

    this.abrirModalBloqueo(refreshedRoom);
  }

  abrirModalBloqueo(room: HabitacionRack): void {
    this.bloqueoModalRoom = room;
    this.bloqueoErrorMessage = '';
    this.bloqueoForm = this.createDefaultBloqueoForm();
  }

  cerrarModalBloqueo(): void {
    if (this.bloqueandoHabitacion) {
      return;
    }

    this.bloqueoModalRoom = null;
    this.bloqueoErrorMessage = '';
  }

  async confirmarBloqueoHabitacion(): Promise<void> {
    const room = this.bloqueoModalRoom;

    if (!room || this.bloqueandoHabitacion) {
      return;
    }

    const allowed = await this.operationalPolicy.require(
      OperationalAction.CreateOperation,
      { refresh: true }
    );
    if (!allowed) return;

    this.fechaOperacion = normalizePmsDateDDMMYYYY(this.operationalDateService.operationalDate());
    const validationMessage = this.validarBloqueoForm();
    if (validationMessage) {
      this.bloqueoErrorMessage = validationMessage;
      return;
    }

    const refreshedRoom = await this.revalidateAvailableRoom(room, 'confirmar el bloqueo');
    if (!refreshedRoom) {
      this.bloqueoModalRoom = null;
      return;
    }

    const payload = this.buildBloqueoPayload(refreshedRoom);

    this.bloqueandoHabitacion = true;
    this.bloqueoErrorMessage = '';
    this.cdr.markForCheck();

    this.roomRackService
      .blockRoom(payload)
      .pipe(
        finalize(() => {
          this.bloqueandoHabitacion = false;
          this.cdr.markForCheck();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.cleanActionMessage = 'Habitacion bloqueada correctamente.';
          this.bloqueoModalRoom = null;
          this.cargarHabitaciones(true);
          this.cdr.markForCheck();
        },
        error: (error) => {
          console.error('No se pudo bloquear la habitacion.', error);
          this.bloqueoErrorMessage = 'No se pudo bloquear la habitacion. Revise los datos e intente nuevamente.';
          this.cdr.markForCheck();
        }
      });
  }

  openDatePicker(input: HTMLInputElement): void {
    if (this.bloqueandoHabitacion) {
      return;
    }

    const picker = input as HTMLInputElement & { showPicker?: () => void };

    if (picker.showPicker) {
      picker.showPicker();
      return;
    }

    input.focus();
    input.click();
  }

  onBloqueoDateSelected(field: 'fechaInicial' | 'fechaFin', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    const formatted = this.isoToDisplayDate(value);

    if (!formatted) {
      return;
    }

    this.bloqueoForm[field] = formatted;
    if (field === 'fechaInicial' && (differenceInPmsCalendarDays(formatted, this.bloqueoForm.fechaFin) ?? 0) < 1) {
      this.bloqueoForm.fechaFin = this.nextBlockDate(formatted);
    }
    this.bloqueoErrorMessage = '';
  }

  toIsoDate(value: string): string {
    return toPmsDateInputValue(value);
  }

  nextBlockDate(value: string): string {
    return normalizePmsDateDDMMYYYY(addPmsCalendarDays(value, 1));
  }

  actualizarVentana(silent = false): void {
    if (this.isOperationalRefreshInProgress) {
      return;
    }

    this.isOperationalRefreshInProgress = true;
    const previousOperationalDate = this.fechaOperacion;

    this.operationalDateService
      .refresh()
      .pipe(
        finalize(() => {
          this.isOperationalRefreshInProgress = false;
          this.cdr.markForCheck();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (operationalDate) => {
          const normalizedDate = normalizePmsDateDDMMYYYY(operationalDate);
          if (normalizedDate && normalizedDate === previousOperationalDate) {
            this.cargarHabitaciones(silent);
            this.cargarTipoCambio();
          }
        },
        error: () => {
          if (!silent) {
            this.handleOperationalDateError();
          }
        }
      });
  }

  async ejecutarAccion(accion: AccionOperativa): Promise<void> {
    if (accion.label === 'Asignar Habitacion') {
      this.router.navigate(['/reservas/calendario']);
      return;
    }

    if (accion.label === 'Ingresar Arribos') {
      this.router.navigate(['/front-desk/arribos-dia']);
      return;
    }

    if (accion.label === 'Lista de Pax In House') {
      await this.router.navigate(['/front-desk/huespedes-in-house']);
      return;
    }

    if (accion.label === 'Imprimir Hoja Registro') {
      await this.seleccionarIdiomaHojaRegistro();
    }
  }

  private async seleccionarIdiomaHojaRegistro(): Promise<void> {
    if (this.isRegistrationSheetGenerating) return;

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

    if (result.isConfirmed) {
      await this.imprimirHojaRegistro('ES');
    } else if (result.isDenied) {
      await this.imprimirHojaRegistro('EN');
    }
  }

  private async imprimirHojaRegistro(language: RegistrationSheetLanguage): Promise<void> {
    if (this.isRegistrationSheetGenerating) {
      return;
    }

    this.isRegistrationSheetGenerating = true;
    this.cdr.markForCheck();

    try {
      const policies = await firstValueFrom(this.politicasHojaRegistroService.getActive(language));
      const result = await this.guestRegistrationPdf.open(language, {
        operationalDate: this.fechaOperacion,
        arrival: this.fechaOperacion
      }, policies);
      if (result === 'downloaded') {
        await Swal.fire({
          title: 'Hoja de registro descargada',
          text: 'El navegador bloqueó la vista previa, por lo que el PDF fue descargado.',
          icon: 'info',
          confirmButtonText: 'Aceptar'
        });
      }
    } catch (error) {
      console.error('No se pudo generar la hoja de registro de huespedes.', error);
      await Swal.fire({
        title: 'No se pudo generar la hoja de registro',
        text: error instanceof Error && error.message
          ? error.message
          : 'Intente nuevamente. Si el problema continúa, revise la configuración del navegador.',
        icon: 'error',
        confirmButtonText: 'Aceptar'
      });
    } finally {
      this.isRegistrationSheetGenerating = false;
      this.cdr.markForCheck();
    }
  }

  get compra(): number {
    return this.tipoCambio?.compra ?? 0;
  }

  get venta(): number {
    return this.tipoCambio?.venta ?? 0;
  }

  aplicarFiltros(): void {
    const busqueda = this.busqueda.trim().toLocaleLowerCase('es');
    this.hayFiltrosActivos = Boolean(
      busqueda || this.grupoSeleccionado || this.categoriaSeleccionada || this.tipoSeleccionado ||
      this.estadoOperacionalSeleccionado !== 'Todas' || this.estadoLimpiezaSeleccionado !== 'Todas'
    );
    // filter creates a new array: sorting never changes the source inventory.
    this.habitacionesVisibles = this.habitaciones.filter((habitacion) =>
      (!busqueda || habitacion.numero.toLocaleLowerCase('es').includes(busqueda)) &&
      (!this.grupoSeleccionado || this.normalizeText(habitacion.data.CR05_CodGrp) === this.grupoSeleccionado) &&
      (!this.categoriaSeleccionada || this.normalizeText(habitacion.data.CR05_CateHab) === this.categoriaSeleccionada) &&
      (!this.tipoSeleccionado || this.normalizeText(habitacion.data.CR05_TipoHab) === this.tipoSeleccionado) &&
      this.coincideEstado(habitacion, this.estadoOperacionalSeleccionado) &&
      this.coincideEstado(habitacion, this.estadoLimpiezaSeleccionado)
    );
    if (this.ordenSeleccionado === 'room-number') {
      this.habitacionesVisibles.sort((a, b) => {
        const numeroA = Number(a.numero);
        const numeroB = Number(b.numero);
        const numericoA = a.numero.trim() !== '' && Number.isFinite(numeroA);
        const numericoB = b.numero.trim() !== '' && Number.isFinite(numeroB);
        if (numericoA && numericoB) return numeroA - numeroB;
        if (numericoA !== numericoB) return numericoA ? -1 : 1;
        return this.roomNumberCollator.compare(a.numero, b.numero);
      });
    }
  }

  limpiarFiltros(): void {
    this.busqueda = '';
    this.grupoSeleccionado = '';
    this.categoriaSeleccionada = '';
    this.tipoSeleccionado = '';
    this.estadoOperacionalSeleccionado = 'Todas';
    this.persistOperationalStateSelection();
    this.estadoLimpiezaSeleccionado = 'Todas';
    this.aplicarFiltros();
  }

  seleccionarKpi(kpi: EstadoKpi<EstadoOperacional>): void {
    this.estadoOperacionalSeleccionado = this.estadoOperacionalSeleccionado === kpi.estado ? 'Todas' : kpi.estado;
    this.persistOperationalStateSelection();
    this.aplicarFiltros();
  }

  private restoreOperationalStateSelection(): void {
    try {
      const savedState = sessionStorage.getItem(RoomRackComponent.operationalStateStorageKey);
      this.estadoOperacionalSeleccionado = savedState && this.estadosOperacionales.includes(savedState as EstadoOperacional)
        ? savedState as EstadoOperacional
        : 'Todas';
    } catch {
      this.estadoOperacionalSeleccionado = 'Todas';
    }
  }

  private persistOperationalStateSelection(): void {
    try {
      if (this.estadoOperacionalSeleccionado === 'Todas') {
        sessionStorage.removeItem(RoomRackComponent.operationalStateStorageKey);
      } else {
        sessionStorage.setItem(RoomRackComponent.operationalStateStorageKey, this.estadoOperacionalSeleccionado);
      }
    } catch {
      // Keep the in-memory filter working if browser storage is unavailable.
    }
  }

  seleccionarLimpieza(kpi: EstadoKpi<EstadoLimpieza>): void {
    this.estadoLimpiezaSeleccionado = this.estadoLimpiezaSeleccionado === kpi.estado ? 'Todas' : kpi.estado;
    this.aplicarFiltros();
  }

  private cargarGrupos(): void {
    this.roomGroupsService.getRoomGroups()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (grupos) => {
          const porCodigo = new Map<string, RoomGroup>();
          for (const grupo of grupos) {
            const codigo = this.normalizeText(grupo.CR04_CodGrp);
            if (codigo) porCodigo.set(codigo, { ...grupo, CR04_CodGrp: codigo });
          }
          this.grupos = [...porCodigo.values()].sort((a, b) =>
            this.roomNumberCollator.compare(a.CR04_Descripcion, b.CR04_Descripcion)
          );
          this.gruposLoading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.gruposLoading = false;
          this.gruposError = 'No se pudo cargar el catálogo de grupos.';
          this.cdr.markForCheck();
        }
      });
  }

  private actualizarOpciones(): void {
    const valoresUnicos = (campo: 'CR05_CateHab' | 'CR05_TipoHab'): string[] =>
      [...new Set(this.habitaciones.map((room) => this.normalizeText(room.data[campo])).filter(Boolean))]
        .sort(this.roomNumberCollator.compare);
    this.categorias = valoresUnicos('CR05_CateHab');
    this.tipos = valoresUnicos('CR05_TipoHab');
  }

  getEstadoClass(estado: EstadoHabitacion | 'Todas'): string {
    const stateByLabel: Record<EstadoHabitacion | 'Todas', string> = {
      Todas: 'all',
      Disponible: 'available',
      'Entrada hoy': 'arrival-today',
      Ocupada: 'occupied',
      'Salida Hoy': 'checkout-today',
      'Salida Mañana': 'checkout-tomorrow',
      Bloqueada: 'blocked',
      Sucia: 'dirty',
      Limpia: 'clean',
      'Requiere atención': 'attention'
    };

    return `state-${stateByLabel[estado]}`;
  }

  private isTurnoverToday(habitacion: HabitacionRack): boolean {
    return habitacion.saleHoy && habitacion.entraHoy;
  }

  private actualizarPresentacion(habitacion: HabitacionRack): void {
    habitacion.turnoverToday = this.isTurnoverToday(habitacion);
    habitacion.stateClass = this.getEstadoClass(habitacion.estado);
    habitacion.cardClass = habitacion.turnoverToday ? 'state-turnover-today' : habitacion.stateClass;
    const state = habitacion.turnoverToday ? 'Salida hoy y entrada hoy' : habitacion.estado;
    habitacion.cleanCode = this.normalizeText(habitacion.data.CR05_Clean).toUpperCase();
    habitacion.cleanLabel = habitacion.cleanCode === 'S' ? 'Habitación sucia' : 'Habitación limpia';
    habitacion.ariaLabel = 'Habitacion ' + habitacion.numero + ' ' + habitacion.categoria + '. ' + state + '. ' + habitacion.cleanLabel + '.';
  }

  trackByHabitacion(_: number, habitacion: HabitacionRack): string {
    return habitacion.numero;
  }

  trackByEstado(_: number, kpi: EstadoKpi): string {
    return kpi.label;
  }

  trackByAccion(_: number, accion: AccionOperativa): string {
    return accion.label;
  }

  isActualizandoLimpieza(habitacion: HabitacionRack): boolean {
    return this.updatingCleanRooms.has(habitacion.numero);
  }

  private async revalidateAvailableRoom(
    requestedRoom: HabitacionRack,
    operationLabel: string
  ): Promise<HabitacionRack | null> {
    try {
      const operationalDate = normalizePmsDateDDMMYYYY(
        await firstValueFrom(this.operationalDateService.refresh())
      );
      if (!operationalDate) {
        throw new Error('No se obtuvo una fecha operativa válida.');
      }

      this.fechaOperacion = operationalDate;
      const snapshot = await firstValueFrom(this.loadRackSnapshot(operationalDate));
      this.applyRackRooms(snapshot.rooms, snapshot.arrivals);

      const room = this.habitaciones.find(
        (item) => item.numero === requestedRoom.numero
      );
      if (!room) {
        await Swal.fire({
          title: 'Habitación no disponible',
          text: `La habitación ${requestedRoom.numero} ya no forma parte del inventario operativo.`,
          icon: 'warning',
          confirmButtonText: 'Aceptar'
        });
        return null;
      }

      if (room.estado !== 'Disponible' || room.entraHoy) {
        await Swal.fire({
          title: 'Estado actualizado',
          text: `No se puede ${operationLabel}: la habitación ${room.numero} ahora figura como ${room.entraHoy ? 'Entrada hoy' : room.estado}.`,
          icon: 'warning',
          confirmButtonText: 'Aceptar'
        });
        return null;
      }

      return room;
    } catch (error) {
      console.error(`No se pudo revalidar la habitación antes de ${operationLabel}.`, error);
      await Swal.fire({
        title: 'No se pudo validar la habitación',
        text: 'La operación fue cancelada para evitar trabajar con información desactualizada.',
        icon: 'error',
        confirmButtonText: 'Aceptar'
      });
      return null;
    }
  }

  private cargarHabitaciones(silent = false): void {
    if (!this.fechaOperacion) {
      if (!silent) {
        this.handleOperationalDateError();
      }
      return;
    }

    if (this.isRackRefreshInProgress) {
      this.pendingRackRefresh = true;
      return;
    }

    this.isRackRefreshInProgress = true;
    if (!silent) {
      this.isLoading = true;
      this.errorMessage = '';
    }
    this.loadRackSnapshot(this.fechaOperacion)
      .pipe(
        catchError((error) => {
          console.error('No se pudo cargar el Room Rack.', error);
          if (!silent) {
            this.errorMessage = 'No se pudo cargar el estado de habitaciones.';
          }
          return of(null);
        }),
        finalize(() => {
          this.isRackRefreshInProgress = false;
          if (!silent) {
            this.isLoading = false;
          }
          this.cdr.markForCheck();
          if (this.pendingRackRefresh) {
            this.pendingRackRefresh = false;
            this.cargarHabitaciones(true);
          }
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((snapshot) => {
        if (snapshot) {
          this.applyRackRooms(snapshot.rooms, snapshot.arrivals);
        }
      });
  }

  private loadRackSnapshot(fecha: string): Observable<RoomRackSnapshot> {
    return forkJoin({
      rooms: this.roomRackService.getAllRoomsStatus(fecha),
      arrivals: this.checkInArrivalsService.getPendientes(fecha, true).pipe(
        catchError((error) => {
          console.warn('No se pudieron cruzar los arribos pendientes con el Room Rack.', error);
          return of([] as CheckInArrival[]);
        })
      )
    });
  }

  private applyRackRooms(rooms: RoomRackRoom[], arrivals: CheckInArrival[] = []): void {
    const arrivalRoomNumbers = new Set(
      arrivals
        .filter((arrival) => Number(arrival.procesado) !== 1)
        .map((arrival) => this.normalizeRoomNumber(arrival.numHabita))
        .filter(Boolean)
    );

    this.habitaciones = rooms
      .filter((room) => this.normalizeText(room.CR05_Activo).toUpperCase() !== 'N')
      .map((room) => this.mapRoomRackRoom(room, arrivalRoomNumbers));
    this.closeRoomMenu(false);
    this.updateRoomColumns();
    this.kpis = this.generarKpis(this.estadosOperacionales);
    this.kpisLimpieza = this.generarKpis(this.estadosLimpieza);
    this.resumen = this.generarResumen();
    this.actualizarOpciones();
    this.aplicarFiltros();
    this.cdr.markForCheck();
  }

  private actualizarLimpiezaHabitacion(room: HabitacionRack, clean: 'L' | 'S'): void {
    const roomNumber = room.data.CR05_NumHab || room.numero;
    const roomKey = room.numero;

    if (this.updatingCleanRooms.has(roomKey)) {
      return;
    }

    this.cleanActionMessage = '';
    this.updatingCleanRooms.add(roomKey);
    this.cdr.markForCheck();

    this.roomRackService
      .updateRoomCleanStatus(roomNumber, clean)
      .pipe(
        finalize(() => {
          this.updatingCleanRooms.delete(roomKey);
          this.cdr.markForCheck();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          // A silent refresh may have replaced the card while this request was in flight.
          const currentRoom = this.habitaciones.find((habitacion) => habitacion.numero === roomKey);
          if (currentRoom) {
            currentRoom.data.CR05_Clean = clean;
            this.actualizarPresentacion(currentRoom);
          }
          this.kpis = this.generarKpis(this.estadosOperacionales);
          this.kpisLimpieza = this.generarKpis(this.estadosLimpieza);
          this.resumen = this.generarResumen();
          this.aplicarFiltros();
          this.cleanActionMessage = clean === 'L' ? 'Habitacion marcada como limpia.' : 'Habitacion marcada para repaso.';
          this.cdr.markForCheck();
        },
        error: (error) => {
          console.error('No se pudo actualizar la limpieza de la habitacion.', error);
          this.cleanActionMessage = 'No se pudo actualizar el estado de limpieza.';
          this.cdr.markForCheck();
        }
      });
  }

  private createDefaultBloqueoForm(): BloqueoHabitacionForm {
    const operationalDate = this.fechaOperacion;

    return {
      fechaInicial: operationalDate,
      fechaFin: this.nextBlockDate(operationalDate),
      descripcion: 'Bloqueo operativo',
      observaciones: ''
    };
  }

  private validarBloqueoForm(): string {
    const fechaInicial = this.normalizeText(this.bloqueoForm.fechaInicial);
    const fechaFin = this.normalizeText(this.bloqueoForm.fechaFin);
    const descripcion = this.normalizeText(this.bloqueoForm.descripcion);

    if (!this.isDisplayDate(fechaInicial) || !this.isDisplayDate(fechaFin)) {
      return 'Seleccione fechas validas en formato dd/MM/yyyy.';
    }

    if (!descripcion) {
      return 'Indique el motivo del bloqueo.';
    }

    const start = this.parseDisplayDate(fechaInicial);
    const end = this.parseDisplayDate(fechaFin);

    if (!start || !end || end.getTime() <= start.getTime()) {
      return 'La fecha final debe ser al menos un día posterior a la inicial.';
    }

    const operationalDate = normalizePmsDateDDMMYYYY(this.fechaOperacion);
    const daysFromOperationalDate = differenceInPmsCalendarDays(operationalDate, fechaInicial);
    if (!operationalDate || daysFromOperationalDate === null) {
      return 'No se pudo validar el bloqueo contra la fecha operativa.';
    }

    if (daysFromOperationalDate < 0) {
      return `La fecha inicial no puede ser anterior a la fecha operativa ${operationalDate}.`;
    }

    return '';
  }

  private buildBloqueoPayload(room: HabitacionRack): RoomBlockRequest {
    return {
      proceso: 1,
      numeroHabitacion: Number(room.data.CR05_NumHab || room.numero || 0),
      categoriaHabitacion: this.normalizeText(room.data.CR05_CateHab || room.categoria),
      descripcionHabitacion: this.normalizeText(room.data.CR05_Descripcion || room.data.CR05_TipoHab || room.categoria),
      fechaInicial: this.normalizeText(this.bloqueoForm.fechaInicial),
      fechaFin: this.normalizeText(this.bloqueoForm.fechaFin),
      descripcion: this.normalizeText(this.bloqueoForm.descripcion),
      observaciones: this.normalizeText(this.bloqueoForm.observaciones),
      operador: this.getOperador(),
      respuesta: ''
    };
  }

  private getOperador(): string {
    const user = this.authService.getCurrentUser();
    return this.normalizeText(user?.usuario ?? user?.nombre ?? user?.nombreUsu ?? 'SISTEMA') || 'SISTEMA';
  }

  private isDisplayDate(value: string): boolean {
    return /^\d{2}\/\d{2}\/\d{4}$/.test(value) && !!this.parseDisplayDate(value);
  }

  private parseDisplayDate(value: string): Date | null {
    return parsePmsDate(value);
  }

  private isoToDisplayDate(value: string): string {
    return normalizePmsDateDDMMYYYY(value);
  }

  private cargarTipoCambio(): void {
    if (!this.fechaOperacion) {
      this.tipoCambio = null;
      this.tipoCambioLoading = false;
      this.tipoCambioError = 'Fecha operativa no disponible';
      return;
    }

    this.tipoCambioLoading = true;
    this.tipoCambioError = '';

    this.tipoCambioService
      .fetchTipoCambio(this.fechaOperacion, 'usd')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          this.tipoCambio = items[0] ?? null;
          this.tipoCambioLoading = false;
          this.tipoCambioError = this.tipoCambio ? '' : 'Tipo de cambio no disponible para la fecha operativa';
          this.cdr.markForCheck();
        },
        error: () => {
          this.tipoCambio = null;
          this.tipoCambioLoading = false;
          this.tipoCambioError = 'No se pudo consultar el tipo de cambio';
          this.cdr.markForCheck();
        }
      });
  }

  private mapRoomRackRoom(room: RoomRackRoom, arrivalRoomNumbers: ReadonlySet<string>): HabitacionRack {
    const estado = this.mapEstadoHabitacion(room);

    const habitacion: HabitacionRack = {
      numero: String(room.CR05_NumHab),
      categoria: room.CR05_Descripcion || room.CR05_TipoHab || room.CR05_CateHab,
      estado,
      entraHoy: estado === 'Entrada hoy' || arrivalRoomNumbers.has(this.normalizeRoomNumber(room.CR05_NumHab)),
      saleHoy: estado === 'Salida Hoy',
      data: room,
      cardClass: '',
      stateClass: '',
      ariaLabel: '',
      turnoverToday: false,
      cleanCode: '',
      cleanLabel: ''
    };
    this.actualizarPresentacion(habitacion);
    return habitacion;
  }

  private generarKpis<T extends EstadoHabitacion>(estados: readonly T[]): EstadoKpi<T>[] {
    const todos: EstadoKpi<T> = {
      label       : 'Todas',
      estado      : 'Todas',
      cantidad    : this.habitaciones.length,
      className   : this.getEstadoClass('Todas')
    };

    return [
      todos,
      ...estados.map((estado) => ({
        label: estado,
        estado,
        cantidad: this.contarPorEstado(estado),
        className: this.getEstadoClass(estado)
      }))
    ];
  }

  private generarResumen(): EstadoKpi[] {
    return [
      { label: 'Total habitaciones', estado: 'Todas', cantidad: this.habitaciones.length, className: this.getEstadoClass('Todas') },
      ...this.estados.map((estado) => ({
        label: estado === 'Disponible' ? 'Disponibles' : estado === 'Ocupada' ? 'Ocupadas' : estado,
        estado,
        cantidad: this.contarPorEstado(estado),
        className: this.getEstadoClass(estado)
      }))
    ];
  }

  private contarPorEstado(estado: EstadoHabitacion): number {
    return this.habitaciones.filter((habitacion) => this.coincideEstado(habitacion, estado)).length;
  }

  // Shared by counters and filters, including overlapping arrival/departure states.
  private coincideEstado(habitacion: HabitacionRack, estado: EstadoHabitacion | 'Todas'): boolean {
    switch (estado) {
      case 'Todas': return true;
      case 'Sucia': return habitacion.cleanCode === 'S';
      case 'Limpia': return habitacion.cleanCode === 'L';
      case 'Entrada hoy': return habitacion.entraHoy;
      case 'Salida Hoy': return habitacion.saleHoy;
      default: return habitacion.estado === estado;
    }
  }

  private mapEstadoHabitacion(room: RoomRackRoom): EstadoHabitacion {
    const visualState: RoomOperationalVisualState = resolveRackOperationalState(room.CR05_EstHab);
    const label = getRoomOperationalStateLabel(visualState);
    const rackLabels: Record<RoomOperationalVisualState, EstadoHabitacion> = {
      available: 'Disponible',
      'arrival-today': 'Entrada hoy',
      occupied: 'Ocupada',
      'checkout-tomorrow': 'Salida Mañana',
      'checkout-today': 'Salida Hoy',
      blocked: 'Bloqueada',
      'future-reservation': 'Requiere atención',
      attention: 'Requiere atención'
    };

    return rackLabels[visualState] ?? (label as EstadoHabitacion);
  }

  private bindOperationalDate(): void {
    this.isLoading = true;

    this.operationalDate$
      .pipe(
        filter((date): date is string => !!normalizePmsDateDDMMYYYY(date)),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((operationalDate) => {
        this.fechaOperacion = normalizePmsDateDDMMYYYY(operationalDate);
        this.bloqueoForm = this.createDefaultBloqueoForm();
        this.cargarHabitaciones();
        this.cargarTipoCambio();
        this.cdr.markForCheck();
      });

    this.operationalDateService
      .ensureLoaded()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => this.handleOperationalDateError()
      });
  }

  private bindAutomaticRefresh(): void {
    merge(
      interval(RoomRackComponent.automaticRefreshIntervalMs),
      fromEvent(window, 'focus')
    )
      .pipe(
        filter(() => Boolean(this.fechaOperacion)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.actualizarVentana(true));
  }

  private handleOperationalDateError(): void {
    this.fechaOperacion = '';
    this.habitaciones = [];
    this.actualizarOpciones();
    this.aplicarFiltros();
    this.kpis = this.generarKpis(this.estadosOperacionales);
    this.kpisLimpieza = this.generarKpis(this.estadosLimpieza);
    this.resumen = this.generarResumen();
    this.isLoading = false;
    this.errorMessage = 'No se pudo obtener la fecha operativa para cargar el estado de habitaciones.';
    this.tipoCambio = null;
    this.tipoCambioLoading = false;
    this.tipoCambioError = 'Fecha operativa no disponible';
    this.cdr.markForCheck();
  }

  private normalizeText(value: unknown): string {
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  }

  private normalizeRoomNumber(value: unknown): string {
    const normalized = String(value ?? '').replace(/\s+/g, '').trim().toUpperCase();
    if (/^\d+$/.test(normalized)) {
      return String(Number(normalized));
    }
    return normalized;
  }
}
