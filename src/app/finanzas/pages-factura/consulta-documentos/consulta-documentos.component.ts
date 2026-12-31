import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormControl, FormGroup, NonNullableFormBuilder, Validators } from '@angular/forms';
import { BehaviorSubject, Subscription, from } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { concatMap, finalize, toArray } from 'rxjs/operators';

import { SharedModule } from 'src/app/theme/shared/shared.module';
import { AuthService } from 'src/app/core/services/auth.service';
import { PosDocumentPrintService } from 'src/app/core/printing/pos-document-print.service';
import { DocumentPrintService, InvoicePdfFormat } from 'src/app/core/printing/document-print.service';
import { PuntoVentaUI } from 'src/app/demo/administracion/usuarios/usuario.models';
import { UsuarioService } from 'src/app/demo/administracion/usuarios/usuario.service';
import { ConsultaDocumentosService } from '../../services/consulta-documentos.service';
import { DocumentoDetalleService } from '../../services/documento-detalle.service';
import { ConsultaDocumentosFiltros, ConsultaDocumentosResponse, Documento } from './consulta-documentos.interface';

interface EstadoNotaCredito {
  cargando: boolean;
  estadoElectronico: string | null;
  anulado: boolean;
  error: string;
}

type ConsultaDocumentosForm = {
  fechaDesde    : FormControl<string>;
  fechaHasta    : FormControl<string>;
  pntVenta      : FormControl<string>;
  busqueda      : FormControl<string>;
};

interface ConsultaDocumentosViewModel {
  documentos                    : Documento[];
  totalRegistros                : number;
  totalDocuVisible              : number;
  totalNetoVisible              : number;
  totalImpuestoVisible          : number;
  totalPropinaVisible           : number;
  monedaResumen                 : string;
  pageNumber                    : number;
  pageSize                      : number;
  totalPages                    : number;
  pageStart                     : number;
  pageEnd                       : number;
  loading                       : boolean;
  error                         : string | null;
  hasSearched                   : boolean;
}

const DEFAULT_PAGE_SIZE = 10;

