export function etiquetaActividad(value: string | null): string {
  const labels: Record<string, string> = {
    ACTIVO: 'Activo', MODERADO: 'Actividad moderada', BAJA_ACTIVIDAD: 'Baja actividad',
    INACTIVO: 'Inactivo', INACTIVIDAD_CRITICA: 'Inactividad crítica', SIN_HISTORIAL: 'Sin historial'
  };
  return value ? labels[value] ?? value : 'Sin información';
}
