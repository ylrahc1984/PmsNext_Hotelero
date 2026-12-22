import { Injectable, inject } from '@angular/core';
import { firstValueFrom, forkJoin, catchError, of } from 'rxjs';
import type { Content, TableCell, TCreatedPdf, TDocumentDefinitions } from 'pdfmake/interfaces';
import { EmpresaContextService } from 'src/app/core/services/empresa-context.service';
import { HotelLogoService } from 'src/app/core/services/hotel-logo.service';
import { AlmacenService } from '../almacen/almacen.service';
import { Almacen } from '../almacen/interfaces/Almacen.interface';
import { MovimientoAlmacen, MovimientoAlmacenDetalle, TIPOS_DOCUMENTO_MOVIMIENTO } from './movimientos-almacen.model';
import { MovimientosAlmacenService } from './movimientos-almacen.service';

type PdfMakeBrowser = {
  addVirtualFileSystem(vfs: Record<string, string>): void;
  createPdf(definition: TDocumentDefinitions): TCreatedPdf;
};

@Injectable({ providedIn: 'root' })
export class MovimientoAlmacenPdfService {
  private readonly movimientos = inject(MovimientosAlmacenService);
  private readonly almacenes = inject(AlmacenService);
  private readonly empresa = inject(EmpresaContextService);
  private readonly logos = inject(HotelLogoService);
  private pdfMakePromise?: Promise<PdfMakeBrowser>;

  async open(tipoDocumento: string, numeroDocumento: string): Promise<void> {
    if (!tipoDocumento || !numeroDocumento) throw new Error('Guarde el movimiento antes de imprimirlo.');
    const preview = window.open('', '_blank');
    if (preview) {
      preview.opener = null;
      preview.document.title = 'Preparando movimiento de almacén';
      preview.document.body.innerHTML = '<p style="font:15px Arial,sans-serif;color:#334155;padding:28px">Generando hoja del movimiento…</p>';
    }

    try {
      const [{ header, detail, warehouses }, pdfMake] = await Promise.all([
        firstValueFrom(forkJoin({
          header: this.movimientos.buscarExacto(tipoDocumento, numeroDocumento),
          detail: this.movimientos.detalle(tipoDocumento, numeroDocumento),
          warehouses: this.almacenes.getAlmacenes().pipe(catchError(() => of([] as Almacen[])))
        })),
        this.getPdfMake()
      ]);
      const company = this.empresa.getSnapshot();
      const logo = await this.logos.getLogoDataUrl(company).catch(() => null);
      const definition = this.build(header, detail, warehouses, {
        name: (company?.MA04_Nombre || company?.MA04_RazonSocial || 'HOTEL').trim(),
        address: company?.MA04_Direccion || '',
        phone: company?.MA04_Telefono1 || '',
        logo
      });
      const blob = await this.validatePdfBlob(await pdfMake.createPdf(definition).getBlob());
      const filename = `Movimiento_Almacen_${tipoDocumento}_${numeroDocumento}.pdf`;
      if (preview && !preview.closed) {
        this.renderPreview(preview, blob, filename);
      } else {
        this.downloadBlob(blob, filename);
      }
    } catch (error) {
      if (preview && !preview.closed) preview.close();
      throw error;
    }
  }

  private async validatePdfBlob(blob: Blob): Promise<Blob> {
    if (!(blob instanceof Blob) || blob.size < 5) throw new Error('La hoja del movimiento está vacía.');
    const signature = String.fromCharCode(...new Uint8Array(await blob.slice(0, 5).arrayBuffer()));
    if (signature !== '%PDF-') throw new Error('El archivo generado no es un PDF válido.');
    return blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
  }

