import { NotaPedidoRestauranteComandaDetalle } from '../services/nota-pedido-restaurante.service';
import { RestaurantCommandPrintBuilder, RestaurantCommandPrintData } from './restaurant-command-print.builder';

describe('RestaurantCommandPrintBuilder modifiers', () => {
  const builder = new RestaurantCommandPrintBuilder();
  const detail = (values: Partial<NotaPedidoRestauranteComandaDetalle>): NotaPedidoRestauranteComandaDetalle => ({
    ppV08_NomProducto: 'NACHOS LOCOS', ppV08_Grupo: 'ALIMENTOS', ppV08_Cantidad: 1,
    ppV08_Tiempo: '2', ppV08_Comentario: null, ppV07_CodVendedor: 'MESERO',
    ppV08_Precio: 10000, ppV07_Comentario: null, ...values
  });
  const print = (detalles: NotaPedidoRestauranteComandaDetalle[]): string => builder.build({
    destino: 'COCINA', tipoDocumento: 'ORIGINAL', documento: { TIPO: 'RR', SERIE: '001', NUMERODOC: '123' },
    puntoVenta: 'REST', salon: 'SALON', mesa: '12', mesero: 'MESERO', fechaPedido: '08/12/2026',
    detalles, fechaImpresion: new Date(2026, 11, 8, 12, 0)
  } satisfies RestaurantCommandPrintData).join('');

  it('preserves the legacy product format when hierarchy fields are absent', () => {
    const receipt = print([detail({ ppV08_NomProducto: 'GOLDEN FISH TACOS' })]);
    expect(receipt).toContain('1 x GOLDEN FISH TACOS');
    expect(receipt).not.toContain('+ 1 GOLDEN FISH TACOS');
  });

  it('prints modifiers below one parent with their backend quantities and a parent comment', () => {
    const receipt = print([
      detail({ ppV08_ID: 10, ppV08_TipoItem: 'PRO', ppV08_Cantidad: 2, ppV08_Comentario: 'Sin Cebolla' }),
      detail({ ppV08_ID: 11, ppV08_TipoItem: 'MOD', ppV08_IdPadre: 10, ppV08_NomProducto: 'CHICKEN', ppV08_Cantidad: 2, ppV08_Grupo: 'BEBIDAS' }),
      detail({ ppV08_ID: 12, ppV08_TipoItem: 'MOD', ppV08_IdPadre: 10, ppV08_NomProducto: 'BIRRIA BEEF', ppV08_Cantidad: 2 })
    ]);
    expect(receipt).toContain('2 x NACHOS LOCOS');
    expect(receipt).toContain('   + 2 CHICKEN');
    expect(receipt).toContain('   + 2 BIRRIA BEEF');
    expect(receipt.indexOf('2 x NACHOS LOCOS')).toBeLessThan(receipt.indexOf('+ 2 CHICKEN'));
    expect(receipt.indexOf('+ 2 CHICKEN')).toBeLessThan(receipt.indexOf('+ 2 BIRRIA BEEF'));
    expect(receipt.indexOf('+ 2 BIRRIA BEEF')).toBeLessThan(receipt.indexOf('NOTA: Sin Cebolla'));
    expect((receipt.match(/TIEMPO: 2/g) ?? []).length).toBe(1);
  });

  it('keeps identical dishes separate by persisted parent ID and preserves their comments', () => {
    const receipt = print([
      detail({ ppV08_ID: 20, ppV08_TipoItem: 'PRO', ppV08_Cantidad: 2, ppV08_Comentario: 'Sin Cebolla' }),
      detail({ ppV08_ID: 21, ppV08_TipoItem: 'MOD', ppV08_IdPadre: 20, ppV08_NomProducto: 'CHICKEN', ppV08_Cantidad: 2 }),
      detail({ ppV08_ID: 30, ppV08_TipoItem: 'PRO', ppV08_Comentario: 'Sin Tomate' }),
      detail({ ppV08_ID: 31, ppV08_TipoItem: 'MOD', ppV08_IdPadre: 30, ppV08_NomProducto: 'CHICKEN' })
    ]);
    expect(receipt.indexOf('+ 2 CHICKEN')).toBeLessThan(receipt.indexOf('NOTA: Sin Cebolla'));
    expect(receipt.indexOf('NOTA: Sin Cebolla')).toBeLessThan(receipt.indexOf('1 x NACHOS LOCOS'));
    expect(receipt.indexOf('1 x NACHOS LOCOS')).toBeLessThan(receipt.indexOf('+ 1 CHICKEN'));
    expect(receipt.indexOf('+ 1 CHICKEN')).toBeLessThan(receipt.indexOf('NOTA: Sin Tomate'));
  });

  it('prints an orphan modifier visibly instead of dropping it', () => {
    const receipt = print([detail({ ppV08_ID: 41, ppV08_TipoItem: 'MOD', ppV08_IdPadre: 40, ppV08_NomProducto: 'CHICKEN' })]);
    expect(receipt).toContain('   + 1 CHICKEN');
    expect(receipt).toContain('PADRE NO DISPONIBLE');
  });
});
