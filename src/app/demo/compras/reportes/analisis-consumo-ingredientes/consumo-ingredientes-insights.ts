import { ConsolidadoProductoReceta, ResumenAlmacenReceta } from '../../produccion-recetas/produccion-recetas.models';
import { calcularConcentracionAcumulada, hallazgoNeutral, seleccionarHallazgos, titulosVisualizaciones } from './consumo-ingredientes-narrativa';

export interface ImpactoConsumo {
  codigo: string;
  nombre: string;
  costo: number;
  participacion: number | null;
}

export type TipoHallazgo = 'producto' | 'top3' | 'almacen' | 'acumulada' | 'distribuido' | 'universo-reducido' | 'neutral';
export interface HallazgoGerencial {
  tipo: TipoHallazgo;
  titulo: string;
  descripcion: string;
  sugerencia: string | null;
  prioridad: number;
  evidencia: { valor: number; porcentaje?: number; cantidad?: number; referencia?: string };
}
export interface ConcentracionEconomica {
  porcentajeObjetivo: 50 | 80 | 90;
  cantidadProductos: number;
  totalProductos: number;
  porcentajeProductos: number;
  costoAcumulado: number;
  porcentajeCostoReal: number;
  codigosProducto: readonly string[];
}


export interface AnalisisConsumo {
  costoTotal: number;
  productosDiferentes: number;
  lineasIngredientes: number;
  almacenesUtilizados: number;
  productos: ImpactoConsumo[];
  almacenes: ImpactoConsumo[];
  concentraciones: ConcentracionEconomica[];
  concentracionValida: boolean;
  costoParcial: boolean;
  inconsistencia: string | null;
  hallazgoPrincipal: HallazgoGerencial;
  hallazgosSecundarios: HallazgoGerencial[];
  tituloProductos: string;
  tituloAlmacenes: string;
}

const nombre = (valor: string | null | undefined, codigo: string): string => valor?.trim() || codigo;
const diferencia = (a: number, b: number): boolean => Math.abs(a - b) > 0.01;

export function analizarConsumo(registros: readonly ConsolidadoProductoReceta[], resumen: readonly ResumenAlmacenReceta[] | null = null, opciones: { almacenFiltrado?: boolean } = {}): AnalisisConsumo {
  const productos = new Map<string, ImpactoConsumo>();
  const almacenes = new Map<string, ImpactoConsumo>();
  let costoTotal = 0;
  let lineasIngredientes = 0;
  let costoParcial = false;
  let costoNegativo = false;
  let codigoInvalido = false;
  let cantidadInvalida = false;

  for (const registro of registros) {
    const codigoProducto = registro.codProducto?.trim() || '';
    const codigoAlmacen = registro.codAlmacen?.trim() || '';
    const costo = registro.costoTotal;
    if (!codigoProducto || !codigoAlmacen) codigoInvalido = true;
    if (costo === null || !Number.isFinite(costo)) costoParcial = true;
    if (costo !== null && Number.isFinite(costo)) {
      costoTotal += costo;
      if (costo < 0) costoNegativo = true;
    }
    if (!Number.isSafeInteger(registro.totalRegistros) || registro.totalRegistros < 0) cantidadInvalida = true;
    else lineasIngredientes += registro.totalRegistros;
    if (codigoProducto) {
      const item = productos.get(codigoProducto) ?? { codigo: codigoProducto, nombre: nombre(registro.nombreProducto, codigoProducto), costo: 0, participacion: null };
      if (costo !== null && Number.isFinite(costo)) item.costo += costo;
      productos.set(codigoProducto, item);
    }
    if (codigoAlmacen) {
      const item = almacenes.get(codigoAlmacen) ?? { codigo: codigoAlmacen, nombre: nombre(registro.nombreAlmacen, codigoAlmacen), costo: 0, participacion: null };
      if (costo !== null && Number.isFinite(costo)) item.costo += costo;
      almacenes.set(codigoAlmacen, item);
    }
  }

  const inconsistencias: string[] = [];
  const totalProductos = [...productos.values()].reduce((sum, item) => sum + item.costo, 0);
  const totalAlmacenes = [...almacenes.values()].reduce((sum, item) => sum + item.costo, 0);
  if (diferencia(costoTotal, totalProductos) || diferencia(costoTotal, totalAlmacenes)) {
    inconsistencias.push('El costo agrupado por producto o almacén difiere del consolidado.');
  }
  if (resumen && !costoParcial) {
    const sinCosto = resumen.some((item) => item.costoTotal === null || !Number.isFinite(item.costoTotal));
    if (sinCosto) inconsistencias.push('El resumen de almacenes contiene costos faltantes.');
    else if (diferencia(costoTotal, resumen.reduce((sum, item) => sum + (item.costoTotal ?? 0), 0))) {
      inconsistencias.push('El costo del resumen de almacenes difiere del consolidado de productos.');
    }
  }
  if (cantidadInvalida) inconsistencias.push('El consolidado contiene conteos de ingredientes inválidos.');
  if (codigoInvalido) inconsistencias.push('Hay registros sin código de producto o almacén.');

  const concentracionValida = registros.length > 0 && !costoParcial && !costoNegativo && !codigoInvalido && costoTotal > 0 && !inconsistencias.length;
  const ordenar = (items: Map<string, ImpactoConsumo>): ImpactoConsumo[] => [...items.values()]
    .map((item) => ({ ...item, participacion: concentracionValida ? item.costo / costoTotal * 100 : null }))
    .sort((a, b) => b.costo - a.costo || a.codigo.localeCompare(b.codigo));
  const rankingProductos = ordenar(productos);
  const rankingAlmacenes = ordenar(almacenes);
  const concentraciones = concentracionValida ? calcularConcentracionAcumulada(rankingProductos, costoTotal) : [];
  const seleccion = concentracionValida
    ? seleccionarHallazgos(rankingProductos, rankingAlmacenes, concentraciones, costoTotal, !!opciones.almacenFiltrado)
    : { principal: hallazgoNeutral(registros.length, costoTotal), secundarios: [] };
  const titulos = titulosVisualizaciones(rankingProductos, rankingAlmacenes, concentracionValida, !!opciones.almacenFiltrado);
  return {
    costoTotal, productosDiferentes: productos.size, lineasIngredientes, almacenesUtilizados: almacenes.size,
    productos: rankingProductos, almacenes: rankingAlmacenes, concentraciones, concentracionValida, costoParcial,
    inconsistencia: inconsistencias.join(' ') || null, hallazgoPrincipal: seleccion.principal,
    hallazgosSecundarios: seleccion.secundarios, tituloProductos: titulos.productos, tituloAlmacenes: titulos.almacenes
  };
}