  private renderPreview(preview: Window, blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const doc = preview.document;
    doc.open();
    doc.write('<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Movimiento de almacén</title><style>*{box-sizing:border-box}html,body{width:100%;height:100%;margin:0}body{display:grid;grid-template-rows:auto minmax(0,1fr);overflow:hidden;background:#e8eef5;color:#17364f;font-family:Arial,sans-serif}.toolbar{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:64px;padding:12px 20px;background:#fff;border-bottom:1px solid #ced9e5}.title strong,.title span{display:block}.title strong{font-size:16px}.title span{margin-top:3px;color:#64748b;font-size:12px}.download{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 18px;border-radius:10px;color:#fff;background:#1554c8;font-size:14px;font-weight:700;text-decoration:none}.viewer{min-height:0;padding:12px}.viewer iframe{width:100%;height:100%;border:0;border-radius:10px;background:#fff;box-shadow:0 12px 34px rgba(15,35,55,.14)}</style></head><body><header class="toolbar"><div class="title"><strong>Movimiento de almacén</strong><span id="filename"></span></div><a id="download" class="download">Descargar PDF</a></header><main class="viewer"><iframe id="pdfViewer" title="Hoja del movimiento"></iframe></main></body></html>');
    doc.close();
    const filenameNode = doc.getElementById('filename');
    const downloadLink = doc.getElementById('download') as HTMLAnchorElement | null;
    const viewer = doc.getElementById('pdfViewer') as HTMLIFrameElement | null;
    if (!filenameNode || !downloadLink || !viewer) {
      URL.revokeObjectURL(url);
      throw new Error('No se pudo inicializar la vista previa del PDF.');
    }
    filenameNode.textContent = filename;
    downloadLink.href = url;
    downloadLink.download = filename;
    downloadLink.rel = 'noopener';
    viewer.src = url;
    preview.addEventListener('beforeunload', () => URL.revokeObjectURL(url), { once: true });
  }

  private downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  private async getPdfMake(): Promise<PdfMakeBrowser> {
    if (!this.pdfMakePromise) {
      this.pdfMakePromise = Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')])
        .then(([pdfModule, fontsModule]) => {
          const pdfMake = (pdfModule as unknown as { default?: PdfMakeBrowser }).default ?? pdfModule as unknown as PdfMakeBrowser;
          const fonts = (fontsModule as unknown as { default?: Record<string, string> }).default ?? fontsModule as unknown as Record<string, string>;
          pdfMake.addVirtualFileSystem(fonts);
          return pdfMake;
        }).catch((error) => { this.pdfMakePromise = undefined; throw error; });
    }
    return this.pdfMakePromise;
  }

