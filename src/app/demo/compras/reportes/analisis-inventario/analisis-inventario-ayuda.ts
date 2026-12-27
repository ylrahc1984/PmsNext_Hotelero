export type AnalysisMode = 'general' | 'abastecimiento' | 'actividad' | 'valoracion' | 'alertas';

export interface AnalysisModeHelp {
  title: string;
  description: string;
  actions: readonly string[];
  consideration?: string;
}

export const ANALYSIS_MODE_HELP: Record<AnalysisMode, AnalysisModeHelp> = {
  general: {
    title: 'Conoce la situación actual de tu inventario.',
    description: 'Esta vista presenta las existencias disponibles, los costos registrados, las últimas compras y los movimientos de los productos.',
    actions: [
      'Consultar la disponibilidad de productos.',
      'Identificar las últimas compras y salidas.',
      'Conocer el valor económico de las existencias.',
      'Consultar los proveedores asociados.'
    ]
  },
  abastecimiento: {
    title: 'Conoce cómo estás adquiriendo tus productos.',
    description: 'Esta vista presenta información sobre las últimas compras, proveedores, costos históricos y fechas de abastecimiento.',
    actions: [
      'Revisar cuándo se compró un producto por última vez.',
      'Identificar los proveedores habituales.',
      'Consultar alternativas de abastecimiento.',
      'Evaluar la necesidad de realizar nuevas compras.'
    ],
    consideration: 'Los costos históricos no representan necesariamente los precios vigentes de los proveedores.'
  },
  actividad: {
    title: 'Identifica productos con poco movimiento.',
    description: 'Esta vista permite conocer cuánto tiempo ha transcurrido desde las últimas entradas, salidas y actividades registradas de cada producto.',
    actions: [
      'Identificar productos que llevan mucho tiempo sin salir del almacén.',
      'Revisar productos con baja actividad.',
      'Evaluar la necesidad de continuar comprando determinados productos.',
      'Detectar posibles acumulaciones de inventario.'
    ],
    consideration: 'Un producto puede tener compras recientes y llevar mucho tiempo sin registrar salidas. La ausencia de salidas registradas no demuestra necesariamente ausencia de consumo.'
  },
  valoracion: {
    title: 'Conoce cuánto dinero tienes invertido en inventario.',
    description: 'Esta vista presenta el valor actual de las existencias, el costo estimado de reposición y el capital inmovilizado.',
    actions: [
      'Identificar los productos de mayor valor económico.',
      'Conocer dónde está concentrada la inversión del inventario.',
      'Evaluar el capital comprometido en productos sin actividad prolongada.',
      'Priorizar la revisión de productos de alto valor.'
    ],
    consideration: 'El valor estimado de reposición es una referencia basada en los costos registrados, no una cotización comercial vigente.'
  },
  alertas: {
    title: 'Identifica productos que necesitan atención.',
    description: 'Esta vista muestra únicamente los productos que presentan situaciones que requieren revisión administrativa.',
    actions: [
      'Verificar existencias negativas.',
      'Revisar productos con costos incorrectos o desconocidos.',
      'Evaluar inventarios inmovilizados.',
      'Revisar compras registradas sin costo.'
    ],
    consideration: 'Una alerta no significa necesariamente que exista un error. Indica que el producto merece atención.'
  }
};
