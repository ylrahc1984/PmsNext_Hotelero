import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActividadReservaConsultaService } from './actividad-reserva-consulta.service';

describe('ActividadReservaConsultaService', () => {
  it('construye parámetros de consulta sin filtros ausentes y conserva idDesglose como texto', () => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    const service = TestBed.inject(ActividadReservaConsultaService);
    const http = TestBed.inject(HttpTestingController);
    service.listar({ fechaInicio: '2026-12-01', fechaFin: '2026-12-21', idDesglose: '00001', estado: 'CAN' }).subscribe();
    const request = http.expectOne(req => req.url.endsWith('/actividades/reservas'));
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('fechaInicio')).toBe('2026-12-01');
    expect(request.request.params.get('fechaFin')).toBe('2026-12-21');
    expect(request.request.params.get('idDesglose')).toBe('00001');
    expect(request.request.params.get('estado')).toBe('CAN');
    expect(request.request.params.has('page')).toBeFalse();
    expect(request.request.params.has('idServicio')).toBeFalse();
    request.flush([]); http.verify();
  });
});
