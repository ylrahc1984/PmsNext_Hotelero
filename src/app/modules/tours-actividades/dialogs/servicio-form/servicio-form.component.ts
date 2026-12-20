import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import {
  ActividadServicioCrear, ActividadServicioDto, ActividadServicioModificar
} from '../../models/actividad-servicio.models';

interface ActividadIcono {
  id: string;
  nombre: string;
  clase: string;
}

export const ACTIVIDAD_ICONOS: readonly ActividadIcono[] = [
  { id: 'general', nombre: 'General', clase: 'icon-grid' },
  { id: 'forest', nombre: 'Naturaleza', clase: 'icon-feather' },
  { id: 'hiking', nombre: 'Caminatas', clase: 'icon-map' },
  { id: 'sun', nombre: 'Diurnas', clase: 'icon-sun' },
  { id: 'moon', nombre: 'Nocturnas', clase: 'icon-moon' },
  { id: 'spa', nombre: 'Spa', clase: 'icon-heart' },
  { id: 'yoga', nombre: 'Yoga', clase: 'icon-wind' },
  { id: 'coffee', nombre: 'Café', clase: 'icon-droplet' },
  { id: 'pool', nombre: 'Piscina', clase: 'icon-life-buoy' },
  { id: 'cycling', nombre: 'Ciclismo', clase: 'icon-activity' },
  { id: 'gastronomy', nombre: 'Gastronomía', clase: 'icon-shopping-cart' },
  { id: 'water', nombre: 'Acuáticas', clase: 'icon-anchor' }
];

export function actividadIconoClase(id: string | null | undefined): string {
  return ACTIVIDAD_ICONOS.find((icono) => icono.id === id)?.clase ?? 'icon-grid';
}

const enteroEnRango = (minimo: number, maximo: number): ValidatorFn =>
  (control: AbstractControl): ValidationErrors | null => {
    const value = Number(control.value);
    return Number.isInteger(value) && value >= minimo && value <= maximo ? null : { enteroEnRango: true };
  };

@Component({
  selector: 'app-actividad-servicio-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './servicio-form.component.html',
  styleUrls: ['./servicio-form.component.scss']
})
export class ActividadServicioFormComponent implements OnChanges {
  private readonly fb = inject(FormBuilder);

  @Input() open = false;
  @Input() editing = false;
  @Input() selected: ActividadServicioDto | null = null;
  @Input() loading = false;
  @Input() saving = false;
  @Input() error = '';
  @Output() cancelled = new EventEmitter<void>();
  @Output() save = new EventEmitter<ActividadServicioCrear | ActividadServicioModificar>();

  readonly iconos = ACTIVIDAD_ICONOS;
  readonly form = this.fb.nonNullable.group({
    codigo: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(20)]],
    nombre: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)]],
    descripcion: ['', Validators.maxLength(500)],
    duracionMinutos: [1, [Validators.required, enteroEnRango(1, 32767)]],
    capacidadDefault: [1, [Validators.required, enteroEnRango(1, 32767)]],
    icono: ['', Validators.maxLength(100)],
    orden: [0, [Validators.required, enteroEnRango(0, 32767)]],
    activo: [true]
  });

  get editando(): boolean { return this.editing; }
  get iconoVistaPrevia(): string { return actividadIconoClase(this.form.controls.icono.value); }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open'] && this.open && !this.selected) this.form.reset(this.valorInicial());
    if (changes['selected'] && this.selected) {
      this.form.reset({
        codigo: this.selected.codigo,
        nombre: this.selected.nombre,
        descripcion: this.selected.descripcion ?? '',
        duracionMinutos: this.selected.duracionMinutos,
        capacidadDefault: this.selected.capacidadDefault,
        icono: this.selected.icono ?? '',
        orden: this.selected.orden,
        activo: this.selected.activo
      });
    }
  }

  isInvalid(campo: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[campo];
    return control.invalid && (control.touched || control.dirty);
  }

  seleccionarIcono(id: string): void {
    this.form.controls.icono.setValue(id);
    this.form.controls.icono.markAsDirty();
  }

  normalizarCodigo(): void {
    const control = this.form.controls.codigo;
    control.setValue(control.value.trim().toUpperCase());
  }

  guardar(): void {
    if (this.saving || this.loading || (this.editando && !this.selected)) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    const value = this.form.getRawValue();
    const payload: ActividadServicioModificar = {
      codigo: value.codigo.trim().toUpperCase(),
      nombre: value.nombre.trim(),
      descripcion: value.descripcion.trim() || null,
      duracionMinutos: Number(value.duracionMinutos),
      capacidadDefault: Number(value.capacidadDefault),
      icono: value.icono.trim() || null,
      orden: Number(value.orden)
    };
    if (!payload.codigo || !payload.nombre) return;
    this.save.emit(this.editando ? payload : { ...payload, activo: value.activo });
  }

  private valorInicial() {
    return {
      codigo: '', nombre: '', descripcion: '', duracionMinutos: 1,
      capacidadDefault: 1, icono: '', orden: 0, activo: true
    };
  }
}
