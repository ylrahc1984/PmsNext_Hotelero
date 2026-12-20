export type ActividadReservaEstado = 'CON' | 'CAN';

export interface ActividadReservaDto {
  idReserva: number; // SQL BIGINT: el contrato JSON puede superar Number.MAX_SAFE_INTEGER.
  idSesion: number;
  idServicio: number;
  codigoServicio: string;
  nombreServicio: string;
  fechaActividad: string;
  horaInicio: string;
  horaFin: string;
  codReserva: string;
  idDesglose: string; // Conservar ceros iniciales.
  numHabitacionRegistrada: string | null;
  numHabitacionActual: string | null;
  nombreReserva: string | null;
  estadoReservaHotelera: string | null;
  fechaIngreso: string | null;
  fechaSalida: string | null;
  adultos: number | null;
  ninos: number | null;
  totalHuespedes: number | null;
  participantes: number;
  observaciones: string | null;
  estado: ActividadReservaEstado;
  estadoDescripcion: string;
  operador: string;
  fechaRegistro: string;
  operadorModifica: string | null;
  fechaModificacion: string | null;
  operadorCancela: string | null;
  fechaCancelacion: string | null;
  motivoCancelacion: string | null;
}

export interface ActividadReservaCrear {
  idSesion: number;
  codReserva: string;
  idDesglose: string;
  participantes: number;
  observaciones: string | null;
}

export interface ActividadReservaModificar {
  participantes: number;
  observaciones: string | null;
}

export interface ActividadReservaReprogramar {
  idSesionDestino: number;
}

export interface ActividadReservaCancelar {
  motivoCancelacion: string;
}
