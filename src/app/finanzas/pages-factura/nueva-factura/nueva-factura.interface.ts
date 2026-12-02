import type { FormArray, FormControl, FormGroup } from '@angular/forms';

export type DetalleForm = {
  reglaPrecioId       : FormControl<number>;
  orden               : FormControl<number>;
  fechaConsumo        : FormControl<string>;
  lstPrecio           : FormControl<string>;
  planTarifa          : FormControl<string>;
  codProdu            : FormControl<string>;
  areaProdu           : FormControl<string>;
  descripcion         : FormControl<string>;
  cantidad            : FormControl<number>;
  uMedida             : FormControl<string>;
  pUndLst             : FormControl<number>;
  uniSinImp           : FormControl<number>;
  porDescu            : FormControl<number | string>;
  porImp              : FormControl<number>;
  porExonera          : FormControl<number>;
  mtoImpVarios        : FormControl<number>;
  saldoPendiente      : FormControl<number>;
  almacen             : FormControl<string>;
  area                : FormControl<string>; //Lista de Precios
  tipComanda          : FormControl<string>;
  comanda             : FormControl<string>;
  pntVenta            : FormControl<string>;
  mozo                : FormControl<string>;
  numHabita           : FormControl<string>;
};

export type PagoForm = {
  orden           : FormControl<number>;
  frmPago         : FormControl<string>;
  tipo            : FormControl<string>;
  tCambio         : FormControl<number>;
  monto           : FormControl<number | string>;
  moneda          : FormControl<string>;
  referencia      : FormControl<string>;
  numTarjeta      : FormControl<string>;
  vencimiento     : FormControl<string>;
};

export type NuevaFacturaForm = {
  tipDocu               : FormControl<string>;
  codCliente            : FormControl<string>;
  rucCliente            : FormControl<string>;
  nomCliente            : FormControl<string>;
  correoCliente         : FormControl<string>;
  codReserva            : FormControl<string>;
  fechaInicio           : FormControl<string>;
  fechaFin              : FormControl<string>;
  voucherRsv            : FormControl<string>;
  nProveedor            : FormControl<string>;
  habitacion            : FormControl<string>;
  master                : FormControl<string>;
  fechaDocu             : FormControl<string>;
  pntVenta              : FormControl<string>;
  numMesa               : FormControl<string>;
  numPax                : FormControl<number>;
  codVendedor           : FormControl<string>;
  condicionVenta        : FormControl<string>;
  moneda                : FormControl<string>;
  codigoActividad       : FormControl<string>;
  observacion           : FormControl<string>;
  planTarifario         : FormControl<string>;
  listaPrecio           : FormControl<string>;
  tCambio               : FormControl<number>;
  operador              : FormControl<string>;
  respuesta             : FormControl<string>;
  serie                 : FormControl<string>;
  numero                : FormControl<string>;
  detalle               : FormArray<FormGroup<DetalleForm>>;
  pagos                 : FormArray<FormGroup<PagoForm>>;
};

export interface LineaCalculo {
  subtotal    : number;
  descuento   : number;
  neto        : number;
  impuesto    : number;
  total       : number;
}

export interface TotalesResumen {
  subtotal    : number;
  descuento   : number;
  neto        : number;
  impuesto    : number;
  total       : number;
}

export interface FacturacionFdeskDetalle {
  orden        : number;
  fecha        : string;
  grupo        : string;
  codConsumo   : string;
  nomConsumo   : string;
  cantidad     : number;
  precio       : number;
  subTotal     : number;
  porDescuento : number;
  descuento    : number;
  neto         : number;
  impuest      : number;
  total        : number;
  tipNPedido   : string;
  numNPedido   : string;
  codMozo      : string;
  pntVenta     : string;
  almacen      : string;
  incluido     : string;
  moneda       : string;
  operador     : string;
}

export interface FacturacionFdeskPago {
  orden       : number;
  frmPago     : string;
  tipo        : string;
  numTarjeta  : string;
  moneda      : string;
  monto       : number;
  vencimiento : string;
  mtoTotal    : number;
  tCambio     : number;
}

export interface FacturacionFdeskInfoReserva {
  ppV14_TipoDocu   : string;
  ppV14_Serie      : string;
  ppV14_NumDocu    : string;
  ppV14_CodReserva : string;
  ppV14_FechaIni   : string;
  ppV14_FechaFin   : string;
  ppV14_VoucherRsv : string;
  ppV14_Observacion: string;
  ppV14_NProveedor : string;
  ppV14_CActividad : string;
}

export interface FacturacionFdeskPayload {
  proceso      : number;
  tipDocu      : string;
  serieDocu    : string;
  numDocu      : string;
  codCliente   : string;
  rucClie      : string;
  nomClie      : string;
  direccion    : string;
  numInterno   : string;
  codReserva   : string;
  habita       : string;
  master       : string;
  fechaDocu    : string;
  fechaPago    : string;
  fechaVen     : string;
  subTotal     : number;
  descuento    : number;
  neto         : number;
  impuesto     : number;
  exonera      : number;
  totDocumento : number;
  totPago      : number;
  totPropina   : number;
  pntVenta     : string;
  codVendedor  : string;
  moneda       : string;
  tCambio      : number;
  estado       : string;
  formaPago    : string;
  numCuenta    : number;
  tipo         : string;
  tipNdp       : string;
  numeroNdp    : string;
  operador     : string;
  detDocumento : FacturacionFdeskDetalle[];
  frmPago      : FacturacionFdeskPago[];
  infoReserva  : FacturacionFdeskInfoReserva[];
}

export interface FacturacionFdeskResponse {
  success? : boolean;
  message? : string;
  data?: {
    tipoDocumento?: string;
    numeroDocumento?: string;
    serieDocumento?: string;
    serie?: string;
    numero?: string;
  } | null;
  tipoDocumento?: string;
  numeroDocumento?: string;
  serieDocumento?: string;
  serieDocu?: string;
  numDocu?: string;
  mensaje?: string;
  respuesta?: string;
}
