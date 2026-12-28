import { Injectable, inject } from '@angular/core';
import type { Content, TableCell, TCreatedPdf, TDocumentDefinitions } from 'pdfmake/interfaces';

import { EmpresaContextService } from 'src/app/core/services/empresa-context.service';
import { formatPmsDateTimeDDMMYYYY } from 'src/app/core/utils/pms-date.util';
import { RoomStatementCharge, RoomStatementData, RoomStatementTotals } from './room-statement.model';
import { RoomStatementDataService } from './room-statement-data.service';

type PdfMakeBrowser = {
  addVirtualFileSystem(vfs: Record<string, string>): void;
  createPdf(documentDefinition: TDocumentDefinitions): TCreatedPdf;
};

export type RoomStatementPdfOpenResult = 'downloaded';

const PDF = {
  // pdfmake measures pages and margins in points (72 pt per inch).
  margins: [28.35, 22.68, 28.35, 28.35] as [number, number, number, number],
  colors: {
    navy: '#17354A',
    teal: '#237C85',
    text: '#243447',
    muted: '#64748B',
    group: '#EDF2F6',
    rule: '#DCE3E9'
  },
  // Portrait Letter leaves 555.3 pt between the side margins.
  columns: [70, 82, 28, 190, 56, 30, 71] as number[],
  cellPaddingX: 2,
  cellPaddingY: 1.4
};

@Injectable({ providedIn: 'root' })
export class RoomStatementPdfService {
  private readonly dataService = inject(RoomStatementDataService);
  private readonly empresaContext = inject(EmpresaContextService);
  private pdfMakePromise?: Promise<PdfMakeBrowser>;

  async open(roomNumber: string, reservationNumber = ''): Promise<RoomStatementPdfOpenResult> {
    const data = await this.dataService.load(roomNumber, reservationNumber);
    const pdfMake = await this.getPdfMake();
    const blob = await pdfMake.createPdf(this.buildDocumentDefinition(data)).getBlob();
    this.downloadBlob(blob, this.filename(data));
    return 'downloaded';
  }

  private async getPdfMake(): Promise<PdfMakeBrowser> {
    if (!this.pdfMakePromise) {
      this.pdfMakePromise = Promise.all([
        import('pdfmake/build/pdfmake'),
        import('pdfmake/build/vfs_fonts')
      ]).then(([pdfMakeModule, fontsModule]) => {
        const pdfMake =
          (pdfMakeModule as unknown as { default?: PdfMakeBrowser }).default
          ?? (pdfMakeModule as unknown as PdfMakeBrowser);
        const fonts =
          (fontsModule as unknown as { default?: Record<string, string> }).default
          ?? (fontsModule as unknown as Record<string, string>);

        pdfMake.addVirtualFileSystem(fonts);
        return pdfMake;
      });
    }

    return this.pdfMakePromise;
  }

  private buildDocumentDefinition(data: RoomStatementData): TDocumentDefinitions {
    const company = this.empresaContext.empresa();
    const companyName = (company?.MA04_Nombre || company?.MA04_RazonSocial || 'HOTEL').trim();
    const legalName = (company?.MA04_RazonSocial || '').trim();
    const contact = [
      company?.MA04_Direccion,
      [company?.MA04_Ciudad, company?.MA04_Pais].filter(Boolean).join(', '),
      company?.MA04_Telefono1 ? `Tel. ${company.MA04_Telefono1}` : '',
      company?.MA04_Email
    ].filter(Boolean).join('  |  ');

    return {
      pageSize: 'LETTER',
      pageOrientation: 'portrait',
      pageMargins: PDF.margins,
      info: {
        title: `Estado de Cuenta - Habitación ${data.roomNumber}`,
        author: companyName,
        subject: 'Estado de Cuenta de la estancia'
      },
      defaultStyle: { font: 'Roboto', fontSize: 8, color: PDF.colors.text },
      header: (currentPage: number): Content => currentPage === 1
        ? { text: '' }
        : {
            columns: [
              { text: `ESTADO DE CUENTA  ·  Habitación ${data.roomNumber}  ·  Reserva ${data.reservationNumber || '-'}`, bold: true },
              { text: companyName, alignment: 'right' }
            ],
            fontSize: 7,
            color: PDF.colors.muted,
            margin: [PDF.margins[0], 8, PDF.margins[2], 0]
          },
      footer: (currentPage: number, pageCount: number): Content => ({
        margin: [PDF.margins[0], 2, PDF.margins[2], 0],
        stack: [
          {
            text: 'Este estado refleja los cargos disponibles al momento de su generación y puede variar si se registran nuevas operaciones.',
            fontSize: 6.8,
            color: PDF.colors.muted
          },
          {
            columns: [
              { text: `Fecha operativa: ${data.operationalDate}  |  Operador: ${data.operator || '-'}  |  Emitido: ${this.formatDateTime(data.generatedAt)}` },
              { text: `Página ${currentPage} de ${pageCount}`, alignment: 'right' }
            ],
            fontSize: 7,
            color: PDF.colors.muted,
            margin: [0, 2, 0, 0]
          }
        ]
      }),
      content: [
        this.corporateHeader(companyName, legalName, company?.MA04_Ruc || '', contact, data.roomNumber),
        this.stayInformation(data),
        ...this.section('CARGOS DE LA ESTANCIA', data.charges.filter((charge) => charge.bucket === 'lodging')),
        ...this.section('CARGOS EXTRAS', data.charges.filter((charge) => charge.bucket === 'extras')),
        this.financialSummary(data.totals, data.currency)
      ]
    };
  }

