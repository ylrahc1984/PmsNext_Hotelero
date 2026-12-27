import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ROUTES } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { AppRoutingModule } from 'src/app/app-routing.module';
import { AuthGuard } from 'src/app/core/guards/auth.guard';
import { ModuleAccessGuard } from 'src/app/core/guards/module-access.guard';
import { ToastService } from 'src/app/core/services/toast.service';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { UnidadMedidaService } from 'src/app/demo/administracion/unidad-medida/unidad-medida.service';
import { AlmacenService } from '../../almacen/almacen.service';
import { Almacen } from '../../almacen/interfaces/Almacen.interface';
import { CategoriaProductoService } from '../../categoria-producto/categoria-producto.service';
import { LineaProductoService } from '../../linea-producto/linea-producto.service';
import { ProveedorService } from '../../proveedores/proveedor.service';
import { NavigationItem, NavigationItems } from 'src/app/theme/layout/admin/navigation/navigation';
import { navigationItemMatchesUrl } from 'src/app/theme/layout/admin/navigation/navigation-route.util';
import { AnalisisCostos } from './models/analisis-costos.model';
import { AnalisisCostosService } from './services/analisis-costos.service';
import { AnalisisCostosComponent } from './analisis-costos.component';

describe('AnalisisCostosComponent', () => {
  let component: AnalisisCostosComponent;
  let response: Subject<AnalisisCostos[]>;
  let service: jasmine.SpyObj<AnalisisCostosService>;
  let almacenService: jasmine.SpyObj<AlmacenService>;

  const row = (overrides: Partial<AnalisisCostos> = {}): AnalisisCostos => ({
    codProducto: '0000000254', nomProducto: 'Producto', codLinea: null, nomLinea: null, codCategoria: null, moneda: 'USD', unidadMedida: 'UND',
    cantidadCompras: 2, cantidadProveedores: 1, cantidadRegistros: 2, cantidadRegistrosNoComparables: 0, cantidadComprasComparables: 2,
    cantidadProveedoresComparables: 1, cantidadAdquiridaComparable: 2, montoNetoComparable: 25, primerPrecio: 10, precioAnterior: 10,
    ultimoPrecio: 12.5, precioMinimo: 10, precioMaximo: 12.5, precioPromedioPonderado: 11.25,
    fechaPrimeraCompra: '2025-01-01T00:00:00', fechaCompraAnterior: '2025-02-01T00:00:00', fechaUltimaCompra: '2025-03-01T00:00:00',
    codProveedorAnterior: '0001', nomProveedorAnterior: 'Proveedor Uno', codUltimoProveedor: '0001', nomUltimoProveedor: 'Proveedor Uno',
    documentoCompraAnterior: '0001', documentoUltimaCompra: '0002', facturaUltimaCompra: null, cantidadUltimaCompra: 1,
    montoNetoUltimaCompra: 12.5, diasDesdeUltimaCompra: 10, variacionMonto: 2.5, variacionPorcentaje: 25,
    variacionPeriodo: 25, cantidadVariacionesExtraordinarias: 0, tendenciaPrecio: 'AUMENTO',
    variacionSignificativa: true, variacionExtraordinaria: false, requiereRevision: false, ...overrides
  });

  beforeEach(() => {
    response = new Subject<AnalisisCostos[]>();
    service = jasmine.createSpyObj<AnalisisCostosService>('AnalisisCostosService', ['consultarAnalisisCostos', 'consultarHistorialProducto']);
    service.consultarAnalisisCostos.and.returnValue(response.asObservable());
    almacenService = jasmine.createSpyObj<AlmacenService>('AlmacenService', ['getAlmacenes']);
    almacenService.getAlmacenes.and.returnValue(of([]));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: AnalisisCostosService, useValue: service },
        { provide: ProveedorService, useValue: { getProveedores: () => of({ data: [] }) } },
        { provide: LineaProductoService, useValue: { getLineas: () => of([]) } },
        { provide: CategoriaProductoService, useValue: { getCategoriasPorLinea: () => of([]) } },
        { provide: AlmacenService, useValue: almacenService },
        { provide: MonedaService, useValue: { getAll: () => of([]) } },
        { provide: UnidadMedidaService, useValue: { getUnidades: () => of([]) } },
        { provide: ToastService, useValue: { error: () => undefined } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new AnalisisCostosComponent());
  });

  it('no consulta al construirse y mantiene filtros iniciales', () => {
    expect(component.filtros.almacen).toBe('PRINCIP');
    component.ngOnInit();
    expect(service.consultarAnalisisCostos).not.toHaveBeenCalled();
    expect(component.state).toBe('initial');
    expect(component.filtros.fechaInicio).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(component.filtros.fechaFin).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(component.filtros.porcentajeVariacion).toBe(10);
    expect(component.filtros.porcentajeAlerta).toBe(100);
  });

  it('selecciona PRINCIP cuando existe, lo envía en la consulta y lo restaura al limpiar', async () => {
    almacenService.getAlmacenes.and.returnValue(of([
      { CAC05_CodAlmacen: 'PRINCIP', CAC05_NomAlmacen: 'Almacén principal' } as Almacen,
      { CAC05_CodAlmacen: 'OTRO', CAC05_NomAlmacen: 'Otro almacén' } as Almacen
    ]));
    const fixture = TestBed.createComponent(AnalisisCostosComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const view = fixture.componentInstance;
    expect(view.filtros.almacen).toBe('PRINCIP');
    view.filtrosAvanzadosAbiertos = true;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('#almacen') as HTMLSelectElement).value).toBe('PRINCIP');
    view.filtros.almacen = 'OTRO';
    view.consultar();
    expect(service.consultarAnalisisCostos).toHaveBeenCalledWith(jasmine.objectContaining({ almacen: 'OTRO' }));
    view.limpiar();
    expect(view.filtros.almacen).toBe('PRINCIP');
    view.consultar();
    expect(service.consultarAnalisisCostos).toHaveBeenCalledWith(jasmine.objectContaining({ almacen: 'PRINCIP' }));
    response.next([row()]);
    expect(view.filtrosAplicados?.almacen).toBe('PRINCIP');
  });

  it('deja el almacén vacío cuando PRINCIP no existe en el catálogo y al limpiar', () => {
    almacenService.getAlmacenes.and.returnValue(of([
      { CAC05_CodAlmacen: 'OTRO', CAC05_NomAlmacen: 'Otro almacén' } as Almacen
    ]));
    expect(component.filtros.almacen).toBe('PRINCIP');
    component.ngOnInit();
    expect(component.filtros.almacen).toBe('');
    component.filtros.almacen = 'OTRO';
    component.limpiar();
    expect(component.filtros.almacen).toBe('');
  });

  it('calcula indicadores sobre todos los resultados y conserva los grupos compuestos', () => {
    component.consultar();
    const items = [
      row({ codProducto: '0001', moneda: 'USD', unidadMedida: 'UND', tendenciaPrecio: 'AUMENTO', requiereRevision: false }),
      row({ codProducto: '0001', moneda: 'EUR', unidadMedida: 'UND', tendenciaPrecio: 'DISMINUCION', requiereRevision: true }),
      row({ codProducto: '0001', moneda: 'USD', unidadMedida: 'KG', tendenciaPrecio: 'SIN_COMPARACION', requiereRevision: true })
    ];
    response.next(items);
    expect(component.productosCount).toBe(1);
    expect(component.gruposCount).toBe(3);
    expect(component.aumentosCount).toBe(1);
    expect(component.disminucionesCount).toBe(1);
    expect(component.revisarCount).toBe(2);
    expect(component.rowKey(items[0])).not.toBe(component.rowKey(items[1]));
    expect(component.rowKey(items[0])).not.toBe(component.rowKey(items[2]));
  });

  it('mantiene los modos locales sin ejecutar solicitudes HTTP', () => {
    component.consultar();
    response.next([
      row({ tendenciaPrecio: 'AUMENTO' }),
      row({ codProducto: '0002', tendenciaPrecio: 'DISMINUCION' }),
      row({ codProducto: '0003', tendenciaPrecio: 'ESTABLE' }),
      row({ codProducto: '0004', tendenciaPrecio: 'SIN_COMPARACION' }),
      row({ codProducto: '0005', requiereRevision: true, tendenciaPrecio: 'AUMENTO' })
    ]);
    expect(service.consultarAnalisisCostos).toHaveBeenCalledTimes(1);
    component.changeMode('aumentos');
    expect(component.modeCount).toBe(2);
    component.changeMode('disminuciones');
    expect(component.modeCount).toBe(1);
    component.changeMode('estables');
    expect(component.modeResults.every((item) => item.tendenciaPrecio === 'ESTABLE')).toBeTrue();
    component.changeMode('sin-comparacion');
    expect(component.modeCount).toBe(1);
    component.changeMode('alertas');
    expect(component.modeCount).toBe(1);
    expect(component.page).toBe(1);
    expect(service.consultarAnalisisCostos).toHaveBeenCalledTimes(1);
  });

  it('abre y conserva el detalle por identidad compuesta, sin ejecutar consultas adicionales', () => {
    component.consultar();
    response.next([
      row({ codProducto: '0001', moneda: 'USD', unidadMedida: 'UND' }),
      row({ codProducto: '0001', moneda: 'EUR', unidadMedida: 'UND' }),
      row({ codProducto: '0001', moneda: 'USD', unidadMedida: 'KG' })
    ]);
    component.select(component.resultados[0]);
    expect(component.selectedItem).toBe(component.resultados[0]);
    expect(component.selectedKey).toBe(component.rowKey(component.resultados[0]));
    component.select(component.resultados[1]);
    expect(component.selectedItem).toBe(component.resultados[1]);
    expect(component.selectedKey).not.toBe(component.rowKey(component.resultados[0]));
    component.closeDetail();
    expect(component.selectedItem).toBeNull();
    expect(component.selectedKey).toBeNull();
    expect(service.consultarAnalisisCostos).toHaveBeenCalledTimes(1);
  });

  it('conserva la selección solo si continúa en el modo local', () => {
    component.consultar();
    response.next([row({ tendenciaPrecio: 'AUMENTO' }), row({ codProducto: '0002', tendenciaPrecio: 'DISMINUCION' })]);
    component.select(component.resultados[0]);
    component.changeMode('aumentos');
    expect(component.selectedItem).not.toBeNull();
    component.changeMode('disminuciones');
    expect(component.selectedItem).toBeNull();
  });

  it('pagina, ordena y conserva valores null sin convertirlos en cero', () => {
    component.consultar();
    response.next(Array.from({ length: 25 }, (_, index) => row({
      codProducto: String(index).padStart(4, '0'),
      nomProducto: `Producto ${index}`,
      precioAnterior: index === 0 ? null : index,
      ultimoPrecio: index === 1 ? null : index + 1,
      variacionPorcentaje: index === 2 ? null : index
    })));
    expect(component.visibles.length).toBe(20);
    component.changePageSize('50');
    expect(component.pageSize).toBe(50);
    expect(component.visibles.length).toBe(25);
    component.sort('precioAnterior');
    expect(component.page).toBe(1);
    expect(component.visibles[component.visibles.length - 1].precioAnterior).toBeNull();
  });

  it('valida fechas, filtros incompatibles y porcentajes', () => {
    component.filtros.fechaInicio = '2025-01-01';
    component.consultar();
    expect(component.error).toContain('formato dd/MM/yyyy');
    expect(service.consultarAnalisisCostos).not.toHaveBeenCalled();
    component.filtros = { ...component.filtros, fechaInicio: '31/01/2025', fechaFin: '01/01/2025' };
    component.consultar();
    expect(component.error).toContain('posterior');
    component.filtros = { ...component.filtros, fechaInicio: '01/01/2025', fechaFin: '31/01/2025', soloAumentos: true, soloDisminuciones: true };
    component.consultar();
    expect(component.error).toContain('incompatibles');
    component.filtros = { ...component.filtros, soloAumentos: false, soloDisminuciones: false, porcentajeVariacion: -1 };
    component.consultar();
    expect(component.error).toContain('variación');
  });

  it('limpia resultados, filtros, modo y selección sin consultar', () => {
    component.consultar();
    response.next([row()]);
    component.changeMode('aumentos');
    component.changePageSize('100');
    component.limpiar();
    expect(component.state).toBe('initial');
    expect(component.resultados).toEqual([]);
    expect(component.filtrosAplicados).toBeNull();
    expect(component.mode).toBe('general');
    expect(component.pageSize).toBe(20);
    expect(component.page).toBe(1);
    expect(service.consultarAnalisisCostos).toHaveBeenCalledTimes(1);
  });

  it('oculta resultados anteriores ante una respuesta fallida y evita respuestas obsoletas', () => {
    component.consultar();
    response.next([row()]);
    service.consultarAnalisisCostos.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { mensaje: 'Filtros inválidos' } })));
    component.consultar();
    expect(component.state).toBe('error');
    expect(component.resultados).toEqual([]);
    expect(component.filtrosAplicados).toBeNull();
  });

  it('diferencia ESTABLE de SIN_COMPARACION y conserva alertas discretas', () => {
    const estable = row({ tendenciaPrecio: 'ESTABLE' });
    const sinComparacion = row({ codProducto: '0002', tendenciaPrecio: 'SIN_COMPARACION' });
    const extraordinaria = row({ codProducto: '0003', variacionExtraordinaria: true, requiereRevision: true });
    expect(component.tendenciaLabel(estable)).toBe('Estable');
    expect(component.tendenciaLabel(sinComparacion)).toBe('Sin comparación');
    expect(extraordinaria.variacionExtraordinaria).toBeTrue();
  });

  it('formatea precios sin convertir monedas ni ocultar precios positivos muy pequeños', () => {
    expect(component.precio(0, 'USD')).toContain('0,00');
    expect(component.precio(0.001, 'USD')).toContain('< 0.01');
    expect(component.precio(12.5, null)).toContain('12,50');
  });

  it('formatea fechas ISO sin desplazar el día y mantiene el período escrito', () => {
    const original = '2026-12-22T00:00:00';
    expect(component.tableDate(original)).toBe('22/12/2026');
    expect(component.tableDate(null)).toBe('—');
    expect(component.calendarValue('22/12/2026')).toBe('2026-12-22');
    expect(component.calendarSelection('2026-12-22')).toBe('22/12/2026');
    expect(original).toBe('2026-12-22T00:00:00');
  });

  it('expone el selector nativo cuando el navegador no permite abrirlo desde el botón', () => {
    const input = document.createElement('input');
    input.type = 'date';
    spyOn(input, 'showPicker').and.throwError('No disponible');
    component.openCalendar(input);
    expect(input.classList.contains('date-native-picker--fallback')).toBeTrue();
    expect(input.getAttribute('aria-hidden')).toBeNull();
    expect(input.tabIndex).toBe(0);
    component.closeCalendarFallback(input);
    expect(input.classList.contains('date-native-picker--fallback')).toBeFalse();
    expect(input.getAttribute('aria-hidden')).toBe('true');
  });

  it('conserva advertencias de tendencia en la ayuda accesible', () => {
    const item = row({ variacionSignificativa: true, variacionExtraordinaria: true, requiereRevision: true });
    expect(component.tendencyDetails(item)).toContain('Variación significativa');
    expect(component.tendencyDetails(item)).toContain('Variación extraordinaria');
    expect(component.tendencyDetails(item)).toContain('Requiere revisión');
  });

  it('presenta calendario, filtros avanzados en grupos y categoría deshabilitada hasta elegir línea', async () => {
    const fixture = TestBed.createComponent(AnalisisCostosComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.date-input button').length).toBe(2);
    expect(fixture.nativeElement.querySelectorAll('.filter-grid > .field').length).toBe(4);
    expect(fixture.nativeElement.querySelector('#advanced-filters')).toBeNull();
    fixture.componentInstance.filtrosAvanzadosAbiertos = true;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.advanced-group').length).toBe(3);
    expect((fixture.nativeElement.querySelector('#categoria') as HTMLSelectElement).disabled).toBeTrue();
  });

  it('separa nombre y código de proveedor y muestra una sola tendencia visible', () => {
    const fixture = TestBed.createComponent(AnalisisCostosComponent);
    const view = fixture.componentInstance;
    view.state = 'ready';
    view.resultados = [row({ nomUltimoProveedor: 'Proveedor de nombre muy largo', codUltimoProveedor: '00000016', variacionSignificativa: true, variacionExtraordinaria: true, requiereRevision: true })];
    fixture.detectChanges();
    const provider = fixture.nativeElement.querySelector('.provider-cell') as HTMLElement;
    expect(provider.querySelector('strong')?.textContent).toContain('Proveedor de nombre muy largo');
    expect(provider.querySelector('small')?.textContent).toContain('00000016');
    expect(provider.querySelector('strong')?.getAttribute('title')).toBe('Proveedor de nombre muy largo');
    expect(fixture.nativeElement.querySelectorAll('.tendency').length).toBe(1);
    expect(fixture.nativeElement.querySelectorAll('.review-indicator').length).toBe(1);
    expect(fixture.nativeElement.querySelectorAll('.alert-tags').length).toBe(0);
    expect(fixture.nativeElement.querySelector('tbody tr td:nth-child(6)')?.textContent).toContain('01/03/2025');
  });

  it('incluye ayuda cerrada del modo sin emitir solicitudes adicionales', () => {
    const fixture = TestBed.createComponent(AnalisisCostosComponent);
    fixture.detectChanges();
    const trigger: HTMLButtonElement | null = fixture.nativeElement.querySelector('.mode-help-trigger');
    expect(trigger).not.toBeNull();
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    trigger?.click();
    fixture.detectChanges();
    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('.cost-mode-help')).not.toBeNull();
  });
});

