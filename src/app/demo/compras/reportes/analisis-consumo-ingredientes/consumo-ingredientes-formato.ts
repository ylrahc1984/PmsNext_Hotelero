/** Mantiene los decimales de es-CR y usa punto como separador de miles del reporte. */
export function formatoConsumo(valor: number, minimo = 0, maximo = minimo): string {
  return new Intl.NumberFormat('es-CR', { minimumFractionDigits: minimo, maximumFractionDigits: maximo })
    .formatToParts(valor).map((parte) => parte.type === 'group' ? '.' : parte.value).join('');
}
