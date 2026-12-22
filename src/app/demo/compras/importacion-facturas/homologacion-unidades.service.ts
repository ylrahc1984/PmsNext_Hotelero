import { Injectable } from '@angular/core';
import { Decimal } from './decimal';
import { Confidence, XmlLine } from './importacion.models';

type Dimension = 'masa' | 'volumen' | 'conteo';
export interface Presentation { magnitude: string; unit: string; dimension: Dimension; base: string; source: string; type: 'simple' | 'compuesta'; }
export interface UnitProposal { factor: string; evidence: string; confidence: Confidence; automatic: boolean; warning?: string; presentations: Presentation[]; }

@Injectable({ providedIn: 'root' })
export class HomologacionUnidadesService {
  propose(line: XmlLine, localUnit: string, localName: string, localMeasure = ''): UnitProposal {
    const xml = this.unit(line.unit), commercialUnit = this.unit(line.commercialUnit), local = this.unit(localUnit);
    const original = this.presentations(line.commercialUnit, 'UnidadMedidaComercial');
    const xmlDescription = this.presentations(line.description, 'Detalle XML');
    const localPresentations = [...this.presentations(localName, 'Producto local'), ...this.presentations(localMeasure, 'Medida local')];
    const all = [...original, ...xmlDescription, ...localPresentations];
    const pending = (evidence: string, warning: string, factor = ''): UnitProposal =>
      ({ factor, evidence, confidence: factor ? 'MEDIA' : 'BAJA', automatic: false, warning, presentations: all });
    const high = (factor: string, evidence: string): UnitProposal =>
      ({ factor, evidence, confidence: 'ALTA', automatic: true, presentations: all });

    if (!local || !xml) return pending('Falta la unidad XML o de inventario.', 'Seleccione un producto con unidad válida.');
    if (['GAL', 'OZ'].includes(xml) || ['GAL', 'OZ'].includes(local)) return pending('Galones u onzas requieren definir el estándar físico.', 'Introduzca y confirme un factor verificado.');
    const compound = /\bCJ\s*(\d+(?:[.,]\d+)?)\s*PQ\s*\/\s*(\d+(?:[.,]\d+)?)\s*(KG|KGS|GR|G|LT|LTS|L|ML)\b/i.exec(line.commercialUnit);
    if (xml === 'UNID' && compound) {
      const conversion = this.direct(this.unit(compound[3]), local);
      if (conversion) {
        const factor = Decimal.from(this.numeric(compound[1])).mul(Decimal.from(this.numeric(compound[2]))).mul(Decimal.from(conversion)).toString(6);
        return pending(`Presentación compuesta ${compound[0]} → factor candidato ${factor} ${localUnit}.`, 'Confirme los paquetes por caja y la medida por paquete.', factor);
      }
    }
    if (this.isPack(line.commercialUnit)) {
      const pack = /\b(?:CJ|CAJA|PQ|PAQUETE)\s*(\d+(?:[.,]\d+)?)\s*(UD|UND|UNID)\b/i.exec(line.commercialUnit);
      if (xml === 'UNID' && local === 'UNID' && pack) return pending(`Presentación de caja o paquete: ${pack[0]}.`, 'La unidad local podría representar una pieza o un paquete.', this.numeric(pack[1]));
      return pending('Presentación por caja o paquete.', 'La cantidad por empaque requiere confirmación.');
    }
    // La cantidad ya puede estar expresada en la unidad comercial, aunque UnidadMedida indique Unid.
    if (xml === 'UNID' && commercialUnit === local && ['KG', 'G', 'L', 'ML'].includes(local)) {
      return pending(`Unidad comercial ${line.commercialUnit} coincide con inventario ${localUnit}; no se aplica el peso de la descripción.`,
        'La unidad declarada y la comercial difieren. Confirme que la cantidad XML ya está en la unidad comercial.', '1');
    }
    const xmlDimension = this.dimension(xml), localDimension = this.dimension(local);
    if (!localDimension) return pending(`Unidad local ${localUnit} sin dimensión de conversión conocida.`, 'Confirme la unidad de inventario antes de continuar.');
    const commercial = this.single(original), localPresentation = this.single(localPresentations);
    if (xml === 'UNID' && commercial) {
      if (commercial.dimension !== localDimension) return pending(`La presentación comercial es ${commercial.dimension} y la unidad local es ${localDimension}.`, 'Las dimensiones físicas son incompatibles.');
      const conversion = this.direct(commercial.unit, local);
      if (!conversion) return pending('No existe una conversión física segura.', 'Confirme manualmente el factor.');
      const factor = Decimal.from(commercial.magnitude).mul(Decimal.from(conversion)).toString(6);
      if (!localPresentation) return pending(`Presentación XML ${commercial.magnitude} ${commercial.unit} → ${factor} ${localUnit}; sin presentación local comparable.`,
        'La presentación del producto local no confirma el tamaño comercial.', factor);
      if (localPresentation.dimension !== commercial.dimension || localPresentation.base !== commercial.base) return pending(
        `Presentaciones contradictorias: XML ${commercial.magnitude} ${commercial.unit}; local ${localPresentation.magnitude} ${localPresentation.unit}.`,
        'La presentación comercial difiere del producto local.', factor);
      if (this.conflicts(xmlDescription, commercial) || this.conflicts(localPresentations, commercial)) return pending(
        `Presentación comercial ${commercial.magnitude} ${commercial.unit}; hay otra medida contradictoria.`,
        'Revise las presentaciones detectadas en las descripciones.', factor);
      return high(factor, `Presentación comercial coincidente: ${commercial.magnitude} ${commercial.unit} = ${commercial.base} ${commercial.dimension === 'masa' ? 'Kg' : commercial.dimension === 'volumen' ? 'L' : 'Unid'}; inventario ${localUnit}.`);
    }
    if (xml === local && xml === 'UNID') return pending('Las dos unidades indican piezas, pero pueden referirse a empaques diferentes.', 'Indique la cantidad que ingresará al inventario.');
    if (xml === local && (!commercialUnit || commercialUnit === xml) && !this.conflicts(xmlDescription, localPresentation) && !this.conflicts(original, localPresentation)) return high('1', `Unidad XML e inventario coinciden: ${localUnit}.`);
    const direct = this.direct(xml, local);
    if (direct && xmlDimension === localDimension && !this.conflicts(original, localPresentation)) return high(direct, `Conversión directa ${line.unit} → ${localUnit}: factor ${direct}.`);
    if (xmlDimension && localDimension && xmlDimension !== localDimension) return pending(`Unidad XML ${line.unit} (${xmlDimension}) e inventario ${localUnit} (${localDimension}).`, 'Las dimensiones físicas son incompatibles.');
    const inferred = this.single(xmlDescription);
    if (xml === 'UNID' && inferred && inferred.dimension === localDimension) {
      const conversion = this.direct(inferred.unit, local);
      if (conversion) return pending(`Presentación inferida del detalle: ${inferred.magnitude} ${inferred.unit}.`, 'La unidad comercial no confirma esta inferencia.',
        Decimal.from(inferred.magnitude).mul(Decimal.from(conversion)).toString(6));
    }
    return pending('No se encontró una conversión inequívoca.', 'Introduzca y confirme un factor positivo.');
  }

