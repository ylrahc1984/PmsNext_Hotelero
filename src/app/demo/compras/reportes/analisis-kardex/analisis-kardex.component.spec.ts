import { HttpErrorResponse } from '@angular/common/http';
import { Component, Input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ROUTES } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { NgApexchartsModule } from 'ng-apexcharts';
import { AppRoutingModule } from 'src/app/app-routing.module';
import { AuthGuard } from 'src/app/core/guards/auth.guard';
import { ModuleAccessGuard } from 'src/app/core/guards/module-access.guard';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { NavigationItem, NavigationItems } from 'src/app/theme/layout/admin/navigation/navigation';
import { AlmacenService } from '../../almacen/almacen.service';
import { Almacen } from '../../almacen/interfaces/Almacen.interface';
import { Producto } from '../../producto-list/interfaces/Producto.interface';
import { ProductoService } from '../../producto-list/producto.service';
import { AnalisisKardexComponent } from './analisis-kardex.component';
import { KardexAnalisis, KardexEvolucionDiaria, KardexMovimiento } from './models/analisis-kardex.model';
import { AnalisisKardexService } from './services/analisis-kardex.service';

@Component({ selector: 'apx-chart', standalone: true, template: '' })
class ChartStubComponent {
  @Input() series: unknown;
  @Input() chart: unknown;
  @Input() labels: unknown;
  @Input() colors: unknown;
  @Input() legend: unknown;
  @Input() dataLabels: unknown;
  @Input() plotOptions: unknown;
  @Input() tooltip: unknown;
  @Input() stroke: unknown;
  @Input() markers: unknown;
  @Input() xaxis: unknown;
  @Input() yaxis: unknown;
  @Input() annotations: unknown;
}

