import { importeReceta, numeroReceta } from './preparacion-format';

describe('Formato numérico de producción de recetas', () => {
  it('separa miles con coma y decimales con punto sin perder precisión de simulación', () => {
    expect(importeReceta(2112.596747, '₡', 8)).toBe('₡ 2,112.596747');
    expect(importeReceta(1551.8406, '₡', 8)).toBe('₡ 1,551.8406');
    expect(numeroReceta(12345.025)).toBe('12,345.025');
  });

  it('distingue cero de un importe no disponible', () => {
    expect(importeReceta(0, '₡')).toBe('₡ 0.00');
    expect(importeReceta(null, '₡')).toBe('No disponible');
  });
});
