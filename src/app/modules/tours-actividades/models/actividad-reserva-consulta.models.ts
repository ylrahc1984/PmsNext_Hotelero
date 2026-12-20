import { ActividadReservaEstado } from './actividad-reserva.models';

export type ActividadReservaEvento = 'CREACION' | 'MODIFICACION' | 'REPROGRAMACION' | 'CANCELACION';

export interface ActividadReservaConsultaFiltro {
  fechaInicio: string;
  fechaFin: string;
  idServicio?: number;
  idHorario?: number;
  idSesion?: number;
  idReserva?: number;
  codReserva?: string;
  idDesglose?: string;
  numHabitacion?: string;
  estado?: ActividadReservaEstado;
  busqueda?: string;
}

export interface ActividadReservaHospedajeFiltro {
  idDesglose?: string;
  estado?: ActividadReservaEstado;
  fechaInicio?: string;
  fechaFin?: string;
}

export interface ActividadReservaConsultaDto {
  idReserva: number;
  idSesion: number;
  idHorario: number;
  idServicio: number;
  codigoServicio: string;
  nombreServicio: string;
  iconoServicio: string | null;
  servicioActivo: boolean;
  fechaActividad: string;
  horaInicio: string;
  horaFin: string;
  duracionMinutos: number;
  capacidadSesion: number;
  estadoSesion: string;
  estadoSesionDescripcion: string;
  codReserva: string;
  idDesglose: string;
  numHabitacionRegistrada: string | null;
  numHabitacionActual: string | null;
  numHabitacion: string | null;
  nombreReserva: string;
  estadoReservaHotelera: string | null;
  fechaIngreso: string | null;
  fechaSalida: string | null;
  adultos: number | null;
  ninos: number | null;
  totalHuespedes: number | null;
  participantes: number;
  observaciones: string;
  estadoReserva: ActividadReservaEstado;
  estadoReservaDescripcion: string;
  reservaHoteleraExiste: boolean;
  desgloseValido: boolean;
  habitacionModificada: boolean;
  requiereRevision: boolean;
  operadorRegistro: string;
  fechaRegistro: string;
  operadorModifica: string | null;
  fechaModificacion: string | null;
  operadorCancela: string | null;
  fechaCancelacion: string | null;
  motivoCancelacion: string | null;
}

export interface ActividadReservaHistorialEventoDto {
  idEvento: number;
  idReserva: number;
  tipoEvento: ActividadReservaEvento | string;
  eventoDescripcion: string;
  idSesionAnterior: number | null;
  servicioAnterior: string | null;
  fechaActividadAnterior: string | null;
  horaInicioAnterior: string | null;
  horaFinAnterior: string | null;
  idSesionNuevo: number | null;
  servicioNuevo: string | null;
  fechaActividadNueva: string | null;
  horaInicioNuevo: string | null;
  horaFinNuevo: string | null;
  participantesAnterior: number | null;
  participantesNuevo: number | null;
  estadoAnterior: string | null;
  estadoNuevo: string | null;
  estadoAnteriorDescripcion: string | null;
  estadoNuevoDescripcion: string | null;
  descripcion: string | null;
  operador: string;
  fechaEvento: string;
}
