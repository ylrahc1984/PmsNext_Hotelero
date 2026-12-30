import { ConsolidadoProductoReceta, ResumenAlmacenReceta } from '../../produccion-recetas/produccion-recetas.models';
import { analizarConsumo } from './consumo-ingredientes-insights';
import { calcularConcentracionAcumulada } from './consumo-ingredientes-narrativa';
import { formatoConsumo } from './consumo-ingredientes-formato';

const row = (codProducto: string, codAlmacen: string, costoTotal: number | null, overrides: Partial<ConsolidadoProductoReceta> = {}): ConsolidadoProductoReceta => ({
  codProducto, nombreProducto: codProducto, codAlmacen, nombreAlmacen: codAlmacen,
  codLinea: 'L', unidadPrincipal: 'kg', cantidadDescarga: 1, costoTotal, totalRegistros: 3,
  recetasDiferentes: 1, procesosDiferentes: 1, puntosVentaDiferentes: 1, ...overrides
});

describe('analizarConsumo', () => {
  it('usa punto para miles y coma para decimales', () => {
    expect(formatoConsumo(3256982.47, 2, 2)).toBe('3.256.982,47');
    expect(formatoConsumo(482.5, 0, 4)).toBe('482,5');
  });
  it('agrupa códigos preservando ceros iniciales y suma todas las filas sin redondear', () => {
    const result = analizarConsumo([row('0001', 'A', 10.005), row('0001', 'B', 20.005), row('1', 'A', 5)]);
    expect(result.productosDiferentes).toBe(2);
    expect(result.almacenesUtilizados).toBe(2);
    expect(result.lineasIngredientes).toBe(9);
    expect(result.costoTotal).toBeCloseTo(35.01, 8);
    expect(result.productos.find((item) => item.codigo === '0001')?.costo).toBeCloseTo(30.01, 8);
    expect(result.almacenes.find((item) => item.codigo === 'A')?.costo).toBe(15.005);
    expect(result.concentracionValida).toBeTrue();
  });

  it('agrega el mismo producto aunque tenga unidades distintas y adapta el titular', () => {
    const result = analizarConsumo([row('P', 'A', 10), row('P', 'A', 20, { unidadPrincipal: 'g' })]);
    expect(result.productosDiferentes).toBe(1);
    expect(result.hallazgoPrincipal.tipo).toBe('universo-reducido');
    expect(result.tituloProductos).toBe('Costo del producto consultado');
    expect(result.tituloAlmacenes).toBe('Distribución económica por almacén');
  });

  it('calcula top tres y participación desde el costo de todo el período', () => {
    const result = analizarConsumo([row('A', 'X', 40), row('B', 'X', 30), row('C', 'X', 20), row('D', 'Y', 10)]);
    expect(result.productos.map((item) => item.codigo)).toEqual(['A', 'B', 'C', 'D']);
    expect(result.productos[0].participacion).toBe(40);
    expect(result.tituloProductos).toContain('90,0 %');
    expect(result.tituloAlmacenes).toContain('90,0 %');
  });

  it('no afirma concentración con costo cero, negativo, faltante o códigos inválidos', () => {
    for (const rows of [[row('A', 'X', 0)], [row('A', 'X', -1), row('B', 'Y', 2)], [row('A', 'X', null)], [row('', 'X', 10)]]) {
      const result = analizarConsumo(rows);
      expect(result.concentracionValida).toBeFalse();
      expect(result.productos[0]?.participacion ?? null).toBeNull();
      expect(result.concentraciones).toEqual([]);
    }
    expect(analizarConsumo([]).costoTotal).toBe(0);
    expect(analizarConsumo([]).hallazgoPrincipal.titulo).toContain('No hay consumos');
  });

  it('elige el almacén como hallazgo principal para el conjunto de referencia sin fijar sus valores en producción', () => {
    const top = [row('LOMO', 'INVPP03', 323714), row('CARNE', 'INVPP03', 274098.83), row('PLANCHA', 'INVPP03', 130002.19)];
    const restanteX = 2546716.57 - 727815.02;
    const restanteY = 1045205.22;
    const otrosX = Array.from({ length: 140 }, (_, index) => row(`X${index}`, 'INVPP03', index === 139 ? restanteX - 139 * 12992 : 12992));
    const otrosY = Array.from({ length: 71 }, (_, index) => row(`Y${index}`, 'INVBELA', index === 70 ? restanteY - 70 * 14720 : 14720));
    const result = analizarConsumo([...top, ...otrosX, ...otrosY]);
    expect(result.productosDiferentes).toBe(214);
    expect(result.costoTotal).toBeCloseTo(3591921.79, 2);
    expect(result.hallazgoPrincipal.tipo).toBe('almacen');
    expect(result.hallazgoPrincipal.titulo).toContain('70,9 %');
    expect(result.hallazgosSecundarios.some((item) => item.titulo.includes('20,3 %'))).toBeTrue();
  });

  it('prioriza participación individual y top tres, y describe un consumo distribuido', () => {
    const individual = analizarConsumo([row('A', 'X', 40), row('B', 'X', 20), row('C', 'X', 20), row('D', 'X', 20)]);
    expect(individual.hallazgoPrincipal.tipo).toBe('producto');
    const topTres = analizarConsumo([row('A', 'X', 25), row('B', 'X', 20), row('C', 'X', 15), row('D', 'X', 10), row('E', 'X', 10), row('F', 'X', 10), row('G', 'X', 10)]);
    expect(topTres.hallazgoPrincipal.tipo).toBe('top3');
    const distribuido = analizarConsumo(Array.from({ length: 20 }, (_, index) => row(`P${index}`, 'X', 5)));
    expect(distribuido.hallazgoPrincipal.tipo).toBe('distribuido');
    expect(distribuido.hallazgoPrincipal.evidencia.porcentaje).toBe(15);
  });

  it('no trata el único almacén filtrado como concentración principal', () => {
    const result = analizarConsumo([row('A', 'X', 40), row('B', 'X', 30), row('C', 'X', 20), row('D', 'X', 10)], null, { almacenFiltrado: true });
    expect(result.hallazgoPrincipal.tipo).not.toBe('almacen');
    expect(result.tituloAlmacenes).toBe('Distribución económica por almacén');
  });

  it('prioriza la concentración acumulada cuando pocos productos explican el 80 %', () => {
    const altos = Array.from({ length: 20 }, (_, index) => row(`A${index}`, 'X', 4));
    const bajos = Array.from({ length: 80 }, (_, index) => row(`B${index}`, 'X', 0.25));
    const result = analizarConsumo([...altos, ...bajos]);
    expect(result.hallazgoPrincipal.tipo).toBe('acumulada');
    expect(result.concentraciones[1].cantidadProductos).toBe(20);
  });

  it('no privilegia un producto empatado como hallazgo individual', () => {
    const result = analizarConsumo([row('0002', 'X', 40), row('0001', 'X', 40), row('0003', 'X', 20)]);
    expect(result.hallazgoPrincipal.tipo).not.toBe('producto');
    expect(result.productos.slice(0, 2).map((item) => item.codigo)).toEqual(['0001', '0002']);
  });

  it('calcula cortes 50, 80 y 90 sobre todos los productos con la proporción del catálogo', () => {
    const result = analizarConsumo([row('A', 'X', 400), row('B', 'X', 300), row('C', 'X', 150), row('D', 'X', 100), row('E', 'X', 50)]);
    expect(result.concentraciones.map((item) => [item.porcentajeObjetivo, item.cantidadProductos, item.porcentajeProductos, item.porcentajeCostoReal]))
      .toEqual([[50, 2, 40, 70], [80, 3, 60, 85], [90, 4, 80, 95]]);
    expect(result.concentraciones[1].codigosProducto).toEqual(['A', 'B', 'C']);
  });

  it('respeta cortes exactos, empates, ceros iniciales, varias bodegas y cuatro decimales', () => {
    const result = analizarConsumo([
      row('0002', 'X', 25.0001), row('0001', 'Y', 25.0001), row('0003', 'X', 25), row('0003', 'Y', 24.9998), row('0004', 'X', 0)
    ]);
    expect(result.costoTotal).toBeCloseTo(100, 8);
    expect(result.concentraciones[0].cantidadProductos).toBe(2);
    expect(result.concentraciones[0].codigosProducto).toEqual(['0003', '0001']);
    expect(result.concentraciones[1].cantidadProductos).toBe(3);
    expect(result.concentraciones[2].cantidadProductos).toBe(3);
    const exacto = analizarConsumo([row('A', 'X', 50), row('B', 'X', 30), row('C', 'X', 10), row('D', 'X', 10)]);
    expect(exacto.concentraciones.map((item) => item.cantidadProductos)).toEqual([1, 2, 3]);
    expect(calcularConcentracionAcumulada([], 0)).toEqual([]);
    expect(calcularConcentracionAcumulada([{ codigo: 'N', nombre: 'N', costo: -1, participacion: null }], 1)).toEqual([]);
  });

  it('reconcilia el resumen con tolerancia monetaria y muestra diferencias relevantes', () => {
    const resumen = (costoTotal: number): ResumenAlmacenReceta => ({ codAlmacen: 'A', nombreAlmacen: 'A', totalIngredientes: 1, productosDiferentes: 1, recetasDiferentes: 1, procesosDiferentes: 1, puntosVentaDiferentes: 1, costoTotal, porcentajeParticipacion: 100 });
    expect(analizarConsumo([row('P', 'A', 10)], [resumen(10.005)]).inconsistencia).toBeNull();
    const discrepancia = analizarConsumo([row('P', 'A', 10)], [resumen(9)]);
    expect(discrepancia.inconsistencia).toContain('difiere');
    expect(discrepancia.concentracionValida).toBeFalse();
  });
});
