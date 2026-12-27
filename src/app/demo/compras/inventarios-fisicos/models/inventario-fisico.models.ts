export interface ApiResponse<T> {
  exito: boolean;
  mensaje: string;
  datos: T | null;
}

export interface InventarioFisicoFiltro {
  fechaInicio?: string;
  fechaFin?: string;
  codAlmacen?: string;
  estado?: 'ABI' | 'PRO' | '';
  numInventario?: string;
  busqueda?: string;
  soloAbiertos?: boolean;
}

export interface InventarioFisicoAdministracion {
  numInventario: string;
  fechaInventario: string | null;
  fechaAplicacion: string | null;
  descripcion: string | null;
  codAlmacen: string | null;
  estado: string | null;
  numAjuste: string | null;
  inventarioInicial: boolean | null;
  operador: string | null;
  fechaRegistro: string | null;
  fechaConciliacion: string | null;
  operadorConciliacion: string | null;
  operadorAplicacion: string | null;
  totalProductos: number | null;
  totalGrupos: number | null;
  productosContados: number | null;
  productosPendientes: number | null;
  productosSinTrazabilidad: number | null;
  porcentajeAvance: number | null;
  estadoOperativo: string | null;
}

export interface InventarioFisicoCategoriaSeleccionada {
  codLinea: string;
  codCategoria: string;
}

export interface GenerarInventarioFisicoRequest {
  fechaInventario: string;
  descripcion: string;
  codAlmacen: string;
  inventarioInicial: boolean;
  categorias: InventarioFisicoCategoriaSeleccionada[];
}

export interface GenerarInventarioFisicoResponse {
  exito: boolean;
  numInventario: string | null;
  mensaje: string;
}

/** Proyección ciega: no incluir stock, costos ni diferencias en el estado de pantalla. */
export interface ConteoProducto {
  codProducto: string;
  nombreProducto: string;
  unidadMedida: string | null;
  ubicacion: string | null;
  numGrupo: string | null;
  codLinea: string | null;
  codCategoria: string | null;
  cantidadFisica: number | null;
  contado: boolean | null;
  fechaConteo: string | null;
  operadorConteo: string | null;
  estadoConteo: string | null;
}

export interface ConteoGrupo {
  numGrupo: string | null;
  codLinea: string | null;
  descripcionLinea: string | null;
  totalProductos: number | null;
  productosContados: number | null;
  productosPendientes: number | null;
  productosSinTrazabilidad: number | null;
  porcentajeAvance: number | null;
}

export interface ConteoResultado {
  numInventario: string;
  codAlmacen: string;
  codProducto: string | null;
  proceso: number;
  registrosAfectados: number;
  registrosSolicitados: number;
  totalProductos: number;
  productosContados: number;
  productosPendientes: number;
  productosContadosCero: number;
  porcentajeAvance: number;
  fechaConciliacion: string | null;
  estadoOperativo: string;
  operador: string;
}

export interface ConteoIndicadores {
  totalProductos: number | null;
  productosContados: number | null;
  productosPendientes: number | null;
  productosContadosCero: number | null;
  porcentajeAvance: number | null;
}

export interface ConciliacionResultado {
  numInventario: string | null; codAlmacen: string | null; fechaConciliacion: string | null;
  operadorConciliacion: string | null; tipoCosto: number | null; totalProductos: number | null;
  productosExactos: number | null; productosFaltantes: number | null; productosSobrantes: number | null;
  productosConDiferencias: number | null; productosContadosCero: number | null;
  productosStockNegativo: number | null; productosSinRegistroStock: number | null; productosSinCosto: number | null;
  porcentajeExactitud: number | null; valorFaltantes: number | null; valorSobrantes: number | null;
  valorDiferenciaNeta: number | null; valorDiferenciaAbsoluta: number | null; estadoOperativo: string | null;
}

export interface ConciliacionInvalidacion {
  numInventario?: string | null; fechaConciliacion?: string | null;
  operadorConciliacion?: string | null; estadoOperativo?: string | null;
}

