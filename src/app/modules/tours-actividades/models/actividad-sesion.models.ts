export type ActividadSesionEstado = 'ACT' | 'CER' | 'CAN';

export interface ActividadSesionDto {
  idSesion: number;
  idHorario: number;
  idServicio: number;
  codigoServicio: string;
  nombreServicio: string;
  iconoServicio: string | null;
  servicioActivo: boolean;
  horarioActivo: boolean;
  fecha: string; // yyyy-MM-dd
  horaInicio: string; // HH:mm:ss
  horaFin: string; // HH:mm:ss
  duracionMinutos: number;
  capacidad: number;
  participantesReservados: number;
  cuposDisponibles: number;
  totalReservas: number;
  porcentajeOcupacion: number;
  estado: ActividadSesionEstado;
  estadoDescripcion: string;
  permiteReservas: boolean;
  observaciones: string | null;
  operador: string;
  fechaRegistro: string;
  operadorModifica: string | null;
  fechaModificacion: string | null;
}

export interface ActividadSesionFiltro {
  fechaInicio?: string;
  fechaFin?: string;
  idServicio?: number;
  idHorario?: number;
  estado?: ActividadSesionEstado;
}

export interface ActividadSesionGenerar {
  fecha: string; // yyyy-MM-dd
  idServicio?: number | null;
  idHorario?: number | null;
}

export interface ActividadSesionGenerarRespuesta {
  exito: boolean;
  mensaje: string;
  generadas: number;
}

export interface ActividadSesionModificar {
  capacidad: number;
  observaciones: string | null;
}

export interface ActividadSesionCambiarEstado {
  estado: Extract<ActividadSesionEstado, 'ACT' | 'CER'>;
  observaciones?: string | null;
}

export interface ActividadSesionCancelar {
  motivoCancelacion: string;
}
