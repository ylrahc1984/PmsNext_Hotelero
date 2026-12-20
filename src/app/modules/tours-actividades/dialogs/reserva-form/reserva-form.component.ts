import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { ActividadAgendaHospedajeDto, ActividadAgendaSesionDto } from '../../models/actividad-agenda.models';

export interface DatosNuevaReserva {
  participantes: number;
  observaciones: string | null;
}

export const enteroValido: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = Number(control.value);
  return Number.isInteger(value) && value >= 1 && value <= 32767 ? null : { entero: true };
};

@Component({
  selector: 'app-actividad-reserva-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './reserva-form.component.html',
  styleUrls: ['./reserva-form.component.scss']
})
export class ReservaFormComponent implements OnChanges {
  private readonly fb = inject(FormBuilder);

  @Input() open = false;
  @Input() hospedaje: ActividadAgendaHospedajeDto | null = null;
  @Input() sesion: ActividadAgendaSesionDto | null = null;
  @Input() loading = false;
  @Input() saving = false;
  @Input() blocked = false;
  @Input() error = '';
  @Output() cancelled = new EventEmitter<void>();
  @Output() refresh = new EventEmitter<void>();
  @Output() save = new EventEmitter<DatosNuevaReserva>();

  readonly form = this.fb.nonNullable.group({
    participantes: [1, [Validators.required, enteroValido]],
    observaciones: ['', Validators.maxLength(500)]
  });

  get maximo(): number {
    return Math.max(0, Math.min(this.hospedaje?.totalHuespedes ?? 0, this.sesion?.cuposDisponibles ?? 0, 32767));
  }

  get cantidadActual(): number { return Number(this.form.controls.participantes.value); }

  get participantesInvalidos(): boolean {
    const cantidad = Number(this.form.controls.participantes.value);
    return !Number.isInteger(cantidad) || cantidad < 1 || cantidad > this.maximo;
  }

  get puedeGuardar(): boolean {
    return !!this.hospedaje && !!this.sesion && this.sesion.permiteReservas &&
      !this.loading && !this.saving && !this.blocked && this.maximo >= 1 &&
      this.form.valid && !this.participantesInvalidos;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open'] && this.open) {
      this.form.reset({ participantes: this.maximo, observaciones: '' });
    }
  }

  ajustar(delta: number): void {
    if (this.saving || this.loading || this.blocked) return;
    const value = Number(this.form.controls.participantes.value);
    const siguiente = (Number.isInteger(value) ? value : 0) + delta;
    if (siguiente >= 1 && siguiente <= this.maximo) this.form.controls.participantes.setValue(siguiente);
  }

  guardar(): void {
    if (this.saving || this.loading) return;
    this.form.markAllAsTouched();
    if (!this.puedeGuardar) return;
    const value = this.form.getRawValue();
    this.save.emit({ participantes: Number(value.participantes), observaciones: value.observaciones.trim() || null });
  }
}
