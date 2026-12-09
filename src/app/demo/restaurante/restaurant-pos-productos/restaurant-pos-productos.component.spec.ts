import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { By } from '@angular/platform-browser';
import { Observable, Subject, of } from 'rxjs';
import { AuthService } from 'src/app/core/services/auth.service';
import { OperationalPolicyService } from 'src/app/core/services/operational-policy.service';
import { RestaurantProductConfigDialogComponent } from '../dialogs/restaurant-product-config-dialog/restaurant-product-config-dialog.component';
import { ProductoMenu } from '../interfaces/producto-menu.interface';
import { RecetaModificadorDisponible } from '../interfaces/receta-modificador-disponible.interface';
import { RestaurantCommandPrintService } from '../printing/restaurant-command-print.service';
import { CategoriasMenuService } from '../services/categorias-menu.service';
import { NotaPedidoRestauranteService } from '../services/nota-pedido-restaurante.service';
import { ProductosMenuService } from '../services/productos-menu.service';
import { RecetaModificadorService } from '../services/receta-modificador.service';
import { RestaurantOperationContextService } from '../services/restaurant-operation-context.service';
import { RestaurantPosProductosComponent } from './restaurant-pos-productos.component';

describe('RestaurantPosProductosComponent modifier display', () => {
  let fixture: ComponentFixture<RestaurantPosProductosComponent>;
  let component: RestaurantPosProductosComponent;
  let requests: Subject<RecetaModificadorDisponible[]>[];
  let calls: Array<[string, string]>;

  const product = (code: string): ProductoMenu => ({
    MPV05_CodLstPrecio: 'LSTRE', MPV01_CodCategoria: '026', MPV01_CodGrupo: 'ALIMEN',
    MPV05_CodProducto: code, MPV05_DesProducto: 'NACHOS LOCOS', MPV05_NomCorto: 'NACHOS',
    MPV05_PrecioTotal: 10000, MPV05_CostoProdu: 0, MPV05_Impuesto: 100,
    MPV05_Moneda: 'COL'
  });
  const modifier = (id: number, orden: number): RecetaModificadorDisponible => ({
    id, orden, codReceta: 'CRC-0047', codModificador: `CRC-${id}`, nombreModificador: `MOD ${id}`,
    nombreCorto: `MOD ${id}`, codCategoria: '026', codGrupo: 'ALIMEN', unidadMedida: 'Os',
    urlImagen: '', cabys: '', codListaPrecio: 'LSTRE', precio: 2000, codigoImpuesto: 1, moneda: 'COL'
  });

  beforeEach(async () => {
    requests = [];
    calls = [];
    await TestBed.configureTestingModule({
      imports: [RestaurantPosProductosComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: '12' }), queryParamMap: convertToParamMap({ puntoVenta: 'PV' }) } } },
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate') } },
        { provide: RestaurantOperationContextService, useValue: { getSelectedTableContext: () => null, getSelectedPointOfSale: () => ({ codigo: 'PV', descripcion: 'POS', detalle: { MPV10_CodLstPrecio: 'LSTRE', MPV04_Moneda: 'COL', MPV07_CodComanda: 'RR' } }) } },
        { provide: CategoriasMenuService, useValue: { obtenerCategoriasVisibles: () => of([]) } },
        { provide: ProductosMenuService, useValue: { obtenerProductosPorCategoria: () => of([]) } },
        { provide: RecetaModificadorService, useValue: { obtenerDisponibles: (code: string, list: string): Observable<RecetaModificadorDisponible[]> => { calls.push([code, list]); const request = new Subject<RecetaModificadorDisponible[]>(); requests.push(request); return request.asObservable(); } } },
        { provide: NotaPedidoRestauranteService, useValue: {} },
        { provide: RestaurantCommandPrintService, useValue: {} },
        { provide: OperationalPolicyService, useValue: {} },
        { provide: AuthService, useValue: { getCurrentUser: () => ({ usuario: 'TEST' }) } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(RestaurantPosProductosComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const dialog = (): RestaurantProductConfigDialogComponent =>
    fixture.debugElement.query(By.directive(RestaurantProductConfigDialogComponent)).componentInstance;

  it('opens immediately, loads the active product and list, and sorts by order then id', () => {
    component.abrirModalConfiguracion(product('CRC-0047'));
    fixture.detectChanges();
    expect(dialog().modificadoresState.status).toBe('loading');
    expect(calls).toEqual([['CRC-0047', 'LSTRE']]);
    requests[0].next([modifier(3, 2), modifier(2, 1), modifier(1, 1)]);
    fixture.detectChanges();
    expect(component.modificadoresState.items.map((item) => item.id)).toEqual([1, 2, 3]);
    expect(fixture.nativeElement.querySelectorAll('.modifier-card').length).toBe(3);
    expect(fixture.nativeElement.querySelector('.has-modifiers')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.modifiers-section button, .modifiers-section input')).toBeNull();
  });

  it('hides the section and compact layout for an empty response', () => {
    component.abrirModalConfiguracion(product('CRC-0056'));
    requests[0].next([]);
    fixture.detectChanges();
    expect(component.modificadoresState.status).toBe('success');
    expect(fixture.nativeElement.querySelector('.modifiers-section')).toBeNull();
    expect(fixture.nativeElement.querySelector('.has-modifiers')).toBeNull();
  });

  it('shows an error and retries without losing dialog fields', () => {
    component.abrirModalConfiguracion(product('CRC-0047'));
    fixture.detectChanges();
    dialog().comentario = 'Sin cebolla';
    dialog().cantidad = 3;
    dialog().puestoMesa = 5;
    dialog().tiempo = 1;
    requests[0].error(new Error('offline'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.modifiers-status--error')).not.toBeNull();
    fixture.nativeElement.querySelector('.modifiers-status button').click();
    fixture.detectChanges();
    expect(calls.length).toBe(2);
    expect(dialog().comentario).toBe('Sin cebolla');
    expect(dialog().cantidad).toBe(3);
    expect(dialog().puestoMesa).toBe(5);
    expect(dialog().tiempo).toBe(1);
  });

  it('cancels pending responses on close and product change', () => {
    component.abrirModalConfiguracion(product('CRC-A'));
    const first = requests[0];
    component.cerrarModalConfiguracion();
    expect(first.observed).toBeFalse();
    expect(component.modificadoresState.status).toBe('idle');
    component.abrirModalConfiguracion(product('CRC-B'));
    const second = requests[1];
    component.abrirModalConfiguracion(product('CRC-C'));
    expect(second.observed).toBeFalse();
    first.next([modifier(1, 1)]);
    second.next([modifier(2, 1)]);
    expect(component.productoConfigActivo?.MPV05_CodProducto).toBe('CRC-C');
    expect(component.modificadoresState.status).toBe('loading');
    requests[2].next([modifier(3, 1)]);
    expect(component.modificadoresState.items[0].id).toBe(3);
  });

  it('cancels the pending modifier request when leaving the screen', () => {
    component.abrirModalConfiguracion(product('CRC-0047'));
    component.ngOnDestroy();
    expect(requests[0].observed).toBeFalse();
  });

  it('preserves comment rules and the original confirmed cart line during loading', () => {
    component.abrirModalConfiguracion(product('CRC-0047'));
    fixture.detectChanges();
    const textarea = fixture.nativeElement.querySelector('.config-section textarea') as HTMLTextAreaElement;
    expect(textarea.getAttribute('rows')).toBe('4');
    expect(textarea.getAttribute('maxlength')).toBe('200');
    expect(textarea.getAttribute('placeholder')).toContain('Sin cebolla');
    dialog().comentario = '  Sin cebolla  ';
    dialog().cantidad = 2;
    dialog().puestoMesa = 4;
    dialog().tiempo = 3;
    dialog().confirmar();
    const item = component.restaurantCartStore.items()[0];
    expect(item.codConsumo).toBe('CRC-0047');
    expect(item.comentario).toBe('Sin cebolla');
    expect(item.cantidad).toBe(2);
    expect(item.puestoMesa).toBe(4);
    expect(item.tiempo).toBe(3);
    expect(item.precio).toBe(10000);
    expect(item.total).toBe(20000);
    expect(item.modificar).toBe('');
    const payload = component['buildNotaPedidoPayload']([item]);
    expect(payload.detalle[0]).toEqual({
      codConsumo: 'CRC-0047', nomConsumo: 'NACHOS LOCOS', grupo: 'ALIMEN', categoria: '026',
      cantidad: 2, precio: 10000, total: 20000, modificar: '', incluido: false,
      exonerado: '0', moneda: 'COL', pax: 4, tiempo: 3, comentario: 'Sin cebolla',
      orden: 1, operador: 'TEST'
    });
    expect('modificadores' in payload.detalle[0]).toBeFalse();
    expect(component.productoConfigActivo).toBeNull();
    expect(requests[0].observed).toBeFalse();
  });
});
