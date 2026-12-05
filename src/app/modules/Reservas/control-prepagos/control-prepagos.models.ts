export interface ControlPrepagosFiltro {
  fechaInicial?: string; fechaFinal?: string; codAgencia?: string; codReserva?: string;
  descripcion?: string; estados?: string; moneda?: string; estadoPago?: string;
  mercado?: string; pais?: string; soloConPrepago?: boolean; soloConAlerta?: boolean;
  saldoMinimo?: number; fechaReferencia?: string; fechaPrepagoInicial?: string;
  fechaPrepagoFinal?: string; diasVencimiento?: number; incluirVencidos?: boolean;
  rangoVencimiento?: string;
}

export interface EstadoPagoReserva {
  codReserva: string;
  descripcion: string | null;
  folio: string | null;
  fechaCreacion: string | null;
  fechaConfirmacion: string | null;
  fechaIngreso: string | null;
  fechaSalida: string | null;
  fechaPrepago: string | null;
  estadoReserva: string | null;
  codTarifa: string | null;
  codPlan: string | null;
  reservaDirecta: string | null;
  operadorReserva: string | null;
  cantidadNoches: number;
  cantidadHabitaciones: number;
  codAgencia: string | null;
  nombreAgencia: string;
  identificacionAgencia: string | null;
  paisAgencia: string | null;
  mercadoAgencia: string | null;
  contactoAgencia: string | null;
  emailAgencia: string | null;
  telefonoAgencia: string | null;
  agenciaActiva: string | null;
  agenciaPrepago: string | null;
  moneda: string | null;
  tipoCambioReserva: number | null;
  totalReserva: number | null;
  totalPagado: number | null;
  saldoPendiente: number | null;
  montoExcedente: number | null;
  porcentajePagado: number | null;
  totalPagadoMismaMoneda: number;
  totalPagadoUSD: number;
  totalPagadoCOL: number;
  estadoPago: string;
  cantidadPrepagos: number;
  cantidadPrepagosMismaMoneda: number;
  primerPago: string | null;
  ultimoPago: string | null;
  ultimoRegistroPago: string | null;
  fechaReferencia: string;
  diasParaLlegada: number | null;
  diasParaVencimientoPrepago: number | null;
  diasAtrasoPrepago: number | null;
  rangoVencimientoPrepago: string;
  prepagoVencido: boolean | null;
  prioridadCobro: string;
  prioridadPrepago: string;
  ordenVencimiento: number;
  alertaConciliacion: boolean;
  tieneOtraMoneda: boolean;
  tieneImporteNulo: boolean;
  agenciaNoIdentificada: boolean;
  diferenciaTotalReserva: boolean;
  totalReferenciaMinimo: number | null;
  totalReferenciaMaximo: number | null;
}

export interface TotalesPrepagos {
  moneda: string | null;
  totalReservaciones: number;
  reservacionesPendientes: number;
  reservacionesParciales: number;
  reservacionesSinPago: number;
  reservacionesPagadas: number;
  reservacionesConExcedente: number;
  reservacionesSinImporte: number;
  reservacionesVencidas: number;
  reservacionesPorRevisar: number;
  reservacionesConAlerta: number;
  totalReservado: number;
  totalRecibido: number;
  totalPendiente: number;
  totalExcedente: number;
  totalReservadoPorRevisar: number;
  porcentajeRecaudacion: number | null;
  saldoVencido: number;
  saldoVenceHoy: number;
  saldo01a15Dias: number;
  saldo16a30Dias: number;
  saldo31a45Dias: number;
  saldo46a60Dias: number;
  saldoMas60Dias: number;
  saldoSinFecha: number;
  proyeccion15Dias: number;
  proyeccion30Dias: number;
  proyeccion45Dias: number;
  proyeccion60Dias: number;
  proximoVencimiento: string | null;
  vencimientoMasAntiguo: string | null;
  fechaReferencia: string;
}

export interface ResumenPrepagosAgencia extends TotalesPrepagos {
  codAgencia: string | null;
  nombreAgencia: string | null;
  contactoAgencia: string | null;
  emailAgencia: string | null;
  telefonoAgencia: string | null;
  mercadoAgencia: string | null;
  paisAgencia: string | null;
}

export interface IndicadoresPrepagos extends TotalesPrepagos {
  cobroObjetivo15Dias: number;
  cobroObjetivo30Dias: number;
  cobroObjetivo45Dias: number;
  cobroObjetivo60Dias: number;
}

export interface HistorialPrepagoReserva {
  codReserva: string;
  descripcionReserva: string | null;
  estadoReserva: string | null;
  monedaReserva: string | null;
  totalReservaActual: number | null;
  fechaIngreso: string | null;
  fechaLimitePrepago: string | null;
  codAgencia: string | null;
  nombreAgencia: string | null;
  numInterno: string | null;
  fechaDeposito: string | null;
  fechaRegistro: string | null;
  horaRegistro: string | null;
  concepto: string | null;
  centroCosto: string | null;
  monedaPago: string | null;
  tipoCambio: number | null;
  totalReservaHistorico: number | null;
  montoPrepago: number | null;
  saldoHistorico: number | null;
  formaPago: string | null;
  numeroOperacion: string | null;
  codBanco: string | null;
  cuentaBanco: string | null;
  procesado: number | null;
  cierre: number | null;
  numeroCierre: number | null;
  operador: string | null;
  mismaMonedaReserva: boolean | null;
}


