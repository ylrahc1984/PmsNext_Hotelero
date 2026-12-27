import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, HostListener, Input, OnChanges, OnDestroy, Output, EventEmitter, SimpleChanges, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { etiquetaActividad } from '../../analisis-inventario-presentacion.util';
import { AnalisisInventario } from '../../models/analisis-inventario.model';
import { AnalisisProveedorProducto } from '../../models/analisis-proveedor-producto.model';
import { AnalisisInventarioService } from '../../services/analisis-inventario.service';

type ProviderState = 'idle' | 'loading' | 'ready' | 'error';

@Component({
  selector: 'app-analisis-inventario-detalle',
  imports: [CommonModule],
  templateUrl: './analisis-inventario-detalle.component.html',
  styleUrl: './analisis-inventario-detalle.component.scss'
})
export class AnalisisInventarioDetalleComponent implements OnChanges, OnDestroy {
  private readonly service = inject(AnalisisInventarioService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  private requestId = 0;
  private cacheKey: string | null = null;

  @Input({ required: true }) producto!: AnalisisInventario;
  @Input() almacenNombre = '';
  @Input() monedaBase = '';
  @Input() fechaCorte?: string;
  @Input() proveedorAplicado = false;
  @Input() requestedTab: 'resumen' | 'proveedores' = 'resumen';
  @Input() selectionToken = 0;
  @Output() cerrar = new EventEmitter<void>();

  tab: 'resumen' | 'proveedores' = 'resumen';
  providerState: ProviderState = 'idle';
  proveedores: AnalisisProveedorProducto[] = [];
  providerError = '';
  expandedProvider: number | null = null;
  readonly actividad = etiquetaActividad;

  ngOnChanges(changes: SimpleChanges = {}): void {
    const key = JSON.stringify([this.producto?.codProducto, this.fechaCorte ?? null]);
    if (key !== this.cacheKey) {
      this.requestId++;
      this.request?.unsubscribe();
      this.cacheKey = key;
      this.tab = 'resumen';
      this.providerState = 'idle';
      this.proveedores = [];
      this.providerError = '';
      this.expandedProvider = null;
      this.seleccionarTab(this.requestedTab);
    } else if (changes['selectionToken']) {
      this.seleccionarTab(this.requestedTab);
    }
  }

  ngOnDestroy(): void {
    this.requestId++;
    this.request?.unsubscribe();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void { this.cerrar.emit(); }

  seleccionarTab(tab: 'resumen' | 'proveedores'): void {
    this.tab = tab;
    if (tab === 'proveedores' && this.providerState === 'idle') this.consultarProveedores();
  }

  consultarProveedores(): void {
    if (this.providerState === 'loading') return;
    const code = this.producto.codProducto;
    if (!code) {
      this.providerState = 'error';
      this.providerError = 'Este producto no tiene un código disponible para consultar proveedores.';
      return;
    }
    this.request?.unsubscribe();
    const currentRequest = ++this.requestId;
    this.providerState = 'loading';
    this.providerError = '';
    this.proveedores = [];
    this.expandedProvider = null;
    this.request = this.service.consultarProveedoresProducto(code, this.fechaCorte).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        if (currentRequest !== this.requestId) return;
        this.proveedores = items;
        this.providerState = 'ready';
      },
      error: (error: unknown) => {
        if (currentRequest !== this.requestId) return;
        this.providerError = this.errorMessage(error);
        this.providerState = 'error';
      }
    });
  }

  get asociadosCount(): number { return this.proveedores.filter((item) => item.esProveedorAsociado).length; }
  get alertas(): string[] {
    const item = this.producto;
    const messages: string[] = [];
    if (!item.requiereRevision && !item.esInventarioInmovilizado && !item.sinSalidasRegistradas && !item.alertaCompraSinCosto) return messages;
    if (item.estadoStock) {
      const stockLabels: Record<string, string> = { DIS: 'Disponible', AGO: 'Agotado', NEG: 'Negativo', SDT: 'Sin datos' };
      messages.push(`Estado de stock: ${stockLabels[item.estadoStock] ?? item.estadoStock}`);
    }
    if (item.estadoCosto) messages.push(`Estado de costo: ${item.estadoCosto.replace(/_/g, ' ').toLowerCase()}`);
    if (item.esInventarioInmovilizado) messages.push('Inventario inmovilizado');
    if (item.sinSalidasRegistradas) messages.push('Sin salidas registradas');
    if (item.alertaCompraSinCosto) messages.push('Compra sin costo');
    if (item.requiereRevision) messages.push('Requiere revisión');
    return messages;
  }

  toggleProvider(index: number): void { this.expandedProvider = this.expandedProvider === index ? null : index; }

  private errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401 || error.status === 403) return 'No tienes acceso a la información de proveedores.';
      if (error.status === 0) return 'No fue posible conectar con el servidor.';
      const message = typeof error.error?.mensaje === 'string' ? error.error.mensaje : '';
      return error.status === 400 && message ? message : 'No fue posible consultar proveedores. Intenta de nuevo.';
    }
    return 'No fue posible consultar proveedores. Intenta de nuevo.';
  }
}
