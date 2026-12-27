import { TestBed } from '@angular/core/testing';
import { SimpleChange } from '@angular/core';
import { Subject, throwError } from 'rxjs';
import { AnalisisInventario } from '../../models/analisis-inventario.model';
import { AnalisisProveedorProducto } from '../../models/analisis-proveedor-producto.model';
import { AnalisisInventarioService } from '../../services/analisis-inventario.service';
import { AnalisisInventarioDetalleComponent } from './analisis-inventario-detalle.component';

describe('AnalisisInventarioDetalleComponent', () => {
  let component: AnalisisInventarioDetalleComponent;
  let service: jasmine.SpyObj<AnalisisInventarioService>;
  const product = (code: string, warehouse = 'A') => ({ codProducto: code, codAlmacen: warehouse,
    requiereRevision: false, esInventarioInmovilizado: false, sinSalidasRegistradas: false,
    alertaCompraSinCosto: false } as AnalisisInventario);
  const provider = (associated: boolean) => ({ codProveedor: '0001', esProveedorAsociado: associated,
    tieneHistorialCompras: true } as AnalisisProveedorProducto);

  beforeEach(() => {
    service = jasmine.createSpyObj<AnalisisInventarioService>('AnalisisInventarioService', ['consultarProveedoresProducto']);
    TestBed.configureTestingModule({ providers: [{ provide: AnalisisInventarioService, useValue: service }] });
    component = TestBed.runInInjectionContext(() => new AnalisisInventarioDetalleComponent());
    component.producto = product('0001');
    component.fechaCorte = '31/01/2025';
    component.ngOnChanges();
  });

  it('abre en Resumen y consulta una sola vez al entrar en Proveedores', () => {
    const response = new Subject<AnalisisProveedorProducto[]>();
    service.consultarProveedoresProducto.and.returnValue(response.asObservable());
    expect(component.tab).toBe('resumen');
    expect(service.consultarProveedoresProducto).not.toHaveBeenCalled();
    component.seleccionarTab('proveedores');
    expect(service.consultarProveedoresProducto).toHaveBeenCalledOnceWith('0001', '31/01/2025');
    response.next([provider(true), provider(false)]);
    expect(component.asociadosCount).toBe(1);
    component.seleccionarTab('resumen');
    component.seleccionarTab('proveedores');
    expect(service.consultarProveedoresProducto).toHaveBeenCalledTimes(1);
  });

  it('conserva los proveedores del mismo producto entre almacenes y descarta la solicitud al cambiar producto', () => {
    const first = new Subject<AnalisisProveedorProducto[]>();
    const second = new Subject<AnalisisProveedorProducto[]>();
    service.consultarProveedoresProducto.and.returnValues(first.asObservable(), second.asObservable());
    component.seleccionarTab('proveedores');
    component.producto = product('0001', 'B');
    component.ngOnChanges();
    expect(component.providerState).toBe('loading');
    component.producto = product('0002');
    component.ngOnChanges();
    expect(first.observers.length).toBe(0);
    expect(component.providerState).toBe('idle');
    expect(component.proveedores).toEqual([]);
    component.seleccionarTab('proveedores');
    second.next([provider(false)]);
    first.next([provider(true)]);
    expect(component.proveedores.length).toBe(1);
    expect(component.asociadosCount).toBe(0);
  });

  it('aísla el error y permite reintentar', () => {
    service.consultarProveedoresProducto.and.returnValues(
      throwError(() => new Error('Fallo')),
      new Subject<AnalisisProveedorProducto[]>().asObservable()
    );
    component.seleccionarTab('proveedores');
    expect(component.providerState).toBe('error');
    expect(component.tab).toBe('proveedores');
    component.consultarProveedores();
    expect(component.providerState).toBe('loading');
    expect(service.consultarProveedoresProducto).toHaveBeenCalledTimes(2);
  });

  it('abre Proveedores por selección directa y reutiliza la respuesta al alternar pestañas', () => {
    const response = new Subject<AnalisisProveedorProducto[]>();
    service.consultarProveedoresProducto.and.returnValue(response.asObservable());
    component.requestedTab = 'proveedores';
    component.selectionToken = 1;
    component.ngOnChanges({ selectionToken: new SimpleChange(0, 1, false) });
    expect(component.tab).toBe('proveedores');
    expect(service.consultarProveedoresProducto).toHaveBeenCalledOnceWith('0001', '31/01/2025');
    response.next([provider(true)]);
    component.seleccionarTab('resumen');
    component.selectionToken = 2;
    component.ngOnChanges({ selectionToken: new SimpleChange(1, 2, false) });
    expect(component.tab).toBe('proveedores');
    expect(component.proveedores.length).toBe(1);
    expect(service.consultarProveedoresProducto).toHaveBeenCalledTimes(1);
    component.requestedTab = 'resumen';
    component.selectionToken = 3;
    component.ngOnChanges({ selectionToken: new SimpleChange(2, 3, false) });
    expect(component.tab).toBe('resumen');
  });

  it('cancela la solicitud pendiente al cerrar el panel', () => {
    const response = new Subject<AnalisisProveedorProducto[]>();
    service.consultarProveedoresProducto.and.returnValue(response.asObservable());
    component.seleccionarTab('proveedores');
    expect(response.observers.length).toBe(1);
    component.ngOnDestroy();
    expect(response.observers.length).toBe(0);
  });
});
