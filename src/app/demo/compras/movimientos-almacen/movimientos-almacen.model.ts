export const TIPOS_DOCUMENTO_MOVIMIENTO = [
  { codigo: 'SAL', nombre: 'Salida de Almacén' },
  { codigo: 'TRP', nombre: 'Traslado de Almacén' }
] as const;

export interface MovimientoAlmacenFiltro {
  fechaInicio: string;
  fechaFin: string;
  tipoDocumento?: string;
  numeroDocumento?: string;
  almacenOrigen?: string;
  almacenDestino?: string;
}

export interface MovimientoAlmacen {
  tipoDocumento: string;
  numeroDocumento: string;
  documentoGuia: string | null;
  fecha: string | null;
  personaRecibe: string | null;
  personaRemite: string | null;
  descripcion: string | null;
  total: number | null;
  numeroAsiento: string | null;
  operador: string | null;
}

export interface MovimientoAlmacenConsultaResponse {
  exito: boolean;
  mensaje: string;
  datos: MovimientoAlmacen[] | null;
}

export interface MovimientoAlmacenDetalle {
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  fecha: string | null;
  tipoProducto: string | null;
  codigoProducto: string | null;
  nombreProducto: string | null;
  cantidad: number | null;
  unidadMedida: string | null;
  costoUnitario: number | null;
  importe: number | null;
  almacenOrigen: string | null;
  almacenDestino: string | null;
  orden: number | null;
}

export interface MovimientoAlmacenLineaRequest {
  tipoProducto: string;
  codigoProducto: string;
  nombreProducto: string;
  cantidad: number;
  unidadMedida: string;
  costoUnitario: number;
  importe: number;
  almacenOrigen: string;
  almacenDestino: string | null;
  orden: number;
}

export interface MovimientoAlmacenRequest {
  tipoDocumento: string;
  documentoGuia: string;
  fecha: string;
  personaRecibe: string;
  personaRemite: string;
  descripcion: string;
  detalle: MovimientoAlmacenLineaRequest[];
}

export interface MovimientoAlmacenWriteResponse {
  exito: boolean;
  mensaje: string;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  numeroAsiento: string | null;
  total: number | null;
}

export interface MovimientoAlmacenDetalle {
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  fecha: string | null;
  tipoProducto: string | null;
  codigoProducto: string | null;
  nombreProducto: string | null;
  cantidad: number | null;
  unidadMedida: string | null;
  costoUnitario: number | null;
  importe: number | null;
  almacenOrigen: string | null;
  almacenDestino: string | null;
  orden: number | null;
}

export interface MovimientoAlmacenLineaRequest {
  tipoProducto: string;
  codigoProducto: string;
  nombreProducto: string;
  cantidad: number;
  unidadMedida: string;
  costoUnitario: number;
  importe: number;
  almacenOrigen: string;
  almacenDestino: string | null;
  orden: number;
}

export interface MovimientoAlmacenRequest {
  tipoDocumento: string;
  documentoGuia: string;
  fecha: string;
  personaRecibe: string;
  personaRemite: string;
  descripcion: string;
  detalle: MovimientoAlmacenLineaRequest[];
}

export interface MovimientoAlmacenWriteResponse {
  exito: boolean;
  mensaje: string;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  numeroAsiento: string | null;
  total: number | null;
}
