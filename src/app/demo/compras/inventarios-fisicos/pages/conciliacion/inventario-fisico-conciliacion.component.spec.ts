import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, Subject } from 'rxjs';
import { AlmacenService } from '../../../almacen/almacen.service';
import { CategoriaProductoService } from '../../../categoria-producto/categoria-producto.service';
import { LineaProductoService } from '../../../linea-producto/linea-producto.service';
import { ConciliacionResumen, ConciliacionVigencia, InventarioFisicoAdministracion, InventarioFisicoAplicacion } from '../../models/inventario-fisico.models';
import { InventarioFisicoService } from '../../services/inventario-fisico.service';
import { InventarioFisicoConciliacionComponent } from './inventario-fisico-conciliacion.component';

describe('Aplicación definitiva desde conciliación', () => {
  const numero = 'INV0000560';
  const abierto = {
    numInventario: numero, estado: 'ABI', estadoOperativo: 'EN_CONTEO', fechaConciliacion: '2026-12-26',
    fechaInventario: '2026-12-25', codAlmacen: 'ALM', totalProductos: 3,
    productosContados: 1, productosPendientes: 2
  } as InventarioFisicoAdministracion;
  const resumen = {
    totalProductos: 3, productosFaltantes: 1, productosSobrantes: 1,
    valorInventarioTeorico: 100, valorInventarioFisico: 80,
    valorFaltantes: 30, valorSobrantes: 10, valorDiferenciaNeta: -20
  } as ConciliacionResumen;
  const vigente = { conciliacionVigente: true } as ConciliacionVigencia;
  const resultado = {
    numInventario: numero, fechaAplicacion: '2026-12-26', operadorAplicacion: 'operador',
    estado: 'PRO', estadoOperativo: 'PROCESADO', valorInventarioFisico: 80,
    valorDiferenciaNeta: -20, numAjusteIngreso: 'ING1', numAjusteEgreso: 'EGR1',
    yaProcesado: false, exito: true
  } as InventarioFisicoAplicacion;

  let fixture: ComponentFixture<InventarioFisicoConciliacionComponent>;
  let api: jasmine.SpyObj<InventarioFisicoService>;
  let aplicado: boolean;

  beforeEach(async () => {
    sessionStorage.removeItem(`inventario-fisico-conciliacion-pendiente:${numero}`);
    aplicado = false;
    api = jasmine.createSpyObj<InventarioFisicoService>('InventarioFisicoService', [
      'consultar', 'resumenConciliacion', 'detalleConciliacion', 'gruposConciliacion',
      'vigenciaConciliacion', 'aplicarInventario'
    ]);
    api.consultar.and.callFake(() => of([{ ...abierto,
      estado: aplicado ? 'PRO' : 'ABI', estadoOperativo: aplicado ? 'PROCESADO' : 'EN_CONTEO',
      fechaAplicacion: aplicado ? resultado.fechaAplicacion : null
    }]));
    api.resumenConciliacion.and.returnValue(of(resumen));
    api.detalleConciliacion.and.returnValue(of([]));
    api.gruposConciliacion.and.returnValue(of([]));
    api.vigenciaConciliacion.and.returnValue(of(vigente));

    await TestBed.configureTestingModule({
      imports: [InventarioFisicoConciliacionComponent],
      providers: [
        { provide: InventarioFisicoService, useValue: api },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ numInventario: numero }) } } },
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate') } },
        { provide: AlmacenService, useValue: { getAlmacenes: () => of([]) } },
        { provide: LineaProductoService, useValue: { getLineas: () => of([]) } },
        { provide: CategoriaProductoService, useValue: { getCategoriasPorLinea: () => of([]) } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(InventarioFisicoConciliacionComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('permite confirmar con pendientes y ejecuta una sola aplicación', async () => {
    const component = fixture.componentInstance;
    expect(component.puedeAplicar).toBeTrue();
    await component.prepararAplicacion();
    fixture.detectChanges();
    expect(component.confirmarAplicacion).toBeTrue();
    expect(api.vigenciaConciliacion).toHaveBeenCalledTimes(3);
    expect(fixture.nativeElement.textContent).toContain('Los productos pendientes de conteo serán confirmados con existencia física cero');
    expect(fixture.nativeElement.textContent).toContain('Aplicar definitivamente');

    const pendiente = new Subject<InventarioFisicoAplicacion>();
    api.aplicarInventario.and.returnValue(pendiente.asObservable());
    component.aceptaAplicacion = true;
    const ejecucion = component.ejecutarAplicacion();
    expect(component.procesando).toBeTrue();
    await component.ejecutarAplicacion();
    expect(api.aplicarInventario).toHaveBeenCalledOnceWith(numero);
    aplicado = true;
    pendiente.next(resultado);
    pendiente.complete();
    await ejecucion;
    fixture.detectChanges();
    expect(component.procesado).toBeTrue();
    expect(component.puedeAplicar).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('Inventario procesado correctamente');
    expect(fixture.nativeElement.textContent).toContain('ING1');
    expect(fixture.nativeElement.textContent).toContain('EGR1');
  });

  it('detiene la confirmación si la vigencia cambió al consultarla de nuevo', async () => {
    api.vigenciaConciliacion.and.returnValues(
      of(vigente), of({ ...vigente, conciliacionVigente: false })
    );
    await fixture.componentInstance.prepararAplicacion();
    expect(fixture.componentInstance.confirmarAplicacion).toBeFalse();
    expect(fixture.componentInstance.aviso).toContain('Genere una nueva conciliación');
    expect(api.aplicarInventario).not.toHaveBeenCalled();
  });
});
