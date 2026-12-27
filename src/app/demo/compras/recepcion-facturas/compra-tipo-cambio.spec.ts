import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, Subject } from 'rxjs';
import { AuthService } from 'src/app/core/services/auth.service';
import { FormaPagoService } from 'src/app/demo/administracion/forma-pago/forma-pago.service';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { TipoCambio, TipoCambioService } from 'src/app/demo/administracion/tipo-cambio/tipo-cambio.service';
import { AlmacenService } from '../almacen/almacen.service';
import { ProductoService } from '../producto-list/producto.service';
import { ProveedorService } from '../proveedores/proveedor.service';
import { CompraImportadaDraft } from '../importacion-facturas/importacion.models';
import { ComprasService } from './compras.service';
import { fechaTipoCambioCompra, valorTipoCambioCompraUsd } from './compra-tipo-cambio';
import { CompraArticuloDetalleEncabezado } from './interfaces/compra-articulo-detalle.interface';
import { CompraServicioDetalleEncabezado } from './interfaces/compra-servicio-detalle.interface';
import { NuevaCompraArticulosComponent } from './nueva-compra-articulos/nueva-compra-articulos.component';
import { ComprasServiciosService } from './nueva-compra-servicios/compras-servicios.service';
import { NuevaCompraServiciosComponent } from './nueva-compra-servicios/nueva-compra-servicios.component';

