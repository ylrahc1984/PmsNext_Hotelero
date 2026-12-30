import { CommonModule } from '@angular/common';
import { Component, computed, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AlmacenSimulado, IncidenciaReceta, IngredienteSimulado, ProductoSimulado, SimulacionReceta } from '../produccion-recetas.models';
import { importeReceta, numeroReceta, sumarCostosReceta } from './preparacion-format';

type Tab = 'ingredientes' | 'incidencias' | 'productos' | 'almacenes';
type SortKey = 'codProducto' | 'codRecetaRaiz' | 'nivel' | 'cantidadDescarga' | 'costoTotalDescarga' | 'severidad' | 'codigo' | 'codAlmacen' | 'lineasIngredientes';
const SIN_ASIGNAR = '__SIN_ASIGNAR__';

@Component({ selector: 'app-etapa-simulacion', imports: [CommonModule, FormsModule], templateUrl: './etapa-simulacion.component.html', styleUrl: './preparacion-secciones.scss' })
export class EtapaSimulacionComponent {
  readonly simulacion = input.required<SimulacionReceta>();
  readonly moneda = input('');
  readonly tab = signal<Tab>('ingredientes');
  readonly almacen = signal(''); readonly origen = signal(''); readonly nivel = signal('');
  readonly tipo = signal(''); readonly asignacion = signal(''); readonly buscarIngrediente = signal('');
  readonly severidad = signal(''); readonly codigo = signal(''); readonly buscarIncidencia = signal('');
  readonly almacenProducto = signal(''); readonly buscarProducto = signal(''); readonly buscarAlmacen = signal('');
  readonly page = signal<Record<Tab, number>>({ ingredientes: 1, incidencias: 1, productos: 1, almacenes: 1 });
  readonly size = signal<Record<Tab, number>>({ ingredientes: 10, incidencias: 10, productos: 10, almacenes: 10 });
  readonly sort = signal<Record<Tab, SortKey>>({ ingredientes: 'codProducto', incidencias: 'severidad', productos: 'codProducto', almacenes: 'codAlmacen' });
  readonly direction = signal<Record<Tab, 1 | -1>>({ ingredientes: 1, incidencias: 1, productos: 1, almacenes: 1 });
  readonly sizes = [10, 20, 50, 100];
  readonly tabOptions: { id: Tab; label: string }[] = [
    { id: 'ingredientes', label: 'Ingredientes' }, { id: 'incidencias', label: 'Incidencias' },
    { id: 'productos', label: 'Productos consolidados' }, { id: 'almacenes', label: 'Almacenes' }
  ];
  readonly almacenesFiltro = computed(() => [...new Set(this.simulacion().ingredientes.map((item) => item.codAlmacen ?? SIN_ASIGNAR))].sort());
  readonly origenesFiltro = computed(() => [...new Set(this.simulacion().ingredientes.map((item) => item.origenConsumo))].sort());
  readonly nivelesFiltro = computed(() => [...new Set(this.simulacion().ingredientes.map((item) => item.nivel))].sort((a, b) => a - b));
  readonly tiposFiltro = computed(() => [...new Set(this.simulacion().ingredientes.map((item) => item.tipoIngrediente))].sort());
  readonly asignacionesFiltro = computed(() => [...new Set(this.simulacion().ingredientes.map((item) => item.estadoAsignacion ?? SIN_ASIGNAR))].sort());
  readonly codigosFiltro = computed(() => [...new Set(this.simulacion().incidencias.map((item) => item.codigo))].sort());
  readonly almacenesProductosFiltro = computed(() => [...new Set(this.simulacion().productosConsolidados.map((item) => item.codAlmacen ?? SIN_ASIGNAR))].sort());
  readonly costoAlmacenes = computed(() => sumarCostosReceta(this.simulacion().almacenes.map((item) => item.costoTotalDescarga)));
  readonly costosIncompletos = computed(() => this.simulacion().almacenes.some((item) => item.costoTotalDescarga === null));
  readonly ingredientesFiltrados = computed(() => {
    const query = this.buscarIngrediente().trim().toLocaleLowerCase('es');
    return this.ordenarLista(this.simulacion().ingredientes.filter((item) =>
      (!this.almacen() || (item.codAlmacen ?? SIN_ASIGNAR) === this.almacen()) && (!this.origen() || item.origenConsumo === this.origen()) &&
      (!this.nivel() || item.nivel === Number(this.nivel())) && (!this.tipo() || item.tipoIngrediente === this.tipo()) &&
      (!this.asignacion() || (item.estadoAsignacion ?? SIN_ASIGNAR) === this.asignacion()) &&
      (!query || `${item.codRecetaRaiz} ${item.nomRecetaRaiz ?? ''} ${item.codRecetaPadre} ${item.codProducto} ${item.nomProducto ?? ''}`.toLocaleLowerCase('es').includes(query))), 'ingredientes');
  });
  readonly subtotalIngredientes = computed(() => sumarCostosReceta(this.ingredientesFiltrados().map((item) => item.costoTotalDescarga)));
  readonly ingredientesCostoParcial = computed(() => this.ingredientesFiltrados().some((item) => item.costoTotalDescarga === null));
  readonly incidenciasFiltradas = computed(() => {
    const query = this.buscarIncidencia().trim().toLocaleLowerCase('es');
    return this.ordenarLista(this.simulacion().incidencias.filter((item) =>
      (!this.severidad() || item.severidad === this.severidad()) && (!this.codigo() || item.codigo === this.codigo()) &&
      (!query || `${item.codigo} ${item.descripcion} ${item.codRecetaRaiz ?? ''} ${item.codProducto ?? ''}`.toLocaleLowerCase('es').includes(query))), 'incidencias');
  });
  readonly productosFiltrados = computed(() => {
    const query = this.buscarProducto().trim().toLocaleLowerCase('es');
    return this.ordenarLista(this.simulacion().productosConsolidados.filter((item) =>
      (!this.almacenProducto() || (item.codAlmacen ?? SIN_ASIGNAR) === this.almacenProducto()) &&
      (!query || `${item.codProducto} ${item.nomProducto ?? ''}`.toLocaleLowerCase('es').includes(query))), 'productos');
  });
  readonly almacenesFiltrados = computed(() => {
    const query = this.buscarAlmacen().trim().toLocaleLowerCase('es');
    return this.ordenarLista(this.simulacion().almacenes.filter((item) =>
      !query || `${item.codAlmacen ?? ''} ${item.nomAlmacen ?? ''}`.toLocaleLowerCase('es').includes(query)), 'almacenes');
  });
  readonly counts = computed<Record<Tab, number>>(() => ({ ingredientes: this.simulacion().ingredientes.length,
    incidencias: this.simulacion().incidencias.length, productos: this.simulacion().productosConsolidados.length, almacenes: this.simulacion().almacenes.length }));
  readonly totalFiltrado = computed(() => {
    switch (this.tab()) {
      case 'ingredientes': return this.ingredientesFiltrados().length;
      case 'incidencias': return this.incidenciasFiltradas().length;
      case 'productos': return this.productosFiltrados().length;
      case 'almacenes': return this.almacenesFiltrados().length;
    }
  });

