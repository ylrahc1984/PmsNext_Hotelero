import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActividadAgendaReservaDto, ActividadAgendaSesionDto } from '../../models/actividad-agenda.models';
import { ActividadReservaDto, ActividadReservaModificar } from '../../models/actividad-reserva.models';
import { enteroValido } from '../reserva-form/reserva-form.component';

@Component({
  selector: 'app-actividad-reserva-editar',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './reserva-editar.component.html',
  styleUrls: ['./reserva-editar.component.scss']
})
export class ReservaEditarComponent implements OnChanges {
  private readonly fb = inject(FormBuilder);
  private initialized = false;

  @Input() open = false;
  @Input() reserva: ActividadAgendaReservaDto | null = null;
  @Input() detalle: ActividadReservaDto | null = null;
  @Input() sesion: ActividadAgendaSesionDto | null = null;
  @Input() loading = false;
  @Input() saving = false;
  @Input() blocked = false;
  @Input() error = '';
  @Output() cancelled = new EventEmitter<void>();
  @Output() refresh = new EventEmitter<void>();
  @Output() save = new EventEmitter<ActividadReservaModificar>();

  readonly form = this.fb.nonNullable.group({
    participantes: [1, [Validators.required, enteroValido]],
    observaciones: ['', Validators.maxLength(500)]
  });

  get totalHuespedesValido(): boolean {
    return this.detalle?.totalHuespedes !== null && this.detalle?.totalHuespedes !== undefined &&
      Number.isInteger(this.detalle.totalHuespedes) && this.detalle.totalHuespedes >= this.detalle.participantes &&
      this.detalle.participantes >= 1;
  }

  get capacidadParaReserva(): number {
    return this.sesion && this.detalle
      ? this.sesion.capacidad - this.sesion.participantesReservados + this.detalle.participantes : 0;
  }

  get maximo(): number {
    if (!this.totalHuespedesValido || !this.detalle || !this.sesion) return 0;
    const base = Math.min(this.detalle.totalHuespedes!, this.capacidadParaReserva, 32767);
    return Math.max(0, this.sesion.estadoSesion === 'CER' ? Math.min(base, this.detalle.participantes) : base);
  }

  get participantesInvalidos(): boolean {
    const value = Number(this.form.controls.participantes.value);
    return !Number.isInteger(value) || value < 1 || value > this.maximo;
  }

  get puedeGuardar(): boolean {
    return !!this.detalle && !!this.sesion && this.detalle.estado === 'CON' &&
      (this.sesion.estadoSesion === 'ACT' || this.sesion.estadoSesion === 'CER') &&
      !this.sesion.haIniciado && !this.loading && !this.saving && !this.blocked &&
      this.form.valid && !this.participantesInvalidos;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open'] && this.open) {
      this.initialized = false;
      this.form.reset({ participantes: 1, observaciones: '' });
    }
    if (this.detalle && !this.initialized) {
      this.form.reset({ participantes: this.detalle.participantes, observaciones: this.detalle.observaciones ?? '' });
      this.initialized = true;
    }
  }

  guardar(): void {
    if (this.saving || this.loading) return;
    this.form.markAllAsTouched();
    if (!this.puedeGuardar) return;
    const value = this.form.getRawValue();
    this.save.emit({ participantes: Number(value.participantes), observaciones: value.observaciones.trim() || null });
  }
}