describe('Tipo de cambio de compras', () => {
  let requests: Map<string, Subject<TipoCambio[]>>;
  let service: { fetchTipoCambio: jasmine.Spy };

  function rate(monedaReferencia: string, venta: number): TipoCambio {
    return { fecha: '2026-12-21', monedaBase: 'CRC', monedaReferencia, compra: 490, venta };
  }

  function setup() {
    requests = new Map();
    service = {
      fetchTipoCambio: jasmine.createSpy('fetchTipoCambio').and.callFake((fecha: string) => {
        const request = new Subject<TipoCambio[]>();
        requests.set(fecha, request);
        return request;
      })
    };
    TestBed.configureTestingModule({ providers: [
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}) } } },
      { provide: Router, useValue: {} },
      { provide: AuthService, useValue: { getCurrentUser: () => null } },
      { provide: ProveedorService, useValue: {} },
      { provide: MonedaService, useValue: { getAll: () => of([
        { codMoneda: 'CRC', moneda: 'Colones', simbolo: '₡', activo: 1, primario: 1, secundario: 0, orden: 1 },
        { codMoneda: 'USD', moneda: 'Dólares', simbolo: '$', activo: 1, primario: 0, secundario: 1, orden: 2 }
      ]) } },
      { provide: FormaPagoService, useValue: { getAll: () => of([]) } },
      { provide: ProductoService, useValue: { getImpuestosFe: () => of([]) } },
      { provide: AlmacenService, useValue: { getAlmacenes: () => of([]) } },
      { provide: ComprasService, useValue: {} },
      { provide: ComprasServiciosService, useValue: {} },
      { provide: TipoCambioService, useValue: service },
      { provide: HttpClient, useValue: { get: () => of([]) } }
    ] });
  }

  beforeEach(setup);

  it('normaliza las fechas y selecciona la venta de USD únicamente cuando es válida', () => {
    expect(fechaTipoCambioCompra('2026-12-21', '2026-12-20')).toBe('21/12/2026');
    expect(fechaTipoCambioCompra('', '20/12/2026')).toBe('20/12/2026');
    expect(valorTipoCambioCompraUsd([rate('EUR', 600), rate('usd', 505.25)])).toBe(505.25);
    expect(valorTipoCambioCompraUsd([rate('EUR', 600)])).toBeNull();
    expect(valorTipoCambioCompraUsd([rate('USD', 0)])).toBeNull();
    expect(valorTipoCambioCompraUsd([])).toBeNull();
  });

  const forms = [
    { name: 'artículos', create: () => TestBed.runInInjectionContext(() => new NuevaCompraArticulosComponent()) },
    { name: 'servicios', create: () => TestBed.runInInjectionContext(() => new NuevaCompraServiciosComponent()) }
  ];

  for (const form of forms) {
    it(`muestra USD al abrir compras de ${form.name}, también con moneda base`, () => {
      const component = form.create();
      component.form.controls.fechaIngreso.setValue('2026-12-21');
      component.ngOnInit();
      expect(service.fetchTipoCambio).toHaveBeenCalledWith('21/12/2026', 'usd');
      expect(component.tipoCambioLoading).toBeTrue();
      requests.get('21/12/2026')?.next([rate('USD', 505.25)]);
      expect(component.form.controls.tCambio.value).toBe(505.25);
      expect(component.form.controls.moneda.value).toBe('CRC');
      component.form.controls.moneda.setValue('USD');
      expect(component.form.controls.tCambio.value).toBe(505.25);
      requests.get('21/12/2026')?.next([rate('USD', 506)]);
      component.form.controls.moneda.setValue('CRC');
      requests.get('21/12/2026')?.next([rate('USD', 506)]);
      expect(component.form.controls.tCambio.value).toBe(506);
    });

    it(`actualiza por fecha de factura y descarta respuestas anteriores en compras de ${form.name}`, () => {
      const component = form.create();
      component.form.controls.fechaIngreso.setValue('2026-12-20');
      component.ngOnInit();
      const initial = requests.get('20/12/2026');
      component.form.controls.fechaFactura.setValue('2026-12-21');
      requests.get('21/12/2026')?.next([rate('USD', 510)]);
      initial?.next([rate('USD', 490)]);
      expect(component.form.controls.tCambio.value).toBe(510);
      component.form.controls.fechaFactura.setValue('');
      expect(component.form.controls.fechaIngreso.value).toBe('2026-12-20');
      expect(service.fetchTipoCambio).toHaveBeenCalledWith('20/12/2026', 'usd');
    });

    it(`conserva el valor manual y muestra si no hay tipo de cambio en compras de ${form.name}`, () => {
      const component = form.create();
      component.form.controls.fechaIngreso.setValue('2026-12-21');
      component.ngOnInit();
      component.form.controls.tCambio.markAsDirty();
      component.form.controls.tCambio.setValue(520);
      requests.get('21/12/2026')?.next([rate('USD', 510)]);
      expect(component.form.controls.tCambio.value).toBe(520);
      component.form.controls.fechaFactura.setValue('2026-12-22');
      requests.get('22/12/2026')?.next([]);
      expect(component.form.controls.tCambio.value).toBe(520);
      expect(component.tipoCambioError).toBe('');

      component.form.controls.tCambio.markAsPristine();
      component.form.controls.fechaFactura.setValue('2026-12-23');
      requests.get('23/12/2026')?.next([]);
      expect(component.form.controls.tCambio.value).toBe(0);
      expect(component.tipoCambioError).toContain('No hay tipo de cambio USD');
    });

    it(`sincroniza el tipo de cambio con las líneas en compras de ${form.name}`, () => {
      const component = form.create();
      component.form.controls.fechaIngreso.setValue('2026-12-21');
      component.ngOnInit();
      if (component instanceof NuevaCompraArticulosComponent) {
        component.addDetalleRow();
      } else {
        component.seleccionarServicio({ codServicio: '1', servicio: 'Servicio', ctaConta: '', descripcionCuenta: '',
          ctaCtaPrv: '', nomCtaPrv: '', operador: '' });
      }
      requests.get('21/12/2026')?.next([rate('USD', 510)]);
      if (component instanceof NuevaCompraArticulosComponent) {
        expect(component.detalleArray.at(0).controls.tcambio.value).toBe(510);
      } else {
        const dto = component['buildDto']();
        expect(dto.detalle[0].tcambio).toBe(510);
      }
    });

    it(`avisa si falla la consulta sin guardar un valor inventado en compras de ${form.name}`, () => {
      spyOn(console, 'error');
      const component = form.create();
      component.form.controls.fechaIngreso.setValue('2026-12-21');
      component.ngOnInit();
      requests.get('21/12/2026')?.error(new Error('Sin conexión'));
      expect(component.form.controls.tCambio.value).toBe(0);
      expect(component.tipoCambioLoading).toBeFalse();
      expect(component.tipoCambioError).toContain('No se pudo consultar');
    });
  }

  it('conserva el tipo de cambio declarado por el XML al consultar USD', () => {
    const component = TestBed.runInInjectionContext(() => new NuevaCompraArticulosComponent());
    component.form.controls.fechaIngreso.setValue('2026-12-20');
    component.ngOnInit();
    const draft = { header: { issuedAt: '2026-12-21', currency: 'USD', exchangeRate: '480.123456',
      consecutive: '123', saleCondition: '01', creditDays: '' }, supplier: { codProveedor: '1' },
      warehouse: '', lines: [] } as CompraImportadaDraft;
    component['applyImportedDraft'](draft);
    requests.get('21/12/2026')?.next([rate('USD', 510)]);
    expect(component.form.controls.tCambio.value).toBe(480.123456);
  });

  it('conserva el tipo de cambio extranjero guardado en artículos y consulta USD si la base tenía 1', () => {
    const component = TestBed.runInInjectionContext(() => new NuevaCompraArticulosComponent());
    component.form.controls.fechaIngreso.setValue('2026-12-20');
    component.ngOnInit();
    const header = { tipDocu: 'COM', fechaIngreso: '2026-12-21', fechaFactura: '2026-12-21',
      moneda: 'USD', tipoCambio: 480 } as CompraArticuloDetalleEncabezado;
    component['applyCompraArticuloData']({ encabezado: header, detalle: [], pagos: [] });
    requests.get('21/12/2026')?.next([rate('USD', 510)]);
    expect(component.form.controls.tCambio.value).toBe(480);

    component['applyCompraArticuloData']({ encabezado: { ...header, fechaFactura: '2026-12-22', moneda: 'CRC', tipoCambio: 1 },
      detalle: [], pagos: [] });
    requests.get('22/12/2026')?.next([rate('USD', 515)]);
    expect(component.form.controls.tCambio.value).toBe(515);
  });

  it('conserva el tipo de cambio extranjero guardado en servicios y consulta USD si la base tenía 1', () => {
    const component = TestBed.runInInjectionContext(() => new NuevaCompraServiciosComponent());
    component.form.controls.fechaIngreso.setValue('2026-12-20');
    component.ngOnInit();
    const header = { PAC00_TipDocu: 'SRV', PAC00_Fecha: '2026-12-21', PAC00_FecFactu: '2026-12-21',
      PAC00_Moneda: 'USD', PAC00_TCambio: 480 } as CompraServicioDetalleEncabezado;
    component['applyCompraServicioData']({ encabezado: header, detalle: [], pagosProveedor: [] });
    requests.get('21/12/2026')?.next([rate('USD', 510)]);
    expect(component.form.controls.tCambio.value).toBe(480);

    component['applyCompraServicioData']({ encabezado: { ...header, PAC00_FecFactu: '2026-12-22',
      PAC00_Moneda: 'CRC', PAC00_TCambio: 1 }, detalle: [], pagosProveedor: [] });
    requests.get('22/12/2026')?.next([rate('USD', 515)]);
    expect(component.form.controls.tCambio.value).toBe(515);
  });
});
