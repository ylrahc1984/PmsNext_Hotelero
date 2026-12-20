import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActividadAgendaReservaDto, ActividadAgendaSesionDto } from '../../models/actividad-agenda.models';

@Component({
  selector: 'app-actividad-reserva-cancelar',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './reserva-cancelar.component.html',
  styleUrls: ['./reserva-cancelar.component.scss']
})
export class ReservaCancelarComponent implements OnChanges {
  private readonly fb = inject(FormBuilder);
  @Input() open = false;
  @Input() reserva: ActividadAgendaReservaDto | null = null;
  @Input() sesion: ActividadAgendaSesionDto | null = null;
  @Input() saving = false;
  @Input() loading = false;
  @Input() blocked = false;
  @Input() error = '';
  @Output() cancelled = new EventEmitter<void>();
  @Output() refresh = new EventEmitter<void>();
  @Output() confirm = new EventEmitter<string>();

  readonly form = this.fb.nonNullable.group({ motivo: ['', [Validators.required, Validators.maxLength(500), Validators.pattern(/\S/)]] });
  get puedeConfirmar(): boolean {
    return !!this.reserva && !!this.sesion && this.reserva.estadoReserva === 'CON' && !this.sesion.haIniciado &&
      !this.saving && !this.loading && !this.blocked && this.form.valid && !!this.form.controls.motivo.value.trim();
  }
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open'] && this.open) this.form.reset({ motivo: '' });
  }
  confirmar(): void {
    this.form.markAllAsTouched();
    if (this.puedeConfirmar) this.confirm.emit(this.form.controls.motivo.value.trim());
  }
}
