import { formatoConsumo } from './consumo-ingredientes-formato';
import type { ConcentracionEconomica, HallazgoGerencial, ImpactoConsumo } from './consumo-ingredientes-insights';

// Umbrales de relevancia narrativa; no representan riesgo financiero.
export const REGLAS_NARRATIVAS = { productoPrincipal: 30, topTresAlto: 50, almacenPrincipal: 65, topTresDistribuido: 25, proporcionProductosPara80: 20 } as const;
export const UMBRALES_CONCENTRACION = [50, 80, 90] as const;

const dinero = (valor: number): string => `₡${formatoConsumo(valor, 2, 2)}`;
const porcentaje = (valor: number): string => `${formatoConsumo(valor, 1, 1)} %`;
const plural = (cantidad: number): string => cantidad === 1 ? 'Un producto' : cantidad === 2 ? 'Dos productos' : 'Tres productos';

/** Los cortes usan importes sin redondear y un desempate estable por código. */
export function calcularConcentracionAcumulada(productos: readonly ImpactoConsumo[], costoTotal: number): ConcentracionEconomica[] {
  if (!productos.length || !Number.isFinite(costoTotal) || costoTotal <= 0 || productos.some((item) => !Number.isFinite(item.costo) || item.costo < 0)) return [];
  const ordenados = [...productos].sort((a, b) => b.costo - a.costo || a.codigo.localeCompare(b.codigo));
  const cortes: ConcentracionEconomica[] = [];
  let acumulado = 0;
  for (let index = 0; index < ordenados.length; index++) {
    acumulado += ordenados[index].costo;
    for (const objetivo of UMBRALES_CONCENTRACION) {
      if (cortes.some((corte) => corte.porcentajeObjetivo === objetivo) || acumulado < costoTotal * objetivo / 100) continue;
      cortes.push({
        porcentajeObjetivo: objetivo, cantidadProductos: index + 1, totalProductos: ordenados.length,
        porcentajeProductos: (index + 1) / ordenados.length * 100, costoAcumulado: acumulado,
        porcentajeCostoReal: acumulado / costoTotal * 100,
        codigosProducto: ordenados.slice(0, index + 1).map((item) => item.codigo)
      });
    }
  }
  return UMBRALES_CONCENTRACION.map((objetivo) => cortes.find((corte) => corte.porcentajeObjetivo === objetivo)!).filter(Boolean);
}

export function hallazgoNeutral(registros: number, costoTotal: number): HallazgoGerencial {
  return registros === 0
    ? { tipo: 'neutral', titulo: 'No hay consumos registrados en este período.', descripcion: 'Amplíe el período o modifique los filtros.', sugerencia: null, prioridad: 0, evidencia: { valor: 0 } }
    : { tipo: 'neutral', titulo: 'Hay consumos registrados; la concentración económica no puede calcularse con certeza.', descripcion: `El costo conocido suma ${dinero(costoTotal)}. Revise costos y códigos antes de interpretar participaciones.`, sugerencia: null, prioridad: 0, evidencia: { valor: costoTotal } };
}

