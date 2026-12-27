import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, TemplateRef, ViewChild, inject } from '@angular/core';
import { FormControl, FormGroup, NonNullableFormBuilder } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { catchError, finalize } from 'rxjs/operators';
import { firstValueFrom, of } from 'rxjs';
import Swal from 'sweetalert2';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';

import { AuthService } from 'src/app/core/services/auth.service';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { CompraFacturaFilters, RecepcionFacturasService } from './recepcion-facturas.service';
import { CompraFactura } from './interfaces/CompraFactura.interface';
import { CompraFacturaResponse } from './interfaces/CompraFacturaResponse.interface';
import { ComprasServiciosService } from './nueva-compra-servicios/compras-servicios.service';
import { ComprasService } from './compras.service';
import { ProveedorService, ProveedorUI } from '../proveedores/proveedor.service';

interface RecepcionFacturasFiltroForm {
  fechaInicio: FormControl<string>;
  fechaFinal: FormControl<string>;
  proveedor: FormControl<string>;
  codProve: FormControl<string>;
  numeroFactura: FormControl<string>;
  tipoDocumento: FormControl<string>;
}

type TipoDocumento = 'COM' | 'SRV';

@Component({
  selector: 'app-recepcion-facturas',
  imports: [CommonModule, SharedModule, RouterModule],
  templateUrl: './recepcion-facturas.component.html',
  styleUrls: ['./recepcion-facturas.component.scss']
})
export class RecepcionFacturasComponent implements OnInit {
  @ViewChild('proveedorModal') private proveedorModal!: TemplateRef<unknown>;
  private static readonly FILTERS_STORAGE_KEY = 'recepcionFacturas.filtros.v1';
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly authService = inject(AuthService);
  private readonly facturasService = inject(RecepcionFacturasService);
  private readonly comprasServiciosService = inject(ComprasServiciosService);
  private readonly comprasService = inject(ComprasService);
  private readonly router = inject(Router);
  private readonly modalService = inject(NgbModal);
  private readonly proveedorService = inject(ProveedorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly initialDateRange = this.currentMonthRange();
  private proveedorModalRef?: NgbModalRef;

  readonly filtrosForm: FormGroup<RecepcionFacturasFiltroForm> = this.fb.group({
    fechaInicio: this.fb.control(this.initialDateRange.fechaInicio),
    fechaFinal: this.fb.control(this.initialDateRange.fechaFinal),
    proveedor: this.fb.control(''),
    codProve: this.fb.control(''),
    numeroFactura: this.fb.control(''),
    tipoDocumento: this.fb.control('')
  });

  readonly proveedorSearchForm = this.fb.group({
    codigo: this.fb.control(''),
    descripcion: this.fb.control('')
  });
  proveedores: ProveedorUI[] = [];
  proveedoresLoading = false;
  proveedorError = '';
  proveedorPage = 1;
  proveedorPageSize = 10;
  proveedorTotalPages = 1;
  proveedorTotalRegistros = 0;

  readonly tiposDocumento = [
    { value: '', label: 'Todos' },
    { value: 'COM', label: 'Compra Artículos' },
    { value: 'SRV', label: 'Compra Servicios' }
  ];

  facturas: CompraFactura[] = [];
  isLoading = false;
  isDeleting = false;
  errorMessage = '';

  pageNumber = 1;
  pageSize = 10;
  totalRecords = 0;
  totalPages = 1;
  pageStart = 0;
  pageEnd = 0;
  readonly pageSizeOptions = [10, 20, 50];

  ngOnInit(): void {
    this.restoreFilters();
    this.loadFacturas();
  }

  openProveedorModal(): void {
    this.proveedorSearchForm.reset({ codigo: '', descripcion: '' });
    this.proveedorPage = 1;
    this.proveedorModalRef = this.modalService.open(this.proveedorModal, { size: 'lg', centered: true, scrollable: true });
    this.buscarProveedores();
  }

  buscarProveedores(page = 1): void {
    this.proveedoresLoading = true;
    this.proveedorError = '';
    const search = this.proveedorSearchForm.getRawValue();
    this.proveedorService.getProveedores(page, this.proveedorPageSize,
      this.normalizeValue(search.codigo), this.normalizeValue(search.descripcion))
      .pipe(finalize(() => { this.proveedoresLoading = false; }), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.proveedores = response.data;
          this.proveedorPage = response.paginaActual;
          this.proveedorTotalPages = response.totalPages;
          this.proveedorTotalRegistros = response.totalRegistros;
        },
        error: () => {
          this.proveedores = [];
          this.proveedorError = 'No se pudieron cargar los proveedores.';
        }
      });
  }

  seleccionarProveedor(proveedor: ProveedorUI): void {
    this.filtrosForm.patchValue({ proveedor: proveedor.descripcion, codProve: proveedor.codigo });
    this.proveedorModalRef?.close();
    this.applyFilters();
  }

  limpiarProveedor(): void {
    this.filtrosForm.patchValue({ proveedor: '', codProve: '' });
    this.applyFilters();
  }

  applyFilters(): void {
    this.pageNumber = 1;
    this.loadFacturas();
  }

  resetFilters(): void {
    this.filtrosForm.reset({
      ...this.currentMonthRange(),
      proveedor: '',
      codProve: '',
      numeroFactura: '',
      tipoDocumento: ''
    });
    this.pageNumber = 1;
    this.loadFacturas();
  }

  onPageSizeChange(size: string): void {
    this.pageSize = Number(size) || this.pageSize;
    this.pageNumber = 1;
    this.loadFacturas();
  }

  goToPageRelative(delta: number): void {
    const nextPage = this.pageNumber + delta;
    if (nextPage < 1 || nextPage > this.totalPages) {
      return;
    }
    this.pageNumber = nextPage;
    this.loadFacturas();
  }

  nuevaCompra(tipo: TipoDocumento): void {
    if (tipo === 'COM') {
      this.router.navigate(['/compras/recepcion-facturas/nueva-compra-articulos']);
      return;
    }
    this.router.navigate(['/compras/recepcion-facturas/nueva-compra-servicios']);
  }

  importarXml(): void {
    this.router.navigate(['/compras/importacion-facturas']);
  }

  verDetalle(factura: CompraFactura): void {
    const tipDocu = this.normalizeTipo(factura.tipDocu);
    if (tipDocu === 'SRV') {
      this.router.navigate(['/compras/recepcion-facturas/detalle', tipDocu, factura.numDocu]);
      return;
    }
    if (tipDocu === 'COM') {
      this.router.navigate(['/compras/recepcion-facturas/detalle-articulo', tipDocu, factura.numDocu]);
      return;
    }

    Swal.fire({
      title: 'Detalle',
      text: `El detalle para el tipo ${tipDocu || 'N/D'} aún no está implementado.`,
      icon: 'info'
    });
  }

  editarFactura(factura: CompraFactura): void {
    const tipDocu = this.normalizeTipo(factura.tipDocu);
    if (tipDocu === 'SRV') {
      this.router.navigate(['/compras/recepcion-facturas/editar', tipDocu, factura.numDocu]);
      return;
    }
    if (tipDocu === 'COM') {
      this.router.navigate(['/compras/recepcion-facturas/editar-articulo', tipDocu, factura.numDocu]);
      return;
    }

    Swal.fire({
      title: 'Edición',
      text: `La edición para el tipo ${tipDocu || 'N/D'} aún no está implementada.`,
      icon: 'info'
    });
  }

  async eliminarFactura(factura: CompraFactura): Promise<void> {
    const result = await Swal.fire({
      title: 'Eliminar factura',
      text: `¿Está seguro de eliminar la factura ${factura.numDocu}?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Si, eliminar',
      cancelButtonText: 'Cancelar'
    });

    if (!result.isConfirmed) {
      return;
    }

    const tipDocu = this.normalizeTipo(factura.tipDocu);
    if (tipDocu !== 'SRV' && tipDocu !== 'COM') {
      await Swal.fire({
        title: 'Eliminar factura',
        text: `La eliminación para el tipo ${tipDocu || 'N/D'} aún no está implementada.`,
        icon: 'info'
      });
      return;
    }

    this.isDeleting = true;
    try {
      if (tipDocu === 'SRV') {
        await firstValueFrom(this.comprasServiciosService.eliminarCompraServicio(tipDocu, factura.numDocu, this.getOperador()));
      } else {
        await firstValueFrom(this.comprasService.eliminarCompraArticulo(tipDocu, factura.numDocu, this.getOperador()));
      }
      await Swal.fire({
        title: 'Eliminada',
        text: tipDocu === 'SRV' ? 'La compra de servicios fue eliminada correctamente.' : 'La compra de artículos fue eliminada correctamente.',
        icon: 'success'
      });
      this.loadFacturas();
    } catch (error) {
      this.handleError(
        tipDocu === 'SRV' ? 'No se pudo eliminar la compra de servicios.' : 'No se pudo eliminar la compra de artículos.',
        error
      );
    } finally {
      this.isDeleting = false;
    }
  }

  registrarPago(factura: CompraFactura): void {
    Swal.fire({
      title: 'Registrar pago',
      text: `Registrar pago para documento ${factura.numDocu}.`,
      icon: 'info'
    });
  }

  canEdit(factura: CompraFactura): boolean {
    return this.toNumber(factura.totalPagado) === 0;
  }

  canDelete(factura: CompraFactura): boolean {
    return this.normalizeEstado(factura.estado) === 'ABI';
  }

  canRegisterPayment(factura: CompraFactura): boolean {
    return this.normalizeEstado(factura.estado) === 'ABI';
  }

  getTipoLabel(factura: CompraFactura): string {
    const tipo = this.normalizeTipo(factura.tipDocu);
    if (tipo === 'COM') {
      return 'Compra Artículos';
    }
    if (tipo === 'SRV') {
      return 'Compra Servicios';
    }
    return tipo || 'Sin tipo';
  }

  getTipoBadgeClass(factura: CompraFactura): string {
    const tipo = this.normalizeTipo(factura.tipDocu);
    if (tipo === 'COM') {
      return 'badge-tipo badge-tipo-com';
    }
    if (tipo === 'SRV') {
      return 'badge-tipo badge-tipo-srv';
    }
    return 'badge-tipo badge-tipo-otro';
  }

  getEstadoLabel(factura: CompraFactura): string {
    const estado = this.normalizeEstado(factura.estado);
    switch (estado) {
      case 'ABI':
        return 'Abierta';
      case 'PAG':
        return 'Pagada';
      case 'ANU':
        return 'Anulada';
      default:
        return estado || 'Sin estado';
    }
  }

  getEstadoBadgeClass(factura: CompraFactura): string {
    const estado = this.normalizeEstado(factura.estado);
    switch (estado) {
      case 'ABI':
        return 'badge-estado badge-estado-abi';
      case 'PAG':
        return 'badge-estado badge-estado-pag';
      case 'ANU':
        return 'badge-estado badge-estado-anu';
      default:
        return 'badge-estado badge-estado-otro';
    }
  }

  get emptyMessage(): string {
    return this.isLoading ? 'Cargando facturas...' : 'No hay facturas para mostrar.';
  }

  private loadFacturas(): void {
    this.persistFilters();
    this.isLoading = true;
    this.errorMessage = '';

    const filters = this.buildFilters();

    this.facturasService
      .getFacturas(filters)
      .pipe(
        catchError((error) => {
          this.handleError('No se pudieron cargar las facturas.', error);
          const emptyResponse: CompraFacturaResponse = {
            data: [],
            pageNumber: filters.pageNumber,
            pageSize: filters.pageSize,
            totalRecords: 0
          };
          return of(emptyResponse);
        }),
        finalize(() => {
          this.isLoading = false;
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((response) => {
        this.facturas = response.data ?? [];
        this.pageNumber = response.pageNumber || filters.pageNumber;
        this.pageSize = response.pageSize || filters.pageSize;
        this.totalRecords = response.totalRecords ?? 0;
        this.totalPages = Math.max(1, Math.ceil(this.totalRecords / this.pageSize));
        this.updateRange();
      });
  }

  private buildFilters(): CompraFacturaFilters {
    const raw = this.filtrosForm.getRawValue();
    return {
      Modo: 1,
      fechaInicio: this.normalizeValue(raw.fechaInicio),
      fechaFinal: this.normalizeValue(raw.fechaFinal),
      codProve: this.normalizeValue(raw.codProve),
      numeroFactura: this.normalizeValue(raw.numeroFactura),
      tipoDocumento: this.normalizeValue(raw.tipoDocumento),
      pageNumber: this.pageNumber,
      pageSize: this.pageSize
    };
  }

  private persistFilters(): void {
    try {
      sessionStorage.setItem(this.filtersStorageKey(), JSON.stringify({
        ...this.filtrosForm.getRawValue(), pageNumber: this.pageNumber, pageSize: this.pageSize
      }));
    } catch { /* La búsqueda sigue funcionando si el navegador bloquea el almacenamiento. */ }
  }

  private restoreFilters(): void {
    try {
      const saved = sessionStorage.getItem(this.filtersStorageKey());
      if (!saved) return;
      const state = JSON.parse(saved) as Record<string, unknown>;
      const value = (key: string): string => typeof state[key] === 'string' ? state[key] as string : '';
      this.filtrosForm.patchValue({
        fechaInicio: value('fechaInicio'), fechaFinal: value('fechaFinal'),
        proveedor: value('proveedor'), codProve: value('codProve'),
        numeroFactura: value('numeroFactura'),
        tipoDocumento: value('tipoDocumento') === 'CMP' ? 'COM' : value('tipoDocumento')
      }, { emitEvent: false });
      if (this.pageSizeOptions.includes(Number(state['pageSize']))) this.pageSize = Number(state['pageSize']);
      const pageNumber = Number(state['pageNumber']);
      if (Number.isInteger(pageNumber) && pageNumber > 0) this.pageNumber = pageNumber;
    } catch { /* Se usan los filtros iniciales si el estado guardado no es válido. */ }
  }

  private updateRange(): void {
    if (this.totalRecords === 0) {
      this.pageStart = 0;
      this.pageEnd = 0;
      return;
    }
    this.pageStart = (this.pageNumber - 1) * this.pageSize + 1;
    this.pageEnd = Math.min(this.pageNumber * this.pageSize, this.totalRecords);
  }

  private normalizeValue(value?: string): string | undefined {
    if (!value) {
      return undefined;
    }
    const trimmed = value.trim();
    return trimmed ? trimmed : undefined;
  }

  private currentMonthRange(): { fechaInicio: string; fechaFinal: string } {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return { fechaInicio: `${year}-${month}-01`, fechaFinal: `${year}-${month}-${day}` };
  }

  private filtersStorageKey(): string {
    return `${RecepcionFacturasComponent.FILTERS_STORAGE_KEY}.${this.getOperador()}`;
  }

  private normalizeTipo(value?: string): string {
    return (value || '').trim().toUpperCase();
  }

  private normalizeEstado(value?: string): string {
    return (value || '').trim().toUpperCase();
  }

  private toNumber(value?: number | null): number {
    return Number.isFinite(value as number) ? Number(value) : 0;
  }

  private getOperador(): string {
    return this.authService.getCurrentUser()?.usuario ?? '';
  }

  private handleError(message: string, error: unknown): void {
    console.error(message, error);
    this.errorMessage = message;
    Swal.fire({
      title: 'Error',
      text: message,
      icon: 'error'
    });
  }
}