  elegirTab(tab: Tab): void { this.tab.set(tab); }
  resetPage(): void { this.page.update((current) => ({ ...current, [this.tab()]: 1 })); }
  ordenar(key: SortKey): void { const tab = this.tab(); if (this.sort()[tab] === key) this.direction.update((current) => ({ ...current, [tab]: current[tab] === 1 ? -1 : 1 })); else { this.sort.update((current) => ({ ...current, [tab]: key })); this.direction.update((current) => ({ ...current, [tab]: 1 })); } this.resetPage(); }
  cambiarFilas(value: string): void { this.size.update((current) => ({ ...current, [this.tab()]: Number(value) })); this.resetPage(); }
  paginas(total: number): number { return Math.max(1, Math.ceil(total / this.size()[this.tab()])); }
  moverPagina(delta: number, total: number): void { const tab = this.tab(); this.page.update((current) => ({ ...current, [tab]: Math.max(1, Math.min(this.paginas(total), current[tab] + delta)) })); }
  visibles<T>(items: T[]): T[] { const tab = this.tab(); return items.slice((this.page()[tab] - 1) * this.size()[tab], this.page()[tab] * this.size()[tab]); }
  limpiarIngredientes(): void { this.almacen.set(''); this.origen.set(''); this.nivel.set(''); this.tipo.set(''); this.asignacion.set(''); this.buscarIngrediente.set(''); this.resetPage(); }
  limpiarIncidencias(): void { this.severidad.set(''); this.codigo.set(''); this.buscarIncidencia.set(''); this.resetPage(); }
  limpiarProductos(): void { this.almacenProducto.set(''); this.buscarProducto.set(''); this.resetPage(); }
  importe(value: number | null): string { return importeReceta(value, this.moneda(), 8); }
  numero(value: number | null): string { return numeroReceta(value); }
  porcentajeVisible(value: number | null): string {
    return value === null ? '—' : `${new Intl.NumberFormat('en-US', { useGrouping: true, minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(value)}%`;
  }
  porcentajeDirectos(): number {
    const { ingredientesDirectos, ingredientesSubrecetas } = this.simulacion().resumen;
    const total = ingredientesDirectos + ingredientesSubrecetas;
    return total > 0 ? ingredientesDirectos / total * 100 : 0;
  }
  porcentajeSubrecetas(): number {
    const { ingredientesDirectos, ingredientesSubrecetas } = this.simulacion().resumen;
    const total = ingredientesDirectos + ingredientesSubrecetas;
    return total > 0 ? ingredientesSubrecetas / total * 100 : 0;
  }
  participacion(item: AlmacenSimulado): number | null { const total = this.costoAlmacenes(); return total && item.costoTotalDescarga !== null ? Math.max(0, Math.min(100, item.costoTotalDescarga / total * 100)) : null; }
  estadoMensaje(): string {
    switch (this.simulacion().resumen.estadoSimulacion) {
      case 'CALCULADO': return 'Simulación completada correctamente.';
      case 'CON_ADVERTENCIAS': return 'La simulación contiene advertencias que requieren revisión.';
      case 'CON_ERRORES': return 'Se encontraron incidencias que impiden confirmar la producción.';
      case 'SIN_INGREDIENTES': return 'La simulación no generó ingredientes para descargar.';
      default: return 'Revise el estado devuelto por el motor de producción.';
    }
  }
  trackIngrediente(_index: number, item: IngredienteSimulado): number { return item.idIngrediente; }
  trackIncidencia(_index: number, item: IncidenciaReceta): number { return item.idIncidencia; }
  trackProducto(_index: number, item: ProductoSimulado): string { return `${item.codAlmacen}:${item.codProducto}:${item.unidadPrincipal}`; }
  trackAlmacen(_index: number, item: AlmacenSimulado): string { return item.codAlmacen ?? ''; }
  private ordenarLista<T extends IngredienteSimulado | IncidenciaReceta | ProductoSimulado | AlmacenSimulado>(items: T[], tab: Tab): T[] {
    const key = this.sort()[tab]; const dir = this.direction()[tab];
    return [...items].sort((a, b) => {
      const first = a[key as keyof T]; const second = b[key as keyof T];
      const value = key === 'severidad'
        ? (first === 'ERROR' ? 0 : 1) - (second === 'ERROR' ? 0 : 1)
        : typeof first === 'number' && typeof second === 'number' ? first - second : String(first ?? '').localeCompare(String(second ?? ''), 'es');
      return dir * value;
    });
  }
}
