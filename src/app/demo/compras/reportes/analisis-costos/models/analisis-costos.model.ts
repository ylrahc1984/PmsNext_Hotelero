export interface AnalisisCostosFiltro {
  /** dd/MM/yyyy */
  fechaInicio?: string;
  /** dd/MM/yyyy */
  fechaFin?: string;
  almacen?: string;
  linea?: string;
  categoria?: string;
  codProducto?: string;
  codProveedor?: string;
  moneda?: string;
  unidadMedida?: string;
  busqueda?: string;
  soloAumentos?: boolean;
  soloDisminuciones?: boolean;
  soloAlertas?: boolean;
  porcentajeVariacion?: number;
  porcentajeAlerta?: number;
}

export interface AnalisisCostosHistorialFiltro {
  /** dd/MM/yyyy */
  fechaInicio?: string;
  /** dd/MM/yyyy */
  fechaFin?: string;
  almacen?: string;
  codProveedor?: string;
  moneda?: string;
  unidadMedida?: string;
}

export type TendenciaPrecio =
  | 'AUMENTO'
  | 'DISMINUCION'
  | 'ESTABLE'
  | 'SIN_COMPARACION';

export type EstadoRegistroCosto =
  | 'OK'
  | 'CANTIDAD_INVALIDA'
  | 'PRECIO_NO_POSITIVO'
  | 'SIN_MONEDA'
  | 'SIN_UNIDAD_MEDIDA'
  | 'MONEDA_INCONSISTENTE';

/** Una fila por codProducto + moneda + unidadMedida. Fechas JSON en ISO 8601. */
export interface AnalisisCostos {
  codProducto: string | null;
  nomProducto: string | null;
  codLinea: string | null;
  nomLinea: string | null;
  codCategoria: string | null;
  moneda: string | null;
  unidadMedida: string | null;
  cantidadCompras: number;
  cantidadProveedores: number;
  cantidadRegistros: number;
  cantidadRegistrosNoComparables: number;
  cantidadComprasComparables: number;
  cantidadProveedoresComparables: number;
  cantidadAdquiridaComparable: number | null;
  montoNetoComparable: number | null;
  primerPrecio: number | null;
  precioAnterior: number | null;
  ultimoPrecio: number | null;
  precioMinimo: number | null;
  precioMaximo: number | null;
  precioPromedioPonderado: number | null;
  fechaPrimeraCompra: string | null;
  fechaCompraAnterior: string | null;
  fechaUltimaCompra: string | null;
  codProveedorAnterior: string | null;
  nomProveedorAnterior: string | null;
  codUltimoProveedor: string | null;
  nomUltimoProveedor: string | null;
  documentoCompraAnterior: string | null;
  documentoUltimaCompra: string | null;
  facturaUltimaCompra: string | null;
  cantidadUltimaCompra: number | null;
  montoNetoUltimaCompra: number | null;
  diasDesdeUltimaCompra: number | null;
  variacionMonto: number | null;
  variacionPorcentaje: number | null;
  variacionPeriodo: number | null;
  cantidadVariacionesExtraordinarias: number;
  tendenciaPrecio: TendenciaPrecio | null;
  variacionSignificativa: boolean;
  variacionExtraordinaria: boolean;
  requiereRevision: boolean;
}

/** Una línea por compra, incluidas las no comparables. Fechas JSON en ISO 8601. */
export interface AnalisisCostosHistorial {
  codProducto: string | null;
  nomProducto: string | null;
  descripcionCompra: string | null;
  fechaCompra: string | null;
  fechaFactura: string | null;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  numeroFactura: string | null;
  estadoDocumento: string | null;
  orden: number | null;
  codProveedor: string | null;
  nomProveedor: string | null;
  codAlmacen: string | null;
  unidadMedida: string | null;
  cantidad: number | null;
  moneda: string | null;
  monedaDocumento: string | null;
  precioUnitarioRegistrado: number | null;
  precioUnitarioBruto: number | null;
  precioUnitarioNeto: number | null;
  precioUnitarioConImpuesto: number | null;
  montoBruto: number | null;
  montoDescuento: number | null;
  montoNeto: number | null;
  montoImpuesto: number | null;
  montoTotal: number | null;
  costoUnitarioRegistrado: number | null;
  costoRealRegistrado: number | null;
  tipoCambio: number | null;
  tipoCambioDocumento: number | null;
  fleteUnitario: number | null;
  fleteTotal: number | null;
  esComparable: boolean;
  estadoRegistro: EstadoRegistroCosto | null;
}

export interface DocumentoCostoHistorial {
  key: string;
  codProducto: string | null;
  moneda: string | null;
  unidadMedida: string | null;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  numeroFactura: string | null;
  fechaCompra: string | null;
  fechaFactura: string | null;
  estadoDocumento: string | null;
  codProveedor: string | null;
  nomProveedor: string | null;
  lineas: AnalisisCostosHistorial[];
  cantidadLineas: number;
  cantidadLineasComparables: number;
  cantidadLineasNoComparables: number;
  cantidadComparable: number | null;
  montoNetoComparable: number | null;
  precioNetoPonderado: number | null;
  tieneLineasMixtas: boolean;
  advertenciaExtraordinaria: boolean;
}
