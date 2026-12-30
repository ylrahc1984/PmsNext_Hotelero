import { CommonModule } from '@angular/common';
import { Component, computed, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ConsumoReceta } from '../produccion-recetas.models';
import { importeReceta, numeroReceta, sumarCostosReceta } from './preparacion-format';

type OrdenConsumo = 'origenConsumo' | 'centroCosto' | 'codReceta' | 'cantidad' | 'totalConsumo';
const ORIGENES = [
  { codigo: 'VT', nombre: 'Ventas' }, { codigo: 'CH', nombre: 'Cargos a habitaciones' },
  { codigo: 'CI', nombre: 'Cargos incluidos' }, { codigo: 'CC', nombre: 'Consumo de colaboradores' }
];

@Component({ selector: 'app-etapa-consumos', imports: [CommonModule, FormsModule], templateUrl: './etapa-consumos.component.html', styleUrl: './preparacion-secciones.scss' })
export class EtapaConsumosComponent {
  readonly consumos = input<ConsumoReceta[] | null>(null);
  readonly loading = input(false);
  readonly error = input('');
  readonly moneda = input('');
  readonly origen = signal('');
  readonly centro = signal('');
  readonly busqueda = signal('');
  readonly orden = signal<OrdenConsumo>('codReceta');
  readonly direccion = signal<1 | -1>(1);
  readonly pagina = signal(1);
  readonly filas = signal(10);
  readonly tamanos = [10, 20, 50, 100];
  readonly totalLineas = computed(() => (this.consumos() ?? []).reduce((sum, item) => sum + item.lineasOrigen, 0));
  readonly recetasDiferentes = computed(() => new Set((this.consumos() ?? []).map((item) => item.codReceta)).size);
  readonly costoReferencia = computed(() => sumarCostosReceta((this.consumos() ?? []).map((item) => item.totalConsumo)));
  readonly costoParcial = computed(() => (this.consumos() ?? []).some((item) => item.totalConsumo === null));
  readonly origenes = computed(() => {
    const items = this.consumos() ?? [];
    const unknown = [...new Set(items.map((item) => item.origenConsumo).filter((code) => !ORIGENES.some((origin) => origin.codigo === code)))].sort();
    return [...ORIGENES, ...unknown.map((codigo) => ({ codigo, nombre: codigo || 'Sin código' }))].map((origin) => ({
      ...origin, cantidad: items.filter((item) => item.origenConsumo === origin.codigo).length,
      costo: sumarCostosReceta(items.filter((item) => item.origenConsumo === origin.codigo).map((item) => item.totalConsumo))
    }));
  });
  readonly centros = computed(() => [...new Set((this.consumos() ?? []).map((item) => item.centroCosto))].sort());
  readonly filtrados = computed(() => {
    const query = this.busqueda().trim().toLocaleLowerCase('es');
    const key = this.orden(); const direction = this.direccion();
    return (this.consumos() ?? []).filter((item) => (!this.origen() || item.origenConsumo === this.origen()) &&
      (!this.centro() || item.centroCosto === this.centro()) &&
      (!query || `${item.codReceta} ${item.nomReceta ?? ''}`.toLocaleLowerCase('es').includes(query)))
      .sort((a, b) => {
        const first = a[key]; const second = b[key];
        const compare = typeof first === 'number' && typeof second === 'number' ? first - second : String(first ?? '').localeCompare(String(second ?? ''), 'es');
        return direction * compare || a.idConsumo - b.idConsumo;
      });
  });
  readonly subtotal = computed(() => sumarCostosReceta(this.filtrados().map((item) => item.totalConsumo)));
  readonly paginas = computed(() => Math.max(1, Math.ceil(this.filtrados().length / this.filas())));
  readonly visibles = computed(() => this.filtrados().slice((this.pagina() - 1) * this.filas(), this.pagina() * this.filas()));

  filtrarOrigen(value: string): void { this.origen.set(this.origen() === value ? '' : value); this.pagina.set(1); }
  filtrarCentro(value: string): void { this.centro.set(value); this.pagina.set(1); }
  buscar(value: string): void { this.busqueda.set(value); this.pagina.set(1); }
  limpiar(): void { this.origen.set(''); this.centro.set(''); this.busqueda.set(''); this.pagina.set(1); }
  ordenar(value: OrdenConsumo): void { if (this.orden() === value) this.direccion.update((current) => current === 1 ? -1 : 1); else { this.orden.set(value); this.direccion.set(1); } this.pagina.set(1); }
  cambiarFilas(value: string): void { this.filas.set(Number(value)); this.pagina.set(1); }
  moverPagina(delta: number): void { this.pagina.update((current) => Math.max(1, Math.min(this.paginas(), current + delta))); }
  importe(value: number | null): string { return importeReceta(value, this.moneda()); }
  numero(value: number | null): string { return numeroReceta(value); }
  trackConsumo(_index: number, item: ConsumoReceta): number { return item.idConsumo; }
}
