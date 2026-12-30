import { CommonModule } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SimulacionReceta } from '../produccion-recetas.models';
import { importeReceta } from './preparacion-format';
import { normalizePmsDateDDMMYYYY } from 'src/app/core/utils/pms-date.util';

@Component({ selector: 'app-etapa-confirmacion', imports: [CommonModule, FormsModule], templateUrl: './etapa-confirmacion.component.html', styleUrl: './preparacion-secciones.scss' })
export class EtapaConfirmacionComponent {
  readonly simulacion = input.required<SimulacionReceta>();
  readonly puntoVenta = input.required<string>();
  readonly nombre = input.required<string>();
  readonly fecha = input.required<string>();
  readonly moneda = input('');
  readonly descripcion = input('');
  readonly aceptarAdvertencias = input(false);
  readonly permitirSinDescargo = input(false);
  readonly descripcionChange = output<string>();
  readonly aceptarAdvertenciasChange = output<boolean>();
  readonly permitirSinDescargoChange = output<boolean>();
  readonly revisarIncidencias = output<void>();
  importe(value: number | null): string { return importeReceta(value, this.moneda(), 8); }
  fechaVisible(): string { return normalizePmsDateDDMMYYYY(this.fecha()); }
}
