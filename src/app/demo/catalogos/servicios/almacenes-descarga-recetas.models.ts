export interface DescargaApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}
export interface ConfiguracionDescarga {
  codLstPrecio: string;
  codReceta: string;
  nomReceta: string | null;
  codLinea: string | null;
  nomLinea: string | null;
  codAlmacen: string | null;
  nomAlmacen: string | null;
  tipoAlmacen: string | null;
  operador: string | null;
  cantidadRegistros: number;
  almacenesDiferentes: number;
  tieneConflicto: boolean;
  tieneDuplicados: boolean;
  estado: string;
}
export interface LineaDescarga {
  codLinea: string | null;
  nomLinea: string | null;
}
export interface ComposicionDescarga {
  codReceta: string;
  tieneCiclo: boolean;
  limiteProfundidad: boolean;
  referenciaInvalida: boolean;
  inventarioIndefinido: boolean;
}
export interface LineasDescarga<T> {
  lineas: T[];
  diagnosticoComposicion: ComposicionDescarga | null;
}
export interface DiagnosticoLineaDescarga {
  codLstPrecio: string;
  codReceta: string;
  nomReceta: string | null;
  codLinea: string | null;
  nomLinea: string | null;
  lineaRequerida: boolean;
  cantidadRegistros: number;
  almacenesDiferentes: number;
  almacenesInvalidos: number;
  codAlmacen: string | null;
  nomAlmacen: string | null;
  tieneConflicto: boolean;
  tieneDuplicados: boolean;
  tieneCiclo: boolean;
  limiteProfundidad: boolean;
  referenciaInvalida: boolean;
  inventarioIndefinido: boolean;
  estado: string;
}
export interface DiagnosticoListaDescarga {
  codLstPrecio: string;
  codReceta: string;
  nomReceta: string | null;
  lineasRequeridas: number;
  configuradas: number;
  pendientes: number;
  duplicadas: number;
  conflictos: number;
  invalidas: number;
  noRequeridas: number;
  tieneCiclo: boolean;
  limiteProfundidad: boolean;
  referenciaInvalida: boolean;
  inventarioIndefinido: boolean;
  estado: string;
}
export interface ResultadoDescarga {
  proceso: number;
  codLstPrecio: string;
  codReceta: string;
  codLineaOriginal: string | null;
  codAlmacenOriginal: string | null;
  codLineaDestino: string | null;
  codAlmacenDestino: string | null;
  registrosOriginales: number;
  registrosAfectados: number;
  operador: string;
}
export interface RegistrarDescarga {
  codLstPrecio: string;
  codReceta: string;
  codLinea: string;
  codAlmacen: string;
}
export interface EliminarDescarga extends RegistrarDescarga {
  registrosEsperados: number;
}
export interface ModificarDescarga extends EliminarDescarga {
  nuevaLinea: string;
  nuevoAlmacen: string;
}
export interface RegularizarDescarga {
  codLstPrecio: string;
  codReceta: string;
  codLinea: string;
  nuevaLinea: string;
  nuevoAlmacen: string;
  registrosEsperados: number;
}

export const DESCARGA_ESTADOS: Record<string, { texto: string; tono: string }> = {
  CONFIGURADO: { texto: 'Configurado', tono: 'ok' },
  PENDIENTE: { texto: 'Pendiente', tono: 'warn' },
  DUPLICADO: { texto: 'Duplicado', tono: 'warn' },
  CONFLICTO: { texto: 'Conflicto', tono: 'bad' },
  INVALIDO: { texto: 'Inválido', tono: 'bad' },
  NO_REQUERIDO: { texto: 'No requerido', tono: 'neutral' },
  SIN_DESCARGA: { texto: 'Sin descarga', tono: 'neutral' },
  REVISAR_COMPOSICION: { texto: 'Revisar composición', tono: 'warn' },
  REVISAR: { texto: 'Requiere revisión', tono: 'warn' }
};
