export interface ProduccionRecetaHistorial {
  tipoOperacion: string;
  numOpe: string;
  puntoVenta: string;
  fechaProceso: string;
  descripcion: string;
  numAsiento: string;
  total: number | null;
  operador: string;
  estadoContable: 'CON_ASIENTO' | 'SIN_ASIENTO';
}

export interface FiltroHistorialProduccionRecetas {
  fechaInicio: string;
  fechaFin?: string;
  puntoVenta?: string;
  numeroOperacion?: string;
  busqueda?: string;
}

export interface EncabezadoHistoricoReceta {
  tipoOperacion: string | null;
  numOpe: string | null;
  puntoVenta: string;
  fechaProceso: string;
  descripcion: string | null;
  numAsiento: string | null;
  total: number | null;
  operador: string | null;
}

export interface IngredienteHistoricoReceta {
  tipoOperacion: string | null;
  numOpe: string | null;
  puntoVenta: string | null;
  fechaProceso: string | null;
  origenConsumo: string;
  descripcionOrigen: string;
  codAlmacen: string;
  nombreAlmacen: string | null;
  centroCosto: string;
  codReceta: string;
  nombreReceta: string | null;
  tipoProducto: string;
  codProducto: string;
  codLinea: string;
  nombreProducto: string | null;
  unidadPrincipal: string | null;
  codEquivalencia: number | null;
  unidadSecundaria: string | null;
  cantidadDescarga: number | null;
  cantidad: number | null;
  costo: number | null;
  total: number | null;
}

export interface DetalleHistoricoReceta {
  encabezado: EncabezadoHistoricoReceta;
  ingredientes: IngredienteHistoricoReceta[];
}

export interface ConsolidadoProductoReceta {
  codAlmacen: string;
  nombreAlmacen: string | null;
  codProducto: string;
  nombreProducto: string | null;
  codLinea: string;
  unidadPrincipal: string | null;
  cantidadDescarga: number | null;
  costoTotal: number | null;
  totalRegistros: number;
  recetasDiferentes: number;
  procesosDiferentes: number;
  puntosVentaDiferentes: number;
}

export interface ResumenAlmacenReceta {
  codAlmacen: string;
  nombreAlmacen: string | null;
  totalIngredientes: number;
  productosDiferentes: number;
  recetasDiferentes: number;
  procesosDiferentes: number;
  puntosVentaDiferentes: number;
  costoTotal: number | null;
  porcentajeParticipacion: number | null;
}
