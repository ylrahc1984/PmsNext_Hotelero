import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { AlmacenService } from '../../almacen/almacen.service';
import { CategoriaProductoService } from '../../categoria-producto/categoria-producto.service';
import { LineaProductoService } from '../../linea-producto/linea-producto.service';
import { ProveedorService } from '../../proveedores/proveedor.service';
import { AnalisisInventarioComponent } from './analisis-inventario.component';
import { AnalisisInventario } from './models/analisis-inventario.model';
import { AnalisisInventarioService } from './services/analisis-inventario.service';

describe('AnalisisInventarioComponent', () => {
  let component: AnalisisInventarioComponent;
  let response: Subject<AnalisisInventario[]>;
  let service: jasmine.SpyObj<AnalisisInventarioService>;

  const row = (code: string, warehouse: string, value: number | null): AnalisisInventario => ({
    codProducto: code, codAlmacen: warehouse, nomProducto: code, valorInventario: value,
    valorInventarioInmovilizado: value, requiereRevision: value === null, stock: value,
    costoActual: value, fechaUltimaCompra: null, fechaUltimaCompraProveedor: null,
    fechaUltimaSalida: null, diasSinActividad: null, costoUltimaCompraRegistrada: null,
    costoUltimaCompraProveedor: null, monedaUltimaCompra: null, monedaUltimaCompraProveedor: null,
    cantidadProveedoresAsociados: 0, unidadMedida: null, estadoActividad: null,
    alertaCompraSinCosto: false, esInventarioInmovilizado: false, sinSalidasRegistradas: false
  } as AnalisisInventario);

  beforeEach(() => {
    response = new Subject<AnalisisInventario[]>();
    service = jasmine.createSpyObj<AnalisisInventarioService>('AnalisisInventarioService', ['consultarInventario']);
    service.consultarInventario.and.returnValue(response.asObservable());
    TestBed.configureTestingModule({ providers: [
      { provide: AnalisisInventarioService, useValue: service },
      { provide: AlmacenService, useValue: { getAlmacenes: () => of([]) } },
      { provide: LineaProductoService, useValue: { getLineas: () => of([]) } },
      { provide: CategoriaProductoService, useValue: { getCategoriasPorLinea: () => of([]) } },
      { provide: ProveedorService, useValue: { getProveedores: () => of({ data: [] }) } },
      { provide: MonedaService, useValue: { getAll: () => of([]) } }
    ] });
    component = TestBed.runInInjectionContext(() => new AnalisisInventarioComponent());
    component.ngOnInit();
  });

  it('cierra la lista de proveedores al hacer clic fuera sin seleccionar uno', () => {
    const fixture = TestBed.createComponent(AnalisisInventarioComponent);
    fixture.detectChanges();
    const view = fixture.componentInstance;
    view.abrirProveedores();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.provider-options')).not.toBeNull();

    (fixture.nativeElement.querySelector('.provider-field') as HTMLElement).click();
    expect(view.proveedorAbierto).toBeTrue();

    (fixture.nativeElement.querySelector('.filter-actions') as HTMLElement).click();
    fixture.detectChanges();
    expect(view.proveedorAbierto).toBeFalse();
    expect(view.filtros.codProveedor).toBe('');
    expect(fixture.nativeElement.querySelector('.provider-options')).toBeNull();
    fixture.destroy();
  });

  it('espera Consultar, conserva los filtros aplicados y suma todos los registros sin convertir nulos', () => {
    expect(service.consultarInventario).not.toHaveBeenCalled();
    component.filtros.almacen = '0000001';
    component.consultar();
    expect(service.consultarInventario).toHaveBeenCalledWith(jasmine.objectContaining({ almacen: '0000001', soloConExistencia: true }));
    expect(component.filtrosAplicados).toBeNull();
    response.next([row('0001', 'A', 10), row('0001', 'B', null), row('0002', 'A', 5)]);
    component.filtros.almacen = '0000002';
    expect(component.filtrosAplicados?.almacen).toBe('0000001');
    expect(component.productosCount).toBe(2);
    expect(component.total('valorInventario')).toEqual({ value: 15, partial: true });
    expect(component.revisarCount).toBe(1);
    expect(component.rowKey(component.resultados[0])).not.toBe(component.rowKey(component.resultados[1]));
  });

  it('pagina, ordena y limpia resultados y selección', () => {
    component.consultar();
    response.next(Array.from({ length: 25 }, (_, index) => row(String(index).padStart(4, '0'), 'A', index)));
    expect(component.visibles.length).toBe(20);
    component.changePage(1);
    expect(component.start).toBe(21);
    component.sort('stock');
    expect(component.page).toBe(1);
    component.select(component.visibles[0]);
    expect(component.selectedKey).not.toBeNull();
    expect(component.selectedItem).toBe(component.visibles[0]);
    component.closeDetail();
    expect(component.selectedItem).toBeNull();
    expect(component.page).toBe(1);
    expect(component.sortKey).toBe('stock');
    component.select(component.visibles[0]);
    component.limpiar();
    expect(component.state).toBe('initial');
    expect(component.resultados.length).toBe(0);
    expect(component.selectedKey).toBeNull();
    expect(component.selectedItem).toBeNull();
  });

  it('oculta resultados anteriores si falla una nueva consulta', () => {
    component.consultar();
    response.next([row('0001', 'A', 10)]);
    component.select(component.resultados[0]);
    service.consultarInventario.and.returnValue(throwError(() => new Error('No disponible')));
    component.consultar();
    expect(component.state).toBe('error');
    expect(component.resultados).toEqual([]);
    expect(component.filtrosAplicados).toBeNull();
    expect(component.selectedItem).toBeNull();
  });

  it('permite abrir Proveedores desde la cifra, incluso cuando es cero, sin cambiar la consulta principal', () => {
    const item = { ...row('0000000254', 'A', 5), cantidadProveedoresAsociados: 0 };
    component.selectProviders(item);
    expect(component.selectedTab).toBe('proveedores');
    expect(component.selectedItem).toBe(item);
    expect(component.selectedKey).toBe(component.rowKey(item));
    expect(service.consultarInventario).not.toHaveBeenCalled();
    const token = component.selectionToken;
    component.select(item);
    expect(component.selectedTab).toBe('resumen');
    expect(component.selectionToken).toBe(token + 1);
  });

  it('mantiene General como modo inicial y restaura ese modo al limpiar', () => {
    expect(component.mode).toBe('general');
    component.changeMode('valoracion');
    expect(component.sortKey).toBe('valorInventario');
    expect(component.sortDirection).toBe(-1);
    component.limpiar();
    expect(component.mode).toBe('general');
    expect(component.sortKey).toBe('nomProducto');
  });

  it('cambia perspectivas en memoria, conserva totales y ordena nulos al final', () => {
    const first = { ...row('A', '1', 10), diasDesdeUltimaSalida: 5, requiereRevision: false };
    const second = { ...row('B', '1', 20), diasDesdeUltimaSalida: 12, requiereRevision: true };
    const third = { ...row('C', '1', null), diasDesdeUltimaSalida: null, requiereRevision: true };
    component.consultar();
    response.next([first, second, third]);
    component.pageSize = 50;
    component.page = 2;
    component.changeMode('actividad');
    expect(component.page).toBe(1);
    expect(component.pageSize).toBe(50);
    expect(component.visibles.map((item) => item.codProducto)).toEqual(['B', 'A', 'C']);
    component.changeMode('alertas');
    expect(component.modeResults.map((item) => item.codProducto)).toEqual(['B', 'C']);
    expect(component.resultados).toEqual([first, second, third]);
    expect(component.productosCount).toBe(3);
    expect(component.total('valorInventario')).toEqual({ value: 30, partial: true });
    expect(component.revisarCount).toBe(2);
    expect(service.consultarInventario).toHaveBeenCalledTimes(1);
  });

  it('conserva o cierra el panel según la visibilidad del producto al cambiar de modo', () => {
    const regular = { ...row('A', '1', 10), requiereRevision: false };
    const alert = { ...row('B', '1', 20), requiereRevision: true };
    component.resultados = [regular, alert];
    component.select(alert);
    component.changeMode('alertas');
    expect(component.selectedItem).toBe(alert);
    component.changeMode('general');
    component.select(regular);
    component.changeMode('alertas');
    expect(component.selectedItem).toBeNull();
    expect(component.selectedKey).toBeNull();
  });

  it('distingue alertas reales de la falta de salidas y conserva la semántica del proveedor aplicado', () => {
    const item = { ...row('A', '1', 10), requiereRevision: true, stock: 10,
      estadoStock: 'DIS', estadoCosto: 'COSTO_CERO', fechaUltimaActividad: null,
      sinSalidasRegistradas: true, esInventarioInmovilizado: true, alertaCompraSinCosto: true,
      costoUltimaCompraRegistrada: 12, costoUltimaCompraProveedor: null,
      fechaUltimaCompra: '2025-01-01', fechaUltimaCompraProveedor: null };
    expect(component.alertReasons(item)).toEqual(['Costo cero', 'Sin historial de actividad', 'Inventario inmovilizado', 'Compra sin costo']);
    expect(component.alertReasons({ ...item, estadoCosto: 'OK', fechaUltimaActividad: '2025-01-01', esInventarioInmovilizado: false, alertaCompraSinCosto: false })).toEqual(['Requiere revisión']);
    component.filtrosAplicados = { codProveedor: '0001' };
    expect(component.compraCosto(item)).toBeNull();
    expect(component.compraFecha(item)).toBeNull();
    expect(component.actividadSalida('SIN_SALIDAS_REGISTRADAS')).toBe('Sin salidas registradas');
  });

  it('presenta las columnas de cada modo en la misma tabla', () => {
    const fixture = TestBed.createComponent(AnalisisInventarioComponent);
    const view = fixture.componentInstance;
    view.state = 'ready';
    view.resultados = [{ ...row('A', '1', 10), requiereRevision: true }];
    const headers = () => Array.from(fixture.nativeElement.querySelectorAll('.results thead th'))
      .map((cell) => (cell as HTMLElement).textContent?.trim());
    fixture.detectChanges();
    expect(headers()).toContain('Último costo de compra');
    view.changeMode('abastecimiento'); fixture.detectChanges();
    expect(headers()).toContain('Último abastecimiento del almacén');
    view.changeMode('actividad'); fixture.detectChanges();
    expect(headers()).toContain('Estado de salida');
    view.changeMode('valoracion'); fixture.detectChanges();
    expect(headers()).toContain('Valor estimado de reposición');
    view.changeMode('alertas'); fixture.detectChanges();
    expect(headers()).toContain('Motivos de revisión');
    expect(fixture.nativeElement.querySelectorAll('.results table').length).toBe(1);
  });

  it('muestra la ayuda del modo activo sin consultar la API y permite cerrarla', fakeAsync(() => {
    const fixture = TestBed.createComponent(AnalisisInventarioComponent);
    const view = fixture.componentInstance;
    fixture.detectChanges();
    const trigger = fixture.nativeElement.querySelector('.mode-help-trigger') as HTMLButtonElement;
    expect(document.querySelector('.inventory-mode-help-popover')).toBeNull();
    trigger.click(); fixture.detectChanges(); tick();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    for (const option of view.modes) {
      view.changeMode(option.id); fixture.detectChanges();
      expect(document.querySelector('.inventory-mode-help-popover')?.textContent).toContain(view.modeHelp[option.id].title);
    }
    expect(service.consultarInventario).not.toHaveBeenCalled();
    (document.querySelector('.inventory-mode-help__header button') as HTMLButtonElement).click();
    fixture.detectChanges(); tick(); fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    fixture.destroy();
  }));

  it('cierra la ayuda con Escape o clic exterior sin cerrar el panel lateral', fakeAsync(() => {
    const fixture = TestBed.createComponent(AnalisisInventarioComponent);
    const view = fixture.componentInstance;
    view.select(row('A', '1', 10));
    fixture.detectChanges();
    const trigger = fixture.nativeElement.querySelector('.mode-help-trigger') as HTMLButtonElement;
    trigger.click(); fixture.detectChanges(); tick();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges(); tick(); fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(view.selectedItem).not.toBeNull();
    trigger.click(); fixture.detectChanges(); tick();
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    tick(); fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(view.selectedItem).not.toBeNull();
    fixture.destroy();
  }));
});
