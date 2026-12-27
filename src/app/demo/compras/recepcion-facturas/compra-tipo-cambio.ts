import { normalizePmsDateDDMMYYYY } from 'src/app/core/utils/pms-date.util';
import { TipoCambio } from 'src/app/demo/administracion/tipo-cambio/tipo-cambio.service';

export function fechaTipoCambioCompra(fechaFactura: string, fechaIngreso: string): string {
  return normalizePmsDateDDMMYYYY(fechaFactura || fechaIngreso) || normalizePmsDateDDMMYYYY(new Date());
}

export function valorTipoCambioCompraUsd(items: TipoCambio[]): number | null {
  const item = items.find((entry) => entry.monedaReferencia?.trim().toUpperCase() === 'USD')
    ?? items.find((entry) => !entry.monedaReferencia?.trim());
  const venta = Number(item?.venta);
  return Number.isFinite(venta) && venta > 0 ? venta : null;
}
