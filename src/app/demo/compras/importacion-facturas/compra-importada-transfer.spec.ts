import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { AuthService } from 'src/app/core/services/auth.service';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { FormaPagoService } from 'src/app/demo/administracion/forma-pago/forma-pago.service';
import { AlmacenService } from '../almacen/almacen.service';
import { ProductoService } from '../producto-list/producto.service';
import { ProveedorService } from '../proveedores/proveedor.service';
import { ComprasService } from '../recepcion-facturas/compras.service';
import { NuevaCompraArticulosComponent } from '../recepcion-facturas/nueva-compra-articulos/nueva-compra-articulos.component';
import { CompraImportadaTransferService } from './compra-importada-transfer.service';
import { CompraImportadaDraft, XmlLine } from './importacion.models';

describe('Transferencia de compra importada', () => {
  const line: XmlLine = {
    number: '1', cabys: '', commercialCodes: ['110628'], quantity: '10', unit: 'Unid', commercialUnit: 'UD',
    description: 'MIEL DE ABEJA', unitPrice: '7000', gross: '70000', discounts: [], net: '70000',
    taxableBase: '70000', taxes: [{ value: '700', rate: '1' }], netTax: '700', total: '70700'
  };
  const draft = {
    source: { lines: [line], key: '123', receiver: { identification: '2' } },
    supplier: { codProveedor: '887', nombreProveedor: 'Proveedor', identificacion: '3101008150' },
    warehouse: 'A', preparedAt: '2026-12-22T10:00:00Z',
    header: { consecutive: '00100009010015962168', issuedAt: '2026-12-22T10:00:00-06:00', currency: 'CRC',
      exchangeRate: '1', saleCondition: '01', creditDays: '' },
    lines: [{ number: '1', commercialCodes: ['110628'], originalDescription: line.description,
      localCode: '1358', localName: 'MIEL DE ABEJA', relationId: 1, originalQuantity: '10', originalUnit: 'Unid',
      factor: '0.96', localQuantity: '9.6000', localUnit: 'Kg', localUnitPrice: '7291.666667', originalAmounts: line,
      warnings: [], purchaseMapping: { subTotal: 70000, mtoDesc: 0, mtoNeto: 70000, porImpto: 1,
        mtoImpto: 700, mtoExonera: 0, total: 70700, codProduProv: '110628', productoProv: line.description } }],
    reconciliation: { difference: '0.0000', issues: [] }, warnings: []
  } as CompraImportadaDraft;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => null } } } },
      { provide: Router, useValue: { navigate: jasmine.createSpy().and.resolveTo(true) } },
      { provide: AuthService, useValue: { getCurrentUser: () => ({ usuario: 'TEST' }) } },
      { provide: ProveedorService, useValue: {} },
      { provide: ProductoService, useValue: {} },
      { provide: MonedaService, useValue: { getAll: () => of([{ codMoneda: 'CRC', primario: 1 }]) } },
      { provide: FormaPagoService, useValue: { getAll: () => of([{ codigo: 'EF', tipoPago: 'CE', nDias: 0 }]) } },
      { provide: AlmacenService, useValue: { getAlmacenes: () => of([{ CAC05_CodAlmacen: 'A' }]) } },
      { provide: ComprasService, useValue: { crearCompraArticulo: jasmine.createSpy() } },
      { provide: HttpClient, useValue: { get: () => of([]) } }
    ] });
  });

  afterEach(() => history.replaceState({}, ''));

  it('consume una vez, conserva los importes y permite ajustar solo la cantidad local', () => {
    const transfer = TestBed.inject(CompraImportadaTransferService);
    const token = transfer.store(draft);
    history.replaceState({ compraImportadaToken: token }, '');
    const component = TestBed.runInInjectionContext(() => new NuevaCompraArticulosComponent());
    component.ngOnInit();

    expect(component.origenCompra).toBe('XML');
    expect(component.form.controls.numFactura.value).toBe('00100009010015962168');
    expect(component.form.controls.codProve.value).toBe('887');
    expect(component.form.controls.moneda.value).toBe('CRC');
    expect(component.detalleArray.at(0).controls.almacen.value).toBe('A');
    expect(component.detalleArray.at(0).controls.undMedida.value).toBe('Kg');
    expect(component.form.controls.totalDocu.value).toBe(70700);
    const detail = component['buildDto']().detalle[0];
    expect(detail.cantidad).toBe(9.6);
    expect(detail.unitSImp).toBe(7291.666667);
    expect(detail.subTotal).toBe(70000);
    expect(detail.mtoImpto).toBe(700);
    expect(detail.total).toBe(70700);
    expect(detail.codProduProv).toBe('110628');

    component.detalleArray.at(0).controls.cantidad.setValue(8);
    expect(component.detalleArray.at(0).controls.unitSImp.value).toBe(8750);
    expect(component.detalleArray.at(0).controls.subTotal.value).toBe(70000);
    expect(component.detalleArray.at(0).controls.total.value).toBe(70700);
    expect(component.xmlEconomicChanged).toBeFalse();
    expect(transfer.consume(token)).toBeNull();

    component.detalleArray.at(0).controls.unitSImp.setValue(9000);
    expect(component.xmlEconomicChanged).toBeTrue();
    expect(component.form.controls.totalDocu.value).not.toBe(70700);

    history.replaceState({}, '');
    const manual = TestBed.runInInjectionContext(() => new NuevaCompraArticulosComponent());
    manual.ngOnInit();
    expect(manual.origenCompra).toBe('MANUAL');
    expect(manual.detalleArray.length).toBe(0);
  });
});