  presentations(text: string, source: string): Presentation[] {
    const normalized = (text || '').toUpperCase();
    const pattern = /(^|[^A-Z0-9%])(\d+(?:[.,]\d+)?)\s*(KG|KGS|GR|G|LT|LTS|L|ML|UD|UND|UNID)(?![A-Z0-9%])/g;
    const found: Presentation[] = [];
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(normalized))) {
      const unit = this.unit(match[3]), dimension = this.dimension(unit);
      if (!dimension) continue;
      const magnitude = this.numeric(match[2]);
      const baseFactor = this.direct(unit, dimension === 'masa' ? 'KG' : dimension === 'volumen' ? 'L' : 'UNID');
      if (!baseFactor) continue;
      found.push({ magnitude, unit, dimension, base: Decimal.from(magnitude).mul(Decimal.from(baseFactor)).toString(6), source, type: 'simple' });
    }
    return found;
  }
  private single(items: Presentation[]): Presentation | null {
    if (!items.length) return null;
    return items.every(item => item.dimension === items[0].dimension && item.base === items[0].base) ? items[0] : null;
  }
  private conflicts(items: Presentation[], reference: Presentation | null): boolean {
    if (!reference) return items.length > 1 && !this.single(items);
    return items.some(item => item.dimension !== reference.dimension || item.base !== reference.base);
  }
  private numeric(value: string): string { return value.replace(',', '.'); }
  private isPack(value: string): boolean { return /\b(CJ|CAJA|PQ|PAQUETE)\b/i.test(value); }
  private dimension(unit: string): Dimension | null {
    if (['KG', 'G'].includes(unit)) return 'masa';
    if (['L', 'ML'].includes(unit)) return 'volumen';
    if (unit === 'UNID') return 'conteo';
    return null;
  }
  private direct(from: string, to: string): string | null {
    if (from === to) return '1';
    const factors: Record<string, string> = { 'G:KG': '0.001', 'KG:G': '1000', 'ML:L': '0.001', 'L:ML': '1000' };
    return factors[`${from}:${to}`] ?? null;
  }
  private unit(value: string): string {
    const v = (value || '').trim().toUpperCase();
    if (/^(UNID|UND|UD|UNIDAD|UNIDADES)$/.test(v)) return 'UNID';
    if (/^(KG|KGS|KILOGRAMO|KILOGRAMOS)$/.test(v)) return 'KG';
    if (/^(G|GR|GRAMO|GRAMOS)$/.test(v)) return 'G';
    if (/^(L|LT|LTS|LITRO|LITROS)$/.test(v)) return 'L';
    if (/^(ML|MILILITRO|MILILITROS)$/.test(v)) return 'ML';
    return v;
  }
}
