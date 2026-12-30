import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { PuntosVentaRestauranteService } from 'src/app/demo/restaurante/puntos-venta-restaurante/puntos-venta-restaurante.service';
import { EstadoDiarioReceta } from '../produccion-recetas.models';
import { ProduccionRecetasService } from '../produccion-recetas.service';
import { ProduccionRecetasCentroComponent } from './produccion-recetas-centro.component';

describe('ProduccionRecetasCentroComponent', () => {
  const registro = (puntoVenta: string, estado: string, costoTotal: number | null = null): EstadoDiarioReceta => ({
    fechaProceso: '2026-12-28', puntoVenta, codListaPrecio: '001', descripcion: 'Lista principal',
    totalListasPrincipales: 1, totalConfiguraciones: 2, recetasConfiguradas: 3, almacenesConfigurados: 1,
    numOpe: '0009075', totalIngredientes: 4, productosDiferentes: 2, almacenesUtilizados: 1,
    costoTotal, numAsiento: null, operador: null, estado
  });
  let api: jasmine.SpyObj<ProduccionRecetasService>;
  let router: jasmine.SpyObj<Router>;
  let component: ProduccionRecetasCentroComponent;
  const queryParams = { fechaInicio: '2026-12-01', pagina: '2' };
  let routeMock: { snapshot: { queryParams: Record<string, string>; queryParamMap: ReturnType<typeof convertToParamMap> } };

  beforeEach(() => {
    api = jasmine.createSpyObj<ProduccionRecetasService>('ProduccionRecetasService', ['consultarEstadoDiario']);
    api.consultarEstadoDiario.and.returnValue(of([]));
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    router.navigate.and.resolveTo(true);
    routeMock = { snapshot: { queryParams, queryParamMap: convertToParamMap(queryParams) } };
    TestBed.configureTestingModule({ providers: [
      { provide: ProduccionRecetasService, useValue: api },
      { provide: OperationalDateService, useValue: { ensureLoaded: () => of('29/12/2026') } },
      { provide: PuntosVentaRestauranteService, useValue: { getPuntosVenta: () => of([{ codPntVenta: 'BP', nomPntVenta: 'Bar Piscina' }]) } },
      { provide: MonedaService, useValue: { getAll: () => of([{ primario: 1, simbolo: '₡' }]) } },
      { provide: ActivatedRoute, useValue: routeMock },
      { provide: Router, useValue: router }
    ] });
    component = TestBed.runInInjectionContext(() => new ProduccionRecetasCentroComponent());
    component.ngOnInit();
  });

  it('inicia con fecha operativa y consulta una vez', () => {
    expect(component.fecha()).toBe('2026-12-29');
    expect(api.consultarEstadoDiario).toHaveBeenCalledOnceWith('2026-12-29');
  });

  it('restaura fecha histórica y filtro desde una URL directa', () => {
    routeMock.snapshot.queryParams = { ...queryParams, fecha: '2026-12-28', filtro: 'revision' };
    routeMock.snapshot.queryParamMap = convertToParamMap(routeMock.snapshot.queryParams);
    const restored = TestBed.runInInjectionContext(() => new ProduccionRecetasCentroComponent());
    restored.ngOnInit();
    expect(restored.fecha()).toBe('2026-12-28');
    expect(restored.filtro()).toBe('revision');
    expect(api.consultarEstadoDiario).toHaveBeenCalledWith('2026-12-28');
  });

  it('calcula indicadores sobre todos los registros y aplica filtros locales', () => {
    const items = [registro('BP', 'PENDIENTE'), registro('PL', 'PROCESADO', 23520.1095), registro('PP', 'PROCESADO_SIN_DESCARGO', 461290.3255), registro('FD', 'INCONSISTENTE', 100), registro('SC', 'SIN_CONFIGURACION')];
    items[4].totalListasPrincipales = 0;
    items[4].totalConfiguraciones = 0;
    api.consultarEstadoDiario.and.returnValue(of(items));
    component.actualizar();
    expect(component.habilitados()).toBe(4);
    expect(component.pendientes()).toBe(1);
    expect(component.procesados()).toBe(2);
    expect(component.costoProcesado()).toBe(484810.435);
    expect(component.contadores().revision).toBe(1);
    component.seleccionarFiltro('procesados');
    expect(component.visibles().length).toBe(2);
    expect(component.costoProcesado()).toBe(484810.435);
    expect(api.consultarEstadoDiario).toHaveBeenCalledTimes(2);
  });

  it('presenta costo resumido con dos decimales y costo operativo con cuatro en es-CR', () => {
    expect(component.importe(8020993.51, 2)).toBe('₡8.020.993,51');
    expect(component.importe(461290.3255)).toBe('₡461.290,3255');
    expect(component.importe(null)).toBe('No disponible');
  });

  it('navega entre días históricos y rechaza fechas posteriores a la operativa', () => {
    component.moverDia(-1);
    expect(component.fecha()).toBe('2026-12-28');
    component.moverDia(1);
    expect(component.fecha()).toBe('2026-12-29');
    component.moverDia(1);
    component.cambiarFecha('2026-12-30');
    expect(component.fecha()).toBe('2026-12-29');
    expect(component.fechaError()).toContain('fecha operativa');
    expect(api.consultarEstadoDiario).toHaveBeenCalledTimes(3);
  });

  it('enlaza solo operaciones procesadas válidas y conserva el origen', () => {
    const item = registro('BP', 'PROCESADO', 0);
    expect(component.puedeVerDetalle(item)).toBeTrue();
    expect(component.detalleQueryParams()).toEqual(jasmine.objectContaining({ origen: 'centro', fecha: '2026-12-29', filtro: 'todos', pagina: '2' }));
    expect(component.puedeVerDetalle({ ...item, estado: 'INCONSISTENTE' })).toBeFalse();
    expect(component.puedeVerDetalle({ ...item, numOpe: ' ' })).toBeFalse();
    component.volver();
    expect(router.navigate).toHaveBeenCalledWith(['/compras/produccion-recetas'], { queryParams });
  });

  it('identifica estados desconocidos sin habilitar acciones', () => {
    const item = registro('BP', 'ESTADO_NUEVO');
    expect(component.estadoTexto(item)).toBe('Estado no reconocido');
    expect(component.estadoClase(item)).toBe('unknown');
    expect(component.puedeVerDetalle(item)).toBeFalse();
  });

  it('representa los seis estados operativos con texto y sin acciones indebidas', () => {
    const labels: Record<string, string> = {
      PENDIENTE: 'Pendiente', PROCESADO: 'Procesado', PROCESADO_SIN_DESCARGO: 'Procesado sin descargo',
      SIN_CONFIGURACION: 'Sin configuración', CONFIGURACION_INVALIDA: 'Configuración inválida', INCONSISTENTE: 'Inconsistente'
    };
    for (const [estado, label] of Object.entries(labels)) {
      const item = registro('BP', estado);
      expect(component.estadoTexto(item)).toBe(label);
      expect(component.puedeVerDetalle(item)).toBe(estado === 'PROCESADO' || estado === 'PROCESADO_SIN_DESCARGO');
    }
  });

  it('descarta una respuesta anterior al cambiar la fecha', () => {
    const old = new Subject<EstadoDiarioReceta[]>();
    api.consultarEstadoDiario.and.returnValues(old.asObservable(), of([registro('PL', 'PROCESADO')]));
    const other = TestBed.runInInjectionContext(() => new ProduccionRecetasCentroComponent());
    other.ngOnInit();
    other.moverDia(-1);
    old.next([registro('BP', 'PENDIENTE')]);
    expect(other.fecha()).toBe('2026-12-28');
    expect(other.registros().map((item) => item.puntoVenta)).toEqual(['PL']);
  });

  it('conserva el error y permite reintentar', () => {
    api.consultarEstadoDiario.and.returnValue(throwError(() => new Error('red')));
    component.actualizar();
    expect(component.consultado()).toBeFalse();
    expect(component.error()).toContain('No se pudo consultar');
    api.consultarEstadoDiario.and.returnValue(of([registro('BP', 'PROCESADO', 0)]));
    component.reintentar();
    expect(component.costoProcesado()).toBe(0);
    expect(component.error()).toBe('');
  });
});
