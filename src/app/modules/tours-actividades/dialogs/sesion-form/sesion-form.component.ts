import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { ActividadSesionDto, ActividadSesionModificar } from '../../models/actividad-sesion.models';

const capacidadValida: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = Number(control.value);
  return Number.isInteger(value) && value >= 1 && value <= 32767 ? null : { capacidad: true };
};

@Component({
  selector: 'app-actividad-sesion-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './sesion-form.component.html',
  styleUrls: ['./sesion-form.component.scss']
})
export class SesionFormComponent implements OnChanges {
  private readonly fb = inject(FormBuilder);

  @Input() open = false;
  @Input() selected: ActividadSesionDto | null = null;
  @Input() loading = false;
  @Input() saving = false;
  @Input() error = '';
  @Output() cancelled = new EventEmitter<void>();
  @Output() save = new EventEmitter<ActividadSesionModificar>();

  readonly form = this.fb.nonNullable.group({
    capacidad: [1, [Validators.required, capacidadValida]],
    observaciones: ['', Validators.maxLength(500)]
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open'] && this.open) this.form.reset({ capacidad: 1, observaciones: '' });
    if (changes['selected'] && this.selected) this.form.reset({
      capacidad: this.selected.capacidad,
      observaciones: this.selected.observaciones ?? ''
    });
  }

  get capacidadInsuficiente(): boolean {
    return !!this.selected && Number(this.form.controls.capacidad.value) < this.selected.participantesReservados;
  }

  get puedeGuardar(): boolean {
    return !!this.selected && !this.loading && !this.saving && this.form.valid && !this.capacidadInsuficiente &&
      (this.selected.estado === 'ACT' || this.selected.estado === 'CER');
  }

  invalido(campo: 'capacidad' | 'observaciones'): boolean {
    const control = this.form.controls[campo];
    return control.invalid && (control.touched || control.dirty);
  }

  guardar(): void {
    if (this.loading || this.saving || !this.selected) return;
    this.form.markAllAsTouched();
    if (!this.puedeGuardar) return;
    const value = this.form.getRawValue();
    this.save.emit({ capacidad: Number(value.capacidad), observaciones: value.observaciones.trim() || null });
  }
}
