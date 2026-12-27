import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, Subscription } from 'rxjs';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { normalizePmsDateDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { AlmacenService } from '../../../almacen/almacen.service';
import { Almacen } from '../../../almacen/interfaces/Almacen.interface';
import { AjusteDetalle, AjusteResumen, HistoricoFiltro, HistoricoProducto, HistoricoResumen, InventarioTrazabilidad } from '../../models/inventario-fisico.models';
import { InventarioFisicoService } from '../../services/inventario-fisico.service';

type Tab = 'resumen' | 'productos' | 'ajustes' | 'trazabilidad';
type SortKey = 'numInventario' | 'fechaAplicacion' | 'codAlmacen' | 'totalProductos' | 'valorInventarioFisico' | 'porcentajeExactitudComparable' | 'origenInventario';

@Component({
  selector: 'app-inventario-fisico-historico',
  imports: [CommonModule, FormsModule],
  templateUrl: './inventario-fisico-historico.component.html',
  styleUrl: './inventario-fisico-historico.component.scss'
})
export class InventarioFisicoHistoricoComponent implements OnInit {
  private readonly api = inject(InventarioFisicoService);
  private readonly almacenesApi = inject(AlmacenService);
  private readonly fechas = inject(OperationalDateService);
  private readonly monedasApi = inject(MonedaService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private listaRequest?: Subscription;
  private expedienteRequest?: Subscription;
  private pestañaRequest?: Subscription;
  private ajusteRequest?: Subscription;
  private seleccionVersion = 0;
  private inicial: HistoricoFiltro = {};

  filtros: HistoricoFiltro = { incluirIniciales: true };
  filtrosAplicados: HistoricoFiltro | null = null;
  origen = '';
  almacenes: Almacen[] = [];
  registros: HistoricoResumen[] = [];
  consultando = false;
  cargandoFecha = true;
  consultado = false;
  error = '';
  catalogoError = '';
  monedaBase = '';
  page = 1;
  pageSize = 20;
  readonly pageSizes = [20, 50, 100];
  sortKey: SortKey = 'fechaAplicacion';
  sortDirection: 1 | -1 = -1;

  seleccionado: HistoricoResumen | null = null;
  resumen: HistoricoResumen | null = null;
  tab: Tab = 'resumen';
  cargandoExpediente = false;
  errorExpediente = '';
  productos: HistoricoProducto[] | null = null;
  ajustes: AjusteResumen[] | null = null;
  trazabilidad: InventarioTrazabilidad | null = null;
  cargandoTab = false;
  errorTab = '';
  busquedaProducto = '';
  categoriaProducto = '';
  diferenciaProducto = 'TOD';
  ordenImpacto = false;
  ajusteSeleccionado: AjusteResumen | null = null;
  detalleAjuste: AjusteDetalle | null = null;
  cargandoAjuste = false;
  errorAjuste = '';

  ngOnInit(): void {
    this.monedasApi.getAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        const principal = items.find((item) => item.primario === 1);
        this.monedaBase = principal?.simbolo?.trim() || principal?.codMoneda?.trim() || '';
      },
      error: () => { this.monedaBase = ''; }
    });
    this.almacenesApi.getAlmacenes().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => this.almacenes = items.filter((item) => !!item.CAC05_CodAlmacen?.trim()),
      error: () => this.catalogoError = 'No se pudo cargar el catálogo de almacenes.'
    });
    this.fechas.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        const date = toPmsDateInputValue(normalizePmsDateDDMMYYYY(value));
        if (!date) { this.fechaError(); return; }
        this.inicial = { fechaInicio: `${date.slice(0, 7)}-01`, fechaFin: date, incluirIniciales: true };
        this.filtros = { ...this.inicial };
        const numero = this.route.snapshot.queryParamMap.get('numInventario')?.trim();
        const fechaAplicacion = this.route.snapshot.queryParamMap.get('fechaAplicacion');
        if (numero && numero.length <= 10) {
          this.filtros.numInventario = numero;
          const fechaReferencia = fechaAplicacion ? toPmsDateInputValue(normalizePmsDateDDMMYYYY(fechaAplicacion)) : '';
          if (fechaReferencia) {
            this.filtros.fechaInicio = `${fechaReferencia.slice(0, 7)}-01`;
            this.filtros.fechaFin = fechaReferencia;
          }
        }
        this.cargandoFecha = false;
        this.consultar();
      },
      error: () => this.fechaError()
    });
  }

  private fechaError(): void {
    this.cargandoFecha = false;
    this.error = 'No fue posible obtener la fecha operativa del hotel.';
  }

  consultar(): void {
    const inicio = this.filtros.fechaInicio || '';
    const fin = this.filtros.fechaFin || '';
    if (!inicio || !fin || toPmsDateInputValue(inicio) !== inicio || toPmsDateInputValue(fin) !== fin || inicio > fin || fin === '9999-12-31') {
      this.error = 'Seleccione un rango de fechas válido.';
      return;
    }
    const aplicados: HistoricoFiltro = {
      fechaInicio: inicio, fechaFin: fin,
      codAlmacen: this.filtros.codAlmacen?.trim() || '',
      numInventario: this.filtros.numInventario?.trim() || '',
      busqueda: this.filtros.busqueda?.trim() || '',
      incluirIniciales: this.filtros.incluirIniciales !== false
    };
    this.listaRequest?.unsubscribe();
    this.consultando = true;
    this.consultado = true;
    this.error = '';
    this.listaRequest = this.api.consultarHistorico(aplicados).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        this.registros = items;
        this.filtrosAplicados = aplicados;
        this.page = 1;
        this.consultando = false;
      },
      error: (error: unknown) => {
        this.consultando = false;
        this.error = this.mensajeError(error);
      }
    });
  }

  limpiar(): void {
    this.filtros = { ...this.inicial };
    this.origen = '';
    this.error = '';
    if (!this.cargandoFecha && this.inicial.fechaInicio) this.consultar();
  }

  get filtrados(): HistoricoResumen[] {
    return this.origen ? this.registros.filter((item) => item.origenInventario === this.origen) : this.registros;
  }
  get ordenados(): HistoricoResumen[] {
    const key = this.sortKey;
    return [...this.filtrados].sort((a, b) => {
      const left = a[key]; const right = b[key];
      if (left == null) return right == null ? 0 : 1;
      if (right == null) return -1;
      if (typeof left === 'number' && typeof right === 'number') return (left - right) * this.sortDirection;
      return String(left).localeCompare(String(right), 'es', { numeric: true }) * this.sortDirection;
    });
  }
  get visibles(): HistoricoResumen[] { return this.ordenados.slice((this.page - 1) * this.pageSize, this.page * this.pageSize); }
  get pageCount(): number { return Math.max(1, Math.ceil(this.filtrados.length / this.pageSize)); }
  get start(): number { return this.filtrados.length ? (this.page - 1) * this.pageSize + 1 : 0; }
  get end(): number { return Math.min(this.page * this.pageSize, this.filtrados.length); }
  get origenes(): string[] { return [...new Set(this.registros.map((item) => item.origenInventario).filter(Boolean))].sort(); }
  ordenar(key: SortKey): void {
    this.sortDirection = this.sortKey === key ? (this.sortDirection === 1 ? -1 : 1) : 1;
    this.sortKey = key; this.page = 1;
  }
  cambiarTamano(value: string): void { this.pageSize = Number(value); this.page = 1; }
  cambiarOrigen(value: string): void { this.origen = value; this.page = 1; }
  get totalFisico(): number { return this.filtrados.reduce((sum, item) => sum + (item.valorInventarioFisico ?? 0), 0); }
  get totalFaltantes(): number { return this.filtrados.reduce((sum, item) => sum + (item.valorFaltantesComparables ?? 0), 0); }
  get totalSobrantes(): number { return this.filtrados.reduce((sum, item) => sum + (item.valorSobrantesComparables ?? 0), 0); }
  cobertura(key: 'valorInventarioFisico' | 'valorFaltantesComparables' | 'valorSobrantesComparables'): number {
    return this.filtrados.filter((item) => item[key] != null).length;
  }

  seleccionar(item: HistoricoResumen): void {
    this.seleccionVersion++;
    this.expedienteRequest?.unsubscribe(); this.pestañaRequest?.unsubscribe(); this.ajusteRequest?.unsubscribe();
    this.seleccionado = item; this.resumen = null; this.tab = 'resumen';
    this.productos = null; this.ajustes = null; this.trazabilidad = null;
    this.ajusteSeleccionado = null; this.detalleAjuste = null;
    this.errorExpediente = ''; this.errorTab = ''; this.errorAjuste = '';
    this.cargandoTab = false; this.cargandoAjuste = false; this.cargandoExpediente = true;
    const version = this.seleccionVersion;
    this.expedienteRequest = this.api.resumenHistorico(item.numInventario).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (resumen) => { if (version === this.seleccionVersion) { this.resumen = resumen; this.cargandoExpediente = false; } },
      error: (error: unknown) => { if (version === this.seleccionVersion) { this.errorExpediente = this.mensajeError(error); this.cargandoExpediente = false; } }
    });
  }

  abrirTab(tab: Tab): void {
    if (!this.seleccionado) return;
    this.pestañaRequest?.unsubscribe();
    this.cargandoTab = false;
    this.tab = tab; this.errorTab = '';
    if (tab === 'resumen' || this[tab] !== null) return;
    const numero = this.seleccionado.numInventario;
    const version = this.seleccionVersion;
    let request: Observable<HistoricoProducto[] | AjusteResumen[] | InventarioTrazabilidad>;
    if (tab === 'productos') request = this.api.productosHistoricos(numero);
    else if (tab === 'ajustes') request = this.api.ajustesHistoricos(numero);
    else request = this.api.trazabilidadHistorica(numero);
    this.cargandoTab = true;
    this.pestañaRequest = request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        if (version !== this.seleccionVersion || this.tab !== tab) return;
        if (tab === 'productos') this.productos = value as HistoricoProducto[];
        else if (tab === 'ajustes') this.ajustes = value as AjusteResumen[];
        else this.trazabilidad = value as InventarioTrazabilidad;
        this.cargandoTab = false;
      },
      error: (error: unknown) => {
        if (version === this.seleccionVersion && this.tab === tab) {
          this.errorTab = this.mensajeError(error); this.cargandoTab = false;
        }
      }
    });
  }

  get categorias(): string[] {
    return [...new Set((this.productos || []).map((item) => `${item.codLinea}|${item.codCategoria}`))].sort();
  }
  get productosVisibles(): HistoricoProducto[] {
    const query = this.busquedaProducto.trim().toLocaleLowerCase('es');
    const items = (this.productos || []).filter((item) =>
      (!query || `${item.codProducto} ${item.nomProducto}`.toLocaleLowerCase('es').includes(query))
      && (!this.categoriaProducto || `${item.codLinea}|${item.codCategoria}` === this.categoriaProducto)
      && (this.diferenciaProducto === 'TOD' || item.estadoDiferencia === this.diferenciaProducto));
    return this.ordenImpacto ? [...items].sort((a, b) => (b.valorDiferencia == null ? -1 : a.valorDiferencia == null ? 1 : Math.abs(b.valorDiferencia) - Math.abs(a.valorDiferencia))) : items;
  }

  abrirAjuste(item: AjusteResumen): void {
    if (!this.seleccionado) return;
    this.ajusteRequest?.unsubscribe(); this.ajusteSeleccionado = item;
    this.detalleAjuste = null; this.errorAjuste = ''; this.cargandoAjuste = true;
    const version = this.seleccionVersion;
    this.ajusteRequest = this.api.detalleAjusteHistorico(this.seleccionado.numInventario, item.numAjuste)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (detalle) => { if (version === this.seleccionVersion && this.ajusteSeleccionado === item) { this.detalleAjuste = detalle; this.cargandoAjuste = false; } },
        error: (error: unknown) => { if (version === this.seleccionVersion && this.ajusteSeleccionado === item) { this.errorAjuste = this.mensajeError(error); this.cargandoAjuste = false; } }
      });
  }

  regresar(): void { void this.router.navigate(['/compras/inventarios-fisicos']); }
  fecha(value: string | null | undefined): string { return value ? normalizePmsDateDDMMYYYY(value) || value : '—'; }
  numero(value: number | null | undefined): string { return value == null ? '—' : new Intl.NumberFormat('es-CR', { maximumFractionDigits: 4 }).format(value); }
  importe(value: number | null | undefined): string {
    if (value == null) return '—';
    const sign = value < 0 ? '−' : '';
    const amount = new Intl.NumberFormat('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(value));
    return `${sign}${this.monedaBase ? `${this.monedaBase} ` : ''}${amount}`;
  }
  porcentajeTexto(value: number | null | undefined): string { return value == null ? '—' : `${this.numero(value)} %`; }
  exactitudTono(value: number | null | undefined, comparables: number): 'unknown' | 'low' | 'medium' | 'high' {
    if (!comparables || value == null) return 'unknown';
    return value < 80 ? 'low' : value < 95 ? 'medium' : 'high';
  }
  diferenciaTono(value: number | null | undefined): 'neutral' | 'shortage' | 'surplus' {
    return value == null || value === 0 ? 'neutral' : value < 0 ? 'shortage' : 'surplus';
  }
  distribucionDisponible(r: HistoricoResumen): boolean {
    const counts = [r.productosExactos, r.productosFaltantes, r.productosSobrantes, r.productosSinComparacion];
    return r.totalProductos > 0 && counts.every((count) => count != null && count >= 0)
      && counts.reduce<number>((sum, count) => sum + (count ?? 0), 0) === r.totalProductos;
  }
  anchoSegmento(count: number | null, total: number): number { return count == null || total <= 0 ? 0 : count * 100 / total; }
  almacen(code: string | null): string { return this.almacenes.find((item) => item.CAC05_CodAlmacen === code)?.CAC05_NomAlmacen || code || '—'; }
  porcentaje(value: number | null | undefined): number { return value == null ? 0 : Math.min(100, Math.max(0, value)); }
  private mensajeError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const message = error.error?.mensaje;
      if (typeof message === 'string' && message.trim()) return message;
    }
    return error instanceof Error && error.message ? error.message : 'No fue posible completar la consulta histórica.';
  }
}
