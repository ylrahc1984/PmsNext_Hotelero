import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, convertToParamMap } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import Swal from 'sweetalert2';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { PuntosVentaRestauranteService } from 'src/app/demo/restaurante/puntos-venta-restaurante/puntos-venta-restaurante.service';
import { ProduccionRecetasComponent } from './produccion-recetas.component';
import { AnulacionReceta, ProduccionRecetaHistorial } from './produccion-recetas.models';
import { ProduccionRecetasService } from './produccion-recetas.service';

describe('ProduccionRecetasComponent', () => {
  const registro = (numOpe: string, fechaProceso: string, total: number | null): ProduccionRecetaHistorial => ({
    tipoOperacion: 'PRC', numOpe, puntoVenta: 'PL', fechaProceso, descripcion: 'Producción',
    numAsiento: '', total, operador: 'OPERADOR', estadoContable: 'SIN_ASIENTO'
  });
  let api: jasmine.SpyObj<ProduccionRecetasService>;
  let component: ProduccionRecetasComponent;
  let routeMock: { snapshot: { queryParamMap: ParamMap } };
  let toast: jasmine.SpyObj<ToastService>;
  const anulada = (numOpe: string): AnulacionReceta => ({ tipoOperacion: 'PRC', numeroOperacion: numOpe,
    puntoVenta: 'PL', fechaProceso: '2026-12-27', lineasDetalle: 1, totalEncabezado: 10, totalDetalle: 10,
    esPrueba: false, estado: 'ANULADO' });

  beforeEach(() => {
    api = jasmine.createSpyObj<ProduccionRecetasService>('ProduccionRecetasService', ['consultarHistorial', 'anularProduccion']);
    api.consultarHistorial.and.returnValue(of([]));
    api.anularProduccion.and.returnValue(of(anulada('0009066')));
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'warning']);
    routeMock = { snapshot: { queryParamMap: convertToParamMap({}) } };
    TestBed.configureTestingModule({ providers: [
      { provide: ProduccionRecetasService, useValue: api },
      { provide: OperationalDateService, useValue: { ensureLoaded: () => of('27/12/2026') } },
      { provide: PuntosVentaRestauranteService, useValue: { getPuntosVenta: () => of([]) } },
      { provide: MonedaService, useValue: { getAll: () => of([]) } },
      { provide: ToastService, useValue: toast },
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

  it('habilita anulación solo con datos válidos y sin asiento ni contradicción contable', () => {
    const item = registro('0009066', '2026-12-27T00:00:00', 10);
    expect(component.motivoAnulacion(item)).toBe('');
    expect(component.motivoAnulacion({ ...item, numAsiento: ' 1226-1625 ' })).toContain('asiento contable');
    expect(component.motivoAnulacion({ ...item, estadoContable: 'CON_ASIENTO' })).toContain('estado contable');
    expect(component.motivoAnulacion({ ...item, estadoContable: 'DESCONOCIDO' })).toContain('estado contable');
    expect(component.motivoAnulacion({ ...item, numAsiento: null })).toBe('');
    expect(component.motivoAnulacion({ ...item, fechaProceso: 'fecha inválida' })).toContain('datos necesarios');
    expect(component.motivoAnulacion({ ...item, puntoVenta: '' })).toContain('datos necesarios');
    expect(component.motivoAnulacion({ ...item, numOpe: '' })).toContain('datos necesarios');
  });

  it('ofrece generar asiento solo cuando el estado es SIN_ASIENTO y no existe número asociado', () => {
    const item = registro('0009066', '2026-12-27T00:00:00', 10);
    expect(component.puedeGenerarAsiento(item)).toBeTrue();
    expect(component.puedeGenerarAsiento({ ...item, numAsiento: '   ' })).toBeTrue();
    expect(component.puedeGenerarAsiento({ ...item, numAsiento: '1226-1709' })).toBeFalse();
    expect(component.puedeGenerarAsiento({ ...item, estadoContable: 'CON_ASIENTO' })).toBeFalse();
    expect(component.puedeGenerarAsiento({ ...item, estadoContable: 'DESCONOCIDO' })).toBeFalse();
  });

  it('transfiere operación, fecha y punto de venta sin perder los filtros del historial', () => {
    const item = registro('0009066', '2026-12-27T00:00:00', 10);
    component.filtrosAplicados = { fechaInicio: '2026-12-01', fechaFin: '2026-12-27', puntoVenta: 'PL', busqueda: 'OPERADOR' };
    component.page.set(2);
    expect(item.numOpe).toBe('0009066');
    expect(component.asientoQueryParams(item)).toEqual(jasmine.objectContaining({
      fechaInicio: '2026-12-01', fechaFin: '2026-12-27', puntoVenta: 'PL', busqueda: 'OPERADOR',
      pagina: 2, puntoVentaProduccion: 'PL', fechaProduccion: '2026-12-27'
    }));
  });

  it('abre el menú como panel flotante y lo cierra al desplazar la tabla', () => {
    const item = registro('0009066', '2026-12-27T00:00:00', 10);
    const button = document.createElement('button');
    spyOn(button, 'getBoundingClientRect').and.returnValue(new DOMRect(220, 90, 24, 24));
    component.alternarMenu(item, button);
    expect(component.menuAbierto).toBe(component.accionClave(item));
    expect(component.menuPosicion?.top).toBe(118);
    component.cerrarMenu();
    expect(component.menuAbierto).toBeNull();
    expect(component.menuPosicion).toBeNull();
  });

  it('despliega el menú hacia arriba cuando está cerca del borde inferior', () => {
    const item = registro('0009066', '2026-12-27T00:00:00', 10);
    const button = document.createElement('button');
    const top = window.innerHeight - 30;
    spyOn(button, 'getBoundingClientRect').and.returnValue(new DOMRect(220, top, 24, 24));
    component.alternarMenu(item, button);
    expect(component.menuPosicion?.top).toBe(top - 132);
  });

  it('devuelve el foco al botón al cerrar el menú con Escape', () => {
    const item = registro('0009066', '2026-12-27T00:00:00', 10);
    const button = document.createElement('button');
    document.body.appendChild(button);
    spyOn(button, 'getBoundingClientRect').and.returnValue(new DOMRect(220, 90, 44, 44));
    component.alternarMenu(item, button);
    component.cerrarMenuPorEscape();
    expect(component.menuAbierto).toBeNull();
    expect(document.activeElement).toBe(button);
    button.remove();
  });

  it('presenta dos decimales en totales y cuatro en registros con formato es-CR', () => {
    component.moneda = 'CRC';
    expect(component.importeVisible(8020993.51, 2)).toBe('₡8.020.993,51');
    expect(component.importeVisible(461290.3255)).toBe('₡461.290,3255');
  });

  it('no envía la solicitud cuando se cancela el diálogo', async () => {
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: false, isDismissed: true, isDenied: false });
    await component.anular(registro('0009066', '2026-12-27T00:00:00', 10));
    expect(api.anularProduccion).not.toHaveBeenCalled();
  });

  it('envía modoPrueba false y evita el doble envío mientras está pendiente', async () => {
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true, isDismissed: false, isDenied: false });
    const pending = new Subject<AnulacionReceta>();
    api.anularProduccion.and.returnValue(pending.asObservable());
    const item = registro('0009066', '2026-12-27T00:00:00', 10);
    await component.anular(item);
    await component.anular(item);
    expect(api.anularProduccion).toHaveBeenCalledOnceWith({ numeroOperacion: '0009066', puntoVenta: 'PL', fecha: '2026-12-27', modoPrueba: false });
    expect(component.motivoAnulacion(item)).toContain('en curso');
    pending.next(anulada('0009066'));
    pending.complete();
    expect(toast.success).toHaveBeenCalled();
  });

  it('recarga del backend, conserva filtros y orden y ajusta la última página', async () => {
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true, isDismissed: false, isDenied: false });
    const items = Array.from({ length: 11 }, (_, index) => registro(String(index).padStart(7, '0'), '2026-12-27T00:00:00', 10));
    api.consultarHistorial.and.returnValue(of(items));
    component.actualizar();
    component.cambiarPagina(1);
    component.ordenar('numOpe');
    component.cambiarPagina(1);
    expect(component.page()).toBe(2);
    const selected = items[0];
    api.anularProduccion.and.returnValue(of(anulada(selected.numOpe)));
    api.consultarHistorial.and.returnValue(of(items.slice(1)));
    await component.anular(selected);
    expect(component.totalRegistros()).toBe(10);
    expect(component.costoTotal()).toBe(100);
    expect(component.page()).toBe(1);
    expect(component.sortKey()).toBe('numOpe');
    expect(api.consultarHistorial.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ fechaInicio: '2026-12-01', fechaFin: '2026-12-27' }));
  });

  it('no trata una respuesta REVERTIDO como anulación definitiva', async () => {
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true, isDismissed: false, isDenied: false });
    const item = registro('0009066', '2026-12-27T00:00:00', 10);
    api.consultarHistorial.and.returnValue(of([item]));
    api.anularProduccion.and.returnValue(of({ ...anulada(item.numOpe), esPrueba: true, estado: 'REVERTIDO' }));
    await component.anular(item);
    expect(toast.success).not.toHaveBeenCalled();
    expect(api.consultarHistorial).toHaveBeenCalledTimes(2);
    expect(component.registros().length).toBe(1);
  });

  it('trata ANU001 y ANU004 y actualiza el historial', async () => {
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true, isDismissed: false, isDenied: false });
    const item = registro('0009066', '2026-12-27T00:00:00', 10);
    api.anularProduccion.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404, error: { mensaje: 'ANU001|OPERACION NO EXISTE.' } })));
    await component.anular(item);
    expect(toast.warning).toHaveBeenCalled();
    api.anularProduccion.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { mensaje: 'ANU004|OPERACION CON ASIENTO CONTABLE ASOCIADO.' } })));
    await component.anular(item);
    expect(toast.error).toHaveBeenCalledWith('No es posible anular esta producción porque tiene un asiento contable asociado.');
    expect(api.consultarHistorial).toHaveBeenCalledTimes(3);
  });

  it('muestra otros conflictos funcionales y conserva los datos', async () => {
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true, isDismissed: false, isDenied: false });
    const item = registro('0009066', '2026-12-27T00:00:00', 10);
    api.consultarHistorial.and.returnValue(of([item]));
    api.anularProduccion.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { mensaje: 'ANU005|DETALLE INCONSISTENTE CON EL ENCABEZADO.' } })));
    await component.anular(item);
    expect(toast.error).toHaveBeenCalledWith('DETALLE INCONSISTENTE CON EL ENCABEZADO.');
    expect(component.registros()).toEqual([item]);
  });

  it('bloquea el registro si falla la verificación tras un error de comunicación', async () => {
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true, isDismissed: false, isDenied: false });
    const item = registro('0009066', '2026-12-27T00:00:00', 10);
    api.anularProduccion.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    api.consultarHistorial.and.returnValue(throwError(() => new Error('sin red')));
    await component.anular(item);
    expect(component.motivoAnulacion(item)).toContain('verificarse');
    expect(toast.success).not.toHaveBeenCalled();
    api.consultarHistorial.and.returnValue(of([item]));
    component.reintentar();
    expect(component.motivoAnulacion(item)).toBe('');
  });
});