export function seleccionarHallazgos(productos: readonly ImpactoConsumo[], almacenes: readonly ImpactoConsumo[], concentraciones: readonly ConcentracionEconomica[], costoTotal: number, almacenFiltrado: boolean): { principal: HallazgoGerencial; secundarios: HallazgoGerencial[] } {
  const candidatos: HallazgoGerencial[] = [];
  const producto = productos[0];
  const almacen = almacenes[0];
  const top = productos.slice(0, 3);
  const costoTop = top.reduce((sum, item) => sum + item.costo, 0);
  const porcentajeTop = costoTop / costoTotal * 100;
  const corte80 = concentraciones.find((item) => item.porcentajeObjetivo === 80);

  if (productos.length === 1) {
    candidatos.push({ tipo: 'universo-reducido', titulo: 'Un producto reúne el costo registrado de ingredientes.',
      descripcion: `${producto.nombre} representa ${dinero(producto.costo)} en el período consultado.`, sugerencia: 'Revise el detalle del producto para comprender sus registros.', prioridad: 100,
      evidencia: { valor: producto.costo, porcentaje: 100, cantidad: 1, referencia: producto.codigo } });
  }
  if (productos.length > 1 && producto.costo > productos[1].costo && (producto.participacion ?? 0) >= REGLAS_NARRATIVAS.productoPrincipal) {
    candidatos.push({ tipo: 'producto', titulo: `${producto.nombre} representa el ${porcentaje(producto.participacion!)} del costo.`,
      descripcion: `Su costo acumulado es ${dinero(producto.costo)} de ${dinero(costoTotal)}.`, sugerencia: 'Revise sus precios de compra, cantidades y rendimiento.', prioridad: 85,
      evidencia: { valor: producto.costo, porcentaje: producto.participacion!, referencia: producto.codigo } });
  }
  if (almacenes.length > 1 && !almacenFiltrado && (almacen.participacion ?? 0) >= REGLAS_NARRATIVAS.almacenPrincipal) {
    candidatos.push({ tipo: 'almacen', titulo: `${almacen.nombre} concentra el ${porcentaje(almacen.participacion!)} del costo de ingredientes.`,
      descripcion: `${almacen.nombre} representa ${dinero(almacen.costo)} de los ${dinero(costoTotal)} registrados durante el período.`,
      sugerencia: 'Revise la composición del consumo de este almacén e identifique sus ingredientes de mayor impacto económico.', prioridad: 90,
      evidencia: { valor: almacen.costo, porcentaje: almacen.participacion!, referencia: almacen.codigo } });
  }
  if (productos.length > 3 && porcentajeTop >= REGLAS_NARRATIVAS.topTresAlto) {
    candidatos.push({ tipo: 'top3', titulo: `Tres productos concentran el ${porcentaje(porcentajeTop)} del costo de ingredientes.`,
      descripcion: `${top.map((item) => item.nombre).join(', ')} representan ${dinero(costoTop)}.`, sugerencia: 'Revise precios de compra, cantidades consumidas y rendimientos de estos ingredientes.', prioridad: 75,
      evidencia: { valor: costoTop, porcentaje: porcentajeTop, cantidad: 3 } });
  }
  if (productos.length > 3 && corte80 && corte80.porcentajeProductos <= REGLAS_NARRATIVAS.proporcionProductosPara80) {
    candidatos.push({ tipo: 'acumulada', titulo: `${corte80.cantidadProductos} de ${productos.length} productos explican al menos el 80 % del costo.`,
      descripcion: `Representan ${dinero(corte80.costoAcumulado)} del costo consultado.`, sugerencia: 'Explore ese conjunto para priorizar la revisión de los productos de mayor impacto.', prioridad: 70,
      evidencia: { valor: corte80.costoAcumulado, porcentaje: corte80.porcentajeCostoReal, cantidad: corte80.cantidadProductos } });
  }
  if (productos.length > 3 && porcentajeTop <= REGLAS_NARRATIVAS.topTresDistribuido) {
    candidatos.push({ tipo: 'distribuido', titulo: `Los tres productos de mayor costo representan el ${porcentaje(porcentajeTop)} del consumo económico.`,
      descripcion: `Suman ${dinero(costoTop)} entre ${productos.length} productos consultados.`,
      sugerencia: 'Explore el ranking y la concentración acumulada para identificar dónde enfocar la revisión.', prioridad: 60,
      evidencia: { valor: costoTop, porcentaje: porcentajeTop, cantidad: 3 } });
  }
  // Cobertura descriptiva si ningún umbral orientativo fue alcanzado.
  candidatos.push({ tipo: 'top3', titulo: `${plural(top.length)} representan el ${porcentaje(porcentajeTop)} del costo de ingredientes.`,
    descripcion: `${top.map((item) => item.nombre).join(', ')} representan ${dinero(costoTop)}.`, sugerencia: 'Explore los productos de mayor costo para revisar su composición.', prioridad: 10,
    evidencia: { valor: costoTop, porcentaje: porcentajeTop, cantidad: top.length } });
  if (almacenes.length > 1 && !almacenFiltrado && (almacen.participacion ?? 0) < REGLAS_NARRATIVAS.almacenPrincipal) {
    candidatos.push({ tipo: 'almacen', titulo: `${almacen.nombre} representa el ${porcentaje(almacen.participacion!)} del costo.`, descripcion: `Su costo acumulado es ${dinero(almacen.costo)}.`, sugerencia: null, prioridad: 9,
      evidencia: { valor: almacen.costo, porcentaje: almacen.participacion!, referencia: almacen.codigo } });
  }
  candidatos.sort((a, b) => b.prioridad - a.prioridad || a.tipo.localeCompare(b.tipo));
  const principal = candidatos[0];
  const tipos = new Set([principal.tipo]);
  const secundarios = candidatos.filter((item) => {
    if (tipos.has(item.tipo) || (principal.tipo === 'universo-reducido' && item.tipo === 'top3') ||
        (tipos.has('distribuido') && item.tipo === 'top3') || (tipos.has('top3') && item.tipo === 'distribuido')) return false;
    tipos.add(item.tipo); return true;
  }).slice(0, 2);
  return { principal, secundarios };
}

export function titulosVisualizaciones(productos: readonly ImpactoConsumo[], almacenes: readonly ImpactoConsumo[], valido: boolean, almacenFiltrado: boolean): { productos: string; almacenes: string } {
  if (!valido) return { productos: 'Productos de mayor impacto', almacenes: 'Distribución económica por almacén' };
  const top = productos.slice(0, 3);
  const participacionTop = top.reduce((sum, item) => sum + (item.participacion ?? 0), 0);
  return {
    productos: productos.length === 1 ? 'Costo del producto consultado' : `${plural(top.length)} representan el ${porcentaje(participacionTop)} del costo`,
    almacenes: almacenes.length > 1 && !almacenFiltrado
      ? `El ${porcentaje(almacenes[0].participacion!)} del costo corresponde a ${almacenes[0].nombre}` : 'Distribución económica por almacén'
  };
}
