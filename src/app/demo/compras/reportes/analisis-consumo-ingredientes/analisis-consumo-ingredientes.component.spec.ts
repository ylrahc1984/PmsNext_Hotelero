import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { AlmacenService } from '../../almacen/almacen.service';
import { ConsolidadoProductoReceta, ResumenAlmacenReceta } from '../../produccion-recetas/produccion-recetas.models';
import { ProduccionRecetasService } from '../../produccion-recetas/produccion-recetas.service';
import { PuntosVentaRestauranteService } from 'src/app/demo/restaurante/puntos-venta-restaurante/puntos-venta-restaurante.service';
import { AnalisisConsumoIngredientesComponent } from './analisis-consumo-ingredientes.component';

const registro = (codProducto: string, costoTotal: number): ConsolidadoProductoReceta => ({
  codAlmacen: codProducto === 'A' ? 'X' : 'Y', nombreAlmacen: codProducto === 'A' ? 'Uno' : 'Dos',
  codProducto, nombreProducto: `Producto ${codProducto}`, codLinea: 'L', unidadPrincipal: 'kg',
  cantidadDescarga: 2, costoTotal, totalRegistros: 3, recetasDiferentes: 1,
  procesosDiferentes: 1, puntosVentaDiferentes: 1
});

describe('AnalisisConsumoIngredientesComponent', () => {
  let service: jasmine.SpyObj<ProduccionRecetasService>;
  let component: AnalisisConsumoIngredientesComponent;
  let fixture: ReturnType<typeof TestBed.createComponent<AnalisisConsumoIngredientesComponent>>;

  beforeEach(async () => {
    service = jasmine.createSpyObj('ProduccionRecetasService', ['consultarConsolidadoPeriodo', 'consultarResumenPeriodo']);
    service.consultarConsolidadoPeriodo.and.returnValue(of([registro('A', 40), registro('B', 10)]));
    service.consultarResumenPeriodo.and.returnValue(of(null as unknown as ResumenAlmacenReceta[]));
    await TestBed.configureTestingModule({
      imports: [AnalisisConsumoIngredientesComponent],
      providers: [
        { provide: ProduccionRecetasService, useValue: service },
        { provide: OperationalDateService, useValue: { ensureLoaded: () => of('2026-12-29') } },
        { provide: PuntosVentaRestauranteService, useValue: { getPuntosVenta: () => of([]) } },
        { provide: AlmacenService, useValue: { getAlmacenes: () => of([]) } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(AnalisisConsumoIngredientesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('inicializa el mes desde la fecha operativa y consulta los dos endpoints', () => {
    expect(component.filtros.fechaInicio).toBe('2026-12-01');
    expect(component.filtros.fechaFin).toBe('2026-12-29');
    expect(service.consultarConsolidadoPeriodo).toHaveBeenCalledTimes(1);
    expect(service.consultarResumenPeriodo).toHaveBeenCalledTimes(1);
    expect(component.analisis().costoTotal).toBe(50);
  });

  it('aplica búsqueda, limpia filtros y actualiza el período aplicado', () => {
    component.filtros.busqueda = 'Producto A';
    component.consultar();
    expect(component.registros().length).toBe(1);
    expect(component.analisis().costoTotal).toBe(40);
    expect(component.analisis().hallazgoPrincipal.tipo).toBe('universo-reducido');
    component.filtros.fechaInicio = '2025-01-01';
    component.actualizar();
    expect(service.consultarConsolidadoPeriodo.calls.mostRecent().args[0].fechaInicio).toBe('2026-12-01');
    component.limpiar();
    expect(component.registros().length).toBe(2);
    expect(component.filtros.busqueda).toBe('');
  });

  it('ordena, pagina y explora sin alterar los KPI', () => {
    const total = component.analisis().costoTotal;
    component.sort('codProducto');
    expect(component.tabla()[0].codProducto).toBe('A');
    component.cambiarTamano(1);
    expect(component.pagina().length).toBe(1);
    expect(component.paginas()).toBe(2);
    component.seleccionarProducto(component.analisis().productos[0]);
    expect(component.tabla().length).toBe(1);
    component.seleccionarAlmacen(component.analisis().almacenes[0]);
    expect(component.tabla().length).toBe(1);
    expect(component.analisis().costoTotal).toBe(total);
    component.limpiarExploracion();
    expect(component.tabla().length).toBe(2);
  });

  it('explora un umbral acumulado sin cambiar KPI ni solicitar datos y reemplaza la selección anterior', () => {
    const costo = component.analisis().costoTotal;
    const consultas = service.consultarConsolidadoPeriodo.calls.count();
    component.seleccionarProducto(component.analisis().productos[1]);
    const corte80 = component.concentracion80()!;
    component.seleccionarUmbral(corte80);
    expect(component.explorandoProducto()).toBeNull();
    expect(component.explorandoUmbral()).toBe(80);
    expect(component.tabla().map((item) => item.codProducto)).toEqual(['A']);
    expect(component.analisis().costoTotal).toBe(costo);
    expect(service.consultarConsolidadoPeriodo.calls.count()).toBe(consultas);
    component.seleccionarUmbral(corte80);
    expect(component.tabla().length).toBe(2);
  });

  it('presenta período y kilogramos sin alterar valores originales', () => {
    expect(component.periodo('2026-12-15')).toBe('15/12/2026');
    expect(component.unidad('KG')).toBe('kg');
    expect(component.unidad('Kg')).toBe('kg');
    expect(component.registros()[0].unidadPrincipal).toBe('kg');
  });

  it('representa en el anillo las participaciones reales de los almacenes', () => {
    expect(component.graficoAlmacenes()).toContain('0% 80%');
    expect(component.graficoAlmacenes()).toContain('80% 100%');
    expect(component.analisis().costoTotal).toBe(50);
  });

  it('mantiene resultados anteriores ante filtros inválidos y distingue un error de red', () => {
    component.filtros.fechaInicio = '2026-12-30';
    component.consultar();
    expect(component.validation).toContain('período válido');
    expect(component.analisis().costoTotal).toBe(50);
    service.consultarConsolidadoPeriodo.and.returnValue(throwError(() => new Error('Sin conexión')));
    component.filtros.fechaInicio = '2026-12-01';
    component.consultar();
    expect(component.state).toBe('error');
    expect(component.error).toBe('Sin conexión');
  });

  it('presenta el consolidado si falla únicamente el resumen de almacenes', () => {
    service.consultarResumenPeriodo.and.returnValue(throwError(() => new Error('Resumen no disponible')));
    component.consultar();
    expect(component.state).toBe('ready');
    expect(component.analisis().costoTotal).toBe(50);
    expect(component.partialWarning).toContain('no está disponible');
  });

  it('ignora respuestas anteriores después de una nueva consulta', () => {
    const viejo = new Subject<ConsolidadoProductoReceta[]>();
    service.consultarConsolidadoPeriodo.and.returnValue(viejo);
    component.consultar();
    expect(component.state).toBe('loading');
    service.consultarConsolidadoPeriodo.and.returnValue(of([registro('B', 5)]));
    component.consultar();
    viejo.next([registro('A', 999)]); viejo.complete();
    expect(component.analisis().costoTotal).toBe(5);
    expect(component.state).toBe('ready');
  });
});
