/** Proveedor asociado o histórico de un producto. Fechas JSON en ISO 8601. */
export interface AnalisisProveedorProducto {
  codProducto: string | null;
  codProveedor: string | null;
  nomProveedor: string | null;
  contacto: string | null;
  email: string | null;
  telefono1: string | null;
  telefono2: string | null;
  codTipoProveedor: string | null;
  existeEnMaestro: boolean;
  esProveedorAsociado: boolean;
  tieneHistorialCompras: boolean;
  esUltimoProveedor: boolean;
  cantidadHomologaciones: number;
  fechaPrimeraCompra: string | null;
  fechaUltimaCompra: string | null;
  diasDesdeUltimaCompra: number | null;
  cantidadDocumentosCompra: number;
  cantidadComprada: number | null;
  unidadMedidaCompra: string | null;
  cantidadUnidadesMedida: number;
  fechaFacturaUltimaCompra: string | null;
  cantidadUltimaCompra: number | null;
  unidadMedidaUltimaCompra: string | null;
  ultimoCostoRegistrado: number | null;
  monedaUltimaCompra: string | null;
  tipoCambioUltimaCompra: number | null;
  almacenUltimaCompra: string | null;
  documentoUltimaCompra: string | null;
  facturaUltimaCompra: string | null;
}
