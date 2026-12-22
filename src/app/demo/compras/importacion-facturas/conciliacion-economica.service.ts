import { Injectable } from '@angular/core';
import { Decimal, sum } from './decimal';
import { EconomicAudit, ImportIssue, IssueKind, XmlInvoice, WorkLine } from './importacion.models';

// Política: coherencia XML exacta a 0,0001; redondeo monetario reconocido solo si
// el valor declarado equivale al cálculo redondeado a la escala declarada (máximo 4).
@Injectable({ providedIn: 'root' })
export class ConciliacionEconomicaService {
  audit(invoice: XmlInvoice, workLines: WorkLine[] = []): EconomicAudit {
    const xmlIssues: ImportIssue[] = [], compatibilityIssues: ImportIssue[] = [];
    const four = Decimal.from('0.0001');
    const add = (target: ImportIssue[], id: string, line: string | undefined, kind: IssueKind,
      severity: ImportIssue['severity'], message: string, declared?: Decimal, calculated?: Decimal, cause?: string): void => {
      target.push({ id, line, kind, severity, message,
        declared: declared?.toString(4), calculated: calculated?.toString(4),
        difference: declared && calculated ? calculated.sub(declared).toString(4) : undefined, cause });
    };
    const compareXml = (id: string, label: string, declaredText: string, calculated: Decimal, line?: string): void => {
      const declared = Decimal.from(declaredText), delta = calculated.sub(declared).abs();
      if (delta.raw <= four.raw) return;
      const scale = Math.min(4, (declaredText.split('.')[1] ?? '').length);
      if (calculated.round(scale).raw === declared.raw) {
        add(xmlIssues, id, line, 'REDONDEO', 'INFORMATIVA', `${label}: diferencia explicada por redondeo a ${scale} decimales.`, declared, calculated, 'Redondeo monetario de la escala declarada en el XML.');
      } else {
        add(xmlIssues, id, line, 'DIFERENCIA_XML', 'BLOQUEANTE', `${label}: los importes declarados no concilian.`, declared, calculated, 'La diferencia supera el redondeo declarado.');
      }
    };
    const summary = invoice.summary, lines = invoice.lines;
    compareXml('summary-gross', 'Bruto del documento', summary.gross, sum(lines.map(line => line.gross)));
    compareXml('summary-discounts', 'Descuentos del documento', summary.discounts, sum(lines.flatMap(line => line.discounts.map(discount => discount.value))));
    compareXml('summary-net', 'Venta neta del documento', summary.net, sum(lines.map(line => line.net)));
    compareXml('summary-tax', 'Impuestos netos del documento', summary.tax, sum(lines.map(line => line.netTax)));
    compareXml('summary-other', 'Otros cargos del documento', summary.other, sum(invoice.otherCharges.map(charge => charge.value)));
    compareXml('summary-total', 'Total del documento', summary.total, sum([...lines.map(line => line.total), summary.other]));

    for (const line of lines) {
      const id = line.number;
      const gross = Decimal.from(line.gross), discount = sum(line.discounts.map(item => item.value));
      const net = Decimal.from(line.net), tax = sum(line.taxes.map(item => item.value));
      const exoneration = sum(line.taxes.map(item => item.exoneration || '0'));
      compareXml(`line-${id}-gross`, `Línea ${id}: bruto`, line.gross, Decimal.from(line.quantity).mul(Decimal.from(line.unitPrice)), id);
      compareXml(`line-${id}-net`, `Línea ${id}: venta neta`, line.net, gross.sub(discount), id);
      compareXml(`line-${id}-tax`, `Línea ${id}: impuesto neto`, line.netTax, tax.sub(exoneration), id);
      compareXml(`line-${id}-total`, `Línea ${id}: total`, line.total, net.add(Decimal.from(line.netTax)), id);
      if (line.taxes.length > 1) add(compatibilityIssues, `line-${id}-multiple-tax`, id, 'CONCEPTO', 'BLOQUEANTE', 'Múltiples impuestos no caben en el DTO actual.');
      if (line.discounts.length > 1) add(compatibilityIssues, `line-${id}-multiple-discount`, id, 'CONCEPTO', 'BLOQUEANTE', 'Múltiples descuentos no tienen representación comprobada en el DTO actual.');
      if (line.taxes.some(item => Decimal.from(item.exoneration || '0').raw > 0n && !item.exonerationRate)) add(compatibilityIssues, `line-${id}-exoneration`, id, 'CONCEPTO', 'BLOQUEANTE', 'Exoneración sin porcentaje para el formulario actual.');
      if (line.discounts.length && gross.raw === 0n) add(compatibilityIssues, `line-${id}-discount-base`, id, 'FORMULA', 'BLOQUEANTE', 'Descuento sin base bruta.');
      if (line.taxes.length === 1 && tax.raw > 0n && !line.taxes[0].rate) add(compatibilityIssues, `line-${id}-tax-rate`, id, 'CONCEPTO', 'BLOQUEANTE', 'Falta la tarifa de impuesto para el DTO.');
      if (line.taxes.length === 1 && line.taxes[0].rate) {
        const calculated = net.mul(Decimal.from(line.taxes[0].rate)).div(Decimal.from(100));
        const declared = Decimal.from(line.taxes[0].value);
        if (calculated.sub(declared).abs().raw > four.raw && calculated.round(2).raw === declared.raw) {
          add(compatibilityIssues, `line-${id}-tax-rounding`, id, 'REDONDEO', 'INFORMATIVA',
            'El impuesto declarado corresponde al cálculo redondeado a dos decimales.', declared, calculated);
        }
      }
      const amounts = [line.gross, line.net, line.taxableBase, line.netTax, line.total, ...line.discounts.map(item => item.value),
        ...line.taxes.flatMap(item => [item.value, item.exoneration || '0'])];
      if (amounts.some(value => Decimal.from(value).round(4).raw !== Decimal.from(value).raw)) add(compatibilityIssues, `line-${id}-money-scale`, id, 'PRECISION', 'BLOQUEANTE', 'Un importe excede cuatro decimales.');
      if (Decimal.from(line.quantity).round(4).raw !== Decimal.from(line.quantity).raw) add(compatibilityIssues, `line-${id}-quantity-scale`, id, 'PRECISION', 'BLOQUEANTE', 'La cantidad XML excede cuatro decimales.');
      if (Decimal.from(line.unitPrice).round(6).raw !== Decimal.from(line.unitPrice).raw) add(compatibilityIssues, `line-${id}-price-scale`, id, 'PRECISION', 'BLOQUEANTE', 'El precio XML excede seis decimales.');
      if (line.taxes.some(item => (item.rate && Decimal.from(item.rate).round(2).raw !== Decimal.from(item.rate).raw) ||
        (item.exonerationRate && Decimal.from(item.exonerationRate).round(2).raw !== Decimal.from(item.exonerationRate).raw))) add(compatibilityIssues, `line-${id}-rate-scale`, id, 'PRECISION', 'BLOQUEANTE', 'Un porcentaje fiscal excede dos decimales.');
      const work = workLines.find(item => item.source === line);
      if (work?.localQuantity && work.localUnitPrice) {
        const localGross = Decimal.from(work.localQuantity).mul(Decimal.from(work.localUnitPrice));
        if (localGross.sub(gross).abs().raw > four.raw) add(compatibilityIssues, `line-${id}-local-price-scale`, id, 'PRECISION', 'BLOQUEANTE',
          'El costo unitario local de seis decimales no reproduce el bruto del XML.', gross, localGross,
          'El borrador conserva el bruto original; su costo local tiene precisión máxima de seis decimales.');
      }
    }
    if (invoice.otherCharges.length) add(compatibilityIssues, 'other-charges', undefined, 'CONCEPTO', 'BLOQUEANTE', 'Otros cargos requieren clasificación para el DTO.');
    if (Decimal.from(invoice.exchangeRate).round(6).raw !== Decimal.from(invoice.exchangeRate).raw) add(compatibilityIssues, 'exchange-rate-scale', undefined, 'PRECISION', 'BLOQUEANTE', 'El tipo de cambio excede seis decimales.');
    return { difference: sum([...lines.map(line => line.total), summary.other]).sub(Decimal.from(summary.total)).toString(4), xmlIssues, compatibilityIssues };
  }
}
