import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { QzPrintService } from 'src/app/core/services/qz-print.service';
import { RestaurantePedidoItem } from '../interfaces/restaurante-pedido-item.interface';
import { NotaPedidoRestauranteComandaDetalle, NotaPedidoRestauranteService } from '../services/nota-pedido-restaurante.service';
import { RestaurantCommandPrintBuilder } from './restaurant-command-print.builder';
import { RestaurantCommandPrintService } from './restaurant-command-print.service';

describe('RestaurantCommandPrintService builder reuse', () => {
  it('uses the same builder for automatic process 110 and reprint process 111', async () => {
    const item: NotaPedidoRestauranteComandaDetalle = {
      ppV08_NomProducto: 'NACHOS', ppV08_Grupo: 'ALIMENTOS', ppV08_Cantidad: 1, ppV08_Tiempo: '2',
      ppV08_Comentario: null, ppV07_CodVendedor: 'MESERO', ppV08_Precio: 10000, ppV07_Comentario: null,
      ppV08_ID: 1, ppV08_TipoItem: 'PRO'
    };
    const pending = jasmine.createSpy('obtenerComandaPendiente').and.returnValue(of({ alimentos: [item], bebidas: [], respuesta: 'OK' }));
    const reprint = jasmine.createSpy('obtenerComandaReimpresion').and.returnValue(of({ alimentos: [item], bebidas: [], respuesta: 'OK' }));
    const printRaw = jasmine.createSpy('printRaw').and.resolveTo();
    TestBed.configureTestingModule({ providers: [
      RestaurantCommandPrintService,
      RestaurantCommandPrintBuilder,
      { provide: NotaPedidoRestauranteService, useValue: { obtenerComandaPendiente: pending, obtenerComandaReimpresion: reprint } },
      { provide: QzPrintService, useValue: { getAvailablePrinters: () => Promise.resolve(['COCINA']), printRaw } }
    ] });
    const service = TestBed.inject(RestaurantCommandPrintService);
    const builder = TestBed.inject(RestaurantCommandPrintBuilder);
    const build = spyOn(builder, 'build').and.callThrough();
    const context = {
      documento: { TIPO: 'RR', SERIE: '001', NUMERODOC: '123' }, pntVta: 'REST', codArea: 'A',
      numMesa: '12', fecha: '08/12/2026', exonerado: 0, salon: 'SALON', mesero: 'MESERO'
    };

    await service.dispatchPending({ ...context, nuevosItems: [{ grupo: 'ALIMENTOS' } as RestaurantePedidoItem] });
    await service.reprint({ ...context, gruposActuales: ['ALIMENTOS'] });

    expect(pending).toHaveBeenCalledTimes(1);
    expect(reprint).toHaveBeenCalledTimes(1);
    expect(build).toHaveBeenCalledTimes(2);
    expect(build.calls.argsFor(0)[0].tipoDocumento).toBe('ORIGINAL');
    expect(build.calls.argsFor(1)[0].tipoDocumento).toBe('REIMPRESION');
    expect(printRaw).toHaveBeenCalledTimes(2);
  });
});