describe('AnalisisKardexComponent', () => {
  let component: AnalisisKardexComponent;
  let service: jasmine.SpyObj<AnalisisKardexService>;
  let warehouseService: jasmine.SpyObj<AlmacenService>;
  let productService: jasmine.SpyObj<ProductoService>;
  let response: Subject<KardexAnalisis>;
  let toastError: jasmine.Spy;
  const warehouse = { CAC05_CodAlmacen: 'PRINCIP', CAC05_NomAlmacen: 'Principal' } as Almacen;
  const product = { MAC02_CodProducto: '0001198', MAC02_NomProducto: 'Aros de cebolla' } as Producto;
  const movement = (secuencia: number, overrides: Partial<KardexMovimiento> = {}): KardexMovimiento => ({
    secuencia, fecha: '2026-12-23T00:00:00', codProducto: '0001198', nomProducto: 'Aros de cebolla', unidadMedida: 'Kg', codAlmacen: 'PRINCIP',
    tipoDocumento: 'CMP', documentoInterno: `000${secuencia}`, documentoReferencia: '0000', descripcion: 'Compra', almacenOrigen: null,
    almacenDestino: 'PRINCIP', entrada: 1, salida: 0, saldo: 8, tipoMovimiento: 'CMP', ...overrides
  });
  const data = (movimientos: KardexMovimiento[] = []): KardexAnalisis => ({
    resumen: { codProducto: '0001198', nomProducto: 'Aros de cebolla', codAlmacen: 'PRINCIP', unidadMedida: 'Kg', fechaInicial: '2026-12-01T00:00:00',
      fechaFinal: '2026-12-23T00:00:00', documentoInventarioInicial: null, fechaInventarioInicial: null, fechaBaseCalculo: '2026-12-01T00:00:00',
      origenSaldoInicial: 'HISTORIAL_MOVIMIENTOS', saldoInicial: 12, totalEntradas: 1, totalSalidas: 5, saldoFinal: 8,
      cantidadMovimientos: movimientos.length, tieneInventarioInicial: false, tieneDetalleInventarioInicial: false, requiereRevisionSaldoInicial: false },
    movimientos, resumenPorTipo: [], evolucionDiaria: []
  });
  const day = (dayNumber: number, saldoFinalDia: number, overrides: Partial<KardexEvolucionDiaria> = {}): KardexEvolucionDiaria => ({
    fecha: `2026-12-${String(dayNumber).padStart(2, '0')}T00:00:00`, saldoInicialDia: saldoFinalDia,
    totalEntradas: 0, totalSalidas: 0, movimientoNeto: 0, saldoFinalDia, cantidadMovimientos: 0,
    tieneMovimientos: false, stockNegativo: saldoFinalDia < 0, sinExistencias: saldoFinalDia === 0, ...overrides
  });

  beforeEach(() => {
    response = new Subject<KardexAnalisis>();
    service = jasmine.createSpyObj<AnalisisKardexService>('AnalisisKardexService', ['consultar']);
    service.consultar.and.returnValue(response.asObservable());
    warehouseService = jasmine.createSpyObj<AlmacenService>('AlmacenService', ['getAlmacenes']);
    warehouseService.getAlmacenes.and.returnValue(of([warehouse]));
    productService = jasmine.createSpyObj<ProductoService>('ProductoService', ['getProductos']);
    productService.getProductos.and.returnValue(of({ datos: [product] }));
    toastError = jasmine.createSpy('toastError');
    TestBed.configureTestingModule({ providers: [
      { provide: AnalisisKardexService, useValue: service },
      { provide: AlmacenService, useValue: warehouseService },
      { provide: ProductoService, useValue: productService },
      { provide: OperationalDateService, useValue: { ensureLoaded: () => of('2026-12-23') } },
      { provide: ToastService, useValue: { error: toastError } }
    ] });
    TestBed.overrideComponent(AnalisisKardexComponent, {
      remove: { imports: [NgApexchartsModule] },
      add: { imports: [ChartStubComponent] }
    });
    component = TestBed.runInInjectionContext(() => new AnalisisKardexComponent());
  });

  const readyToConsult = () => { component.ngOnInit(); component.seleccionarProducto(product); };

  it('inicia sin consultar, aplica fecha operativa y selecciona PRINCIP', () => {
    component.ngOnInit();
    expect(service.consultar).not.toHaveBeenCalled();
    expect(component.filtros).toEqual({ codAlmacen: 'PRINCIP', codProducto: '', fechaInicial: '01/12/2026', fechaFinal: '23/12/2026' });
    expect(component.state).toBe('initial');
  });

  it('deja el almacén vacío si PRINCIP no está en el catálogo', () => {
    warehouseService.getAlmacenes.and.returnValue(of([{ ...warehouse, CAC05_CodAlmacen: 'OTRO' }]));
    component.ngOnInit();
    expect(component.filtros.codAlmacen).toBe('');
    component.limpiar();
    expect(component.filtros.codAlmacen).toBe('');
  });

  it('permite otro almacén y restablece PRINCIP al limpiar', () => {
    component.ngOnInit();
    component.filtros.codAlmacen = 'OTRO';
    component.limpiar();
    expect(component.filtros.codAlmacen).toBe('PRINCIP');
  });

  it('selecciona y limpia el producto sin perder ceros iniciales', () => {
    component.seleccionarProducto(product);
    expect(component.filtros.codProducto).toBe('0001198');
    component.limpiarProducto();
    expect(component.filtros.codProducto).toBe('');
  });

  it('valida el producto, las fechas y el máximo de 366 días inclusivos', () => {
    component.ngOnInit();
    component.consultar();
    expect(component.error).toContain('producto');
    component.seleccionarProducto(product);
    component.filtros.fechaInicial = '32/12/2026';
    component.consultar();
    expect(component.error).toContain('fechas válidas');
    component.filtros.fechaInicial = '24/12/2026';
    component.consultar();
    expect(component.error).toContain('posterior');
    component.filtros.fechaInicial = '01/01/2025';
    component.consultar();
    expect(component.error).toContain('366 días');
    expect(service.consultar).not.toHaveBeenCalled();
  });

  it('envía fechas ISO y conserva separados los filtros editados y aplicados', () => {
    readyToConsult();
    component.consultar();
    expect(service.consultar).toHaveBeenCalledOnceWith({ codAlmacen: 'PRINCIP', codProducto: '0001198', fechaInicial: '2026-12-01', fechaFinal: '2026-12-23' });
    response.next(data());
    component.filtros.fechaFinal = '20/12/2026';
    expect(component.filtrosAplicados?.fechaFinal).toBe('2026-12-23');
    expect(component.resultado?.resumen.saldoFinal).toBe(8);
    expect(component.date('2026-12-23T00:00:00')).toBe('23/12/2026');
  });

  it('cambia perspectivas sin peticiones nuevas y mantiene el período sin movimientos', () => {
    readyToConsult();
    component.consultar();
    response.next(data());
    component.setPerspective('evolucion');
    component.setPerspective('composicion');
    expect(service.consultar).toHaveBeenCalledTimes(1);
    expect(component.resultado?.movimientos).toEqual([]);
    expect(component.resultado?.resumen.saldoInicial).toBe(12);
  });

  it('pagina y filtra localmente sin alterar saldos ni pedir datos nuevos', () => {
    readyToConsult();
    component.consultar();
    response.next(data(Array.from({ length: 25 }, (_, index) => movement(index + 1))));
    expect(component.visibleMovements.length).toBe(20);
    component.page = 2;
    expect(component.visibleMovements.length).toBe(5);
    component.localSearch = '00025';
    component.changeLocalFilter();
    expect(component.filteredMovements.length).toBe(1);
    expect(component.resultado?.resumen.saldoFinal).toBe(8);
    expect(service.consultar).toHaveBeenCalledTimes(1);
  });

  it('conserva saldos negativos, referencias con ceros y advertencias del backend', () => {
    readyToConsult();
    component.consultar();
    response.next({ ...data([movement(1, { saldo: -0.123456, documentoReferencia: '0000' })]), resumen: { ...data().resumen, saldoFinal: -0.123456, requiereRevisionSaldoInicial: true, tieneInventarioInicial: true } });
    expect(component.resultado?.resumen.requiereRevisionSaldoInicial).toBeTrue();
    expect(component.resultado?.movimientos[0].saldo).toBe(-0.123456);
    expect(component.fmt(-0.123456)).toContain('123456');
    expect(component.displayReference('0000')).toBe('—');
    expect(component.resultado?.movimientos[0].documentoReferencia).toBe('0000');
  });

  it('cancela la respuesta anterior al consultar de nuevo y elimina resultados al limpiar', () => {
    readyToConsult();
    const first = new Subject<KardexAnalisis>();
    const second = new Subject<KardexAnalisis>();
    service.consultar.and.returnValues(first.asObservable(), second.asObservable());
    component.consultar();
    component.consultar();
    first.next(data([movement(1)]));
    expect(component.resultado).toBeNull();
    second.next(data());
    expect(component.state).toBe('ready');
    component.limpiar();
    expect(component.resultado).toBeNull();
    expect(component.filtrosAplicados).toBeNull();
    expect(component.state).toBe('initial');
  });

  it('explica el reinicio de inventario sin mostrar excepciones internas', () => {
    readyToConsult();
    service.consultar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { mensaje: 'Reinicio de inventario en el período' } })));
    component.consultar();
    expect(component.state).toBe('error');
    expect(component.error).toContain('Ajuste el rango');
    expect(toastError).toHaveBeenCalled();
  });

  it('calcula los indicadores de evolución sobre los 23 días completos', () => {
    readyToConsult();
    component.consultar();
    const days = Array.from({ length: 23 }, (_, index) => day(index + 1, index < 10 ? 12 : 8, { tieneMovimientos: [2, 4, 12, 20].includes(index + 1) }));
    response.next({ ...data(), evolucionDiaria: days });
    expect(component.evolutionMetrics).toEqual({ maximum: 12, minimum: 8, totalDays: 23, movementDays: 4, noStockDays: 0, negativeDays: 0 });
    expect(component.visibleDaily.length).toBe(20);
    expect(component.evolutionOptions.series?.length).toBe(3);
    component.dailyPage = 2;
    expect(component.visibleDaily.length).toBe(3);
    component.dailyFilter = 'movimientos';
    component.changeDailyFilter();
    expect(component.filteredDaily.length).toBe(4);
    expect(component.evolutionMetrics.totalDays).toBe(23);
    expect(component.evolutionOptions.labels?.length).toBe(23);
    expect(service.consultar).toHaveBeenCalledTimes(1);
  });

  it('filtra cero y negativo solo en la tabla, y preserva fracciones y series', () => {
    readyToConsult();
    component.consultar();
    response.next({ ...data(), evolucionDiaria: [day(1, 0.125), day(2, 0), day(3, -0.5)] });
    expect(component.evolutionMetrics).toEqual({ maximum: 0.125, minimum: -0.5, totalDays: 3, movementDays: 0, noStockDays: 1, negativeDays: 1 });
    const originalSeries = component.evolutionOptions.series;
    component.dailyFilter = 'sin-existencias';
    expect(component.filteredDaily.map((item) => item.saldoFinalDia)).toEqual([0]);
    component.dailyFilter = 'negativos';
    expect(component.filteredDaily.map((item) => item.saldoFinalDia)).toEqual([-0.5]);
    expect(component.evolutionOptions.series).toBe(originalSeries);
    expect(component.resultado?.evolucionDiaria.length).toBe(3);
  });

  it('mantiene todos los puntos de un período extenso y reduce marcadores y etiquetas visibles', () => {
    readyToConsult();
    component.consultar();
    const days = Array.from({ length: 90 }, (_, index) => day(index % 31 + 1, index / 10));
    response.next({ ...data(), evolucionDiaria: days });
    expect(component.evolutionOptions.labels?.length).toBe(90);
    expect(component.evolutionOptions.xaxis?.tickAmount).toBeLessThan(90);
    expect(component.evolutionOptions.markers?.size).toEqual([0, 0, 0]);
    component.dailyPageSize = 50;
    component.dailyPageSizeChanged();
    expect(component.visibleDaily.length).toBe(50);
    component.dailyPage = 2;
    expect(component.visibleDaily.length).toBe(40);
  });

  it('aplica los mismos colores por tipo a la dona y a las etiquetas', () => {
    readyToConsult();
    component.consultar();
    response.next({ ...data(), resumenPorTipo: [
      { tipoMovimiento: 'CMP', descripcionMovimiento: 'Compras del período', cantidadMovimientos: 1, totalEntradas: 0.125, totalSalidas: 0, movimientoNeto: 0.125 },
      { tipoMovimiento: 'SAL', descripcionMovimiento: 'Salidas de almacén', cantidadMovimientos: 1, totalEntradas: 0, totalSalidas: 0.5, movimientoNeto: -0.5 }
    ] });
    expect(component.donutOptions.colors).toEqual([component.movementColor('CMP'), component.movementColor('SAL')]);
    expect(component.compositionOptions.xaxis?.categories).toEqual(['Compras', 'Movimientos de almacén']);
    expect(component.compositionOptions.dataLabels?.enabled).toBeTrue();
    expect(component.totalTypeNet).toBeCloseTo(-0.375);
  });

  it('presenta producto y origen en una sola tarjeta y muestra filtros de la tabla diaria', () => {
    const fixture = TestBed.createComponent(AnalisisKardexComponent);
    fixture.detectChanges();
    const view = fixture.componentInstance;
    view.seleccionarProducto(product);
    view.consultar();
    response.next({ ...data(), evolucionDiaria: [day(1, 8)] });
    fixture.detectChanges();
    const identity = fixture.nativeElement.querySelector('.identity-card') as HTMLElement;
    expect(identity.querySelector('.product-summary')).not.toBeNull();
    expect(identity.querySelector('.origin')).not.toBeNull();
    view.setPerspective('evolucion');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#daily-view')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#daily-page-size')).not.toBeNull();
  });

  it('registra la ruta bajo INVCO y la opción en el submenú de reportes', () => {
    const find = (items: NavigationItem[], id: string): NavigationItem | undefined => {
      for (const item of items) {
        if (item.id === id) return item;
        const child = find(item.children ?? [], id);
        if (child) return child;
      }
      return undefined;
    };
    const menu = find(NavigationItems, 'reportes-inventario');
    expect(menu?.children?.some((item) => item.id === 'analisis-kardex' && item.url === '/compras/reportes/analisis-kardex')).toBeTrue();
  });
});

describe('Ruta de Análisis de Kardex', () => {
  it('usa carga diferida bajo los guards y permisos INVCO de Compras', () => {
    TestBed.configureTestingModule({ imports: [AppRoutingModule] });
    const routes = TestBed.inject(ROUTES).flat();
    const compras = routes.find((item) => item.path === 'compras');
    expect(compras?.data?.['requiredModules']).toEqual(['INVCO']);
    expect(compras?.canActivate).toEqual([AuthGuard, ModuleAccessGuard]);
    expect(compras?.canActivateChild).toEqual([AuthGuard]);
    expect(compras?.children?.find((item) => item.path === 'reportes/analisis-kardex')?.loadComponent).toBeDefined();
  });
});
