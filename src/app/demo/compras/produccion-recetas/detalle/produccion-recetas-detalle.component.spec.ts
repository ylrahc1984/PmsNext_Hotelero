import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { PuntosVentaRestauranteService } from 'src/app/demo/restaurante/puntos-venta-restaurante/puntos-venta-restaurante.service';
import { DetalleHistoricoReceta, IngredienteHistoricoReceta, ResumenAlmacenReceta } from '../produccion-recetas.models';
import { ProduccionRecetasService } from '../produccion-recetas.service';
import { ProduccionRecetasDetalleComponent } from './produccion-recetas-detalle.component';

describe('ProduccionRecetasDetalleComponent', () => {
  const ingrediente = (codProducto: string, codAlmacen: string, total: number): IngredienteHistoricoReceta => ({
    tipoOperacion: 'PRC', numOpe: '0009066', puntoVenta: 'PL', fechaProceso: '2026-12-27T00:00:00',
    origenConsumo: 'VT', descripcionOrigen: 'Ventas', codAlmacen, nombreAlmacen: null, centroCosto: '',
    codReceta: 'R1', nombreReceta: 'Receta', tipoProducto: 'P', codProducto, codLinea: 'L', nombreProducto: 'Producto',
    unidadPrincipal: 'UN', codEquivalencia: null, unidadSecundaria: null, cantidadDescarga: 1, cantidad: 1, costo: total, total
  });
  const detail: DetalleHistoricoReceta = {
    encabezado: { tipoOperacion: 'PRC', numOpe: '0009066', puntoVenta: 'PL', fechaProceso: '2026-12-27T00:00:00', descripcion: 'Producción', numAsiento: null, total: 30, operador: 'NOBANDO' },
    ingredientes: [ingrediente('P1', 'A', 10), ingrediente('P1', 'B', 20)]
  };
  const summary: ResumenAlmacenReceta[] = [
    { codAlmacen: 'A', nombreAlmacen: 'Uno', totalIngredientes: 1, productosDiferentes: 1, recetasDiferentes: 1, procesosDiferentes: 1, puntosVentaDiferentes: 1, costoTotal: 10, porcentajeParticipacion: 33.33 },
    { codAlmacen: 'B', nombreAlmacen: 'Dos', totalIngredientes: 1, productosDiferentes: 1, recetasDiferentes: 1, procesosDiferentes: 1, puntosVentaDiferentes: 1, costoTotal: 20, porcentajeParticipacion: 66.67 }
  ];
  let api: jasmine.SpyObj<ProduccionRecetasService>;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let component: ProduccionRecetasDetalleComponent;
  let router: jasmine.SpyObj<Router>;
  let routeMock: { paramMap: ReturnType<BehaviorSubject<ReturnType<typeof convertToParamMap>>['asObservable']>; snapshot: { queryParams: Record<string, string>; queryParamMap?: ReturnType<typeof convertToParamMap> } };

  beforeEach(() => {
    api = jasmine.createSpyObj<ProduccionRecetasService>('ProduccionRecetasService', ['consultarDetalle', 'consultarResumenAlmacenes', 'consultarProductosConsolidados']);
    api.consultarDetalle.and.returnValue(of(detail));
    api.consultarResumenAlmacenes.and.returnValue(of(summary));
    api.consultarProductosConsolidados.and.returnValue(of([]));
    params = new BehaviorSubject(convertToParamMap({ numeroOperacion: '0009066' }));
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    routeMock = { paramMap: params.asObservable(), snapshot: { queryParams: { pagina: '2' } } };
    TestBed.configureTestingModule({ providers: [
      { provide: ProduccionRecetasService, useValue: api },
      { provide: ActivatedRoute, useValue: routeMock },
      { provide: Router, useValue: router },
      { provide: PuntosVentaRestauranteService, useValue: { getPuntosVenta: () => of([]) } },
      { provide: MonedaService, useValue: { getAll: () => of([]) } }
    ] });
    component = TestBed.runInInjectionContext(() => new ProduccionRecetasDetalleComponent());
    component.ngOnInit();
  });

  it('regresa al centro con la fecha y el filtro de origen', () => {
    routeMock.snapshot.queryParams = { origen: 'centro', fecha: '2026-12-28', filtro: 'procesados', pagina: '2' };
    routeMock.snapshot.queryParamMap = convertToParamMap(routeMock.snapshot.queryParams);
    expect(component.destinoVolver()).toBe('centro de procesamiento');
    component.volver();
    expect(router.navigate).toHaveBeenCalledWith(['/compras/produccion-recetas/centro-procesamiento'], { queryParams: routeMock.snapshot.queryParams });
  });

  it('carga detalle y resumen, calcula KPI globales y difiere el consolidado', () => {
    expect(api.consultarDetalle).toHaveBeenCalledOnceWith('0009066');
    expect(api.consultarResumenAlmacenes).toHaveBeenCalledOnceWith('0009066');
    expect(api.consultarProductosConsolidados).not.toHaveBeenCalled();
    expect(component.productosDiferentes()).toBe(1);
    expect(component.almacenesUtilizados()).toBe(2);
    expect(component.costoDetalle()).toBe(30);
    expect(component.conciliacion()).toBeFalse();
    component.setFiltroAlmacen('A');
    expect(component.ingredientesFiltrados().length).toBe(1);
    expect(component.productosDiferentes()).toBe(1);
    expect(component.subtotalIngredientes()).toBe(10);
    component.seleccionarTab('productos');
    component.seleccionarTab('ingredientes');
    component.seleccionarTab('productos');
    expect(api.consultarProductosConsolidados).toHaveBeenCalledTimes(1);
    component.volver();
    expect(router.navigate).toHaveBeenCalledWith(['/compras/produccion-recetas'], { queryParams: { pagina: '2' } });
  });

  it('conserva el detalle cuando falla el resumen y permite reintentar solo ese endpoint', () => {
    api.consultarResumenAlmacenes.and.returnValue(throwError(() => new Error('Resumen fallido')));
    params.next(convertToParamMap({ numeroOperacion: '0009067' }));
    expect(component.detalle()).not.toBeNull();
    expect(component.errorResumen()).toBe('Resumen fallido');
    expect(component.resumen()).toBeNull();
    api.consultarResumenAlmacenes.and.returnValue(of(summary));
    component.reintentarResumen();
    expect(component.resumen()?.length).toBe(2);
    expect(api.consultarDetalle).toHaveBeenCalledTimes(2);
  });

  it('reintenta el detalle sin repetir un resumen ya recuperado', () => {
    api.consultarDetalle.and.returnValue(throwError(() => new Error('Detalle fallido')));
    params.next(convertToParamMap({ numeroOperacion: '0009070' }));
    expect(component.errorDetalle()).toBe('Detalle fallido');
    api.consultarDetalle.and.returnValue(of(detail));
    component.reintentarDetalle();
    expect(component.detalle()).toEqual(detail);
    expect(api.consultarResumenAlmacenes).toHaveBeenCalledTimes(2);
  });

  it('descarta el detalle anterior al cambiar la ruta y maneja 404', () => {
    const pending = new Subject<DetalleHistoricoReceta>();
    api.consultarDetalle.and.returnValue(pending.asObservable());
    params.next(convertToParamMap({ numeroOperacion: '0009068' }));
    expect(component.detalle()).toBeNull();
    api.consultarDetalle.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    params.next(convertToParamMap({ numeroOperacion: '0009069' }));
    pending.next(detail);
    expect(component.detalle()).toBeNull();
    expect(component.noEncontrada()).toBeTrue();
  });

  it('advierte discrepancias económicas sin modificar importes', () => {
    component.resumen.set([{ ...summary[0], costoTotal: 11 }, summary[1]]);
    expect(component.conciliacion()).toBeTrue();
    expect(component.detalle()?.encabezado.total).toBe(30);
    expect(component.barraPorcentaje(150)).toBe(100);
    expect(component.porcentajeVisible(150)).toContain('150');
  });

  it('acepta una producción registrada sin ingredientes', () => {
    api.consultarDetalle.and.returnValue(of({ ...detail, ingredientes: [] }));
    params.next(convertToParamMap({ numeroOperacion: '0009071' }));
    expect(component.detalle()?.ingredientes).toEqual([]);
    expect(component.productosDiferentes()).toBe(0);
    expect(component.almacenesUtilizados()).toBe(0);
    expect(component.errorDetalle()).toBe('');
  });

  it('filtra, ordena y pagina productos consolidados sin nuevas solicitudes', () => {
    const products = Array.from({ length: 12 }, (_, index) => ({
      codAlmacen: index < 6 ? 'A' : 'B', nombreAlmacen: null, codProducto: `P${index}`, nombreProducto: `Producto ${index}`,
      codLinea: 'L', unidadPrincipal: 'UN', cantidadDescarga: index + 1, costoTotal: index + 1,
      totalRegistros: 1, recetasDiferentes: 1, procesosDiferentes: 1, puntosVentaDiferentes: 1
    }));
    api.consultarProductosConsolidados.and.returnValue(of(products));
    component.seleccionarTab('productos');
    expect(component.productosFiltrados().length).toBe(12);
    expect(component.subtotalProductos()).toBe(78);
    component.cambiarPagina('productos', 1);
    expect(component.productosVisibles().length).toBe(2);
    component.ordenarProductos('costoTotal');
    expect(component.productoPage()).toBe(1);
    component.setFiltroAlmacenProducto('A');
    expect(component.productosFiltrados().length).toBe(6);
    expect(component.subtotalProductos()).toBe(21);
    expect(api.consultarProductosConsolidados).toHaveBeenCalledTimes(1);
  });
});
