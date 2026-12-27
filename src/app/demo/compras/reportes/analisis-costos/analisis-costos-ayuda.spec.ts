import { COST_DETAIL_HELP, COST_MODE_HELP } from './analisis-costos-ayuda';

describe('Ayuda contextual de análisis de costos', () => {
  it('define contenido para los seis modos principales', () => {
    expect(Object.keys(COST_MODE_HELP)).toEqual([
      'general', 'aumentos', 'disminuciones', 'estables', 'sin-comparacion', 'alertas'
    ]);
    expect(COST_MODE_HELP.general.title).toContain('Comprende');
    expect(COST_MODE_HELP.alertas.consideration).toContain('confirmación');
  });

  it('define contenido independiente para las tres perspectivas del panel', () => {
    expect(Object.keys(COST_DETAIL_HELP)).toEqual(['resumen', 'evolucion', 'historial']);
    expect(COST_DETAIL_HELP.resumen.concepts?.length).toBe(4);
    expect(COST_DETAIL_HELP.evolucion.actions?.length).toBe(4);
    expect(COST_DETAIL_HELP.historial.consideration).toContain('costo real registrado');
  });
});
