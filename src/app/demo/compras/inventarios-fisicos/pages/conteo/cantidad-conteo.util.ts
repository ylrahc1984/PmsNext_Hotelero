const MAXIMO_ESCALADO = 9223372036854775807n;

export function cantidadParaApi(texto: string): { valor: string | null; error: string } {
  const entrada = texto.trim();
  if (!entrada) return { valor: null, error: 'Ingrese una cantidad; vacío no equivale a cero.' };
  if (!/^\d+(?:[.,]\d{1,4})?$/.test(entrada)) {
    return { valor: null, error: 'Use un número no negativo con hasta cuatro decimales.' };
  }
  const [entero, fraccion = ''] = entrada.replace(',', '.').split('.');
  const normalizado = entero.replace(/^0+(?=\d)/, '');
  if (normalizado.length > 15) {
    return { valor: null, error: 'La cantidad supera el máximo permitido por el servidor.' };
  }
  const escalado = BigInt(normalizado) * 10000n + BigInt(fraccion.padEnd(4, '0') || '0');
  if (escalado > MAXIMO_ESCALADO) {
    return { valor: null, error: 'La cantidad supera el máximo permitido por el servidor.' };
  }
  return { valor: fraccion ? `${normalizado}.${fraccion}` : normalizado, error: '' };
}

export function mismaCantidad(a: string, b: string): boolean {
  const izquierda = cantidadParaApi(a).valor;
  const derecha = cantidadParaApi(b).valor;
  if (izquierda == null || derecha == null) return false;
  const escalar = (valor: string) => {
    const [entero, fraccion = ''] = valor.split('.');
    return BigInt(entero) * 10000n + BigInt(fraccion.padEnd(4, '0') || '0');
  };
  return escalar(izquierda) === escalar(derecha);
}
