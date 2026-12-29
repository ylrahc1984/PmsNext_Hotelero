import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { PuntosVentaRestauranteService } from 'src/app/demo/restaurante/puntos-venta-restaurante/puntos-venta-restaurante.service';
import { ProduccionRecetasComponent } from './produccion-recetas.component';
import { ProduccionRecetaHistorial } from './produccion-recetas.models';
import { ProduccionRecetasService } from './produccion-recetas.service';

describe('ProduccionRecetasComponent', () => {
  const registro = (numOpe: string, fechaProceso: string, total: number | null): ProduccionRecetaHistorial => ({
    tipoOperacion: 'PRC', numOpe, puntoVenta: 'PL', fechaProceso, descripcion: 'Producción',
    numAsiento: '', total, operador: 'OPERADOR', estadoContable: 'SIN_ASIENTO'
  });
  let api: jasmine.SpyObj<ProduccionRecetasService>;
  let component: ProduccionRecetasComponent;
  let routeMock: { snapshot: { queryParamMap: ParamMap } };

  beforeEach(() => {
    api = jasmine.createSpyObj<ProduccionRecetasService>('ProduccionRecetasService', ['consultarHistorial']);
    api.consultarHistorial.and.returnValue(of([]));
    routeMock = { snapshot: { queryParamMap: convertToParamMap({}) } };
    TestBed.configureTestingModule({ providers: [
      { provide: ProduccionRecetasService, useValue: api },
      { provide: OperationalDateService, useValue: { ensureLoaded: () => of('27/12/2026') } },
      { provide: PuntosVentaRestauranteService, useValue: { getPuntosVenta: () => of([]) } },
      { provide: MonedaService, useValue: { getAll: () => of([]) } },
      { provide: ActivatedRoute, useValue: routeMock }
    ] });
    component = TestBed.runInInjectionContext(() => new ProduccionRecetasComponent());
    component.ngOnInit();
  });

  it('inicia con el mes de la fecha operativa y consulta una sola vez', () => {
    expect(component.filtros.fechaInicio).toBe('2026-12-01');
    expect(component.filtros.fechaFin).toBe('2026-12-27');
    expect(api.consultarHistorial).toHaveBeenCalledOnceWith(jasmine.objectContaining({ fechaInicio: '2026-12-01', fechaFin: '2026-12-27' }));
  });

  it('calcula totales globales y pagina sin consultar de nuevo', () => {
    const items = Array.from({ length: 12 }, (_, index) => registro(String(index).padStart(7, '0'), `2026-12-${String(index + 1).padStart(2, '0')}T00:00:00`, index === 0 ? null : 1.25));
    api.consultarHistorial.and.returnValue(of(items));
    component.actualizar();
    expect(component.totalRegistros()).toBe(12);
    expect(component.costoTotal()).toBe(13.75);
    expect(component.costosAusentes()).toBeTrue();
    expect(component.visibles().length).toBe(10);
    component.cambiarPagina(1);
    expect(component.visibles().length).toBe(2);
    component.ordenar('numOpe');
    expect(component.page()).toBe(1);
    expect(api.consultarHistorial).toHaveBeenCalledTimes(2);
  });

  it('conserva el error como error y permite reintentar con filtros aplicados', () => {
    api.consultarHistorial.and.returnValue(throwError(() => new Error('Error de contrato')));
    component.actualizar();
    expect(component.consultado).toBeFalse();
    expect(component.error).toBe('Error de contrato');
    expect(component.totalRegistros()).toBe(0);
    api.consultarHistorial.and.returnValue(of([registro('0009066', '2026-12-27T00:00:00', 10)]));
    component.reintentar();
    expect(component.error).toBe('');
    expect(component.registros()[0].numOpe).toBe('0009066');
  });

  it('restaura filtros, orden y página desde la URL de regreso', () => {
    const items = Array.from({ length: 12 }, (_, index) => registro(String(index).padStart(7, '0'), '2026-12-27T00:00:00', 1));
    api.consultarHistorial.and.returnValue(of(items));
    routeMock.snapshot.queryParamMap = convertToParamMap({ fechaInicio: '2026-12-05', fechaFin: '2026-12-27', puntoVenta: 'PL', busqueda: 'NOBANDO', orden: 'numOpe', direccion: '1', pagina: '2', filas: '10' });
    const restored = TestBed.runInInjectionContext(() => new ProduccionRecetasComponent());
    restored.ngOnInit();
    expect(api.consultarHistorial).toHaveBeenCalledWith(jasmine.objectContaining({ fechaInicio: '2026-12-05', puntoVenta: 'PL', busqueda: 'NOBANDO' }));
    expect(restored.sortKey()).toBe('numOpe');
    expect(restored.sortDirection()).toBe(1);
    expect(restored.page()).toBe(2);
    expect(restored.visibles().length).toBe(2);
  });
});
