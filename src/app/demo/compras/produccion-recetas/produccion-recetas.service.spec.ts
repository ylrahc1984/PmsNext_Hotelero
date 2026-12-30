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

  it('conserva una simulación contable con errores funcionales y envía solo el contexto', () => {
    const solicitud = { numeroOperacion: '0009075', puntoVenta: 'BP', fecha: '2026-12-29', empresa: 'HESTAB' };
    service.simularAsiento(solicitud).subscribe((result) => {
      expect(result.exito).toBeFalse();
      expect(result.incidencias.length).toBe(1);
    });
    const request = http.expectOne(`${environment.apiUrl}/produccion-recetas/asiento/simular`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(solicitud);
    request.flush({ exito: false, mensaje: 'Con incidencias', puedeConfirmar: false,
      resumen: { ...solicitud, fechaProduccion: solicitud.fecha, estado: 'CON_ERRORES' },
      detalle: [], distribucion: [], incidencias: [{ codigo: 'CUENTA_INEXISTENTE' }] });
  });

  it('envía el modo de prueba explícito sin cuentas ni importes', () => {
    const solicitud = { numeroOperacion: '0009075', puntoVenta: 'BP', fecha: '2026-12-29', empresa: 'HESTAB', modoPrueba: true };
    service.confirmarAsiento(solicitud).subscribe((result) => expect(result.estado).toBe('REVERTIDO'));
    const request = http.expectOne(`${environment.apiUrl}/produccion-recetas/asiento/confirmar`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(solicitud);
    request.flush({ exito: true, numeroOperacion: solicitud.numeroOperacion, puntoVenta: solicitud.puntoVenta,
      fechaProduccion: solicitud.fecha, empresa: solicitud.empresa, esPrueba: true, estado: 'REVERTIDO' });
  });

  it('consulta el consolidado y el resumen del período con el mismo alcance', () => {
    const filtros = { fechaInicio: '2026-12-01', fechaFin: '2026-12-29', puntoVenta: ' PL ', almacen: ' INVPP03 ' };
    service.consultarConsolidadoPeriodo(filtros).subscribe((items) => expect(items).toEqual([]));
    service.consultarResumenPeriodo(filtros).subscribe((items) => expect(items).toEqual([]));
    for (const endpoint of ['consolidado-productos', 'resumen-almacenes']) {
      const request = http.expectOne((candidate) => candidate.url.endsWith(`/produccion-recetas/${endpoint}`));
      expect(request.request.method).toBe('GET');
      expect(request.request.params.keys().sort()).toEqual(['almacen', 'fechaFin', 'fechaInicio', 'puntoVenta']);
      expect(request.request.params.get('puntoVenta')).toBe('PL');
      expect(request.request.params.get('almacen')).toBe('INVPP03');
      request.flush({ exito: true, datos: [] });
    }
  });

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

  it('consulta estado diario solo por fecha, sin filtrar puntos de venta', () => {
    service.consultarEstadoDiario('2026-12-28').subscribe((items) => expect(items[0].numOpe).toBe('0009075'));
    const request = http.expectOne((candidate) => candidate.url.endsWith('/produccion-recetas/estado-diario'));
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys()).toEqual(['fecha']);
    expect(request.request.params.get('fecha')).toBe('2026-12-28');
    request.flush({ exito: true, datos: [{ puntoVenta: 'BP', numOpe: '0009075', totalListasPrincipales: 1, totalConfiguraciones: 1, recetasConfiguradas: 2, almacenesConfigurados: 1, totalIngredientes: 2, productosDiferentes: 2, almacenesUtilizados: 1 }] });
  });

  it('consulta consumos con punto de venta y fecha sin transformar códigos', () => {
    service.consultarConsumos('PL', '2026-12-29').subscribe((items) => expect(items).toEqual([]));
    const request = http.expectOne((candidate) => candidate.url.endsWith('/produccion-recetas/consumos'));
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys().sort()).toEqual(['fecha', 'puntoVenta']);
    expect(request.request.params.get('puntoVenta')).toBe('PL');
    request.flush([]);
  });

  it('simula con el contexto y conserva las cinco secciones del resultado', () => {
    service.simularProduccion({ puntoVenta: 'PL', fecha: '2026-12-29' }).subscribe((result) => {
      expect(result.resumen.puntoVenta).toBe('PL');
      expect(result.ingredientes).toEqual([]);
      expect(result.incidencias).toEqual([]);
      expect(result.productosConsolidados).toEqual([]);
      expect(result.almacenes).toEqual([]);
    });
    const request = http.expectOne((candidate) => candidate.url.endsWith('/produccion-recetas/simular'));
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ puntoVenta: 'PL', fecha: '2026-12-29' });
    request.flush({ exito: true, mensaje: 'Simulación ejecutada', puedeConfirmar: true, requiereAceptarAdvertencias: false,
      requiereAutorizarSinDescargo: true, resumen: { puntoVenta: 'PL', fechaProceso: '2026-12-29', lineasOrigen: 0,
      consumosConsolidados: 0, recetasDiferentes: 0, ingredientesCalculados: 0, productosDiferentes: 0, ingredientesDirectos: 0, ingredientesSubrecetas: 0,
        ingredientesNivel1: 0, ingredientesNivel2: 0, ingredientesNivel3OMas: 0, ingredientesSinCosto: 0,
        ingredientesAsignados: 0, ingredientesSinAlmacen: 0, almacenesDiferentes: 0, nivelMaximoExpansion: 0, totalErrores: 0, totalAdvertencias: 0 },
      ingredientes: [], incidencias: [], productosConsolidados: [], almacenes: [] });
  });

  it('envía la confirmación solo con los campos permitidos y exige respuesta completa', () => {
    const payload = { puntoVenta: 'PL', fecha: '2026-12-29', descripcion: 'Producción PL', aceptarAdvertencias: false, permitirSinDescargo: false, modoPrueba: true };
    service.confirmarProduccion(payload).subscribe((result) => expect(result.estado).toBe('REVERTIDO'));
    const request = http.expectOne((candidate) => candidate.url.endsWith('/produccion-recetas/confirmar'));
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);
    request.flush({ tipoOperacion: 'PRC', numeroOperacion: '0000001', puntoVenta: 'PL', fechaProceso: '2026-12-29', lineasDetalle: 0, totalRegistrado: 0, advertencias: 0, esPrueba: true, estado: 'REVERTIDO' });
  });

  it('envía la anulación definitiva con ceros iniciales y sin datos contables', () => {
    const payload = { numeroOperacion: '0009078', puntoVenta: 'PL', fecha: '2026-12-29', modoPrueba: false };
    service.anularProduccion(payload).subscribe((result) => expect(result.estado).toBe('ANULADO'));
    const request = http.expectOne((candidate) => candidate.url.endsWith('/produccion-recetas/anular'));
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);
    request.flush({ tipoOperacion: 'PRC', numeroOperacion: '0009078', puntoVenta: 'PL', fechaProceso: '2026-12-29',
      lineasDetalle: 12, totalEncabezado: null, totalDetalle: 461290.3255, esPrueba: false, estado: 'ANULADO' });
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
