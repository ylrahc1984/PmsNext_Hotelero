import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import Swal from 'sweetalert2';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { normalizePmsDateDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { AlmacenService } from '../../../almacen/almacen.service';
import { Almacen } from '../../../almacen/interfaces/Almacen.interface';
import { CategoriaProductoService } from '../../../categoria-producto/categoria-producto.service';
import { CategoriaProducto } from '../../../categoria-producto/interfaces/CategoriaProducto.interface';
import { LineaProductoService } from '../../../linea-producto/linea-producto.service';
import { LineaProducto } from '../../../linea-producto/interfaces/LineaProducto.interface';
import { GenerarInventarioFisicoRequest, InventarioFisicoCategoriaSeleccionada } from '../../models/inventario-fisico.models';
import { InventarioFisicoService } from '../../services/inventario-fisico.service';

interface LineaConCategorias { linea: LineaProducto; categorias: CategoriaProducto[]; estado: 'cargando' | 'lista' | 'error'; }

@Component({
  selector: 'app-inventario-fisico-generacion',
  imports: [CommonModule, FormsModule],
  templateUrl: './inventario-fisico-generacion.component.html',
  styleUrl: './inventario-fisico-generacion.component.scss'
})
export class InventarioFisicoGeneracionComponent implements OnInit {
  private readonly dateService = inject(OperationalDateService);
  private readonly almacenService = inject(AlmacenService);
  private readonly lineaService = inject(LineaProductoService);
  private readonly categoriaService = inject(CategoriaProductoService);
  private readonly inventarioService = inject(InventarioFisicoService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  fechaInventario = '';
  codAlmacen = '';
  descripcion = '';
  busqueda = '';
  almacenes: Almacen[] = [];
  lineas: LineaConCategorias[] = [];
  seleccionadas = new Set<string>();
  expandidas = new Set<string>();
  cargandoFecha = true;
  cargandoAlmacenes = true;
  cargandoCategorias = true;
  generando = false;
  requiereVerificacion = false;
  error = '';
  catalogError = '';

  ngOnInit(): void {
    this.dateService.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        this.fechaInventario = toPmsDateInputValue(normalizePmsDateDDMMYYYY(value));
        this.cargandoFecha = false;
        if (!this.fechaInventario) this.catalogError = 'No se pudo obtener una fecha operativa válida.';
      },
      error: () => { this.cargandoFecha = false; this.catalogError = 'No se pudo cargar la fecha operativa del hotel.'; }
    });
    this.almacenService.getAlmacenes().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        this.almacenes = items.filter((item) => !!item.CAC05_CodAlmacen?.trim() && item.CAC05_CodAlmacen.length <= 7);
        this.cargandoAlmacenes = false;
      },
      error: () => { this.cargandoAlmacenes = false; this.catalogError = 'No se pudo cargar el catálogo de almacenes.'; }
    });
    this.lineaService.getLineas().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => this.loadCategorias(items),
      error: () => { this.cargandoCategorias = false; this.catalogError = 'No se pudo cargar el catálogo de líneas.'; }
    });
  }

  private loadCategorias(items: LineaProducto[]): void {
    const invalidas = items.some((item) => !item?.CAC02_CodLinea || item.CAC02_CodLinea.length > 3);
    if (invalidas) this.catalogError = 'El catálogo de líneas contiene códigos incompletos. No se puede generar el inventario.';
    const seen = new Set<string>();
    const lineas = items.filter((item) => {
      const code = item?.CAC02_CodLinea;
      if (!code || code.length > 3) return false;
      if (seen.has(code)) return false;
      seen.add(code);
      return true;
    });
    this.lineas = lineas.map((linea) => ({ linea, categorias: [], estado: 'cargando' }));
    for (const group of this.lineas) this.expandidas.add(group.linea.CAC02_CodLinea);
    if (!this.lineas.length) { this.cargandoCategorias = false; return; }
    let pendientes = this.lineas.length;
    const completar = () => { if (--pendientes === 0) this.cargandoCategorias = false; };
    for (const group of this.lineas) {
      this.categoriaService.getCategoriasPorLinea(group.linea.CAC02_CodLinea).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (items) => {
          const invalidas = items.some((item) => !item?.CAC03_CodCate || item.CAC03_CodCate.length > 3);
          if (invalidas) {
            group.estado = 'error';
            this.catalogError = 'El catálogo de categorías contiene datos incompletos. No se puede generar el inventario.';
          } else {
            const seenCategories = new Set<string>();
            // La ruta /linea/{codLinea} determina la línea del request.
            group.categorias = items.filter((item) => {
              const key = this.key(group.linea.CAC02_CodLinea, item.CAC03_CodCate);
              if (seenCategories.has(key)) return false;
              seenCategories.add(key);
              return true;
            });
            group.estado = 'lista';
          }
          completar();
        },
        error: (error: unknown) => {
          // El catálogo devuelve 404 cuando una línea no tiene tabla de categorías.
          if (error instanceof HttpErrorResponse && error.status === 404) group.estado = 'lista';
          else {
            group.estado = 'error';
            this.catalogError = 'No se pudieron cargar todas las categorías. La generación está deshabilitada.';
          }
          completar();
        }
      });
    }
  }

  key(codLinea: string, codCategoria: string): string { return JSON.stringify([codLinea, codCategoria]); }
  formatDate(value: string): string { return normalizePmsDateDDMMYYYY(value) || '—'; }
  get catalogosListos(): boolean { return !this.cargandoFecha && !this.cargandoAlmacenes && !this.cargandoCategorias && !this.catalogError; }
  get almacenSeleccionado(): Almacen | undefined { return this.almacenes.find((item) => item.CAC05_CodAlmacen === this.codAlmacen); }
  get lineasVisibles(): LineaConCategorias[] {
    const query = this.busqueda.trim().toLocaleLowerCase();
    if (!query) return this.lineas;
    return this.lineas.filter(({ linea, categorias }) =>
      [linea.CAC02_CodLinea, linea.CAC02_LineaProdu].some((value) => (value || '').toLocaleLowerCase().includes(query)) ||
      categorias.some((categoria) => [categoria.CAC03_CodCate, categoria.CAC03_Categoria].some((value) => (value || '').toLocaleLowerCase().includes(query)))
    );
  }
  categoriasVisibles(group: LineaConCategorias): CategoriaProducto[] {
    const query = this.busqueda.trim().toLocaleLowerCase();
    if (!query || [group.linea.CAC02_CodLinea, group.linea.CAC02_LineaProdu].some((value) => (value || '').toLocaleLowerCase().includes(query))) return group.categorias;
    return group.categorias.filter((categoria) => [categoria.CAC03_CodCate, categoria.CAC03_Categoria].some((value) => (value || '').toLocaleLowerCase().includes(query)));
  }
  get totalCategorias(): number { return this.lineas.reduce((sum, group) => sum + group.categorias.length, 0); }
  get totalLineasSeleccionadas(): number { return this.lineas.filter((group) => this.selectedCount(group) > 0).length; }
  get resumenSeleccion(): LineaConCategorias[] { return this.lineas.filter((group) => this.selectedCount(group) > 0); }
  selectedCount(group: LineaConCategorias): number {
    return group.categorias.filter((item) => this.seleccionadas.has(this.key(group.linea.CAC02_CodLinea, item.CAC03_CodCate))).length;
  }
  selectedCategories(group: LineaConCategorias): CategoriaProducto[] {
    return group.categorias.filter((item) => this.seleccionadas.has(this.key(group.linea.CAC02_CodLinea, item.CAC03_CodCate)));
  }
  toggleCategoria(codLinea: string, codCategoria: string, checked: boolean): void {
    const key = this.key(codLinea, codCategoria);
    if (checked) this.seleccionadas.add(key); else this.seleccionadas.delete(key);
  }
  toggleLinea(group: LineaConCategorias, checked: boolean): void {
    for (const item of group.categorias) this.toggleCategoria(group.linea.CAC02_CodLinea, item.CAC03_CodCate, checked);
  }
  seleccionarTodo(): void { for (const group of this.lineas) this.toggleLinea(group, true); }
  limpiarSeleccion(): void { this.seleccionadas.clear(); }
  toggleExpandida(code: string): void { if (this.expandidas.has(code)) this.expandidas.delete(code); else this.expandidas.add(code); }
  get puedeGenerar(): boolean {
    return this.catalogosListos && !this.generando && !this.requiereVerificacion && /^\d{4}-\d{2}-\d{2}$/.test(this.fechaInventario) &&
      toPmsDateInputValue(this.fechaInventario) === this.fechaInventario && !!this.almacenSeleccionado &&
      !!this.descripcion.trim() && this.descripcion.trim().length <= 50 && this.seleccionadas.size > 0;
  }
  private request(): GenerarInventarioFisicoRequest {
    const categorias: InventarioFisicoCategoriaSeleccionada[] = [];
    for (const group of this.lineas) {
      for (const item of group.categorias) {
        if (this.seleccionadas.has(this.key(group.linea.CAC02_CodLinea, item.CAC03_CodCate))) {
          categorias.push({ codLinea: group.linea.CAC02_CodLinea, codCategoria: item.CAC03_CodCate });
        }
      }
    }
    return { fechaInventario: this.fechaInventario, descripcion: this.descripcion.trim(), codAlmacen: this.codAlmacen, inventarioInicial: false, categorias };
  }

  async confirmarGeneracion(): Promise<void> {
    if (!this.puedeGenerar) return;
    const request = this.request();
    const confirmation = await Swal.fire({
      title: 'Confirmar generación de inventario',
      text: `Almacén: ${this.almacenSeleccionado?.CAC05_NomAlmacen}\nFecha: ${normalizePmsDateDDMMYYYY(request.fechaInventario)}\nLíneas: ${this.totalLineasSeleccionadas} · Categorías: ${request.categorias.length}\n\nSe incorporarán los productos activos de las categorías seleccionadas.`,
      icon: 'question', showCancelButton: true, confirmButtonText: 'Confirmar generación', cancelButtonText: 'Volver',
      reverseButtons: true, focusCancel: true, customClass: { popup: 'inventario-confirm-dialog' }
    });
    if (!confirmation.isConfirmed || !this.puedeGenerar) return;
    this.generando = true;
    this.error = '';
    this.inventarioService.generarInventario(request).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => {
        this.generando = false;
        this.toast.success(`Inventario ${response.numInventario} generado correctamente.`);
        this.router.navigate(['/compras/inventarios-fisicos'], { queryParams: { numInventario: response.numInventario, fechaInventario: request.fechaInventario } });
      },
      error: (error: unknown) => {
        this.generando = false;
        this.error = this.generationError(error);
        this.toast.error(this.error);
      }
    });
  }

  private generationError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 403) {
        return typeof error.error?.mensaje === 'string' && error.error.mensaje.trim()
          ? error.error.mensaje
          : 'La generación de inventarios físicos no está disponible en este entorno o para su usuario.';
      }
      if ([0, 408, 500, 503, 504].includes(error.status) || error.error?.resultadoDesconocido === true) {
        this.requiereVerificacion = true;
        return 'No se pudo confirmar si el inventario se generó. Verifique la administración antes de intentar nuevamente.';
      }
      if (typeof error.error?.mensaje === 'string' && error.error.mensaje.trim()) return error.error.mensaje;
      return 'El servidor rechazó la generación. Revise los datos e intente de nuevo.';
    }
    this.requiereVerificacion = true;
    return error instanceof Error && error.message ? error.message : 'No se pudo confirmar el resultado. Verifique la administración antes de intentar nuevamente.';
  }
  cancelar(): void { this.router.navigate(['/compras/inventarios-fisicos']); }
}
