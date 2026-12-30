import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import Swal from 'sweetalert2';
import { EmpresaContextService } from 'src/app/core/services/empresa-context.service';
import { ResultadoAsientoReceta, SimulacionAsientoReceta } from '../produccion-recetas.models';
import { ProduccionRecetasService } from '../produccion-recetas.service';
import { ProduccionRecetasAsientoComponent } from './produccion-recetas-asiento.component';

describe('ProduccionRecetasAsientoComponent', () => {
  const queryParams = {
    puntoVentaProduccion: 'BP', fechaProduccion: '2026-12-29',
    fechaInicio: '2026-12-01', fechaFin: '2026-12-29', puntoVenta: 'PL',
    busqueda: 'BAR', orden: 'fechaProceso', direccion: '-1', pagina: '2', filas: '10'
  };
  const sim: SimulacionAsientoReceta = {
    exito: true, mensaje: '', puedeConfirmar: true,
    resumen: { numeroOperacion: '0009075', puntoVenta: 'BP', fechaProduccion: '2026-12-29',
      empresa: 'HESTAB', asientoActual: null, moneda: 'COL', tipoCambio: 437,
      costoProduccion: 31862.3399, costoDetalle: 31862.3399, totalDebe: 31862.3399,
      totalHaber: 31862.3399, diferencia: 0, totalIngredientes: 98, totalCuentas: 4,
      totalLineasAsiento: 4, totalErrores: 0, puedeConfirmar: true, estado: 'CUADRADO' },
    detalle: [], incidencias: [], distribucion: []
  };
  const result: ResultadoAsientoReceta = {
    exito: true, mensaje: '', numeroOperacion: '0009075', puntoVenta: 'BP',
    fechaProduccion: '2026-12-29', empresa: 'HESTAB', numeroAsiento: 'A-1',
    moneda: 'COL', tipoCambio: 437, costoProduccion: 31862.3399,
    totalDebe: 31862.3399, totalHaber: 31862.3399, diferencia: 0,
    totalCuentas: 4, totalLineasAsiento: 4, esPrueba: false, estado: 'CONTABILIZADO'
  };
  let api: jasmine.SpyObj<ProduccionRecetasService>;
  let router: jasmine.SpyObj<Router>;
  let component: ProduccionRecetasAsientoComponent;

  beforeEach(() => {
    api = jasmine.createSpyObj<ProduccionRecetasService>('ProduccionRecetasService',
      ['simularAsiento', 'confirmarAsiento', 'consultarDetalle']);
    api.simularAsiento.and.returnValue(of(sim));
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    const empresaContext = {
      empresa: signal({ MA04_Unidad: 'HESTAB', MA04_Nombre: 'Hotel' }),
      restaurarDesdeStorage: jasmine.createSpy('restaurarDesdeStorage'),
      cargarEmpresaPrincipal: jasmine.createSpy('cargarEmpresaPrincipal')
    };
    TestBed.configureTestingModule({ providers: [
      { provide: ActivatedRoute, useValue: { snapshot: {
        paramMap: convertToParamMap({ numeroOperacion: '0009075' }),
        queryParamMap: convertToParamMap(queryParams), queryParams
      } } },
      { provide: Router, useValue: router },
      { provide: EmpresaContextService, useValue: empresaContext },
      { provide: ProduccionRecetasService, useValue: api }
    ] });
    const fixture = TestBed.createComponent(ProduccionRecetasAsientoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('simula con la empresa activa y conserva ceros y filtros al volver', () => {
    expect(api.simularAsiento).toHaveBeenCalledOnceWith({
      numeroOperacion: '0009075', puntoVenta: 'BP', fecha: '2026-12-29', empresa: 'HESTAB'
    });
    expect(component.puedeConfirmar()).toBeTrue();
    component.volver();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/compras/produccion-recetas'], { queryParams: {
      fechaInicio: '2026-12-01', fechaFin: '2026-12-29', puntoVenta: 'PL',
      busqueda: 'BAR', orden: 'fechaProceso', direccion: '-1', pagina: '2', filas: '10'
    } });
  });

  it('conserva una simulación con incidencias funcionales y bloquea la confirmación', () => {
    const faulty = { ...sim, exito: false, puedeConfirmar: false,
      resumen: { ...sim.resumen, estado: 'CON_ERRORES', puedeConfirmar: false, totalErrores: 1 },
      incidencias: [{ idIncidencia: 1, codigo: 'CUENTA_INEXISTENTE', severidad: 'ERROR',
        naturaleza: 'D', centroCosto: null, codAlmacen: null, codLinea: null,
        cuentaContable: null, descripcion: 'Cuenta inexistente' }] };
    component.simulacion.set(faulty);
    expect(component.pestana()).toBe('detalle');
    expect(component.puedeConfirmar()).toBeFalse();
    component.ejecutarPrueba();
    expect(api.confirmarAsiento).not.toHaveBeenCalled();
  });

  it('evita doble envío, distingue la prueba revertida y permite confirmar sin exigir prueba', () => {
    const pending = new Subject<ResultadoAsientoReceta>();
    api.confirmarAsiento.and.returnValue(pending);
    component.ejecutarPrueba();
    component.ejecutarPrueba();
    expect(api.confirmarAsiento).toHaveBeenCalledOnceWith({
      numeroOperacion: '0009075', puntoVenta: 'BP', fecha: '2026-12-29', empresa: 'HESTAB', modoPrueba: true
    });
    pending.next({ ...result, esPrueba: true, estado: 'REVERTIDO' });
    expect(component.prueba()?.estado).toBe('REVERTIDO');
    expect(component.resultado()).toBeNull();
    expect(component.puedeConfirmar()).toBeTrue();
  });

  it('solo registra éxito definitivo tras confirmar en el diálogo', async () => {
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true, isDismissed: false, isDenied: false });
    api.confirmarAsiento.and.returnValue(of(result));
    await component.confirmar();
    expect(api.confirmarAsiento).toHaveBeenCalledOnceWith({
      numeroOperacion: '0009075', puntoVenta: 'BP', fecha: '2026-12-29', empresa: 'HESTAB', modoPrueba: false
    });
    expect(component.resultado()?.numeroAsiento).toBe('A-1');
    expect(component.puedeConfirmar()).toBeFalse();
  });

  it('verifica una respuesta incierta y exige nueva simulación si sigue sin asiento', async () => {
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true, isDismissed: false, isDenied: false });
    api.confirmarAsiento.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    await component.confirmar();
    expect(component.incierto()).toBeTrue();
    expect(component.puedeConfirmar()).toBeFalse();
    api.consultarDetalle.and.returnValue(of({ encabezado: {
      tipoOperacion: 'PRC', numOpe: '0009075', puntoVenta: 'BP', fechaProceso: '2026-12-29',
      descripcion: null, numAsiento: null, total: null, operador: null
    }, ingredientes: [] }));
    component.verificarResultado();
    expect(component.incierto()).toBeFalse();
    expect(component.simulacion()).toBeNull();
    expect(component.puedeConfirmar()).toBeFalse();
  });
});