@Component({
  selector: 'app-consulta-documentos',
  imports: [CommonModule, SharedModule, RouterModule],
  templateUrl: './consulta-documentos.component.html',
  styleUrls: ['./consulta-documentos.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ConsultaDocumentosComponent implements OnInit {
  private readonly fb                        = inject(NonNullableFormBuilder);
  private readonly route                     = inject(ActivatedRoute);
  private readonly router                    = inject(Router);
  private readonly consultaService           = inject(ConsultaDocumentosService);
  private readonly detalleService            = inject(DocumentoDetalleService);
  private readonly posPrintService           = inject(PosDocumentPrintService);
  private readonly documentPrintService      = inject(DocumentPrintService);
  private readonly destroyRef                = inject(DestroyRef);
  private readonly cdr                       = inject(ChangeDetectorRef);
  private readonly auth                      = inject(AuthService);
  private readonly usuarioService            = inject(UsuarioService);

  readonly pageSizeOptions                   =   [10, 20, 50, 100];
  readonly origenConsulta                    =  this.resolveOrigenConsulta();
  readonly nuevaFacturaRoute                 =   this.origenConsulta === 'Front Desk' ? '/front-desk/factura-directa' : '/finanzas/nueva-factura';
  private readonly defaultDateRange          = this.getDefaultDateRange();
  dateRangeError                             = '';
  puntosVenta                                 : PuntoVentaUI[] = [];
  puntosVentaLoading                         = false;
  puntosVentaError                           = '';
  exportingExcel                             = false;
  exportError                                = '';

  readonly filtrosForm: FormGroup<ConsultaDocumentosForm> = this.fb.group({
    fechaDesde: this.fb.control(this.defaultDateRange.fechaDesde, { validators: [Validators.required] }),
    fechaHasta: this.fb.control(this.defaultDateRange.fechaHasta, { validators: [Validators.required] }),
    pntVenta: this.fb.control(''),
    busqueda: this.fb.control('')
  });

  private readonly vmSubject = new BehaviorSubject<ConsultaDocumentosViewModel>({
    documentos                      : [],
    totalRegistros                  : 0,
    totalDocuVisible                : 0,
    totalNetoVisible                : 0,
    totalImpuestoVisible            : 0,
    totalPropinaVisible             : 0,
    monedaResumen                   : '',
    pageNumber                      : 1,
    pageSize                        : DEFAULT_PAGE_SIZE,
    totalPages                      : 1,
    pageStart                       : 0,
    pageEnd                         : 0,
    loading                         : false,
    error                           : null,
    hasSearched                     : false
  });

  readonly vm$ = this.vmSubject.asObservable();

  private filtrosBase!: Omit<ConsultaDocumentosFiltros, 'pageNumber' | 'pageSize'>;
  private activeRequest?: Subscription;
  private readonly printingPosDocs = new Set<string>();
  private readonly printingPdfDocs = new Set<string>();
  private readonly printingCostCenterPdfDocs = new Set<string>();
  private readonly estadosNotaCredito = new Map<string, EstadoNotaCredito>();
  private readonly estadosNotaCreditoRequests = new Map<string, Subscription>();

  ngOnInit(): void {
    this.cargarPuntosVenta();
    this.onBuscar();
  }

  onBuscar(): void {
    if (this.filtrosForm.invalid) {
      this.filtrosForm.markAllAsTouched();
      return;
    }

    const { fechaDesde, fechaHasta } = this.filtrosForm.getRawValue();
    if (fechaDesde > fechaHasta) {
      this.dateRangeError = 'La fecha desde no puede ser posterior a la fecha hasta.';
      this.cdr.markForCheck();
      return;
    }

    this.dateRangeError = '';
    this.exportError = '';

    this.updateFiltrosBase();
    const { pageSize } = this.vmSubject.getValue();
    this.cargarDocumentos(1, pageSize);
  }

  onLimpiar(): void {
    this.limpiarEstadosNotaCredito();
    const { fechaDesde, fechaHasta } = this.getDefaultDateRange();
    this.filtrosForm.reset({
      fechaDesde,
      fechaHasta,
      pntVenta: '',
      busqueda: ''
    });
    this.dateRangeError = '';
    this.exportError = '';
    this.activeRequest?.unsubscribe();
    this.vmSubject.next({
      documentos: [],
      totalRegistros: 0,
      totalDocuVisible: 0,
      totalNetoVisible: 0,
      totalImpuestoVisible: 0,
      totalPropinaVisible: 0,
      monedaResumen: '',
      pageNumber: 1,
      pageSize: DEFAULT_PAGE_SIZE,
      totalPages: 1,
      pageStart: 0,
      pageEnd: 0,
      loading: false,
      error: null,
      hasSearched: false
    });
  }

  changePage(delta: number): void {
    const { pageNumber, pageSize, totalPages, hasSearched } = this.vmSubject.getValue();
    if (!hasSearched) {
      return;
    }
    const next = Math.min(Math.max(pageNumber + delta, 1), totalPages);
    if (next === pageNumber) {
      return;
    }
    this.cargarDocumentos(next, pageSize);
  }

  onPageSizeChange(size: number | string): void {
    const pageSize = Number(size) || DEFAULT_PAGE_SIZE;
    const { hasSearched } = this.vmSubject.getValue();
    if (!hasSearched) {
      this.vmSubject.next({
        ...this.vmSubject.getValue(),
        pageSize
      });
      return;
    }
    this.cargarDocumentos(1, pageSize);
  }

  exportarExcel(vm: ConsultaDocumentosViewModel): void {
    if (this.exportingExcel || vm.loading || !vm.hasSearched || vm.totalRegistros < 1 || !this.filtrosBase) return;

    const pageSize = 100;
    const totalPages = Math.ceil(vm.totalRegistros / pageSize);
    const filters = { ...this.filtrosBase };
    this.exportingExcel = true;
    this.exportError = '';
    this.cdr.markForCheck();

    from(Array.from({ length: totalPages }, (_, index) => index + 1))
      .pipe(
        concatMap((pageNumber) => this.consultaService.buscarDocumentos({ ...filters, pageNumber, pageSize })),
        toArray(),
        concatMap((responses) => from(this.buildExcel(responses.flatMap((response) => response.documentos), filters))),
        finalize(() => {
          this.exportingExcel = false;
          this.cdr.markForCheck();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => undefined,
        error: (error: unknown) => {
          this.exportError = `No se pudo completar la exportación. ${this.getErrorMessage(error)}`;
          this.cdr.markForCheck();
        }
      });
  }

  verDocumento(documento: Documento): void {
    const serie = documento.PPV00_Serie || '000';
    const operador = this.auth.getCurrentUser()?.usuario?.trim() || documento.operador?.trim() || '';
    const baseRoute = this.getContextRoute('documento');
    this.router.navigate([baseRoute, documento.tipoDocu, serie, documento.numDocu], {
      queryParams: { operador }
    });
  }

  crearNotaCredito(documento: Documento): void {
    if (!this.canCrearNotaCredito(documento)) {
      return;
    }
    const serie = documento.PPV00_Serie || '000';
    this.router.navigate([this.getNuevaNotaCreditoRoute()], {
      queryParams: {
        tipoDocu: documento.tipoDocu,
        serie,
        numero: documento.numDocu,
        origen: 'consulta-documentos'
      }
    });
  }

  onAccionesOpenChange(open: boolean, documento: Documento): void {
    if (!open || this.isDocumentoAnulado(this.normalizarEstado(documento.estDocu))) return;
    const key = this.getNotaCreditoKey(documento);
    const current = this.estadosNotaCredito.get(key);
    if (current && !current.error) return;

    const tipo = documento.tipoDocu?.trim() || '';
    const serie = documento.PPV00_Serie?.trim() || '000';
    const numero = documento.numDocu?.trim() || '';
    if (!tipo || !numero) {
      this.estadosNotaCredito.set(key, { cargando: false, estadoElectronico: null, anulado: false, error: 'El documento no tiene una referencia válida para consultar su estado electrónico.' });
      this.cdr.markForCheck();
      return;
    }

    this.estadosNotaCredito.set(key, { cargando: true, estadoElectronico: null, anulado: false, error: '' });
    const operador = this.auth.getCurrentUser()?.usuario?.trim() || documento.operador?.trim() || '';
    const request = this.detalleService.getDetalle(tipo, serie, numero, operador)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const header = response?.encabezado;
          this.estadosNotaCredito.set(key, header
            ? { cargando: false, estadoElectronico: this.normalizarEstado(header.ppV15_Estado_Comprobante), anulado: this.isDocumentoAnulado(this.normalizarEstado(header.ppV00_EstDocu)), error: '' }
            : { cargando: false, estadoElectronico: null, anulado: false, error: 'El detalle no devolvió el estado electrónico del documento.' });
          this.estadosNotaCreditoRequests.delete(key);
          this.cdr.markForCheck();
        },
        error: () => {
          this.estadosNotaCredito.set(key, { cargando: false, estadoElectronico: null, anulado: false, error: 'No se pudo consultar el estado electrónico. Cierre y vuelva a abrir el menú para reintentar.' });
          this.estadosNotaCreditoRequests.delete(key);
          this.cdr.markForCheck();
        }
      });
    if (!request.closed) this.estadosNotaCreditoRequests.set(key, request);
  }

  canCrearNotaCredito(documento: Documento): boolean {
    if (this.isDocumentoAnulado(this.normalizarEstado(documento.estDocu))) return false;
    const estado = this.estadosNotaCredito.get(this.getNotaCreditoKey(documento));
    return !!estado && !estado.cargando && !estado.anulado && estado.estadoElectronico === 'ACEPTADO';
  }

  isVerificandoNotaCredito(documento: Documento): boolean {
    return this.estadosNotaCredito.get(this.getNotaCreditoKey(documento))?.cargando === true;
  }

  getNotaCreditoDisabledReason(documento: Documento): string {
    if (this.isDocumentoAnulado(this.normalizarEstado(documento.estDocu))) {
      return 'No se puede aplicar nota de crédito a un documento anulado.';
    }
    const estado = this.estadosNotaCredito.get(this.getNotaCreditoKey(documento));
    if (!estado || estado.cargando) return 'Verificando el estado electrónico del documento.';
    if (estado.error) return estado.error;
    if (estado.anulado) return 'No se puede aplicar nota de crédito a un documento anulado.';
    if (estado.estadoElectronico === 'RECHAZADO') {
      return 'No se puede aplicar nota de crédito a un documento rechazado.';
    }
    if (estado.estadoElectronico !== 'ACEPTADO') {
      return 'La nota de crédito solo aplica para documentos aceptados.';
    }
    return 'Aplicar nota de crédito';
  }

  private isDocumentoAnulado(estadoDocumento: string): boolean {
    return estadoDocumento === 'A' || estadoDocumento.includes('ANU') || estadoDocumento.includes('CANCEL');
  }

  private normalizarEstado(value: string | null | undefined): string {
    return (value || '').toString().trim().toUpperCase();
  }

  private getNotaCreditoKey(documento: Documento): string {
    return `${documento.tipoDocu?.trim() || ''}|${documento.PPV00_Serie?.trim() || '000'}|${documento.numDocu?.trim() || ''}`;
  }

  private limpiarEstadosNotaCredito(): void {
    for (const request of this.estadosNotaCreditoRequests.values()) request.unsubscribe();
    this.estadosNotaCreditoRequests.clear();
    this.estadosNotaCredito.clear();
  }

  async imprimirDocumentoPos(documento: Documento): Promise<void> {
    const key = this.getDocumentoKey(documento);
    if (this.isPrinting(documento)) return;

    const reference = {
      tipoDocu: (documento.tipoDocu || '').trim(),
      serieDocu: (documento.PPV00_Serie || '000').trim() || '000',
      numDocu: (documento.numDocu || '').trim()
    };

    if (!reference.tipoDocu || !reference.numDocu) {
      window.alert('El documento no contiene una referencia válida para imprimir en POS.');
      return;
    }

    this.printingPosDocs.add(key);
    this.cdr.markForCheck();

    try {
      if (this.origenConsulta === 'Restaurante') {
        await this.posPrintService.printRestaurantByReference(reference, 'TIQUETE');
      } else {
        const operador = this.auth.getCurrentUser()?.usuario?.trim() || documento.operador?.trim() || '';
        await this.posPrintService.printByReference(reference, operador, 'TIQUETE');
      }
    } catch (error: unknown) {
      window.alert(this.getErrorMessage(error));
    } finally {
      this.printingPosDocs.delete(key);
      this.cdr.markForCheck();
    }
  }

  imprimirDocumentoPdf(documento: Documento): void {
    this.imprimirFacturaPdf(documento, 'traditional');
  }

  imprimirDocumentoPdfCentroCosto(documento: Documento): void {
    this.imprimirFacturaPdf(documento, 'cost-center');
  }

  private imprimirFacturaPdf(documento: Documento, format: InvoicePdfFormat): void {
    const tipo = documento.tipoDocu;
    const serie = documento.PPV00_Serie || '000';
    const numero = documento.numDocu || '';
    const key = this.getDocumentoKey(documento);
    const pendingDocs = format === 'traditional' ? this.printingPdfDocs : this.printingCostCenterPdfDocs;
    if (this.isPrintingPos(documento) || pendingDocs.has(key)) return;

    if (!numero) {
      window.alert('No se encontró el número del documento para imprimir.');
      return;
    }

    pendingDocs.add(key);
    this.cdr.markForCheck();

    this.documentPrintService
      .getInvoicePdf({ tipoDocu: tipo, serieDocu: serie, numDocu: numero }, format)
      .pipe(
        finalize(() => {
          pendingDocs.delete(key);
          this.cdr.markForCheck();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (blob) => {
          const suffix = format === 'cost-center' ? 'CCosto_' : '';
          this.documentPrintService.openPdf(blob, `Factura_${suffix}${tipo}_${numero}.pdf`);
        },
        error: (error: unknown) => {
          if (!(error instanceof HttpErrorResponse)) window.alert(this.getErrorMessage(error));
        }
      });
  }

  isPrintingPos(documento: Documento): boolean {
    return this.printingPosDocs.has(this.getDocumentoKey(documento));
  }

  isPrintingPdf(documento: Documento): boolean {
    return this.printingPdfDocs.has(this.getDocumentoKey(documento));
  }

  isPrintingCostCenterPdf(documento: Documento): boolean {
    return this.printingCostCenterPdfDocs.has(this.getDocumentoKey(documento));
  }

  isPrinting(documento: Documento): boolean {
    return this.isPrintingPos(documento) || this.isPrintingPdf(documento) || this.isPrintingCostCenterPdf(documento);
  }

  trackByDocumento(index: number, documento: Documento): string {
    return `${documento.tipoDocu}-${documento.numDocu}-${index}`;
  }

  estadoDocumentoClass(estado: string): string {
    const normalized = estado?.toUpperCase().trim();
    if (normalized === 'C') return 'estado-docu estado-docu--c';
    if (normalized === 'A') return 'estado-docu estado-docu--a';
    if (normalized === 'P') return 'estado-docu estado-docu--p';
    return 'estado-docu';
  }

  notaCreditoEstado(nc: string | null | undefined): string {
    const value = String(nc ?? '').trim();
    const normalized = value.toUpperCase();
    if (!value) return 'Sin dato';
    if (['S', 'SI', 'SÍ', '1', 'TRUE'].includes(normalized)) return 'Sí';
    if (['N', 'NO', '0', 'FALSE'].includes(normalized)) return 'No';
    return value;
  }

  estadoElectronicoClass(estado: string): string {
    const normalized = estado?.toUpperCase().trim();
    if (normalized === 'ACEPTADO') return 'estado-elec estado-elec--aceptado';
    if (normalized === 'RECHAZADO') return 'estado-elec estado-elec--rechazado';
    if (normalized === 'PENDIENTE') return 'estado-elec estado-elec--pendiente';
    return 'estado-elec';
  }

  private async buildExcel(
    documentos: Documento[],
    filtros: Omit<ConsultaDocumentosFiltros, 'pageNumber' | 'pageSize'>
  ): Promise<void> {
    const XLSX = await import('xlsx-js-style');
    const headers = [
      'Tipo', 'Número documento', 'Consecutivo', 'Fecha', 'Cliente', 'Identificación', 'Punto de venta',
      'Reserva', 'Habitación', 'Forma de pago', 'Neto', 'Impuesto', 'Propina', 'Total', 'Moneda',
      'Estado', 'Nota crédito', 'Operador'
    ];
    const detailRows = documentos.map((documento) => [
      documento.tipoDocu ?? '',
      documento.numDocu ?? '',
      documento.numeroConsecutivo ?? '',
      this.formatDateForExcel(documento.fechaDocu),
      documento.nomCliente ?? '',
      documento.rucCliente || documento.codCliente || '',
      documento.pntVenta ?? '',
      documento.codReserva ?? '',
      documento.habitacion ?? '',
      documento.frmPago ?? '',
      Number(documento.neto ?? 0),
      Number(documento.impuesto ?? 0),
      Number(documento.propinas ?? 0),
      Number(documento.totalDocu ?? 0),
      documento.moneda ?? '',
      documento.estDocu ?? '',
      this.notaCreditoEstado(documento.nc),
      documento.operador ?? ''
    ]);
    const totals = documentos.reduce((result, documento) => ({
      neto: result.neto + (Number(documento.neto) || 0),
      impuesto: result.impuesto + (Number(documento.impuesto) || 0),
      propinas: result.propinas + (Number(documento.propinas) || 0),
      total: result.total + (Number(documento.totalDocu) || 0)
    }), { neto: 0, impuesto: 0, propinas: 0, total: 0 });
    const totalRow = [
      'TOTAL GENERAL', `${documentos.length} documentos`, '', '', '', '', '', '', '', '',
      totals.neto, totals.impuesto, totals.propinas, totals.total, '', '', '', ''
    ];
    const worksheet = XLSX.utils.aoa_to_sheet([
      ['Consulta de documentos'],
      [`Período: ${filtros.fechaDocu} al ${filtros.fechaPago}`],
      [`Punto de venta: ${filtros.pntVenta || 'Todos'}`],
      [`Búsqueda: ${filtros.nomClie || 'Todos los clientes'}`],
      [],
      headers,
      ...detailRows,
      totalRow
    ]);

    const lastColumn = headers.length - 1;
    const headerRow = 5;
    const firstDetailRow = headerRow + 1;
    const lastDetailRow = firstDetailRow + detailRows.length - 1;
    const totalRowIndex = firstDetailRow + detailRows.length;
    worksheet['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: lastColumn } }];
    worksheet['!autofilter'] = {
      ref: XLSX.utils.encode_range({ s: { r: headerRow, c: 0 }, e: { r: lastDetailRow, c: lastColumn } })
    };
    worksheet['!cols'] = [
      { wch: 13 }, { wch: 18 }, { wch: 24 }, { wch: 13 }, { wch: 34 }, { wch: 20 }, { wch: 16 },
      { wch: 18 }, { wch: 13 }, { wch: 20 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 17 },
      { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 20 }
    ];

    const titleCell = worksheet['A1'];
    if (titleCell) titleCell.s = { font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 16 }, fill: { fgColor: { rgb: '173B61' } }, alignment: { vertical: 'center' } };
    worksheet['!rows'] = [{ hpt: 28 }, { hpt: 20 }, { hpt: 20 }, { hpt: 20 }, { hpt: 8 }];
    for (let columnIndex = 0; columnIndex <= lastColumn; columnIndex += 1) {
      const cell = worksheet[XLSX.utils.encode_cell({ r: headerRow, c: columnIndex })];
      if (cell) cell.s = { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '27577F' } }, alignment: { horizontal: columnIndex >= 10 && columnIndex <= 13 ? 'right' : 'left', vertical: 'center', wrapText: true } };
      const totalCell = worksheet[XLSX.utils.encode_cell({ r: totalRowIndex, c: columnIndex })];
      if (totalCell) totalCell.s = { font: { bold: true, color: { rgb: '173B61' } }, fill: { fgColor: { rgb: 'E7F0F8' } } };
    }
    for (let rowIndex = firstDetailRow; rowIndex <= totalRowIndex; rowIndex += 1) {
      for (let columnIndex = 10; columnIndex <= 13; columnIndex += 1) {
        const cell = worksheet[XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex })];
        if (cell?.t === 'n') cell.z = '#,##0.00';
      }
    }

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Documentos');
    const filename = `consulta-documentos-${this.toFilenameDate(filtros.fechaDocu)}-${this.toFilenameDate(filtros.fechaPago)}.xlsx`;
    XLSX.writeFile(workbook, filename, { compression: true });
  }

  private formatDateForExcel(value: string): string {
    const text = String(value ?? '').trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
    if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
    const local = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(text);
    return local ? `${local[1]}/${local[2]}/${local[3]}` : text;
  }

  private toFilenameDate(value: string): string {
    return value.replace(/[^\d-]/g, '-');
  }

  private cargarDocumentos(pageNumber: number, pageSize: number): void {
    this.limpiarEstadosNotaCredito();
    const filtros = this.buildFiltros(pageNumber, pageSize);
    this.activeRequest?.unsubscribe();
    this.updateVmLoading(pageNumber, pageSize);

    this.activeRequest = this.consultaService
      .buscarDocumentos(filtros)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => this.updateVmSuccess(response, pageNumber, pageSize),
        error: (error: unknown) => this.updateVmError(error, pageNumber, pageSize)
      });
  }

  private updateFiltrosBase(): void {
    const value = this.filtrosForm.getRawValue();
    this.filtrosBase = {
      proceso: 90,
      fechaDocu: this.formatDateToApi(this.normalize(value.fechaDesde)) || '',
      fechaPago: this.formatDateToApi(this.normalize(value.fechaHasta)) || '',
      operador: this.auth.getCurrentUser()?.usuario?.trim() || 'charly',
      pntVenta: this.normalize(value.pntVenta) || '',
      nomClie: this.normalize(value.busqueda) || ''
    };
  }

  private cargarPuntosVenta(): void {
    this.puntosVentaLoading = true;
    this.puntosVentaError = '';
    this.usuarioService
      .getPuntosVenta()
      .pipe(
        finalize(() => {
          this.puntosVentaLoading = false;
          this.cdr.markForCheck();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          this.puntosVenta = (response ?? [])
            .filter((item) => item.codigo)
            .sort((a, b) => a.orden - b.orden || a.descripcion.localeCompare(b.descripcion));
        },
        error: () => {
          this.puntosVenta = [];
          this.puntosVentaError = 'No se pudo cargar el catálogo de puntos de venta.';
        }
      });
  }

  private buildFiltros(pageNumber: number, pageSize: number): ConsultaDocumentosFiltros {
    return {
      ...this.filtrosBase,
      pageNumber,
      pageSize
    };
  }

  private updateVmLoading(pageNumber: number, pageSize: number): void {
    const prev = this.vmSubject.getValue();
    this.vmSubject.next({
      ...prev,
      loading: true,
      error: null,
      pageNumber,
      pageSize,
      hasSearched: true
    });
  }

  private updateVmSuccess(response: ConsultaDocumentosResponse, pageNumber: number, pageSize: number): void {
    const totalRegistros = response.paginacion.totalRegistros;
    const documentos = response.documentos;
    const totalDocuVisible = this.sumDocumentos(documentos, (documento) => documento.totalDocu);
    const totalNetoVisible = this.sumDocumentos(documentos, (documento) => documento.neto);
    const totalImpuestoVisible = this.sumDocumentos(documentos, (documento) => documento.impuesto);
    const totalPropinaVisible = this.sumDocumentos(documentos, (documento) => documento.propinas);
    const monedaResumen = this.resolveMonedaResumen(documentos);
    const resolvedPage = response.paginacion.paginaActual || pageNumber;
    const resolvedPageSize = response.paginacion.tamanoPagina || pageSize;
    const totalPages = Math.max(1, response.paginacion.totalPaginas || 1);
    const pageStart = totalRegistros === 0 ? 0 : (resolvedPage - 1) * resolvedPageSize + 1;
    const pageEnd = totalRegistros === 0 ? 0 : Math.min(pageStart + pageSize - 1, totalRegistros);

    this.vmSubject.next({
      documentos,
      totalRegistros,
      totalDocuVisible,
      totalNetoVisible,
      totalImpuestoVisible,
      totalPropinaVisible,
      monedaResumen,
      pageNumber: resolvedPage,
      pageSize: resolvedPageSize,
      totalPages,
      pageStart,
      pageEnd,
      loading: false,
      error: null,
      hasSearched: true
    });
  }

  private updateVmError(error: unknown, pageNumber: number, pageSize: number): void {
    const totalPages = 1;
    this.vmSubject.next({
      documentos: [],
      totalRegistros: 0,
      totalDocuVisible: 0,
      totalNetoVisible: 0,
      totalImpuestoVisible: 0,
      totalPropinaVisible: 0,
      monedaResumen: '',
      pageNumber,
      pageSize,
      totalPages,
      pageStart: 0,
      pageEnd: 0,
      loading: false,
      error: this.getErrorMessage(error),
      hasSearched: true
    });
  }

  private normalize(value: string): string | undefined {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  private sumDocumentos(documentos: Documento[], accessor: (documento: Documento) => number): number {
    return documentos.reduce((sum, documento) => sum + (Number(accessor(documento)) || 0), 0);
  }

  private resolveMonedaResumen(documentos: Documento[]): string {
    const monedas = [...new Set(documentos.map((documento) => (documento.moneda ?? '').toString().trim()).filter(Boolean))];
    if (monedas.length === 0) return '';
    return monedas.length === 1 ? monedas[0] : 'Mixta';
  }

  private formatDateToApi(value?: string): string | undefined {
    if (!value) {
      return undefined;
    }
    if (value.includes('/')) {
      return value;
    }
    const parts = value.split('-');
    if (parts.length !== 3) {
      return value;
    }
    const [year, month, day] = parts;
    if (!year || !month || !day) {
      return value;
    }
    return `${day}/${month}/${year}`;
  }

  private getDefaultDateRange(): { fechaDesde: string; fechaHasta: string } {
    const today = new Date();
    const currentDate = this.formatDateToInput(today);
    return {
      fechaDesde: currentDate,
      fechaHasta: currentDate
    };
  }

  private formatDateToInput(date: Date): string {
    const year = date.getFullYear();
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message;
    }
    if (typeof error === 'string') {
      return error;
    }
    return 'Ocurrió un error inesperado al consultar documentos';
  }

  private getDocumentoKey(documento: Documento): string {
    return `${documento.tipoDocu}-${documento.numDocu}`;
  }

  private resolveOrigenConsulta(): string {
    const origen = (this.route.snapshot.data['origenConsulta'] || '').toString().trim().toLowerCase();
    if (origen === 'restaurante') {
      return 'Restaurante';
    }
    if (origen === 'front-desk') {
      return 'Front Desk';
    }
    return 'Facturación';
  }

  private getContextRoute(path: string): string {
    if (this.origenConsulta === 'Restaurante') {
      return `/restaurante/${path}`;
    }
    if (this.origenConsulta === 'Front Desk') {
      return `/front-desk/${path}`;
    }
    return `/finanzas/${path}`;
  }

  private getNuevaNotaCreditoRoute(): string {
    return this.origenConsulta === 'Front Desk' ? '/front-desk/notas-credito/nueva' : '/finanzas/notas-credito/nueva';
  }

}
