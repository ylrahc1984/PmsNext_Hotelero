import { Decimal } from './decimal';
import { of } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ConciliacionEconomicaService } from './conciliacion-economica.service';
import { FacturaXmlParserService } from './factura-xml-parser.service';
import { HomologacionUnidadesService } from './homologacion-unidades.service';
import { ImportacionFacturasComponent } from './importacion-facturas.component';
import { ImportacionXmlService } from './importacion-xml.service';
import { CompraImportadaTransferService } from './compra-importada-transfer.service';
import { AlmacenService } from '../almacen/almacen.service';
import { ProductoService } from '../producto-list/producto.service';
import { ProveedorService } from '../proveedores/proveedor.service';
import { WorkLine, XmlInvoice, XmlLine } from './importacion.models';

describe('Importación de facturas electrónicas', () => {
  const parser = new FacturaXmlParserService();
  const units = new HomologacionUnidadesService();
  const baseLine: XmlLine = {
    number: '1', cabys: '', commercialCodes: ['110628'], quantity: '10', unit: 'Unid', commercialUnit: 'UD 960GR',
    description: 'MIEL DE ABEJA UD 960GR', unitPrice: '7000', gross: '70000', discounts: [], net: '70000',
    taxableBase: '70000', taxes: [{ value: '700', rate: '1' }], netTax: '700', total: '70700'
  };

  it('muestra Volver sin cargar un XML y regresa a recepción de facturas', async () => {
    const navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    TestBed.configureTestingModule({ providers: [
      { provide: Router, useValue: { navigate } }, { provide: FacturaXmlParserService, useValue: parser },
      { provide: ImportacionXmlService, useValue: {} }, { provide: HomologacionUnidadesService, useValue: units },
      { provide: ConciliacionEconomicaService, useValue: new ConciliacionEconomicaService() },
      { provide: ProveedorService, useValue: {} }, { provide: ProductoService, useValue: {} }, { provide: AlmacenService, useValue: {} }
    ] });
    const fixture = TestBed.createComponent(ImportacionFacturasComponent);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('header button') as HTMLButtonElement;
    expect(button.textContent?.trim()).toBe('Volver');
    expect(button.getAttribute('aria-label')).toBe('Volver a recepción de facturas');
    button.click();
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledOnceWith(['/compras/recepcion-facturas']);
  });

  it('interpreta una factura 4.4 y conserva códigos y colecciones económicas', async () => {
    const xml = `<?xml version="1.0"?><FacturaElectronica xmlns="https://cdn.comprobanteselectronicos.go.cr/xml-schemas/v4.4/facturaElectronica">
      <Clave>000012345</Clave><NumeroConsecutivo>00100001010000000001</NumeroConsecutivo><FechaEmision>2026-12-22T10:00:00-06:00</FechaEmision>
      <Emisor><Nombre>Proveedor</Nombre><Identificacion><Tipo>02</Tipo><Numero>3101008150</Numero></Identificacion></Emisor>
      <Receptor><Nombre>Hotel</Nombre><Identificacion><Tipo>02</Tipo><Numero>0000012345</Numero></Identificacion></Receptor>
      <DetalleServicio><LineaDetalle><NumeroLinea>1</NumeroLinea><CodigoCABYS>000123</CodigoCABYS>
        <CodigoComercial><Codigo>00110628</Codigo></CodigoComercial><Cantidad>10</Cantidad><UnidadMedida>Unid</UnidadMedida>
        <UnidadMedidaComercial>UD 960GR</UnidadMedidaComercial><Detalle>MIEL</Detalle><PrecioUnitario>7000</PrecioUnitario>
        <MontoTotal>70000</MontoTotal><Descuento><MontoDescuento>100</MontoDescuento></Descuento><SubTotal>69900</SubTotal>
        <BaseImponible>69900</BaseImponible><Impuesto><Codigo>01</Codigo><Tarifa>1</Tarifa><Monto>699</Monto></Impuesto>
        <ImpuestoNeto>699</ImpuestoNeto><MontoTotalLinea>70599</MontoTotalLinea></LineaDetalle></DetalleServicio>
      <ResumenFactura><CodigoTipoMoneda><CodigoMoneda>CRC</CodigoMoneda><TipoCambio>1</TipoCambio></CodigoTipoMoneda>
        <TotalVenta>70000</TotalVenta><TotalDescuentos>100</TotalDescuentos><TotalVentaNeta>69900</TotalVentaNeta>
        <TotalImpuesto>699</TotalImpuesto><TotalComprobante>70599</TotalComprobante></ResumenFactura></FacturaElectronica>`;
    const invoice = await parser.parse(new File([xml], 'factura.xml', { type: 'application/xml' }));
    expect(invoice.consecutive).toBe('00100001010000000001');
    expect(invoice.lines[0].commercialCodes).toEqual(['00110628']);
    expect(invoice.lines[0].discounts.length).toBe(1);
    expect(invoice.lines[0].taxes.length).toBe(1);
    expect(Object.isFrozen(invoice.lines[0])).toBeTrue();
  });

  it('rechaza DTD y XML mal formado', async () => {
    await expectAsync(parser.parse(new File(['<!DOCTYPE foo><FacturaElectronica/>'], 'bad.xml'))).toBeRejected();
    await expectAsync(parser.parse(new File(['<FacturaElectronica>'], 'bad.xml'))).toBeRejected();
  });

  it('propone 0.96 Kg por unidad y preserva el importe bruto', () => {
    const proposal = units.propose(baseLine, 'Kg', 'MIEL DE ABEJA // 960GR');
    expect(proposal.factor).toBe('0.960000');
    expect(proposal.automatic).toBeTrue();
    expect(proposal.confidence).toBe('ALTA');
    const quantity = Decimal.from(baseLine.quantity).mul(Decimal.from(proposal.factor));
    const price = Decimal.from(baseLine.unitPrice).div(Decimal.from(proposal.factor));
    expect(quantity.toString(4)).toBe('9.6000');
    expect(price.toString(6)).toBe('7291.666667');
    expect(quantity.mul(price).sub(Decimal.from(baseLine.gross)).abs().raw <= Decimal.from('0.0001').raw).toBeTrue();
  });

  it('no duplica una cantidad ya expresada en la unidad comercial', () => {
    const proposal = units.propose({ ...baseLine, quantity: '30.750', commercialUnit: 'KG', description: 'RES LOMITO PZ 2KG' }, 'Kg', 'RES LOMITO');
    expect(proposal.factor).toBe('1');
    expect(proposal.automatic).toBeFalse();
  });

  it('normaliza presentaciones equivalentes con confianza alta', () => {
    const cases = [
      ['UD 1KG', '1 KG', 'Kg', '1.000000'], ['UD 250GR', 'UND=0.250 KG', 'Kg', '0.250000'],
      ['UD 5KG', '5 KG', 'Kg', '5.000000'], ['UD 2.5KG', '2,5 KG', 'Kg', '2.500000'],
      ['UD 750ML', '0.75L', 'L', '0.750000']
    ];
    for (const [commercialUnit, localName, localUnit, factor] of cases) {
      const proposal = units.propose({ ...baseLine, commercialUnit, description: `PRODUCTO ${commercialUnit}` }, localUnit, `PRODUCTO ${localName}`);
      expect(proposal.factor).toBe(factor);
      expect(proposal.confidence).toBe('ALTA');
    }
  });

  it('mantiene bajo revisión empaques y dimensiones incompatibles', () => {
    const pack = units.propose({ ...baseLine, commercialUnit: 'CJ 1000UD' }, 'Unid', 'REMOVEDOR // UND PQT');
    expect(pack.factor).toBe('1000');
    expect(pack.automatic).toBeFalse();
    const compound = units.propose({ ...baseLine, commercialUnit: 'CJ 6PQ/2.04KG' }, 'Kg', 'PRODUCTO 2.04 KG');
    expect(compound.factor).toBe('12.240000');
    expect(compound.automatic).toBeFalse();
    const incompatible = units.propose({ ...baseLine, commercialUnit: 'UD 1LT', description: 'CREMA UD 1LT' }, 'Kg', 'BETTERCREME 4 KG');
    expect(incompatible.factor).toBe('');
    expect(incompatible.confidence).toBe('BAJA');
  });

  it('separa redondeo fiscal de incompatibilidad del formulario', () => {
    const source: XmlLine = { ...baseLine, quantity: '1', unitPrice: '20857.25', gross: '20857.25', net: '20857.25',
      taxableBase: '20857.25', taxes: [{ value: '208.57', rate: '1' }], netTax: '208.57', total: '21065.82' };
    const invoice: XmlInvoice = { fileName: 'test.xml', version: '4.4', key: '1', consecutive: '1', issuedAt: '2026-12-22',
      issuer: { name: 'A', identification: '1', type: '02' }, receiver: { name: 'B', identification: '2', type: '02' },
      saleCondition: '01', creditDays: '', paymentMethods: [], currency: 'CRC', exchangeRate: '1', lines: [source],
      summary: { gross: '20857.25', discounts: '0', net: '20857.25', tax: '208.57', other: '0', total: '21065.82' }, otherCharges: [] };
    const audit = new ConciliacionEconomicaService().audit(invoice, [] as WorkLine[]);
    expect(audit.difference).toBe('0.0000');
    expect(audit.xmlIssues.filter(issue => issue.severity === 'BLOQUEANTE').length).toBe(0);
    expect(audit.compatibilityIssues.some(issue => issue.kind === 'REDONDEO' && issue.severity === 'INFORMATIVA')).toBeTrue();
  });

  it('carga proveedor y relación en una petición, y busca productos dentro de la fila', async () => {
    const invoice: XmlInvoice = { fileName: 'proveedor.xml', version: '4.4', key: '1', consecutive: '2', issuedAt: '2026-12-22',
      issuer: { name: 'Proveedor', identification: '3101008150', type: '02' }, receiver: { name: 'Hotel', identification: '2', type: '02' },
      saleCondition: '01', creditDays: '', paymentMethods: [], currency: 'CRC', exchangeRate: '1', lines: [baseLine],
      summary: { gross: '70000', discounts: '0', net: '70000', tax: '700', other: '0', total: '70700' }, otherCharges: [] };
    const supplier = { codProveedor: '887', nombreProveedor: 'Proveedor', tipoIdentificacion: '02', identificacion: '3101008150',
      tipoProveedor: '', correo: '', limiteCredito: 0 };
    const relation = { codProductoProveedor: '110628', codProducto: '1358', nombreProducto: 'MIEL 960GR', unidadMedida: 'Kg',
      existeProducto: true, activo: 'S', medida: '' };
    const api = { suppliers: jasmine.createSpy().and.returnValue(of([supplier])), relations: jasmine.createSpy().and.returnValue(of([relation])) };
    const products = { getProductos: jasmine.createSpy().and.returnValue(of({ datos: [
      { MAC02_CodProducto: '2000', MAC02_NomProducto: 'MIEL NUEVA', MAC02_UnmProdu: 'Kg', MAC02_Activo: 'S' },
      { MAC02_CodProducto: '2001', MAC02_NomProducto: 'INACTIVO', MAC02_UnmProdu: 'Kg', MAC02_Activo: 'N' }
    ] })) };
    TestBed.configureTestingModule({ providers: [
      { provide: Router, useValue: {} }, { provide: FacturaXmlParserService, useValue: { parse: async () => invoice } },
      { provide: ImportacionXmlService, useValue: api }, { provide: HomologacionUnidadesService, useValue: units },
      { provide: ConciliacionEconomicaService, useValue: new ConciliacionEconomicaService() },
      { provide: ProveedorService, useValue: {} }, { provide: ProductoService, useValue: products },
      { provide: AlmacenService, useValue: { getAlmacenes: () => of([{ CAC05_CodAlmacen: 'A', CAC05_Principal: 1 }]) } }
    ] });
    const component = TestBed.runInInjectionContext(() => new ImportacionFacturasComponent());
    await component.loadFile(new File(['x'], 'proveedor.xml'));
    expect(api.suppliers).toHaveBeenCalledOnceWith('3101008150');
    expect(api.relations).toHaveBeenCalledOnceWith('887');
    expect(component.lines[0].localCode).toBe('1358');
    expect(component.readyCount).toBe(1);
    component.openProductSearch(component.lines[0]);
    component.productQuery = 'MIEL';
    await component.searchProduct();
    expect(component.productResults.map(item => item.MAC02_CodProducto)).toEqual(['2000']);
    component.chooseProduct(component.lines[0], component.productResults[0]);
    expect(component.lines[0].localCode).toBe('2000');
    component.onlyPending = true;
    expect(component.filteredLines.length).toBe(component.pendingCount);
  });

  it('edita la cantidad local, calcula el costo desde el bruto y conserva el XML en el borrador', async () => {
    TestBed.configureTestingModule({ providers: [
      { provide: Router, useValue: { navigate: jasmine.createSpy().and.resolveTo(true) } }, { provide: FacturaXmlParserService, useValue: parser },
      { provide: ImportacionXmlService, useValue: {} }, { provide: HomologacionUnidadesService, useValue: units },
      { provide: ConciliacionEconomicaService, useValue: new ConciliacionEconomicaService() },
      { provide: ProveedorService, useValue: {} }, { provide: ProductoService, useValue: {} }, { provide: AlmacenService, useValue: {} }
    ] });
    const component = TestBed.runInInjectionContext(() => new ImportacionFacturasComponent());
    const ready = { source: baseLine, candidates: [], status: 'LISTO', localCode: '1358', localName: 'MIEL',
      localUnit: 'Kg', quantityInput: '10', localQuantity: '10.0000', localUnitPrice: '7000.000000',
      factor: '1', warnings: [], manual: false } as WorkLine;
    component.lines = [ready, { ...ready, source: { ...baseLine, number: '2' }, status: 'PENDIENTE' },
      { ...ready, source: { ...baseLine, number: '3' }, status: 'PENDIENTE' }];
    expect(component.readyCount).toBe(1);
    expect(component.pendingCount).toBe(2);
    expect(component.readyCount + component.pendingCount).toBe(component.lines.length);

    component.lines = [ready];
    component.editQuantity(ready, '9,60');
    expect(ready.status).toBe('LISTO');
    expect(ready.localQuantity).toBe('9.6000');
    expect(ready.localUnitPrice).toBe('7291.666667');
    expect(ready.source.gross).toBe('70000');
    component.editQuantity(ready, '9,12345');
    expect(ready.status).toBe('PENDIENTE');
    expect(ready.quantityInput).toBe('9,12345');
    component.chooseProduct(ready, { MAC02_CodProducto: '2000', MAC02_NomProducto: 'MIEL NUEVA',
      MAC02_UnmProdu: 'Kg', MAC02_Activo: 'S' } as any);
    expect(ready.localCode).toBe('2000');
    expect(ready.quantityInput).toBe('');
    expect(ready.status).toBe('PENDIENTE');
    component.editQuantity(ready, '10');
    component.invoice = { fileName: 'test.xml', version: '4.4', key: '000123', consecutive: '0000456', issuedAt: '2026-12-22',
      issuer: { name: 'A', identification: '1', type: '02' }, receiver: { name: 'B', identification: '2', type: '02' },
      saleCondition: '01', creditDays: '', paymentMethods: [], currency: 'CRC', exchangeRate: '1', lines: [baseLine],
      summary: { gross: '70000', discounts: '0', net: '70000', tax: '700', other: '0', total: '70700' }, otherCharges: [] };
    component.supplier = { codProveedor: '00000887', nombreProveedor: 'Proveedor', tipoIdentificacion: '02', identificacion: '1',
      tipoProveedor: '', correo: '', limiteCredito: 0 };
    component.warehouse = 'A';
    component.warehouses = [{ CAC05_CodAlmacen: 'A' } as any];
    expect(component.blockers.length).toBe(0);
    await component.prepare();
    expect(component.prepared?.source.key).toBe('000123');
    expect(component.prepared?.header.consecutive).toBe('0000456');
    expect(component.prepared?.lines[0].localQuantity).toBe('10.0000');
    expect(component.prepared?.lines[0].originalAmounts.gross).toBe('70000');
    expect(component.prepared?.lines[0].originalUnit).toBe('Unid');
    const navigation = (TestBed.inject(Router).navigate as jasmine.Spy).calls.mostRecent().args;
    expect(navigation[0]).toEqual(['/compras/recepcion-facturas/nueva-compra-articulos']);
    const token = navigation[1].state.compraImportadaToken as string;
    expect(TestBed.inject(CompraImportadaTransferService).consume(token)).toBe(component.prepared);
  });
});
