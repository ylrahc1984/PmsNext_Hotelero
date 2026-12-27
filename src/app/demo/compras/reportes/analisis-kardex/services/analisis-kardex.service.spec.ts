import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from 'src/environments/environment';
import { KardexAnalisis } from '../models/analisis-kardex.model';
import { AnalisisKardexService } from './analisis-kardex.service';

describe('AnalisisKardexService', () => {
  let service: AnalisisKardexService;
  let http: HttpTestingController;
  const data = { resumen: { codProducto: '0001198' }, movimientos: [], resumenPorTipo: [], evolucionDiaria: [] } as KardexAnalisis;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AnalisisKardexService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('envía los cuatro parámetros exactos a la URL configurada y conserva ceros iniciales', () => {
    service.consultar({ codAlmacen: 'PRINCIP', codProducto: '0001198', fechaInicial: '2026-12-01', fechaFinal: '2026-12-23' })
      .subscribe((result) => expect(result).toBe(data));
    const request = http.expectOne((candidate) => candidate.url === `${environment.apiUrl}/analisis-kardex`);
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys().sort()).toEqual(['codAlmacen', 'codProducto', 'fechaFinal', 'fechaInicial']);
    expect(request.request.params.get('codProducto')).toBe('0001198');
    expect(request.request.params.get('codAlmacen')).toBe('PRINCIP');
    expect(request.request.params.get('fechaInicial')).toBe('2026-12-01');
    expect(request.request.params.get('fechaFinal')).toBe('2026-12-23');
    request.flush({ exito: true, mensaje: 'OK', datos: data });
  });

  it('entrega los cuatro conjuntos vacíos y rechaza una respuesta incompleta', () => {
    service.consultar({ codAlmacen: 'A', codProducto: '1', fechaInicial: '2026-12-01', fechaFinal: '2026-12-01' })
      .subscribe((result) => expect(result.evolucionDiaria).toEqual([]));
    http.expectOne(`${environment.apiUrl}/analisis-kardex?codAlmacen=A&codProducto=1&fechaInicial=2026-12-01&fechaFinal=2026-12-01`)
      .flush({ exito: true, mensaje: 'OK', datos: data });
    service.consultar({ codAlmacen: 'A', codProducto: '1', fechaInicial: '2026-12-01', fechaFinal: '2026-12-01' })
      .subscribe({ error: (error: Error) => expect(error.message).toContain('Kardex válido') });
    http.expectOne((candidate) => candidate.url.endsWith('/analisis-kardex')).flush({ exito: true, mensaje: 'OK', datos: { resumen: data.resumen } });
  });

  it('muestra el mensaje de rechazo del backend', () => {
    service.consultar({ codAlmacen: 'A', codProducto: '1', fechaInicial: '2026-12-01', fechaFinal: '2026-12-01' })
      .subscribe({ error: (error: Error) => expect(error.message).toBe('Reinicio de inventario') });
    http.expectOne((candidate) => candidate.url.endsWith('/analisis-kardex')).flush({ exito: false, mensaje: 'Reinicio de inventario', datos: null });
  });
});