export interface ConciliacionResumen {
  numInventario: string | null; codAlmacen: string | null; descripcion: string | null;
  fechaInventario: string | null; fechaConciliacion: string | null; fechaAplicacion: string | null;
  operadorConciliacion: string | null; estado: string | null; inventarioInicial: boolean | null;
  totalProductos: number | null; productosExactos: number | null; productosFaltantes: number | null;
  productosSobrantes: number | null; productosConDiferencias: number | null; productosContadosCero: number | null;
  productosStockNegativo: number | null; productosSinCosto: number | null;
  porcentajeExactitud: number | null; porcentajeConDiferencias: number | null;
  valorInventarioTeorico: number | null; valorInventarioFisico: number | null;
  valorFaltantes: number | null; valorSobrantes: number | null;
  valorDiferenciaNeta: number | null; valorDiferenciaAbsoluta: number | null;
}

export interface ConciliacionDetalle {
  numInventario: string | null; codAlmacen: string | null; numGrupo: string | null;
  codLinea: string | null; codCategoria: string | null; nombreCategoria: string | null;
  codProducto: string | null; nombreProducto: string | null; unidadMedida: string | null;
  stockSistema: number | null; cantidadFisica: number | null; diferencia: number | null;
  costoUnitario: number | null; valorStockSistema: number | null; valorConteo: number | null;
  valorDiferencia: number | null; estadoDiferencia: string | null; stockNegativo: boolean | null;
  sinCosto: boolean | null; sinRegistroStockActual: boolean | null; contado: boolean | null;
  fechaConteo: string | null; operadorConteo: string | null;
}

export interface ConciliacionGrupo {
  numGrupo: string | null; codLinea: string | null; codCategoria: string | null;
  nombreCategoria: string | null; totalProductos: number | null; productosExactos: number | null;
  productosFaltantes: number | null; productosSobrantes: number | null;
  productosConDiferencias: number | null; porcentajeExactitud: number | null;
  valorInventarioTeorico: number | null; valorInventarioFisico: number | null;
  valorFaltantes: number | null; valorSobrantes: number | null;
  valorDiferenciaNeta: number | null; valorDiferenciaAbsoluta: number | null;
}

export interface ConciliacionStockModificado {
  codProducto: string | null; nomProducto: string | null; unidadMedida: string | null;
  stockConciliado: number | null; stockActual: number | null; cantidadFisica: number | null;
  variacionStock: number | null; diferenciaActual: number | null; motivo: string | null;
}

export interface ConciliacionVigencia {
  numInventario: string | null; codAlmacen: string | null; fechaConciliacion: string | null;
  fechaVerificacion: string | null; totalProductos: number | null;
  productosStockModificado: number | null; conciliacionVigente: boolean | null;
  productosModificados: ConciliacionStockModificado[];
}

export interface InventarioFisicoAplicacion {
  numInventario: string; descripcion: string; codAlmacen: string; fechaInventario: string;
  fechaAplicacion: string; fechaConciliacion: string; estado: string; estadoOperativo: string;
  numAjusteIngreso: string | null; numAjusteEgreso: string | null; numAjusteReferencia: string | null;
  totalProductos: number; productosExactos: number; productosSobrantes: number; productosFaltantes: number;
  valorInventarioFisico: number; valorFaltantes: number; valorSobrantes: number;
  valorDiferenciaNeta: number; valorDiferenciaAbsoluta: number; porcentajeExactitud: number;
  registrosStockActualizados: number; registrosStockInsertados: number;
  operadorAplicacion: string; yaProcesado: boolean; exito: boolean;
}

export interface HistoricoFiltro {
  fechaInicio?: string; fechaFin?: string; codAlmacen?: string; numInventario?: string;
  busqueda?: string; incluirIniciales?: boolean;
}