  private corporateHeader(name: string, legalName: string, ruc: string, contact: string, room: string): Content {
    return {
      stack: [
        {
          columns: [
            {
              width: '*',
              stack: [
                { text: name, fontSize: 16, bold: true, color: PDF.colors.navy },
                ...(legalName && legalName.toUpperCase() !== name.toUpperCase()
                  ? [{ text: legalName, fontSize: 9, color: PDF.colors.text }] : []),
                ...(ruc ? [{ text: `Cédula jurídica: ${ruc}`, fontSize: 7.5, color: PDF.colors.muted }] : []),
                ...(contact ? [{ text: contact, fontSize: 7.5, color: PDF.colors.muted }] : [])
              ]
            },
            {
            width: 180,
              alignment: 'right',
              stack: [
                { text: 'ESTADO DE CUENTA', fontSize: 15, bold: true, color: PDF.colors.navy },
                { text: `Habitación ${room || '-'}`, fontSize: 16, bold: true, color: PDF.colors.teal },
                { text: 'Documento informativo · No fiscal', fontSize: 7.5, color: PDF.colors.muted }
              ]
            }
          ],
          columnGap: 16
        },
        this.rule(7, 7)
      ]
    };
  }

  private stayInformation(data: RoomStatementData): Content {
    return {
      stack: [
        {
          columns: [
            this.infoField('RESERVA', data.reservationNumber, 118),
            this.infoField('FOLIO MASTER', data.masterFolio, 105),
            this.infoField('ENTRADA', data.checkIn, 95),
            this.infoField('SALIDA', data.checkOut, 95),
            this.infoField('MONEDA', data.currency, '*')
          ],
          columnGap: 8
        },
        {
          columns: [
            this.infoField('AGENCIA', data.agency, 118),
            this.infoField('PLAN', data.plan, 105),
            this.infoField('HUÉSPEDES', data.guests.join(', '), '*')
          ],
          columnGap: 8,
          margin: [0, 5, 0, 0]
        }
      ],
      margin: [0, 0, 0, 9]
    };
  }

  private infoField(label: string, value: unknown, width: number | '*'): Content {
    return {
      width: width === '*' ? undefined : width,
      stack: [
        { text: label, fontSize: 7.5, color: PDF.colors.muted },
        { text: this.display(value), fontSize: 8.5, color: PDF.colors.text, bold: true }
      ]
    };
  }

