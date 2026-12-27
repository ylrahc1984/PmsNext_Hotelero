import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AnalisisCostos } from '../../models/analisis-costos.model';
import { AnalisisCostosDetalleComponent } from './analisis-costos-detalle.component';
import { AnalisisCostosHistorial } from '../../models/analisis-costos.model';
import { AnalisisCostosService } from '../../services/analisis-costos.service';
import { Subject } from 'rxjs';

describe('AnalisisCostosDetalleComponent', () => {
  let historyService: jasmine.SpyObj<AnalisisCostosService>;
  let historyResponse: Subject<AnalisisCostosHistorial[]>;

  const producto = (overrides: Partial<AnalisisCostos> = {}): AnalisisCostos => ({
    codProducto: '0000000254', nomProducto: 'Producto', codLinea: null, nomLinea: null, codCategoria: null, moneda: 'USD', unidadMedida: 'UND',
    cantidadCompras: 2, cantidadProveedores: 1, cantidadRegistros: 3, cantidadRegistrosNoComparables: 1, cantidadComprasComparables: 2,
    cantidadProveedoresComparables: 1, cantidadAdquiridaComparable: 2, montoNetoComparable: 25, primerPrecio: 10, precioAnterior: 10,
    ultimoPrecio: 12.5, precioMinimo: 10, precioMaximo: 12.5, precioPromedioPonderado: 11.25,
    fechaPrimeraCompra: '2025-01-01T00:00:00', fechaCompraAnterior: '2025-02-01T00:00:00', fechaUltimaCompra: '2025-03-01T00:00:00',
    codProveedorAnterior: '0001', nomProveedorAnterior: 'Proveedor Uno', codUltimoProveedor: '0002', nomUltimoProveedor: 'Proveedor Dos',
    documentoCompraAnterior: '0001', documentoUltimaCompra: '0002', facturaUltimaCompra: null, cantidadUltimaCompra: 1,
    montoNetoUltimaCompra: 12.5, diasDesdeUltimaCompra: 10, variacionMonto: 2.5, variacionPorcentaje: 25,
    variacionPeriodo: 25, cantidadVariacionesExtraordinarias: 1, tendenciaPrecio: 'AUMENTO',
    variacionSignificativa: true, variacionExtraordinaria: true, requiereRevision: true, ...overrides
  });

  beforeEach(() => {
    historyResponse = new Subject<AnalisisCostosHistorial[]>();
    historyService = jasmine.createSpyObj<AnalisisCostosService>('AnalisisCostosService', ['consultarHistorialProducto']);
    historyService.consultarHistorialProducto.and.returnValue(historyResponse.asObservable());
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AnalisisCostosService, useValue: historyService }
      ]
    });
  });

  it('representa el resumen sin realizar solicitudes HTTP', () => {
    const fixture = TestBed.createComponent(AnalisisCostosDetalleComponent);
    fixture.componentInstance.producto = producto();
    fixture.componentInstance.monedas = [];
    fixture.componentInstance.filtros = {
      fechaInicio: '01/01/2025', fechaFin: '31/03/2025', codProveedor: '00000016', almacen: '0000001'
    };
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('h2')?.textContent).toContain('Producto');
    expect(element.textContent).toContain('Última adquisición comparable');
    expect(element.textContent).toContain('Adquisición anterior comparable');
    expect(element.textContent).toContain('Proveedor diferente respecto a la adquisición anterior.');
    expect(element.textContent).toContain('Existen líneas de compra');
    expect(element.textContent).toContain('Resultados exclusivos de las adquisiciones del proveedor');
    const http = TestBed.inject(HttpTestingController);
    http.expectNone(() => true);
  });

  it('muestra ausencia de compra anterior sin inventar una adquisición', () => {
    const fixture = TestBed.createComponent(AnalisisCostosDetalleComponent);
    fixture.componentInstance.producto = producto({
      fechaCompraAnterior: null,
      codProveedorAnterior: null,
      nomProveedorAnterior: null,
      documentoCompraAnterior: null,
      precioAnterior: null
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No existe una adquisición anterior comparable');
  });

  it('emite el cierre con el botón y conserva moneda, unidad y valores null', () => {
    const fixture = TestBed.createComponent(AnalisisCostosDetalleComponent);
    const item = producto({ moneda: 'EUR', unidadMedida: 'KG', ultimoPrecio: null, montoNetoComparable: null });
    fixture.componentInstance.producto = item;
    let closed = false;
    fixture.componentInstance.cerrar.subscribe(() => { closed = true; });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('EUR');
    expect(fixture.nativeElement.textContent).toContain('KG');
    expect(fixture.nativeElement.textContent).toContain('Importe neto acumulado');
    fixture.nativeElement.querySelector('.close-button').click();
    expect(closed).toBeTrue();
  });

  it('distingue Sin comparación de Estable y muestra precios positivos muy pequeños', () => {
    const fixture = TestBed.createComponent(AnalisisCostosDetalleComponent);
    fixture.componentInstance.producto = producto({ tendenciaPrecio: 'SIN_COMPARACION', ultimoPrecio: 0.001 });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Sin comparación');
    expect(fixture.nativeElement.textContent).not.toContain('Estable');
  });

  it('consulta historial solo al abrir Evolución o Historial y reutiliza datos al cambiar perspectiva', () => {
    const fixture = TestBed.createComponent(AnalisisCostosDetalleComponent);
    fixture.componentInstance.producto = producto();
    fixture.componentInstance.filtros = { fechaInicio: '01/01/2025', fechaFin: '31/03/2025', codProveedor: '0001', almacen: 'PRINCIP' };
    fixture.detectChanges();
    expect(historyService.consultarHistorialProducto).not.toHaveBeenCalled();
    fixture.componentInstance.seleccionarTab('evolucion');
    expect(historyService.consultarHistorialProducto).toHaveBeenCalledTimes(1);
    const call = historyService.consultarHistorialProducto.calls.mostRecent();
    expect(call.args[0]).toBe('0000000254');
    expect(call.args[1]).toEqual(jasmine.objectContaining({
      fechaInicio: '01/01/2025', fechaFin: '31/03/2025', codProveedor: '0001', almacen: 'PRINCIP',
      moneda: 'USD', unidadMedida: 'UND'
    }));
    historyResponse.next([]);
    fixture.componentInstance.seleccionarTab('historial');
    fixture.componentInstance.seleccionarTab('evolucion');
    expect(historyService.consultarHistorialProducto).toHaveBeenCalledTimes(1);
  });

  it('consolida líneas por documento usando importe neto sobre cantidad y conserva líneas no comparables', () => {
    const fixture = TestBed.createComponent(AnalisisCostosDetalleComponent);
    fixture.componentInstance.producto = producto();
    fixture.componentInstance.filtros = { porcentajeAlerta: 100 };
    fixture.detectChanges();
    const lines: AnalisisCostosHistorial[] = [
      {
        codProducto: '0001', nomProducto: 'Producto', descripcionCompra: 'A', fechaCompra: '2025-03-01T00:00:00',
        fechaFactura: '2025-03-02T00:00:00', tipoDocumento: 'FAC', numeroDocumento: '00010', numeroFactura: 'F10',
        estadoDocumento: 'OK', orden: 1, codProveedor: '0001', nomProveedor: 'Proveedor', codAlmacen: '0001',
        unidadMedida: 'UND', cantidad: 2, moneda: 'USD', monedaDocumento: 'USD', precioUnitarioRegistrado: 10,
        precioUnitarioBruto: 11, precioUnitarioNeto: 10, precioUnitarioConImpuesto: 12, montoBruto: 22, montoDescuento: 2,
        montoNeto: 20, montoImpuesto: 2, montoTotal: 22, costoUnitarioRegistrado: null, costoRealRegistrado: null,
        tipoCambio: null, tipoCambioDocumento: null, fleteUnitario: null, fleteTotal: null, esComparable: true, estadoRegistro: 'OK'
      },
      {
        codProducto: '0001', nomProducto: 'Producto', descripcionCompra: 'B', fechaCompra: '2025-03-01T00:00:00',
        fechaFactura: '2025-03-02T00:00:00', tipoDocumento: 'FAC', numeroDocumento: '00010', numeroFactura: 'F10',
        estadoDocumento: 'OK', orden: 2, codProveedor: '0001', nomProveedor: 'Proveedor', codAlmacen: '0001',
        unidadMedida: 'UND', cantidad: 3, moneda: 'USD', monedaDocumento: 'USD', precioUnitarioRegistrado: 10,
        precioUnitarioBruto: 11, precioUnitarioNeto: 10, precioUnitarioConImpuesto: 12, montoBruto: 33, montoDescuento: 3,
        montoNeto: 30, montoImpuesto: 3, montoTotal: 33, costoUnitarioRegistrado: null, costoRealRegistrado: null,
        tipoCambio: null, tipoCambioDocumento: null, fleteUnitario: null, fleteTotal: null, esComparable: true, estadoRegistro: 'OK'
      },
      {
        codProducto: '0001', nomProducto: 'Producto', descripcionCompra: 'No comparable', fechaCompra: '2025-03-01T00:00:00',
        fechaFactura: '2025-03-02T00:00:00', tipoDocumento: 'FAC', numeroDocumento: '00010', numeroFactura: 'F10',
        estadoDocumento: 'OK', orden: 3, codProveedor: '0001', nomProveedor: 'Proveedor', codAlmacen: '0001',
        unidadMedida: 'UND', cantidad: null, moneda: 'USD', monedaDocumento: 'USD', precioUnitarioRegistrado: null,
        precioUnitarioBruto: null, precioUnitarioNeto: null, precioUnitarioConImpuesto: null, montoBruto: null,
        montoDescuento: null, montoNeto: null, montoImpuesto: null, montoTotal: null, costoUnitarioRegistrado: null,
        costoRealRegistrado: null, tipoCambio: null, tipoCambioDocumento: null, fleteUnitario: null, fleteTotal: null,
        esComparable: false, estadoRegistro: 'CANTIDAD_INVALIDA'
      }
    ];
    const documents = (fixture.componentInstance as any).groupDocuments(lines);
    expect(documents.length).toBe(1);
    expect(documents[0].cantidadLineas).toBe(3);
    expect(documents[0].cantidadLineasComparables).toBe(2);
    expect(documents[0].cantidadLineasNoComparables).toBe(1);
    expect(documents[0].cantidadComparable).toBe(5);
    expect(documents[0].montoNetoComparable).toBe(50);
    expect(documents[0].precioNetoPonderado).toBe(10);
    expect(documents[0].tieneLineasMixtas).toBeTrue();
  });

  it('presenta ayuda cerrada del panel y actualiza el contexto al cambiar perspectiva', () => {
    const fixture = TestBed.createComponent(AnalisisCostosDetalleComponent);
    fixture.componentInstance.producto = producto();
    fixture.detectChanges();
    const trigger: HTMLButtonElement | null = fixture.nativeElement.querySelector('.detail-help-trigger');
    expect(trigger).not.toBeNull();
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    trigger?.click();
    fixture.detectChanges();
    expect(document.querySelector('.cost-mode-help')?.textContent).toContain('Interpreta los indicadores');
    fixture.componentInstance.seleccionarTab('historial');
    fixture.detectChanges();
    expect(fixture.componentInstance.tab).toBe('historial');
    expect(fixture.componentInstance.detailHelp.historial.title).toContain('origen de los precios');
  });
});
