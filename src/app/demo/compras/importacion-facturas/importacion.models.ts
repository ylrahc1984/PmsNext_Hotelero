import { Producto } from '../producto-list/interfaces/Producto.interface';
import { CompraArticuloDetalle } from '../recepcion-facturas/nueva-compra-articulos/interfaces/CompraArticuloDetalle.interface';

export interface XmlAmount { value: string; code?: string; description?: string; }
export interface XmlTax extends XmlAmount { rate?: string; exoneration?: string; exonerationRate?: string; }
export interface XmlLine {
  number: string; cabys: string; commercialCodes: string[]; quantity: string; unit: string; commercialUnit: string;
  description: string; unitPrice: string; gross: string; discounts: XmlAmount[]; net: string; taxableBase: string;
  taxes: XmlTax[]; netTax: string; total: string;
}
export interface XmlInvoice {
  fileName: string; version: string; key: string; consecutive: string; issuedAt: string;
  issuer: { name: string; identification: string; type: string };
  receiver: { name: string; identification: string; type: string };
  saleCondition: string; creditDays: string; paymentMethods: string[]; currency: string; exchangeRate: string;
  lines: XmlLine[]; summary: { gross: string; discounts: string; net: string; tax: string; other: string; total: string };
  otherCharges: XmlAmount[];
}
export interface ImportSupplier {
  codProveedor: string; nombreProveedor: string; tipoIdentificacion: string; identificacion: string;
  tipoProveedor: string; correo: string; limiteCredito: number;
}
export interface CommercialRelation {
  idRelacion: number; codProveedor: string; codProductoProveedor: string; nombreProductoProveedor: string;
  codProductoRelacionado: string; nombreProductoRelacionado: string; codProducto: string; nombreProducto: string;
  nombreCorto: string; unidadMedida: string; medida: string; peso: number; cabys: string; descripcion: string;
  gravado: string; porcentajeImpuesto: number; ultimoCosto: number; costoPromedio: number;
  activo: string | number | boolean; existeProducto: boolean;
}
export type Confidence = 'ALTA' | 'MEDIA' | 'BAJA';
export type IssueSeverity = 'INFORMATIVA' | 'ADVERTENCIA' | 'BLOQUEANTE';
export type IssueKind = 'REDONDEO' | 'PRECISION' | 'FORMULA' | 'DIFERENCIA_XML' | 'CONCEPTO' | 'PRODUCTO' | 'UNIDAD';
export interface ImportIssue {
  id: string; line?: string; kind: IssueKind; severity: IssueSeverity; message: string;
  declared?: string; calculated?: string; difference?: string; cause?: string;
}
export interface EconomicAudit { difference: string; xmlIssues: ImportIssue[]; compatibilityIssues: ImportIssue[]; }
export interface WorkLine {
  source: XmlLine; relation?: CommercialRelation; candidates: CommercialRelation[]; product?: Producto;
  localCode: string; localName: string; localUnit: string; factor: string;
  quantityInput: string; localQuantity: string; localUnitPrice: string;
  status: 'LISTO' | 'PENDIENTE'; warnings: string[]; manual: boolean;
}
export interface CompraImportadaDraft {
  source: XmlInvoice; supplier: ImportSupplier; warehouse: string; preparedAt: string;
  header: { consecutive: string; issuedAt: string; currency: string; exchangeRate: string; saleCondition: string; creditDays: string };
  lines: Array<{ number: string; commercialCodes: string[]; originalDescription: string; localCode: string; localName: string;
    relationId: number | null; originalQuantity: string; originalUnit: string; factor: string; localQuantity: string;
    localUnit: string; localUnitPrice: string; originalAmounts: XmlLine; warnings: string[];
    confidence?: Confidence; factorEvidence?: string; productState?: string; unitState?: string;
    purchaseMapping: Partial<CompraArticuloDetalle> }>;
  reconciliation: { difference: string; issues: string[]; audit?: EconomicAudit }; warnings: string[];
}
