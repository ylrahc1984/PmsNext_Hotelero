import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from 'src/environments/environment';
import { AnalisisCostos, AnalisisCostosHistorial } from '../models/analisis-costos.model';
import { AnalisisCostosService } from './analisis-costos.service';

describe('AnalisisCostosService', () => {
  let service: AnalisisCostosService;
  let http: HttpTestingController;

  const analisis: AnalisisCostos = {
    codProducto: '0000000254', nomProducto: null, codLinea: null, nomLinea: null, codCategoria: null, moneda: 'USD', unidadMedida: 'UND',
    cantidadCompras: 0, cantidadProveedores: 0, cantidadRegistros: 0, cantidadRegistrosNoComparables: 0, cantidadComprasComparables: 0,
    cantidadProveedoresComparables: 0, cantidadAdquiridaComparable: null, montoNetoComparable: null, primerPrecio: null, precioAnterior: null,
    ultimoPrecio: null, precioMinimo: null, precioMaximo: null, precioPromedioPonderado: null, fechaPrimeraCompra: null, fechaCompraAnterior: null,
    fechaUltimaCompra: null, codProveedorAnterior: null, nomProveedorAnterior: null, codUltimoProveedor: null, nomUltimoProveedor: null,
    documentoCompraAnterior: null, documentoUltimaCompra: null, facturaUltimaCompra: null, cantidadUltimaCompra: null, montoNetoUltimaCompra: null,
    diasDesdeUltimaCompra: null, variacionMonto: null, variacionPorcentaje: null, variacionPeriodo: null, cantidadVariacionesExtraordinarias: 0,
    tendenciaPrecio: null, variacionSignificativa: false, variacionExtraordinaria: false, requiereRevision: false
  };
  const historial: AnalisisCostosHistorial = {
    codProducto: '0000000254', nomProducto: null, descripcionCompra: null, fechaCompra: '2025-02-01T00:00:00', fechaFactura: null,
    tipoDocumento: null, numeroDocumento: '00012', numeroFactura: null, estadoDocumento: null, orden: null, codProveedor: null, nomProveedor: null,
    codAlmacen: null, unidadMedida: null, cantidad: null, moneda: null, monedaDocumento: null, precioUnitarioRegistrado: null,
    precioUnitarioBruto: null, precioUnitarioNeto: null, precioUnitarioConImpuesto: null, montoBruto: null, montoDescuento: null, montoNeto: null,
    montoImpuesto: null, montoTotal: null, costoUnitarioRegistrado: null, costoRealRegistrado: null, tipoCambio: null, tipoCambioDocumento: null,
    fleteUnitario: null, fleteTotal: null, esComparable: false, estadoRegistro: 'SIN_MONEDA'
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AnalisisCostosService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('no consulta al construirse y omite los filtros no proporcionados', () => {
    http.expectNone(() => true);
    service.consultarAnalisisCostos({}).subscribe((items) => expect(items).toEqual([]));
    const request = http.expectOne(`${environment.apiUrl}/analisis-costos`);
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys()).toEqual([]);
    request.flush({ exito: true, mensaje: 'OK', datos: [] });
  });

  it('usa la URL dinámica configurada para ambos endpoints', () => {
    const original = environment.apiUrl;
    try {
      environment.apiUrl = 'https://hotel.example.test/api';
      const dynamicService = TestBed.runInInjectionContext(() => new AnalisisCostosService());
      dynamicService.consultarAnalisisCostos({}).subscribe();
      dynamicService.consultarHistorialProducto('0001').subscribe();
      const general = http.expectOne('https://hotel.example.test/api/analisis-costos');
      const historial = http.expectOne('https://hotel.example.test/api/analisis-costos/productos/0001/historial');
      expect([general.request.method, historial.request.method]).toEqual(['GET', 'GET']);
      general.flush({ exito: true, mensaje: 'OK', datos: [] });
      historial.flush({ exito: true, mensaje: 'OK', datos: [] });
    } finally {
      environment.apiUrl = original;
    }
  });

  it('envía todos los filtros, conserva códigos con ceros y valores booleanos false y numéricos cero', () => {
    service.consultarAnalisisCostos({
      fechaInicio: '1/2/2025', fechaFin: '31/12/2025', almacen: '0000001', linea: '001', categoria: '002',
      codProducto: '0000000254', codProveedor: '00000016', moneda: 'USD', unidadMedida: '0001',
      busqueda: 'café & té', soloAumentos: false, soloDisminuciones: true, soloAlertas: false,
      porcentajeVariacion: 0, porcentajeAlerta: 0
    }).subscribe();
    const request = http.expectOne((req) => req.url === `${environment.apiUrl}/analisis-costos`);
    expect(request.request.params.keys().sort()).toEqual([
      'almacen', 'busqueda', 'categoria', 'codProducto', 'codProveedor', 'fechaFin', 'fechaInicio', 'linea',
      'moneda', 'porcentajeAlerta', 'porcentajeVariacion', 'soloAlertas', 'soloAumentos', 'soloDisminuciones', 'unidadMedida'
    ].sort());
    expect(request.request.params.get('fechaInicio')).toBe('01/02/2025');
    expect(request.request.params.get('fechaFin')).toBe('31/12/2025');
    expect(request.request.params.get('almacen')).toBe('0000001');
    expect(request.request.params.get('linea')).toBe('001');
    expect(request.request.params.get('categoria')).toBe('002');
    expect(request.request.params.get('codProducto')).toBe('0000000254');
    expect(request.request.params.get('codProveedor')).toBe('00000016');
    expect(request.request.params.get('unidadMedida')).toBe('0001');
    expect(request.request.params.get('moneda')).toBe('USD');
    expect(request.request.params.get('busqueda')).toBe('café & té');
    expect(request.request.params.get('soloAumentos')).toBe('false');
    expect(request.request.params.get('soloDisminuciones')).toBe('true');
    expect(request.request.params.get('soloAlertas')).toBe('false');
    expect(request.request.params.get('porcentajeVariacion')).toBe('0');
    expect(request.request.params.get('porcentajeAlerta')).toBe('0');
    request.flush({ exito: true, mensaje: 'OK', datos: [] });
  });

  it('omite filtros vacíos, pero no los valores false ni cero proporcionados', () => {
    service.consultarAnalisisCostos({
      fechaInicio: '', fechaFin: undefined, almacen: '', codProducto: '', busqueda: '',
      soloDisminuciones: false, porcentajeVariacion: 0
    }).subscribe();
    const request = http.expectOne((req) => req.url.endsWith('/analisis-costos'));
    expect(request.request.params.keys().sort()).toEqual(['porcentajeVariacion', 'soloDisminuciones']);
    expect(request.request.params.get('soloDisminuciones')).toBe('false');
    expect(request.request.params.get('porcentajeVariacion')).toBe('0');
    request.flush({ exito: true, mensaje: 'OK', datos: [] });
  });

  it('conserva filas de una misma clave de producto con moneda o unidad diferentes y no transforma nulos', () => {
    const datos: AnalisisCostos[] = [
      analisis,
      { ...analisis, moneda: 'EUR', ultimoPrecio: 0, tendenciaPrecio: 'SIN_COMPARACION' },
      { ...analisis, unidadMedida: 'KG', ultimoPrecio: 12.5, tendenciaPrecio: 'ESTABLE' }
    ];
    service.consultarAnalisisCostos({}).subscribe((items) => expect(items).toEqual(datos));
    http.expectOne((req) => req.url.endsWith('/analisis-costos')).flush({ exito: true, mensaje: 'OK', datos });
  });

  it('codifica el producto y envía solo los filtros de historial bajo demanda', () => {
    http.expectNone(() => true);
    service.consultarHistorialProducto('000/001', {
      fechaInicio: '1/2/2025', fechaFin: '31/12/2025', almacen: '0000001',
      codProveedor: '00000016', moneda: 'USD', unidadMedida: '0001'
    }).subscribe((items) => expect(items).toEqual([]));
    const request = http.expectOne((req) => req.url === `${environment.apiUrl}/analisis-costos/productos/000%2F001/historial`);
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys().sort()).toEqual(['almacen', 'codProveedor', 'fechaFin', 'fechaInicio', 'moneda', 'unidadMedida']);
    expect(request.request.params.get('fechaInicio')).toBe('01/02/2025');
    expect(request.request.params.get('fechaFin')).toBe('31/12/2025');
    expect(request.request.params.get('almacen')).toBe('0000001');
    expect(request.request.params.get('codProveedor')).toBe('00000016');
    expect(request.request.params.get('moneda')).toBe('USD');
    expect(request.request.params.get('unidadMedida')).toBe('0001');
    request.flush({ exito: true, mensaje: 'OK', datos: [] });
  });

  it('mantiene ceros iniciales y permite historial sin filtros ni consultas adicionales', () => {
    service.consultarHistorialProducto('0000000254').subscribe();
    const request = http.expectOne(`${environment.apiUrl}/analisis-costos/productos/0000000254/historial`);
    expect(request.request.params.keys()).toEqual([]);
    request.flush({ exito: true, mensaje: 'OK', datos: [] });
    http.expectNone(() => true);
  });

  it('conserva registros no comparables, fechas, códigos y valores nulos del historial', () => {
    const datos = [historial];
    service.consultarHistorialProducto('0000000254').subscribe((items) => expect(items).toEqual(datos));
    http.expectOne((req) => req.url.endsWith('/historial')).flush({ exito: true, mensaje: 'OK', datos });
  });

  it('rechaza un código vacío y fechas inválidas sin emitir solicitudes', () => {
    expect(() => service.consultarHistorialProducto('  ')).toThrowError('El código de producto es obligatorio.');
    expect(() => service.consultarAnalisisCostos({ fechaInicio: '2025-01-01' })).toThrowError('Las fechas deben tener el formato dd/MM/yyyy.');
    expect(() => service.consultarHistorialProducto('0001', { fechaFin: '31/02/2025' })).toThrowError('Las fechas deben tener el formato dd/MM/yyyy.');
    http.expectNone(() => true);
  });

  it('propaga rechazos y respuestas inválidas de ambos endpoints', () => {
    service.consultarAnalisisCostos({}).subscribe({ error: (error: Error) => expect(error.message).toBe('Consulta rechazada') });
    http.expectOne((req) => req.url.endsWith('/analisis-costos')).flush({ exito: false, mensaje: 'Consulta rechazada', datos: [] });
    service.consultarHistorialProducto('0001').subscribe({ error: (error: Error) => expect(error.message).toBe('La consulta no devolvió una respuesta válida.') });
    http.expectOne((req) => req.url.endsWith('/historial')).flush({ exito: true, mensaje: 'OK', datos: null });
  });
});
