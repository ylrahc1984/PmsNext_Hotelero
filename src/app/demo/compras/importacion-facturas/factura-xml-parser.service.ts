import { Injectable } from '@angular/core';
import { Decimal } from './decimal';
import { XmlAmount, XmlInvoice, XmlLine, XmlTax } from './importacion.models';

@Injectable({ providedIn: 'root' })
export class FacturaXmlParserService {
  readonly maxBytes = 5 * 1024 * 1024;

  async parse(file: File): Promise<XmlInvoice> {
    if (!/\.xml$/i.test(file.name)) throw new Error('Seleccione un archivo con extensión .xml.');
    if (!file.size || file.size > this.maxBytes) throw new Error('El XML debe tener contenido y no superar 5 MB.');
    const source = await file.text();
    if (!/^\s*(?:<\?xml[^>]*\?>\s*)?</.test(source) || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(source)) {
      throw new Error('El archivo no es un XML permitido. No se aceptan DTD ni entidades personalizadas.');
    }
    const doc = new DOMParser().parseFromString(source, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('El XML está mal formado.');
    const root = doc.documentElement;
    const namespace = root.namespaceURI ?? '';
    if (root.localName !== 'FacturaElectronica' || !/https?:\/\/cdn\.comprobanteselectronicos\.go\.cr\/xml-schemas\/v4\.4\/facturaElectronica$/i.test(namespace)) {
      throw new Error('Solo se admiten facturas electrónicas de Costa Rica versión 4.4.');
    }
    const issuer = this.party(root, 'Emisor');
    const receiver = this.party(root, 'Receptor');
    const detail = this.child(root, 'DetalleServicio');
    const lines = this.children(detail, 'LineaDetalle').map((line, index) => this.line(line, index));
    if (!lines.length) throw new Error('La factura no contiene líneas de detalle.');
    const summary = this.child(root, 'ResumenFactura');
    const currency = this.child(summary, 'CodigoTipoMoneda');
    const result: XmlInvoice = {
      fileName: file.name, version: '4.4', key: this.required(root, 'Clave'), consecutive: this.required(root, 'NumeroConsecutivo'),
      issuedAt: this.required(root, 'FechaEmision'), issuer, receiver,
      saleCondition: this.value(root, 'CondicionVenta'), creditDays: this.value(root, 'PlazoCredito'),
      paymentMethods: this.children(root, 'MedioPago').map(node => node.textContent?.trim() ?? '').filter(Boolean),
      currency: this.value(currency, 'CodigoMoneda') || 'CRC', exchangeRate: this.value(currency, 'TipoCambio') || '1',
      lines,
      summary: {
        gross: this.required(summary, 'TotalVenta'), discounts: this.value(summary, 'TotalDescuentos') || '0',
        net: this.required(summary, 'TotalVentaNeta'), tax: this.value(summary, 'TotalImpuesto') || '0',
        other: this.value(summary, 'TotalOtrosCargos') || '0', total: this.required(summary, 'TotalComprobante')
      },
      otherCharges: this.children(root, 'OtrosCargos').map(node => ({
        value: this.value(node, 'MontoCargo') || '0', code: this.value(node, 'TipoDocumento'), description: this.value(node, 'Detalle')
      }))
    };
    for (const value of [result.exchangeRate, ...Object.values(result.summary), ...result.otherCharges.map(charge => charge.value),
      ...lines.flatMap(line => [line.quantity, line.unitPrice, line.gross, line.net, line.taxableBase, line.netTax, line.total,
        ...line.discounts.map(discount => discount.value), ...line.taxes.flatMap(tax => [tax.value, tax.exoneration || '0', tax.rate || '0', tax.exonerationRate || '0'])])]) {
      Decimal.from(value);
    }
    if (lines.some(line => Decimal.from(line.quantity).raw <= 0n)) throw new Error('Todas las líneas deben tener cantidad positiva.');
    return this.deepFreeze(result);
  }

  private line(node: Element, index: number): XmlLine {
    const codes = this.children(node, 'CodigoComercial').map(code => this.value(code, 'Codigo') || code.textContent?.trim() || '').filter(Boolean);
    const discounts: XmlAmount[] = this.children(node, 'Descuento').map(discount => ({
      value: this.value(discount, 'MontoDescuento') || '0', code: this.value(discount, 'CodigoDescuento'), description: this.value(discount, 'NaturalezaDescuento')
    }));
    const taxes: XmlTax[] = this.children(node, 'Impuesto').map(tax => ({
      value: this.value(tax, 'Monto') || '0', code: this.value(tax, 'Codigo'), description: this.value(tax, 'CodigoTarifa'),
      rate: this.value(tax, 'Tarifa'), exoneration: this.value(this.child(tax, 'Exoneracion'), 'MontoExoneracion') || '0',
      exonerationRate: this.value(this.child(tax, 'Exoneracion'), 'PorcentajeExoneracion')
    }));
    return {
      number: this.value(node, 'NumeroLinea') || String(index + 1), cabys: this.value(node, 'CodigoCABYS'), commercialCodes: codes,
      quantity: this.required(node, 'Cantidad'), unit: this.required(node, 'UnidadMedida'), commercialUnit: this.value(node, 'UnidadMedidaComercial'),
      description: this.required(node, 'Detalle'), unitPrice: this.required(node, 'PrecioUnitario'), gross: this.required(node, 'MontoTotal'),
      discounts, net: this.required(node, 'SubTotal'), taxableBase: this.value(node, 'BaseImponible') || '0',
      taxes, netTax: this.value(node, 'ImpuestoNeto') || '0', total: this.required(node, 'MontoTotalLinea')
    };
  }
  private party(root: Element, name: string): XmlInvoice['issuer'] {
    const node = this.child(root, name);
    const identification = this.child(node, 'Identificacion');
    return { name: this.required(node, 'Nombre'), identification: this.required(identification, 'Numero'), type: this.value(identification, 'Tipo') };
  }
  private child(node: Element | null, name: string): Element | null { return node ? Array.from(node.children).find(child => child.localName === name) ?? null : null; }
  private children(node: Element | null, name: string): Element[] { return node ? Array.from(node.children).filter(child => child.localName === name) : []; }
  private value(node: Element | null, name: string): string { return this.child(node, name)?.textContent?.trim() ?? ''; }
  private required(node: Element | null, name: string): string { const value = this.value(node, name); if (!value) throw new Error(`Falta el campo obligatorio ${name}.`); return value; }
  private deepFreeze<T>(value: T): T {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.values(value).forEach(item => this.deepFreeze(item));
      Object.freeze(value);
    }
    return value;
  }
}
