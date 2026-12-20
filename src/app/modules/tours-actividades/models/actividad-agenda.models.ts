import { ActividadReservaEstado } from './actividad-reserva.models';
import { ActividadSesionEstado } from './actividad-sesion.models';

export type ActividadDisponibilidadEstado =
  | 'CANCELADA'
  | 'SOBRECAPACIDAD'
  | 'CERRADA'
  | 'INACTIVA'
  | 'INICIADA'
  | 'AGOTADA'
  | 'LIMITADA'
  | 'DISPONIBLE';

export type ActividadHospedajeEstado =
  | 'IN_HOUSE'
  | 'LLEGADA'
  | 'SALIDA'
  | 'RESERVADO';

export interface ActividadAgendaFiltro {
  fecha?: string; // yyyy-MM-dd
  incluirCanceladas?: boolean;
}

export interface ActividadAgendaIndicadoresDto {
  fechaAgenda: string;
  fechaHoraConsulta: string;
  totalServicios: number;
  totalSesiones: number;
  sesionesActivas: number;
  sesionesCerradas: number;
  sesionesCanceladas: number;
  capacidadTotal: number;
  participantesReservados: number;
  cuposDisponibles: number;
  sesionesAgotadas: number;
  sesionesDisponibles: number;
  totalReservasConfirmadas: number;
  totalReservasCanceladas: number;
  totalHospedajesElegibles: number;
  totalHabitacionesElegibles: number;
  totalHuespedesElegibles: number;
  totalHospedajesCheckIn: number;
  reservasRequierenRevision: number;
  sesionesSobreCapacidad: number;
  horariosPendientesGeneracion: number;
}

export interface ActividadAgendaSesionDto {
  idSesion: number;
  idHorario: number;
  idServicio: number;
  codigoServicio: string;
  nombreServicio: string;
  descripcionServicio: string | null;
  iconoServicio: string | null;
  ordenServicio: number;
  servicioActivo: boolean;
  horarioActivo: boolean;
  fechaActividad: string; // yyyy-MM-dd
  horaInicio: string; // HH:mm:ss
  horaFin: string; // HH:mm:ss
  duracionMinutos: number;
  capacidad: number;
  participantesReservados: number;
  cuposDisponibles: number;
  totalReservas: number;
  porcentajeOcupacion: number;
  estadoSesion: ActividadSesionEstado;
  estadoSesionDescripcion: string;
  estadoDisponibilidad: ActividadDisponibilidadEstado;
  haIniciado: boolean;
  permiteReservas: boolean;
  sobreCapacidad: boolean;
  observaciones: string | null;
}

export interface ActividadAgendaHospedajeDto {
  codReserva: string;
  idDesglose: string;
  numHabitacion: string | null;
  nombreReserva: string;
  estadoReservaHotelera: string;
  categoriaHabitacion: string | null;
  tipoHabitacion: string | null;
  fechaIngreso: string; // yyyy-MM-dd
  fechaSalida: string; // yyyy-MM-dd
  adultos: number;
  ninos: number;
  totalHuespedes: number;
  tieneCheckIn: boolean;
  estadoHospedaje: ActividadHospedajeEstado;
  totalActividadesReservadas: number;
  totalParticipacionesReservadas: number;
}

export interface ActividadAgendaReservaDto {
  idReserva: number; // SQL BIGINT: el contrato JSON puede superar Number.MAX_SAFE_INTEGER.
  idSesion: number;
  idServicio: number;
  idHorario: number;
  codigoServicio: string;
  nombreServicio: string;
  fechaActividad: string; // yyyy-MM-dd
  horaInicio: string; // HH:mm:ss
  horaFin: string; // HH:mm:ss
  codReserva: string;
  idDesglose: string;
  numHabitacionRegistrada: string | null;
  numHabitacionActual: string | null;
  numHabitacion: string | null;
  nombreReserva: string;
  estadoReservaHotelera: string;
  fechaIngreso: string; // yyyy-MM-dd
  fechaSalida: string; // yyyy-MM-dd
  adultos: number;
  ninos: number;
  totalHuespedes: number;
  participantes: number;
  observaciones: string | null;
  estadoReserva: ActividadReservaEstado;
  estadoReservaDescripcion: string;
  habitacionModificada: boolean;
  requiereRevision: boolean;
  operadorRegistro: string;
  fechaRegistro: string; // DATETIME2
  operadorModifica: string | null;
  fechaModificacion: string | null; // DATETIME2
  operadorCancela: string | null;
  fechaCancelacion: string | null; // DATETIME2
  motivoCancelacion: string | null;
}

export interface ActividadAgendaDto {
  indicadores: ActividadAgendaIndicadoresDto;
  sesiones: ActividadAgendaSesionDto[];
  hospedajes: ActividadAgendaHospedajeDto[];
  reservas: ActividadAgendaReservaDto[];
}
