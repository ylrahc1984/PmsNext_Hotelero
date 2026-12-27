import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AnalisisInventarioService } from './analisis-inventario.service';

describe('AnalisisInventarioService', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] }));

  it('envía solo los filtros indicados y conserva códigos con ceros iniciales', () => {
    const service = TestBed.inject(AnalisisInventarioService);
    const http = TestBed.inject(HttpTestingController);
    service.consultarInventario({ almacen: '0000001', codProveedor: '00000016', soloConExistencia: true, fechaCorte: '1/2/2025' }).subscribe((items) => expect(items).toEqual([]));
    const request = http.expectOne((req) => req.url.endsWith('/analisis-inventario'));
    expect(request.request.params.get('almacen')).toBe('0000001');
    expect(request.request.params.get('codProveedor')).toBe('00000016');
    expect(request.request.params.get('soloConExistencia')).toBe('true');
    expect(request.request.params.get('fechaCorte')).toBe('01/02/2025');
    expect(request.request.params.has('diasInmovilizado')).toBeFalse();
    request.flush({ exito: true, mensaje: '', datos: [] });
    http.verify();
  });

  it('codifica el segmento del producto y no consulta proveedores hasta invocar el método', () => {
    const service = TestBed.inject(AnalisisInventarioService);
    const http = TestBed.inject(HttpTestingController);
    http.expectNone(() => true);
    service.consultarProveedoresProducto('ABC/001', '31/01/2025').subscribe((items) => expect(items).toEqual([]));
    const request = http.expectOne((req) => req.url.endsWith('/productos/ABC%2F001/proveedores'));
    expect(request.request.params.get('fechaCorte')).toBe('31/01/2025');
    request.flush({ exito: true, mensaje: '', datos: [] });
    http.verify();
  });
});
