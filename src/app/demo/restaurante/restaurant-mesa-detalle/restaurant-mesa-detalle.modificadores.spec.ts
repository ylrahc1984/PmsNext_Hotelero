import { ConsumoMesa, ordenarConsumoMesa } from './restaurant-mesa-detalle.component';

describe('Detalle de mesa: modificadores del consumo', () => {
  const consumo = (id: number, codigo: string, tipoItem: 'PRO' | 'MOD' = 'PRO', idPadre: number | null = null, cuenta = '1'): ConsumoMesa => ({
    id, codigo, tipoItem, idPadre, producto: codigo, cantidad: 2, precio: tipoItem === 'MOD' ? 2000 : 10000,
    subtotal: tipoItem === 'MOD' ? 4000 : 20000, moneda: 'COL', orden: id, cuenta
  });

  it('keeps traditional products and products without modifiers unchanged', () => {
    const productos = [consumo(1, 'TRADICIONAL'), consumo(2, 'SIN MOD')];
    expect(ordenarConsumoMesa(productos)).toEqual(productos);
  });

  it('places one or several modifiers directly after their parent without duplicating amounts', () => {
    const productos = [consumo(3, 'MOD B', 'MOD', 1), consumo(1, 'PRO'), consumo(4, 'OTRO'), consumo(2, 'MOD A', 'MOD', 1)];
    const ordenados = ordenarConsumoMesa(productos);
    expect(ordenados.map((item) => item.id)).toEqual([1, 3, 2, 4]);
    expect(ordenados.reduce((sum, item) => sum + item.subtotal, 0))
      .toBe(productos.reduce((sum, item) => sum + item.subtotal, 0));
  });

  it('keeps two configurations of the same product separate by persisted ID', () => {
    const productos = [
      consumo(11, 'NACHOS', 'PRO', null, '1'),
      consumo(22, 'NACHOS', 'PRO', null, '2'),
      consumo(23, 'CHICKEN', 'MOD', 22, '2'),
      consumo(12, 'BIRRIA', 'MOD', 11, '1')
    ];
    expect(ordenarConsumoMesa(productos).map((item) => item.id)).toEqual([11, 12, 22, 23]);
    const cuentaDos = productos.filter((item) => item.cuenta === '2');
    expect(ordenarConsumoMesa(cuentaDos).map((item) => item.id)).toEqual([22, 23]);
  });

  it('keeps a modifier visible if its parent is absent from the filtered response', () => {
    const item = consumo(23, 'CHICKEN', 'MOD', 22, '2');
    expect(ordenarConsumoMesa([item])).toEqual([item]);
  });
});
