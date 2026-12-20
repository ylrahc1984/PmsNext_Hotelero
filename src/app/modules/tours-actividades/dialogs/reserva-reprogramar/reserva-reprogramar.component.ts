import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ActividadAgendaReservaDto, ActividadAgendaSesionDto } from '../../models/actividad-agenda.models';

@Component({
  selector: 'app-actividad-reserva-reprogramar',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './reserva-reprogramar.component.html',
  styleUrls: ['./reserva-reprogramar.component.scss']
})
export class ReservaReprogramarComponent {
  @Input() open = false;
  @Input() reserva: ActividadAgendaReservaDto | null = null;
  @Input() origen: ActividadAgendaSesionDto | null = null;
  @Input() destino: ActividadAgendaSesionDto | null = null;
  @Input() saving = false;
  @Input() loading = false;
  @Input() blocked = false;
  @Input() error = '';
  @Output() cancelled = new EventEmitter<void>();
  @Output() refresh = new EventEmitter<void>();
  @Output() confirm = new EventEmitter<void>();
}
