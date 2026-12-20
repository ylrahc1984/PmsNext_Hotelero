import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDragPreview, CdkDropList } from '@angular/cdk/drag-drop';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import Swal from 'sweetalert2';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { actividadIconoClase } from './dialogs/servicio-form/servicio-form.component';
import { SesionFormComponent } from './dialogs/sesion-form/sesion-form.component';
import { DatosNuevaReserva, ReservaFormComponent } from './dialogs/reserva-form/reserva-form.component';
import { ReservaEditarComponent } from './dialogs/reserva-editar/reserva-editar.component';
import { ReservaReprogramarComponent } from './dialogs/reserva-reprogramar/reserva-reprogramar.component';
import { ReservaCancelarComponent } from './dialogs/reserva-cancelar/reserva-cancelar.component';
import { ReservaHistorialComponent } from './dialogs/reserva-historial/reserva-historial.component';
import {
  ActividadAgendaDto, ActividadAgendaHospedajeDto, ActividadAgendaReservaDto,
  ActividadAgendaSesionDto, ActividadDisponibilidadEstado, ActividadHospedajeEstado
} from './models/actividad-agenda.models';
import { ActividadAgendaService } from './services/actividad-agenda.service';
import { ActividadSesionDto, ActividadSesionModificar } from './models/actividad-sesion.models';
import { ActividadSesionService } from './services/actividad-sesion.service';
import { ActividadReservaService } from './services/actividad-reserva.service';
import { ActividadReservaDto, ActividadReservaModificar } from './models/actividad-reserva.models';

export interface ActividadHospedajeDragData {
  tipo: 'HOSPEDAJE';
  codReserva: string;
  idDesglose: string;
}
export interface ActividadReservaDragData {
  tipo: 'RESERVA';
  idReserva: number;
  idSesionOrigen: number;
}
export type ActividadAgendaDragData = ActividadHospedajeDragData | ActividadReservaDragData;

interface GrupoServicio {
  idServicio: number;
  nombre: string;
  descripcion: string | null;
  icono: string | null;
  orden: number;
  sesiones: ActividadAgendaSesionDto[];
}

const ESTADOS: Record<ActividadDisponibilidadEstado, string> = {
  DISPONIBLE: 'Disponible', LIMITADA: 'Últimos cupos', AGOTADA: 'Agotada',
  INICIADA: 'Iniciada', CERRADA: 'Cerrada', CANCELADA: 'Cancelada',
  INACTIVA: 'No disponible', SOBRECAPACIDAD: 'Sobre capacidad'
};
const HOSPEDAJES: Record<ActividadHospedajeEstado, string> = {
  IN_HOUSE: 'Hospedado', LLEGADA: 'Llegada', SALIDA: 'Salida', RESERVADO: 'Reservado'
};

@Component({
  selector: 'app-tours-actividades',
  standalone: true,
  imports: [CommonModule, FormsModule, CdkDrag, CdkDragHandle, CdkDragPreview, CdkDropList, SesionFormComponent,
    ReservaFormComponent, ReservaEditarComponent, ReservaReprogramarComponent, ReservaCancelarComponent, ReservaHistorialComponent],
  templateUrl: './tours-actividades.component.html',
  styleUrls: ['./tours-actividades.component.scss']
})
export class ToursActividadesComponent implements OnInit {
  private readonly agendaService = inject(ActividadAgendaService);
  private readonly sesionService = inject(ActividadSesionService);
  private readonly reservaService = inject(ActividadReservaService);
  private readonly toast = inject(ToastService);
  private readonly operationalDateService = inject(OperationalDateService);
  private readonly destroyRef = inject(DestroyRef);
  private consulta?: Subscription;
  private requestId = 0;
  private detalleRequestId = 0;

  readonly agenda = signal<ActividadAgendaDto | null>(null);
  readonly fechaSeleccionada = signal('');
  readonly cargandoAgenda = signal(true);
  readonly errorAgenda = signal('');
  readonly idSesionSeleccionada = signal<number | null>(null);
  readonly busquedaHospedajes = signal('');
  readonly filtroHospedajes = signal<ActividadHospedajeEstado | 'TODOS'>('TODOS');
  readonly incluirCanceladas = signal(false);
  readonly escritura = signal<'generando' | 'modificando' | 'estado' | 'cancelando' | 'registrando' |
    'editandoReserva' | 'reprogramandoReserva' | 'cancelandoReserva' | null>(null);
  readonly recargaTrasEscritura = signal(false);
  readonly agendaDesactualizada = signal(false);
  readonly formularioAbierto = signal(false);
  readonly cargandoSesion = signal(false);
  readonly sesionFormulario = signal<ActividadSesionDto | null>(null);
  readonly errorFormulario = signal('');
  readonly cancelacionAbierta = signal(false);
  readonly sesionCancelar = signal<ActividadAgendaSesionDto | null>(null);
  readonly motivoCancelacion = signal('');
  readonly errorCancelacion = signal('');
  readonly selectorHospedajeAbierto = signal(false);
  readonly sesionSelector = signal<ActividadAgendaSesionDto | null>(null);
  readonly busquedaSelector = signal('');
  readonly reservaAbierta = signal(false);
  readonly reservaHospedaje = signal<ActividadAgendaHospedajeDto | null>(null);
  readonly reservaSesion = signal<ActividadAgendaSesionDto | null>(null);
  readonly errorReserva = signal('');
  readonly reservaRequiereActualizacion = signal(false);
  readonly cargandoContextoReserva = signal(false);
  readonly hospedajeArrastrado = signal<ActividadHospedajeDragData | null>(null);
  readonly destinoArrastre = signal<number | null>(null);
  readonly reservaArrastrada = signal<ActividadReservaDragData | null>(null);
  readonly editarReservaAbierta = signal(false);
  readonly reservaEditar = signal<ActividadAgendaReservaDto | null>(null);
  readonly sesionEditar = signal<ActividadAgendaSesionDto | null>(null);
  readonly detalleReservaEditar = signal<ActividadReservaDto | null>(null);
  readonly cargandoEditarReserva = signal(false);
  readonly editarReservaBloqueada = signal(false);
  readonly errorEditarReserva = signal('');
  readonly selectorDestinoAbierto = signal(false);
  readonly reservaDestinoSeleccion = signal<ActividadAgendaReservaDto | null>(null);
  readonly reprogramacionAbierta = signal(false);
  readonly reservaReprogramar = signal<ActividadAgendaReservaDto | null>(null);
  readonly origenReprogramar = signal<ActividadAgendaSesionDto | null>(null);
  readonly destinoReprogramar = signal<ActividadAgendaSesionDto | null>(null);
  readonly reprogramacionBloqueada = signal(false);
  readonly errorReprogramacion = signal('');
  readonly cancelacionReservaAbierta = signal(false);
  readonly reservaCancelarActual = signal<ActividadAgendaReservaDto | null>(null);
  readonly sesionCancelarReserva = signal<ActividadAgendaSesionDto | null>(null);
  readonly cancelacionReservaBloqueada = signal(false);
  readonly errorCancelacionReserva = signal('');
  readonly actualizandoAdministracionReserva = signal(false);
  readonly historialReservaId = signal<number | null>(null);
  readonly motivoHistorialReserva = signal<string | null>(null);
  readonly navegacionBloqueada = computed(() => this.escritura() !== null || this.formularioAbierto() ||
    this.cancelacionAbierta() || this.selectorHospedajeAbierto() || this.reservaAbierta() ||
    this.editarReservaAbierta() || this.selectorDestinoAbierto() || this.reprogramacionAbierta() || this.cancelacionReservaAbierta() || this.historialReservaId() !== null);
  readonly puedePrepararAgenda = computed(() => !!this.agenda() &&
    this.agenda()!.indicadores.horariosPendientesGeneracion > 0 && this.fechaValida(this.fechaSeleccionada()) &&
    this.agenda()!.indicadores.fechaAgenda?.slice(0, 10) === this.fechaSeleccionada() &&
    !this.cargandoAgenda() && !this.errorAgenda() && !this.agendaDesactualizada() && !this.navegacionBloqueada());

