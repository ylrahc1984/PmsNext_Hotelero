import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { ActividadHorarioCrear, ActividadHorarioDto, ActividadHorarioModificar } from '../../models/actividad-horario.models';
import { ActividadServicioDto } from '../../models/actividad-servicio.models';

type Dia = 'lunes' | 'martes' | 'miercoles' | 'jueves' | 'viernes' | 'sabado' | 'domingo';
const DIAS: readonly { key: Dia; nombre: string }[] = [
  { key: 'lunes', nombre: 'Lunes' }, { key: 'martes', nombre: 'Martes' },
  { key: 'miercoles', nombre: 'Miércoles' }, { key: 'jueves', nombre: 'Jueves' },
  { key: 'viernes', nombre: 'Viernes' }, { key: 'sabado', nombre: 'Sábado' },
  { key: 'domingo', nombre: 'Domingo' }
];

function segundos(hora: string): number | null {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(hora);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3] ?? '0');
  return h < 24 && m < 60 && s < 60 ? h * 3600 + m * 60 + s : null;
}

function horaApi(hora: string): string { return hora.length === 5 ? `${hora}:00` : hora; }

const horaValida: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  segundos(control.value) === null ? { hora: true } : null;
const capacidadValida: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const value = Number(control.value);
  return Number.isInteger(value) && value >= 1 && value <= 32767 ? null : { capacidad: true };
};
const intervaloValido: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const inicio = segundos(control.get('horaInicio')?.value ?? '');
  const fin = segundos(control.get('horaFin')?.value ?? '');
  return inicio !== null && fin !== null && fin <= inicio ? { intervalo: true } : null;
};
const diasValidos: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  DIAS.some(dia => control.get(dia.key)?.value === true) ? null : { dias: true };

@Component({
  selector: 'app-actividad-horario-form',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './horario-form.component.html',
  styleUrls: ['./horario-form.component.scss']
})
export class HorarioFormComponent implements OnChanges {
  private readonly fb = inject(FormBuilder);

  @Input() open = false;
  @Input() editing = false;
  @Input() service: ActividadServicioDto | null = null;
  @Input() selected: ActividadHorarioDto | null = null;
  @Input() loading = false;
  @Input() saving = false;
  @Input() error = '';
  @Output() cancelled = new EventEmitter<void>();
  @Output() save = new EventEmitter<ActividadHorarioCrear | ActividadHorarioModificar>();

  readonly dias = DIAS;
  readonly form = this.fb.nonNullable.group({
    horaInicio: ['', [Validators.required, horaValida]],
    horaFin: ['', [Validators.required, horaValida]],
    capacidad: [1, [Validators.required, capacidadValida]],
    lunes: [true], martes: [true], miercoles: [true], jueves: [true],
    viernes: [true], sabado: [true], domingo: [true], activo: [true]
  }, { validators: [intervaloValido, diasValidos] });

  get duracionVisual(): string {
    const inicio = segundos(this.form.controls.horaInicio.value);
    const fin = segundos(this.form.controls.horaFin.value);
    return inicio !== null && fin !== null && fin > inicio
      ? `${Math.floor((fin - inicio) / 60)} min${(fin - inicio) % 60 ? ` ${(fin - inicio) % 60} s` : ''}` : '—';
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open'] && this.open && !this.editing) this.form.reset(this.valoresIniciales());
    if (changes['selected'] && this.selected) {
      const item = this.selected;
      this.form.reset({
        horaInicio: item.horaInicio, horaFin: item.horaFin, capacidad: item.capacidad,
        lunes: item.lunes, martes: item.martes, miercoles: item.miercoles,
        jueves: item.jueves, viernes: item.viernes, sabado: item.sabado,
        domingo: item.domingo, activo: item.activo
      });
    }
  }

  sugerirFin(): void {
    if (this.editing || this.form.controls.horaFin.dirty || !this.service) return;
    const inicio = segundos(this.form.controls.horaInicio.value);
    const fin = inicio === null ? null : inicio + this.service.duracionMinutos * 60;
    if (fin === null || fin >= 86400) {
      this.form.controls.horaFin.setValue('');
      return;
    }
    const hh = String(Math.floor(fin / 3600)).padStart(2, '0');
    const mm = String(Math.floor((fin % 3600) / 60)).padStart(2, '0');
    const ss = String(fin % 60).padStart(2, '0');
    this.form.controls.horaFin.setValue(`${hh}:${mm}:${ss}`);
  }

  seleccionarDias(tipo: 'todos' | 'semana' | 'fin'): void {
    DIAS.forEach((dia, index) => this.form.controls[dia.key].setValue(
      tipo === 'todos' || (tipo === 'semana' ? index < 5 : index >= 5)
    ));
    this.form.markAsDirty();
  }

  invalido(campo: 'horaInicio' | 'horaFin' | 'capacidad'): boolean {
    const control = this.form.controls[campo];
    return control.invalid && (control.touched || control.dirty);
  }

  guardar(): void {
    if (this.saving || this.loading || !this.service || (this.editing && !this.selected)) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    const payload: ActividadHorarioModificar = {
      horaInicio: horaApi(value.horaInicio), horaFin: horaApi(value.horaFin), capacidad: Number(value.capacidad),
      lunes: value.lunes, martes: value.martes, miercoles: value.miercoles,
      jueves: value.jueves, viernes: value.viernes, sabado: value.sabado, domingo: value.domingo
    };
    this.save.emit(this.editing ? payload : { ...payload, idServicio: this.service.idServicio, activo: value.activo });
  }

  private valoresIniciales() {
    return {
      horaInicio: '', horaFin: '', capacidad: this.service?.capacidadDefault ?? 1,
      lunes: true, martes: true, miercoles: true, jueves: true,
      viernes: true, sabado: true, domingo: true, activo: true
    };
  }
}