export interface HistoricoResumen {
  numInventario: string; fechaInventario: string | null; fechaAplicacion: string | null;
  descripcion: string; codAlmacen: string; estado: string; inventarioInicial: boolean;
  origenInventario: string; fechaRegistro: string | null; fechaConciliacion: string | null;
  operadorGeneracion: string | null; operadorConciliacion: string | null;
  operadorAplicacion: string | null; operadorHistorico: string | null;
  totalProductos: number; productosComparables: number; productosSinComparacion: number;
  comparacionCompleta: boolean; productosExactos: number | null; productosFaltantes: number | null;
  productosSobrantes: number | null; productosConDiferencias: number | null;
  productosEnCero: number; productosSinCosto: number;
  porcentajeExactitudComparable: number | null; porcentajeCoberturaComparacion: number | null;
  valorInventarioFisico: number | null; valorTeoricoComparable: number | null;
  valorFaltantesComparables: number | null; valorSobrantesComparables: number | null;
  valorDiferenciaNetaComparable: number | null; valorDiferenciaAbsolutaComparable: number | null;
  totalAjustes: number; totalAjustesIngreso: number; totalAjustesEgreso: number;
  numAjusteIngreso: string | null; numAjusteEgreso: string | null; numAjusteReferencia: string | null;
}

export interface HistoricoProducto {
  numInventario: string; numGrupo: string | null; codAlmacen: string; codLinea: string;
  codCategoria: string; nomCategoriaActual: string | null; codProducto: string;
  nomProducto: string; unidadMedida: string; cantidadFisica: number | null;
  costoUnitario: number | null; valorInventarioFisico: number | null;
  stockSistema: number | null; diferencia: number | null; valorStockSistema: number | null;
  valorDiferencia: number | null; stockSistemaOrigen: number | null;
  diferenciaOrigen: number | null; diferenciaVerificable: boolean; calidadInformacion: string;
  estadoDiferencia: string; contado: boolean | null; fechaConteo: string | null;
  operadorConteo: string | null; operadorHistorico: string | null; origenInventario: string;
}

export interface AjusteResumen {
  numInventario: string; tipoOperacion: string; numAjuste: string; tipoMovimiento: string;
  movimiento: string; fechaAjuste: string | null; observaciones: string | null;
  numAsiento: string | null; operador: string | null; totalProductos: number;
  totalLineas: number; valorEconomicoAjuste: number | null; valorRegistradoDocumento: number | null;
}
export interface AjusteEncabezado {
  numInventario: string; tipoOperacion: string; numAjuste: string; tipoMovimiento: string;
  fechaAjuste: string | null; observaciones: string | null; numAsiento: string | null;
  operador: string | null;
}
export interface AjusteProducto {
  numInventario: string; tipoOperacion: string; numAjuste: string; tipoMovimiento: string;
  codAlmacen: string; codProducto: string; nomProducto: string; unidadMedida: string;
  cantidad: number | null; costoUnitario: number | null; valorRegistradoDocumento: number | null;
  valorEconomicoAjuste: number | null; cantidadMovimiento: number | null;
  valorEconomicoMovimiento: number | null; operador: string | null;
}
export interface AjusteDetalle { encabezado: AjusteEncabezado; productos: AjusteProducto[]; }

export interface TrazabilidadResumen {
  numInventario: string; descripcion: string; codAlmacen: string; origenInventario: string;
  inventarioInicial: boolean; estadoHistorico: string; estadoOperativoOrigen: string | null;
  fechaInventario: string | null; fechaRegistro: string | null; operadorGeneracion: string | null;
  fechaPrimerConteo: string | null; fechaUltimoConteo: string | null;
  totalProductosHistoricos: number; productosConTrazabilidad: number; productosSinTrazabilidad: number;
  fechaConciliacion: string | null; operadorConciliacion: string | null;
  fechaAplicacion: string | null; operadorAplicacion: string | null;
  operadorHistorico: string | null; numAjusteReferencia: string | null; trazabilidadDisponible: boolean;
}
export interface TrazabilidadOperador {
  operadorConteo: string; productosContados: number; fechaPrimerConteo: string; fechaUltimoConteo: string;
}
export interface TrazabilidadAjuste {
  tipoOperacion: string; numAjuste: string; tipoMovimiento: string;
  fechaAjuste: string | null; operador: string | null; numAsiento: string | null;
  observaciones: string | null;
}
export interface InventarioTrazabilidad {
  resumen: TrazabilidadResumen; operadores: TrazabilidadOperador[]; ajustes: TrazabilidadAjuste[];
}