  readonly hospedajesSelector = computed(() => {
    const query = this.busquedaSelector().trim().toLocaleLowerCase();
    return (this.agenda()?.hospedajes ?? []).filter(item =>
      !query || [item.numHabitacion ?? '', item.nombreReserva, item.codReserva]
        .some(value => value.toLocaleLowerCase().includes(query)));
  });
  readonly idsDestinoDrop = computed(() => (this.agenda()?.sesiones ?? []).map(item => this.idDestinoDrop(item.idSesion)));
  readonly destinosTradicionales = computed(() => {
    const reserva = this.reservaDestinoSeleccion();
    const origen = reserva ? this.agenda()?.sesiones.find(item => item.idSesion === reserva.idSesion) : null;
    return origen ? (this.agenda()?.sesiones ?? []).filter(item => item.idServicio === origen.idServicio && item.idSesion !== origen.idSesion)
      .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio)) : [];
  });

  readonly hospedajesFiltrados = computed(() => {
    const query = this.busquedaHospedajes().trim().toLocaleLowerCase();
    const filtro = this.filtroHospedajes();
    return (this.agenda()?.hospedajes ?? []).filter(item =>
      (filtro === 'TODOS' || item.estadoHospedaje === filtro) &&
      (!query || [item.numHabitacion ?? '', item.nombreReserva, item.codReserva]
        .some(value => value.toLocaleLowerCase().includes(query))));
  });
  readonly gruposServicio = computed<GrupoServicio[]>(() => {
    const grupos = new Map<number, GrupoServicio>();
    for (const sesion of this.agenda()?.sesiones ?? []) {
      let grupo = grupos.get(sesion.idServicio);
      if (!grupo) {
        grupo = {
          idServicio: sesion.idServicio, nombre: sesion.nombreServicio,
          descripcion: sesion.descripcionServicio, icono: sesion.iconoServicio,
          orden: sesion.ordenServicio, sesiones: []
        };
        grupos.set(sesion.idServicio, grupo);
      }
      grupo.sesiones.push(sesion);
    }
    return [...grupos.values()]
      .map(grupo => ({ ...grupo, sesiones: [...grupo.sesiones].sort((a, b) => a.horaInicio.localeCompare(b.horaInicio)) }))
      .sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre));
  });
  readonly sesionSeleccionada = computed(() =>
    this.agenda()?.sesiones.find(item => item.idSesion === this.idSesionSeleccionada()) ?? null);
  readonly reservasSeleccionadas = computed(() =>
    (this.agenda()?.reservas ?? []).filter(item => item.idSesion === this.idSesionSeleccionada()));

  ngOnInit(): void {
    const fecha = this.fechaOperativa();
    this.fechaSeleccionada.set(fecha);
    this.cargarAgenda();
    if (!fecha) {
      this.operationalDateService.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }
  }

  cargarAgenda(force = false): void {
    if (this.navegacionBloqueada() && !force) return;
    const id = ++this.requestId;
    const fecha = this.fechaSeleccionada();
    const seleccionAnterior = this.idSesionSeleccionada();
    this.consulta?.unsubscribe();
    this.cargandoAgenda.set(true);
    this.errorAgenda.set('');
    this.agenda.set(null);
    this.consulta = this.agendaService.consultar({
      ...(fecha ? { fecha } : {}), incluirCanceladas: this.incluirCanceladas()
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => {
        if (id !== this.requestId) return;
        if (!data?.indicadores || !Array.isArray(data.sesiones) || !Array.isArray(data.hospedajes) || !Array.isArray(data.reservas)) {
          this.errorAgenda.set(this.recargaTrasEscritura()
            ? 'La operación se completó, pero no fue posible actualizar la agenda. Actualice la información antes de continuar.'
            : 'La agenda devolvió un formato no reconocido.');
          this.cargandoAgenda.set(false);
          this.recargaTrasEscritura.set(false);
          this.actualizandoAdministracionReserva.set(false);
          return;
        }
        if (!fecha) this.fechaSeleccionada.set(data.indicadores.fechaAgenda?.slice(0, 10) ?? '');
        this.agenda.set(data);
        this.idSesionSeleccionada.set(seleccionAnterior === null
          ? (data.sesiones[0]?.idSesion ?? null)
          : (data.sesiones.some(item => item.idSesion === seleccionAnterior) ? seleccionAnterior : null));
        this.cargandoAgenda.set(false);
        this.recargaTrasEscritura.set(false);
        this.agendaDesactualizada.set(false);
        if (this.actualizandoAdministracionReserva()) this.revalidarAdministracion();
      },
      error: error => {
        if (id !== this.requestId) return;
        this.errorAgenda.set(this.recargaTrasEscritura()
          ? 'La operación se completó, pero no fue posible actualizar la agenda. Actualice la información antes de continuar.'
          : this.mensajeError(error));
        this.cargandoAgenda.set(false);
        this.recargaTrasEscritura.set(false);
        this.actualizandoAdministracionReserva.set(false);
      }
    });
  }

  onDateChange(value: string): void {
    if (this.navegacionBloqueada()) return;
    if (!this.fechaValida(value) || value === this.fechaSeleccionada()) return;
    this.fechaSeleccionada.set(value);
    this.idSesionSeleccionada.set(null);
    this.cargarAgenda();
  }

  previousDay(): void { this.shiftDate(-1); }
  nextDay(): void { this.shiftDate(1); }

  today(): void {
    if (this.navegacionBloqueada()) return;
    const fecha = this.fechaOperativa();
    if (fecha) {
      this.fechaSeleccionada.set(fecha);
      this.idSesionSeleccionada.set(null);
      this.cargarAgenda();
      return;
    }
    const fechaAntesDeConsulta = this.fechaSeleccionada();
    this.operationalDateService.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: value => {
        if (this.fechaSeleccionada() !== fechaAntesDeConsulta) return;
        this.fechaSeleccionada.set(this.fechaPmsAInput(value));
        this.idSesionSeleccionada.set(null);
        this.cargarAgenda();
      },
      error: () => {
        if (this.fechaSeleccionada() !== fechaAntesDeConsulta) return;
        this.fechaSeleccionada.set('');
        this.idSesionSeleccionada.set(null);
        this.cargarAgenda();
      }
    });
  }

  cambiarCanceladas(value: boolean): void {
    if (this.navegacionBloqueada()) return;
    this.incluirCanceladas.set(value);
    this.cargarAgenda();
  }

  prepararAgenda(): void {
    if (!this.puedePrepararAgenda()) return;
    const fecha = this.fechaSeleccionada();
    this.escritura.set('generando');
    this.sesionService.generar({ fecha }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: respuesta => {
        if (respuesta?.exito !== true) {
          this.escritura.set(null);
          this.toast.error('No fue posible preparar la agenda.');
          return;
        }
        this.escritura.set(null);
        this.toast.success(respuesta.generadas === 0
          ? 'No existen nuevas sesiones pendientes de generar.'
          : `Se generaron ${respuesta.generadas} sesiones correctamente.`);
        this.recargarTrasEscritura(fecha);
      },
      error: error => {
        this.escritura.set(null);
        this.toast.error(this.mensajeEscritura(error, 'No fue posible preparar la agenda.'));
      }
    });
  }

  puedeModificar(item: ActividadAgendaSesionDto): boolean {
    return (item.estadoSesion === 'ACT' || item.estadoSesion === 'CER') && !item.haIniciado;
  }
  puedeCerrar(item: ActividadAgendaSesionDto): boolean { return item.estadoSesion === 'ACT'; }
  puedeReabrir(item: ActividadAgendaSesionDto): boolean {
    return item.estadoSesion === 'CER' && item.servicioActivo && !item.haIniciado;
  }
  puedeCancelar(item: ActividadAgendaSesionDto): boolean {
    return (item.estadoSesion === 'ACT' || item.estadoSesion === 'CER') &&
      !item.haIniciado && item.participantesReservados === 0;
  }

  abrirModificar(item: ActividadAgendaSesionDto): void {
    if (this.navegacionBloqueada() || this.cargandoAgenda() || this.agendaDesactualizada() || !this.puedeModificar(item)) return;
    const idSesion = item.idSesion;
    const fecha = this.fechaSeleccionada();
    const requestId = ++this.detalleRequestId;
    this.formularioAbierto.set(true);
    this.cargandoSesion.set(true);
    this.sesionFormulario.set(null);
    this.errorFormulario.set('');
    this.sesionService.consultar(idSesion).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: detalle => {
        if (requestId !== this.detalleRequestId) return;
        if (!detalle || detalle.idSesion !== idSesion || detalle.fecha !== fecha ||
            (detalle.estado !== 'ACT' && detalle.estado !== 'CER')) {
          this.errorFormulario.set('Esta sesión ya no permite modificaciones o su información cambió. Actualice la agenda.');
        } else {
          this.sesionFormulario.set(detalle);
        }
        this.cargandoSesion.set(false);
      },
      error: error => {
        if (requestId !== this.detalleRequestId) return;
        this.errorFormulario.set(this.mensajeEscritura(error, 'No se pudo consultar la sesión.'));
        this.cargandoSesion.set(false);
      }
    });
  }

  cerrarFormulario(): void {
    if (this.escritura()) return;
    ++this.detalleRequestId;
    this.formularioAbierto.set(false);
    this.sesionFormulario.set(null);
    this.errorFormulario.set('');
  }

  guardarSesion(payload: ActividadSesionModificar): void {
    const detalle = this.sesionFormulario();
    if (!this.formularioAbierto() || !detalle || this.escritura() ||
        (detalle.estado !== 'ACT' && detalle.estado !== 'CER') ||
        payload.capacidad < detalle.participantesReservados) return;
    const idSesion = detalle.idSesion;
    const fecha = this.fechaSeleccionada();
    this.escritura.set('modificando');
    this.errorFormulario.set('');
    this.sesionService.modificar(idSesion, payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: respuesta => {
        if (this.rechazado(respuesta)) {
          this.escritura.set(null);
          this.errorFormulario.set('El servidor rechazó la modificación. Actualice la agenda e intente nuevamente.');
          return;
        }
        this.escritura.set(null);
        this.cerrarFormulario();
        this.toast.success('Sesión actualizada correctamente.');
        this.recargarTrasEscritura(fecha);
      },
      error: error => {
        this.escritura.set(null);
        this.errorFormulario.set(this.mensajeEscritura(error, 'No se pudo modificar la sesión.'));
      }
    });
  }

  async cambiarEstadoSesion(item: ActividadAgendaSesionDto): Promise<void> {
    if (this.navegacionBloqueada() || this.cargandoAgenda() || this.agendaDesactualizada()) return;
    const cerrar = item.estadoSesion === 'ACT';
    if (cerrar ? !this.puedeCerrar(item) : !this.puedeReabrir(item)) return;
    const idSesion = item.idSesion;
    const fecha = this.fechaSeleccionada();
    this.escritura.set('estado');
    const confirmacion = await Swal.fire({
      title: cerrar ? 'Cerrar sesión' : 'Reabrir sesión',
      text: cerrar
        ? 'Al cerrar esta sesión se impedirá el registro de nuevas reservas. Las reservas existentes permanecerán confirmadas.'
        : 'La sesión volverá a estar activa. La posibilidad de registrar nuevas reservas dependerá de su disponibilidad y de las reglas operativas del sistema.',
      icon: 'warning', showCancelButton: true,
      confirmButtonText: cerrar ? 'Cerrar sesión' : 'Reabrir sesión', cancelButtonText: 'Cancelar'
    });
    if (!confirmacion.isConfirmed) { this.escritura.set(null); return; }
    this.sesionService.cambiarEstado(idSesion, { estado: cerrar ? 'CER' : 'ACT' })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: respuesta => {
          this.escritura.set(null);
          if (this.rechazado(respuesta)) {
            this.toast.error('El servidor rechazó el cambio de estado.');
            return;
          }
          this.toast.success(cerrar ? 'Sesión cerrada correctamente.' : 'Sesión reabierta correctamente.');
          this.recargarTrasEscritura(fecha);
        },
        error: error => {
          this.escritura.set(null);
          this.toast.error(this.mensajeEscritura(error, 'No se pudo cambiar el estado de la sesión.'));
        }
      });
  }

  abrirCancelacion(item: ActividadAgendaSesionDto): void {
    if (this.navegacionBloqueada() || this.cargandoAgenda() || this.agendaDesactualizada() || !this.puedeCancelar(item)) return;
    this.sesionCancelar.set(item);
    this.motivoCancelacion.set('');
    this.errorCancelacion.set('');
    this.cancelacionAbierta.set(true);
  }

  cerrarCancelacion(): void {
    if (this.escritura()) return;
    this.cancelacionAbierta.set(false);
    this.sesionCancelar.set(null);
    this.errorCancelacion.set('');
  }

  confirmarCancelacion(): void {
    const item = this.sesionCancelar();
    const motivo = this.motivoCancelacion().trim();
    if (!item || !this.cancelacionAbierta() || this.escritura()) return;
    if (!motivo || motivo.length > 300) {
      this.errorCancelacion.set('Ingrese un motivo de hasta 300 caracteres.');
      return;
    }
    if (!this.puedeCancelar(item)) {
      this.errorCancelacion.set('La sesión ya no permite cancelación. Actualice la agenda.');
      return;
    }
    const idSesion = item.idSesion;
    const fecha = this.fechaSeleccionada();
    this.escritura.set('cancelando');
    this.errorCancelacion.set('');
    this.sesionService.cancelar(idSesion, { motivoCancelacion: motivo })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: respuesta => {
          this.escritura.set(null);
          if (this.rechazado(respuesta)) {
            this.errorCancelacion.set('El servidor rechazó la cancelación. Actualice la agenda.');
            return;
          }
          this.cerrarCancelacion();
          this.toast.success('Sesión cancelada correctamente.');
          this.recargarTrasEscritura(fecha);
        },
        error: error => {
          this.escritura.set(null);
          this.errorCancelacion.set(this.mensajeEscritura(error, 'No se pudo cancelar la sesión.'));
        }
      });
  }

  idDestinoDrop(idSesion: number): string { return `tour-sesion-${idSesion}`; }

  datosArrastre(item: ActividadAgendaHospedajeDto): ActividadHospedajeDragData {
    return { tipo: 'HOSPEDAJE', codReserva: item.codReserva, idDesglose: item.idDesglose };
  }

  puedeArrastrar(item: ActividadAgendaHospedajeDto): boolean {
    return !!this.agenda() && !this.cargandoAgenda() && !this.errorAgenda() && !this.agendaDesactualizada() &&
      !this.navegacionBloqueada() && this.hospedajeElegible(item) &&
      this.agenda()!.hospedajes.some(actual => actual.codReserva === item.codReserva && actual.idDesglose === item.idDesglose);
  }

  hospedajeElegible(item: ActividadAgendaHospedajeDto): boolean {
    return !!item.codReserva && !!item.idDesglose && item.totalHuespedes > 0;
  }

  puedeRecibirDrop(item: ActividadAgendaSesionDto): boolean {
    return !!this.agenda() && !this.cargandoAgenda() && !this.errorAgenda() && !this.agendaDesactualizada() &&
      !this.navegacionBloqueada() && item.permiteReservas &&
      item.fechaActividad === this.fechaSeleccionada() &&
      this.agenda()!.sesiones.some(actual => actual.idSesion === item.idSesion && actual.permiteReservas);
  }

  readonly predicadoEntrada = (drag: CdkDrag<ActividadAgendaDragData>, drop: CdkDropList<number>): boolean => {
    const data: unknown = drag.data;
    if (this.esDatoReserva(data)) {
      const reserva = this.agenda()?.reservas.find(item => item.idReserva === data.idReserva && item.idSesion === data.idSesionOrigen);
      const destino = this.agenda()?.sesiones.find(item => item.idSesion === drop.data);
      return !!reserva && !!destino && this.puedeArrastrarReserva(reserva) && this.puedeReprogramarHacia(reserva, destino);
    }
    if (!this.esDatoHospedaje(data)) return false;
    const item = this.agenda()?.hospedajes.find(hospedaje =>
      hospedaje.codReserva === data.codReserva && hospedaje.idDesglose === data.idDesglose);
    const sesion = this.agenda()?.sesiones.find(actual => actual.idSesion === drop.data);
    return !!item && this.puedeArrastrar(item) && !!sesion && this.puedeRecibirDrop(sesion);
  };

  iniciarArrastre(item: ActividadAgendaHospedajeDto): void {
    if (this.puedeArrastrar(item)) this.hospedajeArrastrado.set(this.datosArrastre(item));
  }

  terminarArrastre(): void {
    this.hospedajeArrastrado.set(null);
    this.destinoArrastre.set(null);
  }

  recibirDrop(event: CdkDragDrop<number, unknown, ActividadAgendaDragData>): void {
    this.destinoArrastre.set(null);
    const data: unknown = event.item.data;
    if (this.esDatoReserva(data)) {
      const reserva = this.agenda()?.reservas.find(item => item.idReserva === data.idReserva && item.idSesion === data.idSesionOrigen);
      const destino = this.agenda()?.sesiones.find(item => item.idSesion === event.container.data);
      this.terminarArrastreReserva();
      if (reserva && destino && this.puedeReprogramarHacia(reserva, destino)) this.abrirReprogramacion(reserva, destino);
      return;
    }
    if (!this.esDatoHospedaje(data)) return;
    const hospedaje = this.agenda()?.hospedajes.find(item =>
      item.codReserva === data.codReserva && item.idDesglose === data.idDesglose);
    const sesion = this.agenda()?.sesiones.find(item => item.idSesion === event.container.data);
    if (!hospedaje || !sesion || !this.puedeArrastrar(hospedaje) || !this.puedeRecibirDrop(sesion)) return;
    this.abrirReserva(hospedaje, sesion);
  }

  abrirSelectorHospedaje(item: ActividadAgendaSesionDto): void {
    if (!this.puedeRecibirDrop(item)) return;
    this.sesionSelector.set(item);
    this.busquedaSelector.set('');
    this.selectorHospedajeAbierto.set(true);
  }

  cerrarSelectorHospedaje(): void {
    if (this.escritura()) return;
    this.selectorHospedajeAbierto.set(false);
    this.sesionSelector.set(null);
  }

  elegirHospedaje(item: ActividadAgendaHospedajeDto): void {
    const sesion = this.sesionSelector();
    if (!sesion || !this.selectorHospedajeAbierto() || !this.hospedajeElegible(item)) return;
    this.cerrarSelectorHospedaje();
    this.abrirReserva(item, sesion);
  }

  abrirReserva(hospedaje: ActividadAgendaHospedajeDto, sesion: ActividadAgendaSesionDto): void {
    if (!this.puedeArrastrar(hospedaje) || !this.puedeRecibirDrop(sesion)) return;
    if (this.existeReservaConfirmada(sesion.idSesion, hospedaje.codReserva, hospedaje.idDesglose)) {
      this.toast.error('Este hospedaje ya tiene una reserva confirmada para la sesión seleccionada.');
      return;
    }
    this.idSesionSeleccionada.set(sesion.idSesion);
    this.reservaHospedaje.set(hospedaje);
    this.reservaSesion.set(sesion);
    this.errorReserva.set('');
    this.reservaRequiereActualizacion.set(false);
    this.reservaAbierta.set(true);
  }

  cerrarReserva(): void {
    if (this.escritura() === 'registrando') return;
    this.reservaAbierta.set(false);
    this.reservaHospedaje.set(null);
    this.reservaSesion.set(null);
    this.errorReserva.set('');
    this.reservaRequiereActualizacion.set(false);
  }

  registrarReserva(datos: DatosNuevaReserva): void {
    const hospedaje = this.reservaHospedaje();
    const sesion = this.reservaSesion();
    const agenda = this.agenda();
    if (!this.reservaAbierta() || !hospedaje || !sesion || !agenda || this.escritura() ||
        this.reservaRequiereActualizacion() || this.agendaDesactualizada() || this.cargandoContextoReserva()) return;
    const actualHospedaje = agenda.hospedajes.find(item =>
      item.codReserva === hospedaje.codReserva && item.idDesglose === hospedaje.idDesglose);
    const actualSesion = agenda.sesiones.find(item => item.idSesion === sesion.idSesion);
    const maximo = Math.min(actualHospedaje?.totalHuespedes ?? 0, actualSesion?.cuposDisponibles ?? 0, 32767);
    if (!actualHospedaje || !actualSesion || !actualSesion.permiteReservas ||
        !Number.isInteger(datos.participantes) || datos.participantes < 1 || datos.participantes > maximo ||
        (datos.observaciones?.length ?? 0) > 500 ||
        this.existeReservaConfirmada(sesion.idSesion, hospedaje.codReserva, hospedaje.idDesglose)) {
      this.errorReserva.set('La disponibilidad o elegibilidad cambió. Actualice la agenda antes de registrar.');
      this.reservaRequiereActualizacion.set(true);
      return;
    }
    const idSesion = sesion.idSesion;
    const codReserva = hospedaje.codReserva;
    const idDesglose = hospedaje.idDesglose;
    const fecha = this.fechaSeleccionada();
    this.escritura.set('registrando');
    this.errorReserva.set('');
    this.reservaService.crear({ idSesion, codReserva, idDesglose,
      participantes: datos.participantes, observaciones: datos.observaciones }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: respuesta => {
          this.escritura.set(null);
          if (this.rechazado(respuesta)) {
            this.errorReserva.set('El servidor rechazó la reserva. Actualice la disponibilidad antes de intentar nuevamente.');
            this.reservaRequiereActualizacion.set(true);
            return;
          }
          this.cerrarReserva();
          this.idSesionSeleccionada.set(idSesion);
          this.toast.success('Reserva de actividad registrada correctamente.');
          this.recargarTrasEscritura(fecha);
        },
        error: error => {
          this.escritura.set(null);
          this.reservaRequiereActualizacion.set(true);
          this.agendaDesactualizada.set(true);
          this.errorReserva.set(!(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500
            ? 'No se pudo confirmar el resultado del registro. Actualice la agenda antes de intentar nuevamente.'
            : this.mensajeEscritura(error, 'No se pudo registrar la reserva. Actualice la disponibilidad antes de intentar nuevamente.'));
          this.toast.error(this.errorReserva());
        }
      });
  }

  actualizarContextoReserva(): void {
    const hospedaje = this.reservaHospedaje();
    const sesion = this.reservaSesion();
    if (!this.reservaAbierta() || !hospedaje || !sesion || this.escritura() || this.cargandoContextoReserva()) return;
    const fecha = this.fechaSeleccionada();
    this.cargandoContextoReserva.set(true);
    this.reservaRequiereActualizacion.set(true);
    this.agendaService.consultar({ fecha, incluirCanceladas: this.incluirCanceladas() })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: data => {
          this.cargandoContextoReserva.set(false);
          if (!data?.indicadores || data.indicadores.fechaAgenda?.slice(0, 10) !== fecha ||
              !Array.isArray(data.sesiones) || !Array.isArray(data.hospedajes) || !Array.isArray(data.reservas)) {
            this.errorReserva.set('No se pudo reconocer la agenda actualizada. Intente nuevamente.');
            return;
          }
          this.agenda.set(data);
          this.agendaDesactualizada.set(false);
          const actualHospedaje = data.hospedajes.find(item =>
            item.codReserva === hospedaje.codReserva && item.idDesglose === hospedaje.idDesglose);
          const actualSesion = data.sesiones.find(item => item.idSesion === sesion.idSesion);
          if (actualHospedaje) this.reservaHospedaje.set(actualHospedaje);
          if (actualSesion) this.reservaSesion.set(actualSesion);
          if (!actualHospedaje || !actualSesion || !actualSesion.permiteReservas) {
            this.errorReserva.set('El hospedaje o la sesión ya no está disponible para registrar reservas.');
            return;
          }
          if (this.existeReservaConfirmada(sesion.idSesion, hospedaje.codReserva, hospedaje.idDesglose)) {
            this.errorReserva.set('Este hospedaje ya tiene una reserva confirmada para la sesión seleccionada.');
            return;
          }
          this.errorReserva.set('');
          this.reservaRequiereActualizacion.set(false);
        },
        error: () => {
          this.cargandoContextoReserva.set(false);
          this.agendaDesactualizada.set(true);
          this.errorReserva.set('No se pudo actualizar la disponibilidad. Intente nuevamente.');
        }
      });
  }

  sesionDeReserva(reserva: ActividadAgendaReservaDto): ActividadAgendaSesionDto | null {
    return this.agenda()?.sesiones.find(item => item.idSesion === reserva.idSesion) ?? null;
  }

  abrirHistorialReserva(idReserva: number): void {
    if (!this.navegacionBloqueada() && Number.isSafeInteger(idReserva) && idReserva > 0) {
      this.motivoHistorialReserva.set(this.agenda()?.reservas.find(item => item.idReserva === idReserva)?.motivoCancelacion ?? null);
      this.historialReservaId.set(idReserva);
    }
  }

  puedeEditarReserva(reserva: ActividadAgendaReservaDto): boolean {
    const sesion = this.sesionDeReserva(reserva);
    return reserva.estadoReserva === 'CON' && !!sesion && !sesion.haIniciado &&
      (sesion.estadoSesion === 'ACT' || sesion.estadoSesion === 'CER');
  }

  puedeCancelarReserva(reserva: ActividadAgendaReservaDto): boolean {
    const sesion = this.sesionDeReserva(reserva);
    return reserva.estadoReserva === 'CON' && !!sesion && !sesion.haIniciado;
  }

  puedeArrastrarReserva(reserva: ActividadAgendaReservaDto): boolean {
    return !!this.agenda() && !this.cargandoAgenda() && !this.errorAgenda() && !this.agendaDesactualizada() &&
      !this.navegacionBloqueada() && this.puedeCancelarReserva(reserva) &&
      this.agenda()!.reservas.some(item => item.idReserva === reserva.idReserva && item.idSesion === reserva.idSesion);
  }

  datosArrastreReserva(reserva: ActividadAgendaReservaDto): ActividadReservaDragData {
    return { tipo: 'RESERVA', idReserva: reserva.idReserva, idSesionOrigen: reserva.idSesion };
  }

  puedeReprogramarHacia(reserva: ActividadAgendaReservaDto, destino: ActividadAgendaSesionDto): boolean {
    const origen = this.sesionDeReserva(reserva);
    if (!origen || !this.puedeCancelarReserva(reserva) || !this.agenda() || this.agendaDesactualizada()) return false;
    return destino.idSesion !== origen.idSesion && destino.idServicio === origen.idServicio &&
      destino.fechaActividad === this.fechaSeleccionada() && destino.permiteReservas &&
      destino.cuposDisponibles >= reserva.participantes &&
      this.agenda()!.sesiones.some(item => item.idSesion === destino.idSesion) &&
      !this.existeReservaConfirmada(destino.idSesion, reserva.codReserva, reserva.idDesglose);
  }

  puedeRecibirReservaEn(destino: ActividadAgendaSesionDto): boolean {
    const data = this.reservaArrastrada();
    const reserva = data ? this.agenda()?.reservas.find(item => item.idReserva === data.idReserva && item.idSesion === data.idSesionOrigen) : null;
    return !!reserva && this.puedeArrastrarReserva(reserva) && this.puedeReprogramarHacia(reserva, destino);
  }

  iniciarArrastreReserva(reserva: ActividadAgendaReservaDto): void {
    if (this.puedeArrastrarReserva(reserva)) this.reservaArrastrada.set(this.datosArrastreReserva(reserva));
  }

  terminarArrastreReserva(): void {
    this.reservaArrastrada.set(null);
    this.destinoArrastre.set(null);
  }

  abrirEditarReserva(reserva: ActividadAgendaReservaDto): void {
    if (this.navegacionBloqueada() || this.agendaDesactualizada() || !this.puedeEditarReserva(reserva)) return;
    const origen = this.sesionDeReserva(reserva)!;
    const id = reserva.idReserva;
    const requestId = ++this.detalleRequestId;
    this.reservaEditar.set(reserva);
    this.sesionEditar.set(origen);
    this.detalleReservaEditar.set(null);
    this.errorEditarReserva.set('');
    this.editarReservaBloqueada.set(false);
    this.cargandoEditarReserva.set(true);
    this.editarReservaAbierta.set(true);
    this.reservaService.consultar(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: detalle => {
        if (requestId !== this.detalleRequestId) return;
        this.cargandoEditarReserva.set(false);
        if (!this.detalleCoincide(detalle, reserva)) {
          this.editarReservaBloqueada.set(true);
          this.errorEditarReserva.set('La reserva cambió de estado o sesión. Actualice la agenda antes de continuar.');
          return;
        }
        this.detalleReservaEditar.set(detalle);
      },
      error: error => {
        if (requestId !== this.detalleRequestId) return;
        this.cargandoEditarReserva.set(false);
        this.editarReservaBloqueada.set(true);
        this.errorEditarReserva.set(this.mensajeEscritura(error, 'No se pudo consultar la reserva.'));
      }
    });
  }

  cerrarEditarReserva(): void {
    if (this.escritura()) return;
    ++this.detalleRequestId;
    this.editarReservaAbierta.set(false);
    this.reservaEditar.set(null);
    this.detalleReservaEditar.set(null);
    this.sesionEditar.set(null);
  }

  guardarEdicionReserva(payload: ActividadReservaModificar): void {
    const reserva = this.reservaEditar();
    const detalle = this.detalleReservaEditar();
    const sesion = this.sesionEditar();
    if (!this.editarReservaAbierta() || !reserva || !detalle || !sesion || this.escritura() ||
        this.editarReservaBloqueada() || this.agendaDesactualizada() || !this.detalleCoincide(detalle, reserva) ||
        !this.puedeEditarReserva(reserva)) return;
    const total = detalle.totalHuespedes;
    const capacidadParaReserva = sesion.capacidad - sesion.participantesReservados + detalle.participantes;
    const maximo = total !== null && Number.isInteger(total) && total >= detalle.participantes && detalle.participantes >= 1
      ? Math.max(0, Math.min(total, capacidadParaReserva, 32767, sesion.estadoSesion === 'CER' ? detalle.participantes : 32767)) : 0;
    if (!Number.isInteger(payload.participantes) || payload.participantes < 1 || payload.participantes > maximo ||
        (payload.observaciones?.length ?? 0) > 500) return;
    const idReserva = reserva.idReserva;
    const fecha = this.fechaSeleccionada();
    this.escritura.set('editandoReserva');
    this.errorEditarReserva.set('');
    this.reservaService.modificar(idReserva, payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: respuesta => {
        this.escritura.set(null);
        if (this.rechazado(respuesta)) { this.bloquearAdministracion('editar', 'El servidor rechazó la modificación. Actualice la información.'); return; }
        this.cerrarEditarReserva();
        this.toast.success('Reserva actualizada correctamente.');
        this.recargarTrasEscritura(fecha);
      },
      error: error => { this.escritura.set(null); this.errorAdministrativo('editar', error); }
    });
  }

  abrirSelectorDestino(reserva: ActividadAgendaReservaDto): void {
    if (!this.puedeArrastrarReserva(reserva)) return;
    this.reservaDestinoSeleccion.set(reserva);
    this.selectorDestinoAbierto.set(true);
  }

  cerrarSelectorDestino(): void {
    if (this.escritura()) return;
    this.selectorDestinoAbierto.set(false);
    this.reservaDestinoSeleccion.set(null);
  }

  elegirDestino(destino: ActividadAgendaSesionDto): void {
    const reserva = this.reservaDestinoSeleccion();
    if (!reserva || !this.selectorDestinoAbierto() || !this.puedeReprogramarHacia(reserva, destino)) return;
    this.cerrarSelectorDestino();
    this.abrirReprogramacion(reserva, destino);
  }

  abrirReprogramacion(reserva: ActividadAgendaReservaDto, destino: ActividadAgendaSesionDto): void {
    if (this.navegacionBloqueada() || !this.puedeReprogramarHacia(reserva, destino)) return;
    const origen = this.sesionDeReserva(reserva);
    if (!origen) return;
    this.reservaReprogramar.set(reserva);
    this.origenReprogramar.set(origen);
    this.destinoReprogramar.set(destino);
    this.reprogramacionBloqueada.set(false);
    this.errorReprogramacion.set('');
    this.reprogramacionAbierta.set(true);
  }

  cerrarReprogramacion(): void {
    if (this.escritura()) return;
    this.reprogramacionAbierta.set(false);
    this.reservaReprogramar.set(null);
    this.origenReprogramar.set(null);
    this.destinoReprogramar.set(null);
  }

  confirmarReprogramacion(): void {
    const reserva = this.reservaReprogramar();
    const destino = this.destinoReprogramar();
    if (!this.reprogramacionAbierta() || !reserva || !destino || this.escritura() || this.reprogramacionBloqueada() ||
        !this.puedeReprogramarHacia(reserva, destino)) return;
    const idReserva = reserva.idReserva;
    const idSesionDestino = destino.idSesion;
    const fecha = this.fechaSeleccionada();
    this.escritura.set('reprogramandoReserva');
    this.errorReprogramacion.set('');
    this.reservaService.reprogramar(idReserva, { idSesionDestino }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: respuesta => {
        this.escritura.set(null);
        if (this.rechazado(respuesta)) { this.bloquearAdministracion('reprogramar', 'El servidor rechazó la reprogramación. Actualice la agenda.'); return; }
        this.cerrarReprogramacion();
        this.idSesionSeleccionada.set(idSesionDestino);
        this.toast.success('Reserva reprogramada correctamente.');
        this.recargarTrasEscritura(fecha);
      },
      error: error => { this.escritura.set(null); this.errorAdministrativo('reprogramar', error); }
    });
  }

  abrirCancelarReserva(reserva: ActividadAgendaReservaDto): void {
    if (this.navegacionBloqueada() || this.agendaDesactualizada() || !this.puedeCancelarReserva(reserva)) return;
    const sesion = this.sesionDeReserva(reserva);
    if (!sesion) return;
    this.reservaCancelarActual.set(reserva);
    this.sesionCancelarReserva.set(sesion);
    this.cancelacionReservaBloqueada.set(false);
    this.errorCancelacionReserva.set('');
    this.cancelacionReservaAbierta.set(true);
  }

  cerrarCancelarReserva(): void {
    if (this.escritura()) return;
    this.cancelacionReservaAbierta.set(false);
    this.reservaCancelarActual.set(null);
    this.sesionCancelarReserva.set(null);
  }

  confirmarCancelarReserva(motivo: string): void {
    const reserva = this.reservaCancelarActual();
    const razon = motivo.trim();
    if (!this.cancelacionReservaAbierta() || !reserva || this.escritura() || this.cancelacionReservaBloqueada() ||
        !this.puedeCancelarReserva(reserva) || !razon || razon.length > 500) return;
    const idReserva = reserva.idReserva;
    const fecha = this.fechaSeleccionada();
    this.escritura.set('cancelandoReserva');
    this.errorCancelacionReserva.set('');
    this.reservaService.cancelar(idReserva, { motivoCancelacion: razon }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: respuesta => {
        this.escritura.set(null);
        if (this.rechazado(respuesta)) { this.bloquearAdministracion('cancelar', 'El servidor rechazó la cancelación. Actualice la agenda.'); return; }
        this.cerrarCancelarReserva();
        this.toast.success('Reserva cancelada correctamente.');
        this.recargarTrasEscritura(fecha);
      },
      error: error => { this.escritura.set(null); this.errorAdministrativo('cancelar', error); }
    });
  }

  private existeReservaConfirmada(idSesion: number, codReserva: string, idDesglose: string): boolean {
    return this.agenda()?.reservas.some(item => item.idSesion === idSesion &&
      item.codReserva === codReserva && item.idDesglose === idDesglose && item.estadoReserva === 'CON') ?? false;
  }

  actualizarContextoAdministracion(): void {
    if (this.escritura() || this.cargandoAgenda() || this.actualizandoAdministracionReserva()) return;
    this.actualizandoAdministracionReserva.set(true);
    this.cargarAgenda(true);
  }

  private revalidarAdministracion(): void {
    this.actualizandoAdministracionReserva.set(false);
    const agenda = this.agenda();
    const editando = this.reservaEditar();
    if (this.editarReservaAbierta() && editando) {
      const actual = agenda?.reservas.find(item => item.idReserva === editando.idReserva && item.idSesion === editando.idSesion);
      const sesion = actual ? this.sesionDeReserva(actual) : null;
      if (!actual || !sesion || !this.puedeEditarReserva(actual)) {
        this.bloquearAdministracion('editar', 'La reserva cambió y ya no puede modificarse.');
      } else {
        this.reservaEditar.set(actual);
        this.sesionEditar.set(sesion);
        const requestId = ++this.detalleRequestId;
        this.cargandoEditarReserva.set(true);
        this.reservaService.consultar(actual.idReserva).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: detalle => {
            if (requestId !== this.detalleRequestId) return;
            this.cargandoEditarReserva.set(false);
            if (!this.detalleCoincide(detalle, actual)) {
              this.bloquearAdministracion('editar', 'La reserva cambió y ya no puede modificarse.');
              return;
            }
            this.detalleReservaEditar.set(detalle);
            this.editarReservaBloqueada.set(false);
            this.errorEditarReserva.set('');
          },
          error: error => {
            this.cargandoEditarReserva.set(false);
            this.bloquearAdministracion('editar', this.mensajeEscritura(error, 'No se pudo consultar la reserva.'));
          }
        });
      }
    }
    const reprogramando = this.reservaReprogramar();
    const destino = this.destinoReprogramar();
    if (this.reprogramacionAbierta() && reprogramando && destino) {
      const actual = agenda?.reservas.find(item => item.idReserva === reprogramando.idReserva);
      const nuevoDestino = agenda?.sesiones.find(item => item.idSesion === destino.idSesion);
      if (!actual || actual.idSesion !== reprogramando.idSesion || !nuevoDestino || !this.puedeReprogramarHacia(actual, nuevoDestino)) {
        this.bloquearAdministracion('reprogramar', 'La reserva o disponibilidad cambió. Seleccione otra sesión.');
      } else {
        this.reservaReprogramar.set(actual);
        this.destinoReprogramar.set(nuevoDestino);
        this.origenReprogramar.set(this.sesionDeReserva(actual));
        this.reprogramacionBloqueada.set(false);
        this.errorReprogramacion.set('');
      }
    }
    const cancelando = this.reservaCancelarActual();
    if (this.cancelacionReservaAbierta() && cancelando) {
      const actual = agenda?.reservas.find(item => item.idReserva === cancelando.idReserva);
      if (!actual || actual.idSesion !== cancelando.idSesion || !this.puedeCancelarReserva(actual)) {
        this.bloquearAdministracion('cancelar', 'La reserva cambió y ya no puede cancelarse.');
      } else {
        this.reservaCancelarActual.set(actual);
        this.sesionCancelarReserva.set(this.sesionDeReserva(actual));
        this.cancelacionReservaBloqueada.set(false);
        this.errorCancelacionReserva.set('');
      }
    }
  }

  private detalleCoincide(detalle: ActividadReservaDto, reserva: ActividadAgendaReservaDto): boolean {
    return detalle.idReserva === reserva.idReserva && detalle.idSesion === reserva.idSesion && detalle.estado === 'CON' &&
      detalle.codReserva === reserva.codReserva && detalle.idDesglose === reserva.idDesglose;
  }

  private bloquearAdministracion(tipo: 'editar' | 'reprogramar' | 'cancelar', mensaje: string): void {
    if (tipo === 'editar') { this.editarReservaBloqueada.set(true); this.errorEditarReserva.set(mensaje); }
    if (tipo === 'reprogramar') { this.reprogramacionBloqueada.set(true); this.errorReprogramacion.set(mensaje); }
    if (tipo === 'cancelar') { this.cancelacionReservaBloqueada.set(true); this.errorCancelacionReserva.set(mensaje); }
  }

  private errorAdministrativo(tipo: 'editar' | 'reprogramar' | 'cancelar', error: unknown): void {
    const incierto = !(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500;
    const mensaje = incierto
      ? 'No se pudo confirmar el resultado de la operación. Actualice la agenda antes de intentar de nuevo.'
      : this.mensajeEscritura(error, 'No se pudo completar la operación. Actualice la agenda antes de intentar de nuevo.');
    this.bloquearAdministracion(tipo, mensaje);
  }

  private esDatoReserva(value: unknown): value is ActividadReservaDragData {
    return typeof value === 'object' && value !== null && 'tipo' in value && value.tipo === 'RESERVA' &&
      'idReserva' in value && typeof value.idReserva === 'number' && Number.isSafeInteger(value.idReserva) &&
      'idSesionOrigen' in value && typeof value.idSesionOrigen === 'number' && Number.isSafeInteger(value.idSesionOrigen);
  }

  private esDatoHospedaje(value: unknown): value is ActividadHospedajeDragData {
    return typeof value === 'object' && value !== null && 'tipo' in value && value.tipo === 'HOSPEDAJE' &&
      'codReserva' in value && typeof value.codReserva === 'string' &&
      'idDesglose' in value && typeof value.idDesglose === 'string';
  }

  seleccionarSesion(item: ActividadAgendaSesionDto): void { this.idSesionSeleccionada.set(item.idSesion); }
  etiquetaEstado(value: string): string { return ESTADOS[value as ActividadDisponibilidadEstado] ?? value; }
  etiquetaHospedaje(value: ActividadHospedajeEstado): string { return HOSPEDAJES[value] ?? value; }
  iconoClase(value: string | null): string { return actividadIconoClase(value); }
  ocupacionVisual(value: number): number { return Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0)); }
  trackHospedaje(_: number, item: ActividadAgendaHospedajeDto): string { return `${item.codReserva}\u0000${item.idDesglose}`; }
  trackGrupo(_: number, item: GrupoServicio): number { return item.idServicio; }
  trackSesion(_: number, item: ActividadAgendaSesionDto): number { return item.idSesion; }
  trackReserva(_: number, item: ActividadAgendaReservaDto): number { return item.idReserva; }

  private shiftDate(days: number): void {
    if (this.navegacionBloqueada()) return;
    const fecha = this.fechaSeleccionada();
    if (!this.fechaValida(fecha)) return;
    const [year, month, day] = fecha.split('-').map(Number);
    const siguiente = new Date(year, month - 1, day + days);
    this.onDateChange(`${siguiente.getFullYear()}-${String(siguiente.getMonth() + 1).padStart(2, '0')}-${String(siguiente.getDate()).padStart(2, '0')}`);
  }

  private fechaOperativa(): string { return this.fechaPmsAInput(this.operationalDateService.operationalDate()); }

  private fechaPmsAInput(value: string): string {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    return match && this.fechaValida(`${match[3]}-${match[2]}-${match[1]}`) ? `${match[3]}-${match[2]}-${match[1]}` : '';
  }

  private fechaValida(value: string): boolean {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return false;
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const parsed = new Date(year, month - 1, day);
    return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day;
  }

  private mensajeError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) return 'No fue posible conectar con el servidor.';
      if (error.status === 401 || error.status === 403) return 'No tiene autorización para consultar la agenda.';
    }
    return 'No se pudo consultar la agenda de actividades.';
  }

  private recargarTrasEscritura(fecha: string): void {
    if (this.fechaSeleccionada() !== fecha) return;
    this.recargaTrasEscritura.set(true);
    this.agendaDesactualizada.set(true);
    this.cargarAgenda();
  }

  private rechazado(respuesta: unknown): boolean {
    return typeof respuesta === 'object' && respuesta !== null && 'exito' in respuesta && respuesta.exito === false;
  }

  private mensajeEscritura(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) return 'No fue posible conectar con el servidor.';
      if (error.status === 401 || error.status === 403) return 'No tiene autorización para administrar sesiones.';
      if (error.status === 400) return 'Revise los datos de la sesión e intente nuevamente.';
      if (error.status === 404) return 'La sesión solicitada ya no existe.';
      if (error.status === 409) return 'La sesión cambió o la operación entra en conflicto con reservas existentes.';
    }
    return fallback;
  }
}
