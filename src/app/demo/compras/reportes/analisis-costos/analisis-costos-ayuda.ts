export type CostAnalysisModeHelp = 'general' | 'aumentos' | 'disminuciones' | 'estables' | 'sin-comparacion' | 'alertas';
export type CostDetailPerspectiveHelp = 'resumen' | 'evolucion' | 'historial';

export interface ContextHelp {
  title: string;
  description: string;
  actions?: readonly string[];
  concepts?: readonly string[];
  consideration: string;
  scopeLabel?: string;
}

export const COST_MODE_HELP: Record<CostAnalysisModeHelp, ContextHelp> = {
  general: {
    title: 'Comprende el comportamiento de tus precios de adquisición.',
    description: 'Esta perspectiva presenta los precios netos de adquisición, sus variaciones y el comportamiento histórico de los productos dentro del período consultado.',
    actions: ['Comparar las últimas adquisiciones comparables.', 'Identificar productos con aumentos o disminuciones.', 'Revisar el comportamiento de los proveedores.', 'Consultar la evolución histórica de un producto.'],
    consideration: 'Los precios corresponden a adquisiciones históricas antes de impuestos y no representan necesariamente cotizaciones vigentes ni el costo contable final.'
  },
  aumentos: {
    title: 'Identifica incrementos en tus precios de compra.',
    description: 'Presenta los grupos de productos cuyo último precio comparable aumentó respecto a la adquisición comparable anterior.',
    actions: ['Identificar incrementos de precios.', 'Revisar las condiciones comerciales del proveedor.', 'Investigar cuándo comenzaron los aumentos.', 'Evaluar alternativas de abastecimiento.'],
    consideration: 'Un aumento puede corresponder a cambios comerciales, diferencias de presentación o inconsistencias de registro. Este modo incluye todos los aumentos clasificados por el procedimiento; el filtro avanzado permite aplicar un umbral específico.'
  },
  disminuciones: {
    title: 'Identifica reducciones en tus precios de compra.',
    description: 'Presenta los grupos de productos cuyo último precio comparable disminuyó respecto a la adquisición comparable anterior.',
    actions: ['Identificar reducciones de precios.', 'Evaluar condiciones comerciales obtenidas.', 'Investigar cambios de proveedor.', 'Revisar oportunidades de negociación.'],
    consideration: 'Una disminución no garantiza un ahorro real. Es necesario verificar que las presentaciones, cantidades y condiciones comerciales sean equivalentes.'
  },
  estables: {
    title: 'Identifica productos con precios relativamente constantes.',
    description: 'Presenta los grupos cuyas últimas adquisiciones comparables no muestran una variación relevante según los criterios del procedimiento.',
    actions: ['Reconocer productos con precios relativamente constantes.', 'Revisar la continuidad de las condiciones comerciales.', 'Consultar el comportamiento histórico.', 'Utilizar la información como referencia para futuras negociaciones.'],
    consideration: 'La estabilidad entre las últimas dos adquisiciones no garantiza que el precio haya permanecido estable durante todo el período.'
  },
  'sin-comparacion': {
    title: 'Identifica productos con información insuficiente.',
    description: 'Presenta los grupos que no disponen de al menos dos adquisiciones consideradas comparables dentro del período seleccionado.',
    actions: ['Ampliar el período de consulta.', 'Consultar el historial completo.', 'Revisar registros no comparables.', 'Verificar las condiciones de adquisición.'],
    consideration: 'La ausencia de comparación no significa que el precio sea estable ni que el producto presente necesariamente un problema.'
  },
  alertas: {
    title: 'Identifica adquisiciones que requieren revisión.',
    description: 'Presenta los grupos que contienen registros no comparables o variaciones extraordinarias identificadas durante el período consultado.',
    actions: ['Investigar diferencias importantes de precios.', 'Revisar cantidades y unidades registradas.', 'Verificar posibles diferencias de presentación.', 'Consultar los documentos originales de compra.'],
    consideration: 'Una alerta es una advertencia para revisión, no la confirmación de un error.'
  }
};

export const COST_DETAIL_HELP: Record<CostDetailPerspectiveHelp, ContextHelp> = {
  resumen: {
    title: 'Interpreta los indicadores económicos del producto.',
    description: 'El resumen consolida las adquisiciones consideradas comparables dentro del período y los filtros aplicados.',
    concepts: ['Último precio: precio unitario neto de la adquisición comparable más reciente.', 'Precio anterior: precio unitario neto de la adquisición comparable anterior.', 'Promedio ponderado: precio promedio considerando el importe neto y la cantidad adquirida.', 'Variación del período: diferencia porcentual entre el primer y último precio comparable del período.'],
    consideration: 'Los registros no comparables pueden quedar excluidos de los cálculos económicos. La coincidencia de moneda y unidad registrada no garantiza que las presentaciones comerciales sean equivalentes.'
  },
  evolucion: {
    title: 'Comprende cómo ha cambiado el precio del producto.',
    description: 'El gráfico representa cronológicamente los precios netos ponderados por documento de compra.',
    actions: ['Identificar aumentos y disminuciones.', 'Reconocer cambios importantes de precio.', 'Consultar el proveedor de cada adquisición.', 'Investigar el documento asociado a un punto del gráfico.'],
    scopeLabel: 'Puedes visualizar el período consultado o ampliar la información al historial completo hasta la fecha final aplicada.',
    consideration: 'Los documentos sin precios comparables no generan puntos de precio cero. Las diferencias extraordinarias requieren revisión antes de interpretarse como cambios comerciales reales.'
  },
  historial: {
    title: 'Investiga el origen de los precios de adquisición.',
    description: 'Esta perspectiva presenta los documentos de compra y sus líneas originales, incluyendo registros comparables y no comparables.',
    actions: ['Buscar documentos y facturas.', 'Identificar proveedores.', 'Revisar cantidades y precios registrados.', 'Consultar descuentos e impuestos.', 'Investigar advertencias de comparabilidad.'],
    consideration: 'El precio neto corresponde al importe después de descuentos y antes de impuestos. Los campos de costo registrado y costo real registrado son complementarios y no sustituyen el precio neto utilizado en el análisis.'
  }
};
