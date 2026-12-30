import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import Swal from 'sweetalert2';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { PuntosVentaRestauranteService } from 'src/app/demo/restaurante/puntos-venta-restaurante/puntos-venta-restaurante.service';
import { ConfirmacionReceta, ConsumoReceta, EstadoDiarioReceta, SimulacionReceta } from '../produccion-recetas.models';
import { ProduccionRecetasService } from '../produccion-recetas.service';
import { ProduccionRecetasPreparacionComponent } from './produccion-recetas-preparacion.component';

describe('ProduccionRecetasPreparacionComponent', () => {
  const pending: EstadoDiarioReceta = { fechaProceso: '2026-12-29', puntoVenta: 'PL', codListaPrecio: '001', descripcion: null,
    totalListasPrincipales: 1, totalConfiguraciones: 1, recetasConfiguradas: 3, almacenesConfigurados: 1,
    numOpe: null, totalIngredientes: 0, productosDiferentes: 0, almacenesUtilizados: 0, costoTotal: null,
    numAsiento: null, operador: null, estado: 'PENDIENTE' };
  const consumo: ConsumoReceta = { idConsumo: 1, origenConsumo: 'VT', puntoVentaProceso: 'PL', puntoVenta: 'PL',
    centroCosto: 'A', codReceta: '00162', nomReceta: 'Receta', unidadMedida: 'UN', cantidad: 2,
    costoReceta: 10, totalConsumo: 20, lineasOrigen: 3 };
  const simulation: SimulacionReceta = { exito: true, mensaje: 'Simulación ejecutada', puedeConfirmar: true,
    requiereAceptarAdvertencias: false, requiereAutorizarSinDescargo: false,
    resumen: { puntoVenta: 'PL', fechaProceso: '2026-12-29', lineasOrigen: 3, consumosConsolidados: 1,
      recetasDiferentes: 1, ingredientesCalculados: 1, productosDiferentes: 1, ingredientesDirectos: 1,
      ingredientesSubrecetas: 0, ingredientesNivel1: 1, ingredientesNivel2: 0, ingredientesNivel3OMas: 0,
      nivelMaximoExpansion: 1, costoCalculado: 20, ingredientesSinCosto: 0, codListaPrecio: '001',
      ingredientesAsignados: 1, ingredientesSinAlmacen: 0, almacenesDiferentes: 1, totalErrores: 0,
      totalAdvertencias: 0, estadoSimulacion: 'CALCULADO' },
    ingredientes: [], incidencias: [], productosConsolidados: [], almacenes: [] };
  const reverted: ConfirmacionReceta = { tipoOperacion: 'PRC', numeroOperacion: '0009078', puntoVenta: 'PL',
    fechaProceso: '2026-12-29', lineasDetalle: 1, totalRegistrado: 21, advertencias: 0, esPrueba: true, estado: 'REVERTIDO' };
  let api: jasmine.SpyObj<ProduccionRecetasService>;
  let router: jasmine.SpyObj<Router>;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let component: ProduccionRecetasPreparacionComponent;

  beforeEach(() => {
    api = jasmine.createSpyObj<ProduccionRecetasService>('ProduccionRecetasService', ['consultarEstadoDiario', 'consultarConsumos', 'simularProduccion', 'confirmarProduccion']);
    api.consultarEstadoDiario.and.returnValue(of([pending]));
    api.consultarConsumos.and.returnValue(of([consumo]));
    api.simularProduccion.and.returnValue(of(simulation));
    api.confirmarProduccion.and.returnValue(of(reverted));
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    params = new BehaviorSubject(convertToParamMap({ puntoVenta: 'PL', fecha: '2026-12-29', filtro: 'pendientes' }));
    TestBed.configureTestingModule({ providers: [
      { provide: ProduccionRecetasService, useValue: api },
      { provide: OperationalDateService, useValue: { ensureLoaded: () => of('29/12/2026') } },
      { provide: PuntosVentaRestauranteService, useValue: { getPuntosVenta: () => of([{ codPntVenta: 'PL', nomPntVenta: 'Restaurante' }]) } },
      { provide: MonedaService, useValue: { getAll: () => of([{ primario: 1, simbolo: '₡' }]) } },
      { provide: ActivatedRoute, useValue: { queryParamMap: params.asObservable(), snapshot: { queryParams: { puntoVenta: 'PL', fecha: '2026-12-29', filtro: 'pendientes' } } } },
      { provide: Router, useValue: router }
    ] });
    component = TestBed.runInInjectionContext(() => new ProduccionRecetasPreparacionComponent());
    component.ngOnInit();
  });

  it('valida el contexto de la URL, confirma estado pendiente y carga consumos', () => {
    expect(api.consultarEstadoDiario).toHaveBeenCalledOnceWith('2026-12-29');
    expect(api.consultarConsumos).toHaveBeenCalledOnceWith('PL', '2026-12-29');
    expect(component.puedeContinuarSimulacion()).toBeTrue();
    expect(component.nombre()).toBe('Restaurante');
  });

  it('rechaza fechas futuras y no consulta consumos', () => {
    api.consultarConsumos.calls.reset();
    params.next(convertToParamMap({ puntoVenta: 'PL', fecha: '2026-12-30' }));
    expect(component.errorContexto()).toContain('no son válidos');
    expect(api.consultarConsumos).not.toHaveBeenCalled();
  });

  it('impide preparar una producción ya registrada', () => {
    api.consultarEstadoDiario.and.returnValue(of([{ ...pending, estado: 'PROCESADO', numOpe: '0009078' }]));
    params.next(convertToParamMap({ puntoVenta: 'PL', fecha: '2026-12-28' }));
    expect(component.estado()?.estado).toBe('PROCESADO');
    expect(component.puedeContinuarSimulacion()).toBeFalse();
  });

  it('acepta consumos vacíos y permite simular sin enviarlos en el payload', () => {
    api.consultarConsumos.and.returnValue(of([]));
    component.actualizarConsumos();
    component.iniciarSimulacion();
    expect(api.simularProduccion).toHaveBeenCalledWith({ puntoVenta: 'PL', fecha: '2026-12-29' });
    expect(component.etapa()).toBe(2);
  });

  it('invalida simulación, autorizaciones y prueba al actualizar consumos', () => {
    component.iniciarSimulacion();
    component.irAConfirmacion();
    component.aceptarAdvertencias.set(true);
    component.resultadoPrueba.set(reverted);
    component.actualizarConsumos();
    expect(component.simulacion()).toBeNull();
    expect(component.aceptarAdvertencias()).toBeFalse();
    expect(component.resultadoPrueba()).toBeNull();
    expect(component.etapa()).toBe(1);
  });

  it('respeta puedeConfirmar y exige autorizaciones independientes', () => {
    api.simularProduccion.and.returnValue(of({ ...simulation, requiereAceptarAdvertencias: true, requiereAutorizarSinDescargo: true }));
    component.iniciarSimulacion(); component.irAConfirmacion();
    expect(component.puedeConfirmar()).toBeFalse();
    component.aceptarAdvertencias.set(true);
    expect(component.puedeConfirmar()).toBeFalse();
    component.permitirSinDescargo.set(true);
    expect(component.puedeConfirmar()).toBeTrue();
    component.descripcion.set('');
    expect(component.puedeConfirmar()).toBeFalse();
  });

  it('no envía dos confirmaciones simultáneas y distingue prueba revertida', () => {
    const response = new Subject<ConfirmacionReceta>();
    api.confirmarProduccion.and.returnValue(response.asObservable());
    component.iniciarSimulacion(); component.irAConfirmacion();
    component['enviarConfirmacion'](true);
    component['enviarConfirmacion'](true);
    expect(api.confirmarProduccion).toHaveBeenCalledTimes(1);
    expect(api.confirmarProduccion.calls.mostRecent().args[0].modoPrueba).toBeTrue();
    expect(component.puedeSalir()).toBeFalse();
    response.next(reverted);
    response.complete();
    expect(component.resultadoPrueba()?.estado).toBe('REVERTIDO');
    expect(component.resultado()).toBeNull();
  });

  it('acepta registro definitivo solo con respuesta coherente y muestra diferencia', () => {
    api.confirmarProduccion.and.returnValue(of({ ...reverted, esPrueba: false, estado: 'REGISTRADO' }));
    component.iniciarSimulacion(); component.irAConfirmacion();
    component['enviarConfirmacion'](false);
    expect(component.resultado()?.numeroOperacion).toBe('0009078');
    expect(component.diferencia()).toBe(1);
  });

  it('requiere aceptación explícita antes de enviar una confirmación definitiva', async () => {
    const modal = spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: false, isDismissed: true, isDenied: false });
    component.iniciarSimulacion(); component.irAConfirmacion();
    await component.confirmar();
    expect(api.confirmarProduccion).not.toHaveBeenCalled();
    modal.and.resolveTo({ isConfirmed: true, isDismissed: false, isDenied: false });
    api.confirmarProduccion.and.returnValue(of({ ...reverted, esPrueba: false, estado: 'REGISTRADO' }));
    await component.confirmar();
    expect(api.confirmarProduccion).toHaveBeenCalledOnceWith(jasmine.objectContaining({ modoPrueba: false, puntoVenta: 'PL', fecha: '2026-12-29' }));
  });

  it('ante error de comunicación verifica estado y bloquea el reenvío', () => {
    api.confirmarProduccion.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    component.iniciarSimulacion(); component.irAConfirmacion();
    component['enviarConfirmacion'](false);
    expect(api.consultarEstadoDiario).toHaveBeenCalledTimes(2);
    expect(component.resultadoIncierto()).toBeTrue();
    expect(component.verificacionPendiente()).toBeTrue();
    expect(component.puedeConfirmar()).toBeFalse();
  });

  it('rechaza una respuesta de simulación de otra fecha', () => {
    api.simularProduccion.and.returnValue(of({ ...simulation, resumen: { ...simulation.resumen, fechaProceso: '2026-12-28' } }));
    component.iniciarSimulacion();
    expect(component.simulacion()).toBeNull();
    expect(component.errorSimulacion()).toContain('no corresponde');
  });
});
