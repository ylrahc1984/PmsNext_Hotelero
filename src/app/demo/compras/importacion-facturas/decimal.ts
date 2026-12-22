// Decimal fijo de 12 posiciones. El redondeo se aplica solo en los límites del contrato.
const SCALE = 1000000000000n;
export class Decimal {
  constructor(readonly raw: bigint) {}
  static from(value: string | number | null | undefined): Decimal {
    const s = String(value ?? '0').trim();
    const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
    if (!match) throw new Error(`Importe decimal inválido: ${s}`);
    if ((match[3] ?? '').slice(12).replace(/0/g, '')) throw new Error('El valor excede la precisión interna de doce decimales.');
    const fraction = (match[3] ?? '').padEnd(12, '0').slice(0, 12);
    const raw = BigInt(match[2]) * SCALE + BigInt(fraction);
    return new Decimal(match[1] ? -raw : raw);
  }
  add(other: Decimal): Decimal { return new Decimal(this.raw + other.raw); }
  sub(other: Decimal): Decimal { return new Decimal(this.raw - other.raw); }
  mul(other: Decimal): Decimal { return new Decimal(this.raw * other.raw / SCALE); }
  div(other: Decimal): Decimal { if (!other.raw) throw new Error('División entre cero'); return new Decimal(this.raw * SCALE / other.raw); }
  abs(): Decimal { return new Decimal(this.raw < 0n ? -this.raw : this.raw); }
  round(places: number): Decimal {
    const step = 10n ** BigInt(12 - places);
    const a = this.raw < 0n ? -this.raw : this.raw;
    const rounded = (a + step / 2n) / step * step;
    return new Decimal(this.raw < 0n ? -rounded : rounded);
  }
  toString(places = 12): string {
    const rounded = this.round(places).raw;
    const abs = rounded < 0n ? -rounded : rounded;
    const fraction = (abs % SCALE).toString().padStart(12, '0').slice(0, places);
    return `${rounded < 0n ? '-' : ''}${abs / SCALE}${places ? '.' + fraction : ''}`;
  }
  toNumber(): number { return Number(this.raw) / Number(SCALE); }
}
export const sum = (values: Array<string | number>): Decimal => values.reduce<Decimal>((total, value) => total.add(Decimal.from(value)), Decimal.from(0));
