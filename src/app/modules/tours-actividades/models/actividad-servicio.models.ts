export interface ActividadServicioDto {
  idServicio: number;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  duracionMinutos: number;
  capacidadDefault: number;
  icono: string | null;
  orden: number;
  activo: boolean;
}

export interface ActividadServicioCrear {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  duracionMinutos: number;
  capacidadDefault: number;
  icono: string | null;
  orden: number;
  activo: boolean;
}

export type ActividadServicioModificar = Omit<ActividadServicioCrear, 'activo'>;

export interface ActividadServicioEstado {
  activo: boolean;
}

export interface ActividadServicioFiltro {
  activo?: boolean;
  busqueda?: string;
}
