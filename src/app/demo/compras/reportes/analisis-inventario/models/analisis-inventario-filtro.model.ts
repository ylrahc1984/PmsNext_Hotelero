/** Parámetros opcionales; al omitirse se aplican los valores predeterminados del backend. */
export interface AnalisisInventarioFiltro {
  almacen?: string;
  linea?: string;
  categoria?: string;
  codProducto?: string;
  busqueda?: string;
  estadoStock?: string;
  estadoActividad?: string;
  soloConExistencia?: boolean;
  soloSinCosto?: boolean;
  soloInmovilizado?: boolean;
  soloAlertas?: boolean;
  diasInmovilizado?: number;
  /** dd/MM/yyyy */
  fechaCorte?: string;
  codProveedor?: string;
}
