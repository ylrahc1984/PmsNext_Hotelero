import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { RecepcionFacturasService } from './recepcion-facturas.service';

describe('RecepcionFacturasService', () => {
  it('envía el rango de fechas y los filtros con los nombres que recibe la API', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), RecepcionFacturasService] });
    const service = TestBed.inject(RecepcionFacturasService);
    const http = TestBed.inject(HttpTestingController);

    service.getFacturas({
      Modo: 1, fechaInicio: '2026-12-01', fechaFinal: '2026-12-22',
      proveedor: 'Hotel', numeroFactura: '123', tipoDocumento: 'CMP',
      pageNumber: 1, pageSize: 10
    }).subscribe();

    const request = http.expectOne(req => req.method === 'GET' && req.url.endsWith('/compras'));
    expect(request.request.params.get('FechaIni')).toBe('2026-12-01');
    expect(request.request.params.get('FechaFin')).toBe('2026-12-22');
    expect(request.request.params.get('Nombre')).toBe('Hotel');
    expect(request.request.params.get('NumFactura')).toBe('123');
    expect(request.request.params.get('TipDocu')).toBe('CMP');
    expect(request.request.params.has('fechaInicio')).toBeFalse();
    expect(request.request.params.has('fechaFinal')).toBeFalse();
    request.flush({ data: [], pageNumber: 1, pageSize: 10, totalRecords: 0 });
    http.verify();
  });
});
