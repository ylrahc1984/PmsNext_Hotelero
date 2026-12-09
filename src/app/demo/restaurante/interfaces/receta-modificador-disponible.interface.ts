export interface RecetaModificadorDisponible {
  id: number;
  codReceta: string;
  codModificador: string;
  nombreModificador: string;
  nombreCorto: string;
  codCategoria: string;
  codGrupo: string;
  unidadMedida: string;
  urlImagen: string;
  cabys: string;
  codListaPrecio: string;
  precio: number;
  codigoImpuesto: number;
  moneda: string;
  orden: number;
}

export type ModificadoresLoadStatus = 'idle' | 'loading' | 'success' | 'error';

export interface ModificadoresState {
  status: ModificadoresLoadStatus;
  items: RecetaModificadorDisponible[];
  error: string | null;
}
