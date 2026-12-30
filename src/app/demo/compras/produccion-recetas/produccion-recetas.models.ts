export interface ProduccionRecetaHistorial {
  tipoOperacion: string;
  numOpe: string;
  puntoVenta: string;
  fechaProceso: string;
  descripcion: string;
  numAsiento: string | null;
  total: number | null;
  operador: string;
  estadoContable: 'CON_ASIENTO' | 'SIN_ASIENTO' | (string & {});
}

export interface FiltroHistorialProduccionRecetas {
  fechaInicio: string;
  fechaFin?: string;
  puntoVenta?: string;
  numeroOperacion?: string;
  busqueda?: string;
}

export interface FiltroPeriodoProduccionRecetas {
  fechaInicio: string;
  fechaFin: string;
  puntoVenta?: string;
  almacen?: string;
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

export type EstadoProduccionDiaria =
  | 'PENDIENTE'
  | 'PROCESADO'
  | 'PROCESADO_SIN_DESCARGO'
  | 'SIN_CONFIGURACION'
  | 'CONFIGURACION_INVALIDA'
  | 'INCONSISTENTE';

export interface EstadoDiarioReceta {
  fechaProceso: string;
  puntoVenta: string | null;
  codListaPrecio: string | null;
  descripcion: string | null;
  totalListasPrincipales: number;
  totalConfiguraciones: number;
  recetasConfiguradas: number;
  almacenesConfigurados: number;
  numOpe: string | null;
  totalIngredientes: number;
  productosDiferentes: number;
  almacenesUtilizados: number;
  costoTotal: number | null;
  numAsiento: string | null;
  operador: string | null;
  estado: EstadoProduccionDiaria | (string & {});
}

export interface JornadaReceta { puntoVenta: string; fecha: string; }

export interface ConsumoReceta {
  idConsumo: number; origenConsumo: string; puntoVentaProceso: string; puntoVenta: string | null;
  centroCosto: string; codReceta: string; nomReceta: string | null; unidadMedida: string | null;
  cantidad: number; costoReceta: number | null; totalConsumo: number | null; lineasOrigen: number;
}

export interface ResumenSimulacionReceta {
  puntoVenta: string; fechaProceso: string; lineasOrigen: number; consumosConsolidados: number;
  recetasDiferentes: number; ingredientesCalculados: number; productosDiferentes: number;
  ingredientesDirectos: number; ingredientesSubrecetas: number; ingredientesNivel1: number;
  ingredientesNivel2: number; ingredientesNivel3OMas: number; nivelMaximoExpansion: number;
  costoCalculado: number | null; ingredientesSinCosto: number; codListaPrecio: string | null;
  ingredientesAsignados: number; ingredientesSinAlmacen: number; almacenesDiferentes: number;
  totalErrores: number; totalAdvertencias: number; estadoSimulacion: string;
}

export interface IngredienteSimulado {
  idIngrediente: number; idConsumo: number; origenConsumo: string; puntoVentaProceso: string;
  puntoVenta: string | null; centroCosto: string; codRecetaRaiz: string; nomRecetaRaiz: string | null;
  codRecetaPadre: string; nomRecetaPadre: string | null; nivel: number; tipoIngrediente: string;
  codProducto: string; nomProducto: string | null; codLinea: string | null;
  unidadPrincipal: string | null; unidadSecundaria: string | null; codEquivalencia: number | null;
  factorEquivalencia: number | null; cantidadConsumo: number; cantidadIngrediente: number;
  cantidadDescarga: number; costoIngrediente: number | null; costoTotalDescarga: number | null;
  factorConsumo: number; rutaExpansion: string; codListaPrecio: string | null;
  codAlmacen: string | null; estadoAsignacion: string | null;
}

export interface IncidenciaReceta {
  idIncidencia: number; idConsumo: number | null; severidad: string; codigo: string;
  origenConsumo: string | null; codRecetaRaiz: string | null; codRecetaPadre: string | null;
  codProducto: string | null; descripcion: string; rutaExpansion: string | null;
}

export interface ProductoSimulado {
  codAlmacen: string | null; codProducto: string; nomProducto: string | null;
  unidadPrincipal: string | null; lineasIngredientes: number; cantidadDescarga: number;
  costoTotalDescarga: number | null; lineasSinCosto: number;
}

export interface AlmacenSimulado {
  codAlmacen: string | null; nomAlmacen: string | null; lineasIngredientes: number;
  productosDiferentes: number; costoTotalDescarga: number | null; lineasSinCosto: number;
}

export interface SimulacionReceta {
  exito: boolean; mensaje: string; puedeConfirmar: boolean; requiereAceptarAdvertencias: boolean;
  requiereAutorizarSinDescargo: boolean; resumen: ResumenSimulacionReceta;
  ingredientes: IngredienteSimulado[]; incidencias: IncidenciaReceta[];
  productosConsolidados: ProductoSimulado[]; almacenes: AlmacenSimulado[];
}

export interface ConfirmarReceta extends JornadaReceta {
  descripcion: string; aceptarAdvertencias: boolean; permitirSinDescargo: boolean; modoPrueba: boolean;
}

export interface ConfirmacionReceta {
  tipoOperacion: string; numeroOperacion: string; puntoVenta: string; fechaProceso: string;
  lineasDetalle: number; totalRegistrado: number; advertencias: number; esPrueba: boolean; estado: string;
}

export interface AnularReceta extends JornadaReceta {
  numeroOperacion: string;
  modoPrueba: boolean;
}

export interface AnulacionReceta {
  tipoOperacion: string;
  numeroOperacion: string;
  puntoVenta: string;
  fechaProceso: string;
  lineasDetalle: number;
  totalEncabezado: number | null;
  totalDetalle: number;
  esPrueba: boolean;
  estado: string;
}

export interface ErrorProduccionReceta { mensaje: string; incidencias: IncidenciaReceta[]; }

export interface SolicitudAsientoReceta {
  numeroOperacion: string;
  puntoVenta: string;
  fecha: string;
  empresa: string;
}

export interface ConfirmarAsientoReceta extends SolicitudAsientoReceta { modoPrueba: boolean; }

export interface ResumenAsientoReceta {
  numeroOperacion: string; puntoVenta: string; fechaProduccion: string; empresa: string;
  asientoActual: string | null; moneda: string | null; tipoCambio: number | null;
  costoProduccion: number | null; costoDetalle: number | null; totalDebe: number;
  totalHaber: number; diferencia: number; totalIngredientes: number; totalCuentas: number;
  totalLineasAsiento: number; totalErrores: number; puedeConfirmar: boolean; estado: string;
}

export interface LineaAsientoReceta {
  orden: number; cuentaContable: string; descripcionCuenta: string; tipo: string;
  debe: number; haber: number; concepto: string | null; referencia: string | null;
}

export interface IncidenciaAsientoReceta {
  idIncidencia: number; codigo: string; severidad: string; naturaleza: string | null;
  centroCosto: string | null; codAlmacen: string | null; codLinea: string | null;
  cuentaContable: string | null; descripcion: string;
}

export interface DistribucionAsientoReceta {
  idDistribucion: number; naturaleza: string; centroCosto: string | null;
  codAlmacen: string | null; codLinea: string | null; cuentaContable: string | null;
  descripcionCuenta: string | null; importe: number | null; totalConfiguraciones: number;
  cuentasDiferentes: number; estadoAsignacion: string;
}

export interface SimulacionAsientoReceta {
  exito: boolean; mensaje: string; puedeConfirmar: boolean; resumen: ResumenAsientoReceta;
  detalle: LineaAsientoReceta[]; incidencias: IncidenciaAsientoReceta[];
  distribucion: DistribucionAsientoReceta[];
}

export interface ResultadoAsientoReceta {
  exito: boolean; mensaje: string; numeroOperacion: string; puntoVenta: string;
  fechaProduccion: string; empresa: string; numeroAsiento: string;
  moneda: string; tipoCambio: number; costoProduccion: number;
  totalDebe: number; totalHaber: number; diferencia: number; totalCuentas: number;
  totalLineasAsiento: number; esPrueba: boolean; estado: string;
}
