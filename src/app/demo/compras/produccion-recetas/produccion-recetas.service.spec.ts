import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from 'src/environments/environment';
import { ProduccionRecetasService } from './produccion-recetas.service';

describe('ProduccionRecetasService', () => {
  let service: ProduccionRecetasService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ProduccionRecetasService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('envía solo filtros con valor y conserva identificadores de texto', () => {
    service.consultarHistorial({ fechaInicio: '2026-12-01', fechaFin: '2026-12-28', puntoVenta: ' PL ', numeroOperacion: '0009066', busqueda: '  asiento  ' })
      .subscribe((items) => expect(items[0].numOpe).toBe('0009066'));
    const request = http.expectOne((candidate) => candidate.url === `${environment.apiUrl}/produccion-recetas/historial`);
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys().sort()).toEqual(['busqueda', 'fechaFin', 'fechaInicio', 'numeroOperacion', 'puntoVenta']);
    expect(request.request.params.get('numeroOperacion')).toBe('0009066');
    expect(request.request.params.get('puntoVenta')).toBe('PL');
    request.flush({ exito: true, datos: [{ tipoOperacion: 'PRC', numOpe: '0009066', puntoVenta: 'PL', fechaProceso: '2026-12-27T00:00:00', descripcion: 'Producción', numAsiento: '1226-1625', total: 591209.5457, operador: 'NOBANDO', estadoContable: 'CON_ASIENTO' }] });
  });

  it('omite parámetros opcionales vacíos y rechaza respuestas fallidas', () => {
    service.consultarHistorial({ fechaInicio: '2026-12-01', fechaFin: '', puntoVenta: ' ', busqueda: '' })
      .subscribe({ error: (error: Error) => expect(error.message).toBe('Error de consulta') });
    const request = http.expectOne((candidate) => candidate.url.endsWith('/produccion-recetas/historial'));
    expect(request.request.params.keys()).toEqual(['fechaInicio']);
    request.flush({ exito: false, mensaje: 'Error de consulta', datos: null });
  });

  it('consulta el detalle con el número textual y valida su estructura', () => {
    service.consultarDetalle('0009066').subscribe((data) => expect(data.encabezado.numOpe).toBe('0009066'));
    const request = http.expectOne(`${environment.apiUrl}/produccion-recetas/0009066/detalle`);
    expect(request.request.method).toBe('GET');
    request.flush({ exito: true, datos: { encabezado: { numOpe: '0009066' }, ingredientes: [] } });
  });

  it('consulta consolidado y resumen por parámetros y rechaza enteros inseguros', () => {
    service.consultarProductosConsolidados('0009066').subscribe((items) => expect(items).toEqual([]));
    const products = http.expectOne((candidate) => candidate.url.endsWith('/consolidado-productos'));
    expect(products.request.params.get('numeroOperacion')).toBe('0009066');
    products.flush({ exito: true, datos: [] });

    service.consultarResumenAlmacenes('0009066').subscribe({ error: (error: Error) => expect(error.message).toContain('rango entero seguro') });
    const summary = http.expectOne((candidate) => candidate.url.endsWith('/resumen-almacenes'));
    expect(summary.request.params.get('numeroOperacion')).toBe('0009066');
    summary.flush({ exito: true, datos: [{ codAlmacen: 'A', totalIngredientes: Number.MAX_SAFE_INTEGER + 1, productosDiferentes: 1, recetasDiferentes: 1, procesosDiferentes: 1, puntosVentaDiferentes: 1, costoTotal: 1, porcentajeParticipacion: 100 }] });
  });
});
