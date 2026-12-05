import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from 'src/environments/environment';
import { ControlPrepagosService } from './control-prepagos.service';

describe('ControlPrepagosService', () => {
  let service: ControlPrepagosService;
  let http: HttpTestingController;
  const base = `${(environment.apiUrl ?? '').toString().replace(/\/+$/, '')}/reservas/control-prepagos`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ControlPrepagosService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('preserva estados vacíos, false y cero sin enviar filtros omitidos', () => {
    service.obtenerDetalle({ fechaInicial: '2026-12-05', estados: '', incluirVencidos: false, saldoMinimo: 0, codAgencia: '' }).subscribe();
    const request = http.expectOne(candidate => candidate.url === `${base}/detalle`);
    expect(request.request.params.get('fechaInicial')).toBe('2026-12-05');
    expect(request.request.params.get('estados')).toBe('');
    expect(request.request.params.get('incluirVencidos')).toBe('false');
    expect(request.request.params.get('saldoMinimo')).toBe('0');
    expect(request.request.params.has('codAgencia')).toBeFalse();
    request.flush([]);
  });

  it('consulta los cuatro recursos sin transformar el contrato', () => {
    service.obtenerAgencias({ moneda: 'COL' }).subscribe();
    const agencies = http.expectOne(candidate => candidate.url === `${base}/agencias`);
    expect(agencies.request.params.get('moneda')).toBe('COL');
    agencies.flush([]);
    service.obtenerIndicadores({ estadoPago: 'TODAS' }).subscribe();
    const indicators = http.expectOne(candidate => candidate.url === `${base}/indicadores`);
    expect(indicators.request.params.get('estadoPago')).toBe('TODAS');
    indicators.flush([]);
    service.obtenerHistorial('EE260160851').subscribe();
    http.expectOne(`${base}/EE260160851/historial`).flush([]);
  });
});