  private build(
    header: MovimientoAlmacen,
    detail: MovimientoAlmacenDetalle[],
    warehouses: Almacen[],
    company: { name: string; address: string; phone: string; logo: string | null }
  ): TDocumentDefinitions {
    const warehouseCodes = [...new Set(detail.flatMap((line) => [line.almacenOrigen, line.almacenDestino]).filter((code): code is string => !!code))];
    const warehouseLegend = warehouseCodes.map((code) => {
      const name = warehouses.find((item) => item.CAC05_CodAlmacen === code)?.CAC05_NomAlmacen;
      return name ? `${code} = ${name}` : code;
    }).join('  ·  ');
    const typeName = TIPOS_DOCUMENTO_MOVIMIENTO.find((item) => item.codigo === header.tipoDocumento)?.nombre || 'Movimiento de almacén';
    const date = header.fecha ? new Date(header.fecha) : null;
    const formattedDate = date && !Number.isNaN(date.getTime())
      ? new Intl.DateTimeFormat('es-CR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(date)
      : header.fecha || '—';
    const amount = (value: number | null | undefined, digits = 2): string => value == null ? '—' : new Intl.NumberFormat('es-CR', { minimumFractionDigits: digits, maximumFractionDigits: 4 }).format(value);
    const field = (label: string, value: string | null): Content => ({
      stack: [
        { text: label.toUpperCase(), fontSize: 7, bold: true, color: '#64748B', characterSpacing: .5 },
        { text: value?.trim() || '—', fontSize: 9, margin: [0, 3, 0, 0] }
      ], margin: [0, 0, 0, 11]
    });
    const cell = (value: string, alignment: 'left' | 'right' | 'center' = 'left'): TableCell => ({ text: value, alignment, margin: [4, 6, 4, 6] });
    const rows: TableCell[][] = [[
      cell('#'), cell('Código'), cell('Producto'), cell('Unidad'), cell('Origen'), cell('Destino'), cell('Cantidad', 'right'), cell('Costo unit.', 'right'), cell('Importe', 'right')
    ], ...detail.map((line, index) => [
      cell(String(line.orden ?? index + 1), 'center'),
      cell(line.codigoProducto || '—'),
      cell(line.nombreProducto || '—'),
      cell(line.unidadMedida || '—'),
      cell(line.almacenOrigen || '—'),
      cell(line.almacenDestino || '—'),
      cell(amount(line.cantidad, 2), 'right'),
      cell(amount(line.costoUnitario, 2), 'right'),
      cell(amount(line.importe, 2), 'right')
    ])];
    const signature = (title: string, name: string): Content => ({
      stack: [
        { text: '________________________________', alignment: 'center', margin: [0, 24, 0, 5] },
        { text: title, alignment: 'center', bold: true, fontSize: 8 },
        { text: name || 'Nombre: ________________________', alignment: 'center', fontSize: 8, color: '#64748B', margin: [0, 3, 0, 0] }
      ]
    });

    return {
      pageSize: 'LETTER', pageOrientation: 'portrait', pageMargins: [30, 34, 30, 48],
      info: { title: `${typeName} ${header.numeroDocumento}`, author: company.name, subject: 'Hoja de validación de movimiento de almacén' },
      defaultStyle: { font: 'Roboto', fontSize: 8, color: '#243746' },
      footer: (page: number, pages: number): Content => ({
        margin: [30, 10, 30, 0], columns: [
          { text: `${header.tipoDocumento} ${header.numeroDocumento} · ${formattedDate}`, color: '#718096', fontSize: 7 },
          { text: `Página ${page} de ${pages}`, alignment: 'right', color: '#718096', fontSize: 7 }
        ]
      }),
      content: [
        { columns: [
          ...(company.logo ? [{ image: company.logo, width: 64, height: 48, fit: [64, 48] } as Content] : []),
          { width: '*', stack: [
            { text: company.name.toUpperCase(), fontSize: 15, bold: true, color: '#173F49' },
            ...(company.address ? [{ text: company.address, fontSize: 7, color: '#64748B', margin: [0, 3, 0, 0] } as Content] : []),
            ...(company.phone ? [{ text: `Tel. ${company.phone}`, fontSize: 7, color: '#64748B' } as Content] : [])
          ] },
          { width: 205, stack: [
            { text: typeName.toUpperCase(), alignment: 'right', fontSize: 15, bold: true, color: '#173F49' },
            { text: `Documento ${header.tipoDocumento} · ${header.numeroDocumento}`, alignment: 'right', fontSize: 9, color: '#0F766E', margin: [0, 4, 0, 0] }
          ] }
        ], columnGap: 12 },
        { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 552, y2: 0, lineWidth: 1.5, lineColor: '#0F766E' }], margin: [0, 11, 0, 13] },
        { columns: [
          { width: '*', stack: [field('Fecha del movimiento', formattedDate), field('Documento de referencia', header.documentoGuia)] },
          { width: '*', stack: [field('Persona que remite', header.personaRemite), field('Persona que recibe', header.personaRecibe)] },
          { width: '*', stack: [field('Descripción', header.descripcion), field('Operador', header.operador)] }
        ], columnGap: 16 },
        { text: `PRODUCTOS DEL MOVIMIENTO · ${detail.length} ${detail.length === 1 ? 'LÍNEA' : 'LÍNEAS'}`, bold: true, color: '#0F766E', fontSize: 9, margin: [0, 3, 0, 7] },
        ...(warehouseLegend ? [{ text: `Almacenes: ${warehouseLegend}`, color: '#64748B', fontSize: 7, margin: [0, 0, 0, 7] } as Content] : []),
        { table: { headerRows: 1, widths: [18, 58, '*', 31, 64, 64, 42, 54, 57], body: rows, dontBreakRows: true },
          layout: { fillColor: (row: number) => row === 0 ? '#E8F3F2' : row % 2 === 0 ? '#F8FAFC' : null,
            hLineColor: () => '#DCE7EC', vLineWidth: () => 0, hLineWidth: () => .5,
            paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 0 } },
        { text: `Total del movimiento: ${amount(header.total ?? detail.reduce((sum, line) => sum + (line.importe ?? 0), 0))}`,
          alignment: 'right', bold: true, fontSize: 11, color: '#0F766E', margin: [0, 12, 0, 8] },
        { unbreakable: true, stack: [
          { text: 'VALIDACIÓN Y FIRMAS', bold: true, fontSize: 9, color: '#173F49', margin: [0, 5, 0, 3] },
          { text: 'Verifique cantidades, productos y almacenes antes de firmar.', color: '#64748B', fontSize: 7.5 },
          { columns: [signature('Entrega / remite', header.personaRemite || ''), signature('Recibe', header.personaRecibe || ''), signature('Verifica / autoriza', '')], columnGap: 18 },
          { text: 'Fecha y hora de recepción: __________________________', margin: [0, 14, 0, 0], fontSize: 8 }
        ] }
      ]
    };
  }
}
