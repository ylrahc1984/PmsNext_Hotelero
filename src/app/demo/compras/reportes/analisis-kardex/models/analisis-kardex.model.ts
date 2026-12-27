export interface KardexFiltro {
  codAlmacen: string;
  codProducto: string;
  fechaInicial: string;
  fechaFinal: string;
}

export interface KardexResumen {
  codProducto: string;
  nomProducto: string;
  codAlmacen: string;
  unidadMedida: string;
  fechaInicial: string;
  fechaFinal: string;
  documentoInventarioInicial: string | null;
  fechaInventarioInicial: string | null;
  fechaBaseCalculo: string;
  origenSaldoInicial: 'INVENTARIO_INICIAL' | 'HISTORIAL_MOVIMIENTOS' | 'SIN_HISTORIAL';
  saldoInicial: number;
  totalEntradas: number;
  totalSalidas: number;
  saldoFinal: number;
  cantidadMovimientos: number;
  tieneInventarioInicial: boolean;
  tieneDetalleInventarioInicial: boolean;
  requiereRevisionSaldoInicial: boolean;
}

export interface KardexMovimiento {
  secuencia: number;
  fecha: string;
  codProducto: string;
  nomProducto: string;
  unidadMedida: string;
  codAlmacen: string;
  tipoDocumento: string | null;
  documentoInterno: string | null;
  documentoReferencia: string | null;
  descripcion: string | null;
  almacenOrigen: string | null;
  almacenDestino: string | null;
  entrada: number;
  salida: number;
  saldo: number;
  tipoMovimiento: string;
}

export interface KardexTipoMovimiento {
  tipoMovimiento: string;
  descripcionMovimiento: string;
  cantidadMovimientos: number;
  totalEntradas: number;
  totalSalidas: number;
  movimientoNeto: number;
}

export interface KardexEvolucionDiaria {
  fecha: string;
  saldoInicialDia: number;
  totalEntradas: number;
  totalSalidas: number;
  movimientoNeto: number;
  saldoFinalDia: number;
  cantidadMovimientos: number;
  tieneMovimientos: boolean;
  stockNegativo: boolean;
  sinExistencias: boolean;
}

export interface KardexAnalisis {
  resumen: KardexResumen;
  movimientos: KardexMovimiento[];
  resumenPorTipo: KardexTipoMovimiento[];
  evolucionDiaria: KardexEvolucionDiaria[];
}

export interface KardexRespuesta {
  exito: boolean;
  mensaje: string;
  datos: KardexAnalisis | null;
}