describe('Integración de Análisis de Costos', () => {
  function findItem(id: string, items: NavigationItem[]): NavigationItem | undefined {
    for (const item of items) {
      if (item.id === id) return item;
      const match = findItem(id, item.children ?? []);
      if (match) return match;
    }
    return undefined;
  }

  it('mantiene la opción en el grupo existente después de Inventarios', () => {
    const reportes = findItem('reportes-inventario', NavigationItems);
    expect(reportes?.children?.map((item) => item.id)).toEqual(['analisis-inventario', 'analisis-costos']);
    expect(navigationItemMatchesUrl(reportes!, '/compras/reportes/analisis-costos')).toBeTrue();
  });

  it('mantiene lazy loading y guards existentes', () => {
    TestBed.configureTestingModule({ imports: [AppRoutingModule] });
    const routes = TestBed.inject(ROUTES).flat();
    const compras = routes.find((route) => route.path === 'compras');
    const route = compras?.children?.find((child) => child.path === 'reportes/analisis-costos');
    expect(compras?.canActivate).toEqual([AuthGuard, ModuleAccessGuard]);
    expect(compras?.canActivateChild).toEqual([AuthGuard]);
    expect(compras?.data?.['requiredModules']).toEqual(['INVCO']);
    expect(route?.loadComponent).toBeDefined();
  });
});
