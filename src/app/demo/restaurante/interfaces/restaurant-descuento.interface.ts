export interface NotaDescuentoRestaurante {
  tipNdp: string;
  serieNdp: string;
  numNdp: string;
}

export interface AutorizacionesDescuentoRestaurante {
  operador: string;
  puntoVenta: string;
  estadoNota: string;
  moneda: string;
  permiteDescuentoIndividual: boolean;
  permiteDescuentoGeneral: boolean;
  porcentajeMaximoAutorizado: number;
}

export interface AplicarDescuentoRestauranteRequest extends NotaDescuentoRestaurante {
  proceso: 1 | 2 | 3 | 4;
  idCuenta: number;
  idProducto: number | null;
  porcentaje: number | null;
  mtoDescuento: number | null;
  motivo: string;
}

export interface AplicarDescuentoRestauranteResponse {
  idDescuento: string;
  proceso: number;
  tipoNota: string;
  serieNota: string;
  numeroNota: string;
  idCuenta: number;
  puntoVenta: string;
  moneda: string;
  operador: string;
  porcentajeMaximoAutorizado: number;
  porcentajeSolicitado: number;
  lineasAfectadas: number;
  descuentoSinImpuestos: number;
  reduccionTotal: number;
  totalLineasAnterior: number;
  totalLineasNuevo: number;
  subTotalNota: number;
  impuestoNota: number;
  totalNota: number;
}

export interface DescuentoAcumuladoRestaurante {
  totalDescuento: number;
  lineasConDescuento: number;
}

export interface HistorialDescuentoRestaurante {
  idDescuento: string | null;
  tipoDocumento: string | null;
  serieDocumento: string | null;
  numeroDocumento: string | null;
  puntoVenta: string | null;
  idProducto: number | null;
  codProducto: string | null;
  producto: string | null;
  cantidad: number | null;
  precioUnitario: number | null;
  totalRegistrado: number | null;
  porcentaje: number | null;
  montoDescuento: number | null;
  totalFinalRegistrado: number | null;
  idCuenta: number | null;
  estado: string | null;
  motivo: string | null;
  operador: string | null;
}
