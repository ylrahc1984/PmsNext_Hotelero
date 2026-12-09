import { RestaurantPrecheckPrintBuilder, RestaurantPrecheckPrintData } from './restaurant-precheck-print.builder';
import { NotaPedidoRestauranteDetalle } from '../services/nota-pedido-restaurante.service';

describe('RestaurantPrecheckPrintBuilder', () => {
  it('prints and converts the final total instead of granTotal', () => {
    const builder = new RestaurantPrecheckPrintBuilder();
    const commands = builder.build(makePrintData()).join('');

    expect(commands).toContain('110.00 COL');
    expect(commands).toContain('0.22 USD');
  });

  it('keeps traditional products and responses without hierarchy unchanged', () => {
    const data = makePrintData();
    data.detalles = [detail({ ppV08_ID: 1, ppV08_NomProducto: 'CAFE', ppV08_Cantidad: 2, ppV08_Precio: 3000 })];

    const lines = printLines(data);
    expect(lines.some((line) => line.includes('2 x CAFE') && line.includes('3,000.00 COL'))).toBeTrue();
    expect(lines.some((line) => line.includes('+ 2 CAFE'))).toBeFalse();
  });

  it('places one or several modifiers immediately below the parent with each amount once', () => {
    const data = makePrintData();
    data.detalles = [
      detail({ ppV08_ID: 10, ppV08_TipoItem: 'PRO', ppV08_NomProducto: 'NACHOS LOCOS', ppV08_Cantidad: 2, ppV08_Precio: 24600 }),
      detail({ ppV08_ID: 11, ppV08_TipoItem: 'MOD', ppV08_IdPadre: 10, ppV08_NomProducto: 'CHICKEN', ppV08_Cantidad: 2, ppV08_Precio: 4920 }),
      detail({ ppV08_ID: 12, ppV08_TipoItem: 'MOD', ppV08_IdPadre: 10, ppV08_NomProducto: 'BIRRIA BEEF', ppV08_Cantidad: 2, ppV08_Precio: 6150 })
    ];

    const lines = printLines(data);
    const parent = lines.findIndex((line) => line.includes('2 x NACHOS LOCOS'));
    expect(lines[parent]).toContain('24,600.00 COL');
    expect(lines[parent + 1]).toContain('  + 2 CHICKEN');
    expect(lines[parent + 1]).toContain('4,920.00 COL');
    expect(lines[parent + 2]).toContain('  + 2 BIRRIA BEEF');
    expect(lines[parent + 2]).toContain('6,150.00 COL');
    expect(lines.filter((line) => line.includes('4,920.00 COL')).length).toBe(1);
    expect(lines.filter((line) => line.includes('6,150.00 COL')).length).toBe(1);
  });

  it('keeps configurations of the same dish independent and preserves parent order', () => {
    const data = makePrintData();
    data.detalles = [
      detail({ ppV08_ID: 21, ppV08_TipoItem: 'MOD', ppV08_IdPadre: 20, ppV08_NomProducto: 'CHICKEN', ppV08_Precio: 2000 }),
      detail({ ppV08_ID: 10, ppV08_TipoItem: 'PRO', ppV08_NomProducto: 'NACHOS LOCOS', ppV08_Comentario: 'Sin cebolla' }),
      detail({ ppV08_ID: 11, ppV08_TipoItem: 'MOD', ppV08_IdPadre: 10, ppV08_NomProducto: 'BIRRIA BEEF', ppV08_Precio: 3000 }),
      detail({ ppV08_ID: 20, ppV08_TipoItem: 'PRO', ppV08_NomProducto: 'NACHOS LOCOS', ppV08_Comentario: 'Sin tomate' })
    ];

    const lines = printLines(data);
    const parents = lines.flatMap((line, index) => line.includes('1 x NACHOS LOCOS') ? [index] : []);
    expect(parents.length).toBe(2);
    expect(lines[parents[0] + 1]).toContain('+ 1 BIRRIA BEEF');
    expect(lines[parents[0] + 2]).toContain('Nota: Sin cebolla');
    expect(lines[parents[1] + 1]).toContain('+ 1 CHICKEN');
    expect(lines[parents[1] + 2]).toContain('Nota: Sin tomate');
  });

  it('retains orphan modifiers and their individual amounts', () => {
    const data = makePrintData();
    data.detalles = [
      detail({ ppV08_ID: 31, ppV08_TipoItem: 'MOD', ppV08_IdPadre: 30, ppV08_NomProducto: 'CHICKEN', ppV08_Precio: 2000 }),
      detail({ ppV08_ID: 40, ppV08_TipoItem: 'PRO', ppV08_NomProducto: 'CAFE', ppV08_Precio: 3000 })
    ];

    const lines = printLines(data);
    expect(lines.findIndex((line) => line.includes('+ 1 CHICKEN'))).toBeLessThan(lines.findIndex((line) => line.includes('1 x CAFE')));
    expect(lines.filter((line) => line.includes('2,000.00 COL')).length).toBe(1);
  });

  it('preserves the existing tip, total and currency conversion with modifiers', () => {
    const data = makePrintData();
    data.detalles = [
      detail({ ppV08_ID: 10, ppV08_TipoItem: 'PRO', ppV08_Precio: 80 }),
      detail({ ppV08_ID: 11, ppV08_TipoItem: 'MOD', ppV08_IdPadre: 10, ppV08_NomProducto: 'CHICKEN', ppV08_Precio: 20 })
    ];

    const lines = printLines(data);
    expect(lines.some((line) => line.includes('Propina') && line.includes('10.00 COL'))).toBeTrue();
    expect(lines.filter((line) => line === '110.00 COL').length).toBe(1);
    expect(lines.some((line) => line.includes('TOTAL USD') && line.includes('0.22 USD'))).toBeTrue();
  });
});

function printLines(data: RestaurantPrecheckPrintData): string[] {
  return new RestaurantPrecheckPrintBuilder().build(data).join('').split('\n');
}

function detail(overrides: Partial<NotaPedidoRestauranteDetalle>): NotaPedidoRestauranteDetalle {
  return {
    ppV08_ID: 1,
    ppV08_Cantidad: 1,
    ppV08_NomProducto: 'NACHOS LOCOS',
    ppV08_CodProducto: 'NACHOS',
    ppV08_Precio: 1000,
    ppV08_Moneda: 'COL',
    ...overrides
  } as NotaPedidoRestauranteDetalle;
}

function makePrintData(): RestaurantPrecheckPrintData {
  return {
    empresa: { nombre: 'Restaurant' },
    puntoVenta: 'Restaurant',
    salon: 'Main',
    mesa: '1',
    mesero: 'Waiter',
    nota: {
      tipo: 'NP',
      serie: '001',
      numero: '1',
      fecha: '31/07/2026'
    },
    cuenta: 0,
    moneda: 'COL',
    tipoCambio: {
      monedaBase: 'COL',
      monedaReferencia: 'USD',
      compra: 500,
      venta: 520
    },
    detalles: [],
    totales: {
      subtotal: 80,
      subtotalneto: 80,
      impuestos: 20,
      total: 100,
      granTotal: 80
    },
    totalPropina: 10,
    impresoPor: 'Operator',
    fechaImpresion: new Date(2026, 6, 31)
  };
}