  private section(title: string, charges: RoomStatementCharge[]): Content[] {
    if (!charges.length) {
      return [{
        columns: [
          { text: title, width: 220, bold: true, fontSize: 9, color: PDF.colors.teal },
          { text: 'Sin cargos registrados', color: PDF.colors.muted, fontSize: 8 }
        ],
        margin: [0, 3, 0, 9]
      }];
    }

    const currencies = new Set(charges.flatMap((charge) => [charge.currency, ...charge.lines.map((line) => line.currency)]).filter(Boolean));
    const sharedCurrency = currencies.size === 1 ? [...currencies][0] : '';
    const result: Content[] = [];

    charges.forEach((charge) => {
      const body: TableCell[][] = [
        [
          { text: title, colSpan: 7, bold: true, fontSize: 9, color: PDF.colors.teal },
          ...this.emptyCells(6)
        ],
        [
          this.tableHeader('FECHA / HORA'),
          this.tableHeader('DOCUMENTO'),
          this.tableHeader('PV'),
          this.tableHeader('HUÉSPED / DESCRIPCIÓN'),
          this.tableHeader('CÓDIGO'),
          this.tableHeader('CANT.', 'right'),
          this.tableHeader(`TOTAL${sharedCurrency ? ` ${sharedCurrency}` : ''}`, 'right')
        ],
        [
          this.groupCell([charge.date || '-', charge.time].filter(Boolean).join(' ')),
          this.groupCell(`${charge.type} ${charge.number}`),
          this.groupCell(charge.pointOfSale),
          this.groupCell(charge.guestName || 'Cargo de habitación'),
          this.groupCell(''),
          this.groupCell(''),
          this.groupCell(this.money(charge.total, sharedCurrency ? '' : charge.currency), 'right')
        ]
      ];

      charge.lines.forEach((line) => {
        body.push([
          { text: '' },
          { text: '' },
          { text: '' },
          {
            text: [
              { text: line.description },
              ...(line.comment ? [{ text: `\n${line.comment}`, fontSize: 7, italics: true, color: PDF.colors.muted }] : [])
            ]
          },
          { text: line.code, fontSize: 7.5, color: PDF.colors.muted },
          { text: this.quantity(line.quantity), alignment: 'right' },
          { text: this.money(line.total, sharedCurrency ? '' : line.currency), alignment: 'right' }
        ]);
      });

      result.push({
        table: {
          headerRows: 3,
          keepWithHeaderRows: 1,
          widths: PDF.columns,
          body
        },
        layout: {
          hLineWidth: (rowIndex: number) => rowIndex === 0 ? 0 : 0.4,
          vLineWidth: () => 0,
          hLineColor: () => PDF.colors.rule,
          paddingLeft: () => PDF.cellPaddingX,
          paddingRight: () => PDF.cellPaddingX,
          paddingTop: () => PDF.cellPaddingY,
          paddingBottom: () => PDF.cellPaddingY
        },
        margin: [0, 0, 0, 3]
      });
    });

    result.push({ text: '', margin: [0, 0, 0, 6] });
    return result;
  }

  private financialSummary(totals: RoomStatementTotals, currency: string): Content {
    return {
      stack: [
        this.rule(2, 7),
        {
          text: 'TOTAL GENERAL',
          alignment: 'right',
          fontSize: 8,
          bold: true,
          color: PDF.colors.muted
        },
        {
          text: this.money(totals.total, currency),
          alignment: 'right',
          fontSize: 14,
          bold: true,
          color: PDF.colors.navy
        }
      ],
      unbreakable: true,
      margin: [0, 4, 0, 0]
    };
  }

  private tableHeader(text: string, alignment: 'left' | 'right' = 'left'): TableCell {
    return { text, alignment, bold: true, fontSize: 7.5, color: PDF.colors.navy, fillColor: PDF.colors.group };
  }

  private groupCell(text: string, alignment: 'left' | 'right' = 'left'): TableCell {
    return { text, alignment, bold: true, fontSize: 7.8, color: PDF.colors.navy, fillColor: PDF.colors.group };
  }

  private emptyCells(count: number): TableCell[] {
    return Array.from({ length: count }, () => ({ text: '' }));
  }

  private rule(top: number, bottom: number): Content {
    return {
      canvas: [{ type: 'line', x1: 0, y1: 0, x2: 555, y2: 0, lineWidth: 0.6, lineColor: PDF.colors.rule }],
      margin: [0, top, 0, bottom]
    };
  }

  private downloadBlob(blob: Blob, filename: string): void {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  }

  private filename(data: RoomStatementData): string {
    const room = (data.roomNumber || 'habitacion').replace(/[^a-zA-Z0-9_-]+/g, '-');
    const reservation = (data.reservationNumber || 'sin-reserva').replace(/[^a-zA-Z0-9_-]+/g, '-');
    return `Estado_Cuenta_${room}_${reservation}.pdf`;
  }

  private money(value: unknown, currency: string): string {
    const amount = Number(value);
    const formatted = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(Number.isFinite(amount) ? amount : 0);
    return `${formatted} ${currency}`.trim();
  }

  private quantity(value: number): string {
    return Number.isInteger(value)
      ? value.toFixed(0)
      : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  }

  private display(value: unknown): string {
    return String(value ?? '').trim() || '-';
  }

  private formatDateTime(value: Date): string {
    return formatPmsDateTimeDDMMYYYY(value);
  }
}
