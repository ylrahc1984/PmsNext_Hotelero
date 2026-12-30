export function importeReceta(value: number | null, moneda = '', decimals = 4): string {
  if (value === null || !Number.isFinite(value)) return 'No disponible';
  const formatted = new Intl.NumberFormat('en-US', { useGrouping: true, minimumFractionDigits: 2, maximumFractionDigits: decimals }).format(value);
  return moneda ? `${moneda} ${formatted}` : formatted;
}

export function numeroReceta(value: number | null, decimals = 8): string {
  return value === null || !Number.isFinite(value) ? '—' : new Intl.NumberFormat('en-US', { useGrouping: true, maximumFractionDigits: decimals }).format(value);
}

export function sumarCostosReceta(values: (number | null)[], decimals = 8): number | null {
  if (!values.length) return 0;
  if (values.every((value) => value === null)) return null;
  const scale = 10 ** decimals;
  const units = values.reduce((sum: number, value) => sum + Math.round((value ?? 0) * scale), 0);
  return Number.isSafeInteger(units) ? units / scale : values.reduce((sum: number, value) => sum + (value ?? 0), 0);
}
