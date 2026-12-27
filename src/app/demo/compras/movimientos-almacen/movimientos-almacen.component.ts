import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, NonNullableFormBuilder, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterModule } from '@angular/router';
import { Router } from '@angular/router';
import { Subject, catchError, finalize, of, switchMap } from 'rxjs';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { normalizePmsDateDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { AlmacenService } from '../almacen/almacen.service';
import { Almacen } from '../almacen/interfaces/Almacen.interface';
import { PmsDateInputComponent } from 'src/app/theme/shared/components/pms-date-input/pms-date-input.component';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { MovimientoAlmacen, MovimientoAlmacenFiltro, TIPOS_DOCUMENTO_MOVIMIENTO } from './movimientos-almacen.model';
import { MovimientosAlmacenService } from './movimientos-almacen.service';
import { MovimientoAlmacenPdfService } from './movimiento-almacen-pdf.service';
import Swal from 'sweetalert2';

type SortKey = 'numeroDocumento' | 'fecha' | 'tipoDocumento' | 'documentoGuia' | 'descripcion' | 'personaRecibe' | 'total' | 'numeroAsiento' | 'operador';
type FormShape = { [K in keyof Required<MovimientoAlmacenFiltro>]: FormControl<string> };

@Component({
  selector: 'app-movimientos-almacen',
  imports: [CommonModule, RouterModule, SharedModule, PmsDateInputComponent],
  templateUrl: './movimientos-almacen.component.html',
  styleUrl: './movimientos-almacen.component.scss'
})
export class MovimientosAlmacenComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly dateService = inject(OperationalDateService);
  private readonly almacenService = inject(AlmacenService);
  private readonly service = inject(MovimientosAlmacenService);
  private readonly pdf = inject(MovimientoAlmacenPdfService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly consultas = new Subject<MovimientoAlmacenFiltro>();

  readonly filtros: FormGroup<FormShape> = this.fb.group({
    fechaInicio: this.fb.control('', Validators.required),
    fechaFin: this.fb.control('', Validators.required),
    tipoDocumento: this.fb.control(''),
    numeroDocumento: this.fb.control(''),
    almacenOrigen: this.fb.control(''),
    almacenDestino: this.fb.control('')
  });
  readonly pageSizes = [10, 20, 50];
  readonly tiposDocumento = TIPOS_DOCUMENTO_MOVIMIENTO;
  get tipoDocumentoFiltroHistorico(): string {
    const codigo = this.filtros.controls.tipoDocumento.value;
    return codigo && !this.tiposDocumento.some((item) => item.codigo === codigo) ? codigo : '';
  }
  almacenes: Almacen[] = [];
  movimientos: MovimientoAlmacen[] = [];
  visibles: MovimientoAlmacen[] = [];
  totalConsulta = 0;
  totalPagina = 0;
  cargandoFecha = true;
  consultando = false;
  anulandoId: string | null = null;
  imprimiendoId: string | null = null;
  consultado = false;
  error = '';
  page = 1;
  pageSize = 10;
  sortKey: SortKey = 'fecha';
  sortDirection: 1 | -1 = -1;
  fechaOperativa = '';

  get totalPages(): number { return Math.max(1, Math.ceil(this.movimientos.length / this.pageSize)); }
  get start(): number { return this.movimientos.length ? (this.page - 1) * this.pageSize + 1 : 0; }
  get end(): number { return Math.min(this.page * this.pageSize, this.movimientos.length); }

  ngOnInit(): void {
    this.consultas.pipe(
      switchMap((filtro) => {
        this.consultando = true;
        this.consultado = true;
        this.error = '';
        return this.service.consultar(filtro).pipe(
          catchError((error: unknown) => {
            this.error = error instanceof Error ? error.message : 'No fue posible consultar los movimientos de almacén.';
            this.toast.error(this.error);
            return of([] as MovimientoAlmacen[]);
          }),
          finalize(() => { this.consultando = false; })
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((movimientos) => {
      this.movimientos = movimientos;
      this.totalConsulta = this.sumarImportes(movimientos);
      this.page = 1;
      this.updateVisible();
    });

    this.almacenService.getAlmacenes().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { this.almacenes = items; },
      error: () => this.toast.warning('No se pudo cargar el catálogo de almacenes.')
    });
    this.dateService.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (date) => {
        const normalized = normalizePmsDateDDMMYYYY(date);
        if (!normalized) { this.failDate(); return; }
        this.fechaOperativa = normalized;
        if (this.service.filtrosGuardados) {
          const saved = this.service.filtrosGuardados;
          this.filtros.reset({ fechaInicio: normalizePmsDateDDMMYYYY(saved.fechaInicio), fechaFin: normalizePmsDateDDMMYYYY(saved.fechaFin), tipoDocumento: saved.tipoDocumento ?? '', numeroDocumento: saved.numeroDocumento ?? '', almacenOrigen: saved.almacenOrigen ?? '', almacenDestino: saved.almacenDestino ?? '' });
        } else this.resetDates();
        this.cargandoFecha = false;
        this.consultar();
      },
      error: () => this.failDate()
    });
  }

  consultar(): void {
    const raw = this.filtros.getRawValue();
    const fechaInicio = toPmsDateInputValue(raw.fechaInicio);
    const fechaFin = toPmsDateInputValue(raw.fechaFin);
    if (this.filtros.invalid || !fechaInicio || !fechaFin || fechaInicio > fechaFin) {
      this.error = 'Seleccione un rango de fechas válido.';
      return;
    }
    const filtro: MovimientoAlmacenFiltro = {
      fechaInicio, fechaFin,
      tipoDocumento: raw.tipoDocumento,
      numeroDocumento: raw.numeroDocumento,
      almacenOrigen: raw.almacenOrigen,
      almacenDestino: raw.almacenDestino
    };
    this.service.filtrosGuardados = filtro;
    this.service.refrescarAlVolver = false;
    this.consultas.next(filtro);
  }

  limpiar(): void {
    this.resetDates();
    this.consultar();
  }

  sort(key: SortKey): void {
    if (this.sortKey === key) this.sortDirection = this.sortDirection === 1 ? -1 : 1;
    else { this.sortKey = key; this.sortDirection = 1; }
    this.page = 1;
    this.updateVisible();
  }

  changePage(delta: number): void {
    this.page = Math.min(this.totalPages, Math.max(1, this.page + delta));
    this.updateVisible();
  }

  changePageSize(value: string): void {
    this.pageSize = Number(value) || 10;
    this.page = 1;
    this.updateVisible();
  }

  openNew(): void {
    this.router.navigate(['/compras/movimientos-almacen/nuevo']);
  }

  open(item: MovimientoAlmacen, modo: 'ver' | 'editar'): void {
    this.router.navigate(['/compras/movimientos-almacen', item.tipoDocumento, item.numeroDocumento, modo]);
  }

  async imprimir(item: MovimientoAlmacen): Promise<void> {
    if (this.imprimiendoId) return;
    this.imprimiendoId = `${item.tipoDocumento}/${item.numeroDocumento}`;
    try {
      await this.pdf.open(item.tipoDocumento, item.numeroDocumento);
    } catch (error) {
      this.toast.error(error instanceof Error ? error.message : 'No se pudo generar la hoja del movimiento.');
    } finally {
      this.imprimiendoId = null;
    }
  }

  async anular(item: MovimientoAlmacen): Promise<void> {
    if (this.anulandoId) return;
    const id = `${item.tipoDocumento}/${item.numeroDocumento}`;
    const confirmation = await Swal.fire({
      title: '¿Está seguro de anular este movimiento?',
      text: `El movimiento ${item.tipoDocumento} ${item.numeroDocumento}, sus productos y su asiento contable se eliminarán definitivamente.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, anular',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      focusCancel: true
    });
    if (!confirmation.isConfirmed || this.anulandoId) return;

    this.anulandoId = id;
    this.service.anular(item.tipoDocumento, item.numeroDocumento).pipe(
      finalize(() => { this.anulandoId = null; }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (response) => {
        this.toast.success(response.mensaje || 'Movimiento anulado correctamente.');
        this.consultar();
      },
      error: (error: unknown) => {
        const mensaje = error instanceof HttpErrorResponse
          ? error.error?.mensaje || 'No se pudo anular el movimiento.'
          : error instanceof Error ? error.message : 'No se pudo anular el movimiento.';
        this.toast.error(mensaje);
      }
    });
  }

  private resetDates(): void {
    const fechaFin = this.fechaOperativa;
    const fechaInicio = fechaFin ? `01/${fechaFin.slice(3)}` : '';
    this.filtros.reset({ fechaInicio, fechaFin, tipoDocumento: '', numeroDocumento: '', almacenOrigen: '', almacenDestino: '' });
  }

  private failDate(): void {
    this.cargandoFecha = false;
    this.error = 'No fue posible obtener la fecha operativa para iniciar la consulta.';
    this.toast.error(this.error);
  }

  private updateVisible(): void {
    const key = this.sortKey;
    const sorted = [...this.movimientos].sort((a, b) => {
      const left = a[key];
      const right = b[key];
      if (left == null) return right == null ? 0 : 1;
      if (right == null) return -1;
      if (typeof left === 'number' && typeof right === 'number') return (left - right) * this.sortDirection;
      return String(left).localeCompare(String(right), 'es', { numeric: true }) * this.sortDirection;
    });
    this.visibles = sorted.slice((this.page - 1) * this.pageSize, this.page * this.pageSize);
    this.totalPagina = this.sumarImportes(this.visibles);
  }

  private sumarImportes(items: MovimientoAlmacen[]): number {
    return items.reduce((total, item) => total + (item.total != null && Number.isFinite(item.total) ? item.total : 0), 0);
  }
}
