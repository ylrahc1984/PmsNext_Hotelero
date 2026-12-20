export interface ActividadHorarioCrear {
  idServicio: number;
  horaInicio: string; // HH:mm:ss
  horaFin: string; // HH:mm:ss
  capacidad: number;
  lunes: boolean;
  martes: boolean;
  miercoles: boolean;
  jueves: boolean;
  viernes: boolean;
  sabado: boolean;
  domingo: boolean;
  activo: boolean;
}

export type ActividadHorarioModificar = Omit<ActividadHorarioCrear, 'idServicio' | 'activo'>;

export interface ActividadHorarioDto extends ActividadHorarioCrear {
  idHorario: number;
  codigoServicio: string;
  nombreServicio: string;
  servicioActivo: boolean;
  duracionMinutos: number;
  disponibleParaGenerarSesiones: boolean;
}

export interface ActividadHorarioFiltro {
  idServicio?: number;
  activo?: boolean;
}

export interface ActividadHorarioEstado {
  activo: boolean;
}
