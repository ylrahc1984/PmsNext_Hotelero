import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { normalizePmsDateDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { AlmacenService } from '../../../almacen/almacen.service';
import { Almacen } from '../../../almacen/interfaces/Almacen.interface';
import { InventarioFisicoAdministracion, InventarioFisicoFiltro } from '../../models/inventario-fisico.models';
import { InventarioFisicoService } from '../../services/inventario-fisico.service';

type SortKey = 'numInventario' | 'codAlmacen' | 'fechaInventario' | 'totalProductos' | 'porcentajeAvance' | 'estadoOperativo' | 'operador';
type Action = { label: string; icon: string; key?: 'conteo' | 'conciliacion' | 'historico' };

@Component({
  selector: 'app-inventario-fisico-administracion',
  imports: [CommonModule, FormsModule, NgbDropdownModule],
  templateUrl: './inventario-fisico-administracion.component.html',
  styleUrl: './inventario-fisico-administracion.component.scss'
})
export class InventarioFisicoAdministracionComponent implements OnInit {
  private readonly service = inject(InventarioFisicoService);
  private readonly almacenService = inject(AlmacenService);
  private readonly dateService = inject(OperationalDateService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  private initialDates = { fechaInicio: '', fechaFin: '' };

  filtros: InventarioFisicoFiltro = { fechaInicio: '', fechaFin: '', codAlmacen: '', estado: '', busqueda: '' };
  filtrosAplicados: InventarioFisicoFiltro | null = null;
  almacenes: Almacen[] = [];
  registros: InventarioFisicoAdministracion[] = [];
  cargandoFecha = true;
  consultando = false;
  consultado = false;
  error = '';
  catalogWarning = '';
  page = 1;
  pageSize = 10;
  readonly pageSizes = [10, 20, 50];
  sortKey: SortKey = 'fechaInventario';
  sortDirection: 1 | -1 = -1;

  ngOnInit(): void {
    this.almacenService.getAlmacenes().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { this.almacenes = items.filter((item) => !!item.CAC05_CodAlmacen?.trim()); },
      error: () => { this.catalogWarning = 'No se pudo cargar el catálogo de almacenes. Puede consultar todos los almacenes.'; }
    });
    this.dateService.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        const date = normalizePmsDateDDMMYYYY(value);
        if (!date) { this.failDate(); return; }
        const iso = toPmsDateInputValue(date);
        this.initialDates = { fechaInicio: `${iso.slice(0, 7)}-01`, fechaFin: iso };
        this.filtros = { ...this.filtros, ...this.initialDates };
        const createdNumber = this.route.snapshot.queryParamMap.get('numInventario')?.trim();
        const createdDate = this.route.snapshot.queryParamMap.get('fechaInventario') || '';
        if (createdNumber && createdNumber.length <= 10) {
          this.filtros.busqueda = createdNumber;
          if (toPmsDateInputValue(createdDate) === createdDate) {
            this.filtros.fechaInicio = `${createdDate.slice(0, 7)}-01`;
            this.filtros.fechaFin = createdDate;
          }
        }
        this.cargandoFecha = false;
        this.consultar();
      },
      error: () => this.failDate()
    });
  }

  private failDate(): void {
    this.cargandoFecha = false;
    this.error = 'No fue posible obtener la fecha operativa del hotel. Intente cargar de nuevo la pantalla.';
  }

  consultar(): void {
    const fechaInicio = this.filtros.fechaInicio || '';
    const fechaFin = this.filtros.fechaFin || '';
    if (!fechaInicio || !fechaFin || !toPmsDateInputValue(fechaInicio) || !toPmsDateInputValue(fechaFin) || fechaInicio > fechaFin) {
      this.error = 'Seleccione un rango de fechas válido; la fecha inicial no puede ser posterior a la final.';
      return;
    }
    const codAlmacen = this.filtros.codAlmacen?.trim() || '';
    if (codAlmacen && !this.almacenes.some((item) => item.CAC05_CodAlmacen === codAlmacen)) {
      this.error = 'Seleccione un almacén válido.';
      return;
    }
    const applied: InventarioFisicoFiltro = {
      fechaInicio, fechaFin, codAlmacen, estado: this.filtros.estado || '', busqueda: this.filtros.busqueda?.trim() || ''
    };
    this.request?.unsubscribe();
    this.consultando = true;
    this.consultado = true;
    this.error = '';
    this.registros = [];
    this.filtrosAplicados = null;
    this.request = this.service.consultar(applied).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (registros) => {
        this.registros = registros;
        this.filtrosAplicados = applied;
        this.page = 1;
        this.consultando = false;
      },
      error: (error: unknown) => {
        this.consultando = false;
        this.error = this.errorMessage(error);
      }
    });
  }

  limpiar(): void {
    this.filtros = { ...this.initialDates, codAlmacen: '', estado: '', busqueda: '' };
    this.error = '';
    if (!this.cargandoFecha && this.initialDates.fechaInicio) this.consultar();
  }
  nuevoInventario(): void { this.router.navigate(['/compras/inventarios-fisicos/nuevo']); }
  abrirHistorico(): void { this.router.navigate(['/compras/inventarios-fisicos/historico']); }
  ejecutarAccion(item: InventarioFisicoAdministracion, action: Action): void {
    if (action.key === 'conteo') this.router.navigate(['/compras/inventarios-fisicos', item.numInventario, 'conteo']);
    if (action.key === 'conciliacion') this.router.navigate(['/compras/inventarios-fisicos', item.numInventario, 'conciliacion']);
    if (action.key === 'historico') this.router.navigate(['/compras/inventarios-fisicos/historico'], { queryParams: { numInventario: item.numInventario, fechaAplicacion: item.fechaAplicacion } });
  }

  private errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 403) {
        return typeof error.error?.mensaje === 'string' && error.error.mensaje.trim()
          ? error.error.mensaje
          : 'Inventarios físicos no está disponible en este entorno o para su usuario.';
      }
      if (error.status === 401) return 'Su sesión no permite consultar inventarios físicos. Inicie sesión de nuevo.';
      const message = error.error?.mensaje;
      if (typeof message === 'string' && message.trim()) return message;
    }
    return error instanceof Error && error.message ? error.message : 'No fue posible consultar los inventarios físicos.';
  }

  get indicadores(): { label: string; count: number | null; tone: string; icon: string }[] {
    return [
      { label: 'Abiertos', count: this.count('ABIERTO'), tone: 'open', icon: 'icon-folder' },
      { label: 'En conteo', count: this.count('EN_CONTEO'), tone: 'counting', icon: 'icon-edit-3' },
      { label: 'Conciliados', count: this.count('CONCILIADO'), tone: 'reconciled', icon: 'icon-check-circle' },
      { label: 'Procesados', count: this.count('PROCESADO'), tone: 'processed', icon: 'icon-check-square' }
    ];
  }
  private count(state: string): number | null {
    return this.filtrosAplicados ? this.registros.filter((item) => item.estadoOperativo === state).length : null;
  }

  get ordenados(): InventarioFisicoAdministracion[] {
    const key = this.sortKey;
    const direction = this.sortDirection;
    return [...this.registros].sort((a, b) => {
      const left = a[key];
      const right = b[key];
      if (left == null) return right == null ? 0 : 1;
      if (right == null) return -1;
      if (typeof left === 'number' && typeof right === 'number') return (left - right) * direction;
      const first = key === 'fechaInventario' ? toPmsDateInputValue(left) : String(left);
      const second = key === 'fechaInventario' ? toPmsDateInputValue(right) : String(right);
      return first.localeCompare(second, 'es', { numeric: true }) * direction;
    });
  }
  get visibles(): InventarioFisicoAdministracion[] { return this.ordenados.slice((this.page - 1) * this.pageSize, this.page * this.pageSize); }
  get pageCount(): number { return Math.max(1, Math.ceil(this.registros.length / this.pageSize)); }
  get start(): number { return this.registros.length ? (this.page - 1) * this.pageSize + 1 : 0; }
  get end(): number { return Math.min(this.page * this.pageSize, this.registros.length); }
  sort(key: SortKey): void {
    this.sortDirection = this.sortKey === key ? (this.sortDirection === 1 ? -1 : 1) : 1;
    this.sortKey = key;
    this.page = 1;
  }
  changePageSize(value: string): void { this.pageSize = Number(value); this.page = 1; }
  formatDate(value: string | null): string { return value ? normalizePmsDateDDMMYYYY(value) || '—' : '—'; }
  almacenNombre(code: string | null): string { return this.almacenes.find((item) => item.CAC05_CodAlmacen === code)?.CAC05_NomAlmacen || code || '—'; }
  progress(value: number | null): number { return value == null ? 0 : Math.min(100, Math.max(0, value)); }
  stateLabel(state: string | null): string {
    return ({ ABIERTO: 'Abierto', EN_CONTEO: 'En conteo', CONTEO_COMPLETADO: 'Conteo completado', CONCILIADO: 'Conciliado', PROCESADO: 'Procesado', LEGACY_SIN_TRAZABILIDAD: 'Sin trazabilidad', SIN_PRODUCTOS: 'Sin productos' } as Record<string, string>)[state || ''] || state || 'Desconocido';
  }
  stateTone(state: string | null): string {
    return ({ ABIERTO: 'open', EN_CONTEO: 'counting', CONTEO_COMPLETADO: 'completed', CONCILIADO: 'reconciled', PROCESADO: 'processed' } as Record<string, string>)[state || ''] || 'neutral';
  }
  actions(item: InventarioFisicoAdministracion): Action[] {
    const centro: Action = { label: 'Centro de conciliación', icon: 'icon-check-circle', key: 'conciliacion' };
    switch (item.estadoOperativo) {
      case 'ABIERTO': return [centro, { label: 'Iniciar conteo', icon: 'icon-play', key: 'conteo' }, { label: 'Hoja de conteo', icon: 'icon-file-text' }, { label: 'Eliminar inventario', icon: 'icon-trash-2' }];
      case 'EN_CONTEO': return [centro, { label: 'Continuar conteo', icon: 'icon-edit-3', key: 'conteo' }, { label: 'Hoja de conteo', icon: 'icon-file-text' }];
      case 'CONTEO_COMPLETADO': return [centro, { label: 'Continuar conteo', icon: 'icon-edit-3', key: 'conteo' }, { label: 'Hoja de conteo', icon: 'icon-file-text' }];
      case 'CONCILIADO': return [centro, { label: 'Continuar conteo', icon: 'icon-edit-3', key: 'conteo' }, { label: 'Hoja de conteo', icon: 'icon-file-text' }];
      case 'PROCESADO': return [centro, { label: 'Consultar histórico', icon: 'icon-clock', key: 'historico' }];
      default: return [centro];
    }
  }
}
