import { CommonModule } from '@angular/common';
import { DestroyRef, Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActividadReservaHistorialEventoDto } from '../../models/actividad-reserva-consulta.models';
import { ActividadReservaConsultaService } from '../../services/actividad-reserva-consulta.service';

@Component({ selector: 'app-actividad-reserva-historial', standalone: true, imports: [CommonModule],
  templateUrl: './reserva-historial.component.html', styleUrls: ['./reserva-historial.component.scss'] })
export class ReservaHistorialComponent implements OnChanges {
  private readonly consulta = inject(ActividadReservaConsultaService);
  private readonly destroyRef = inject(DestroyRef);
  private requestId = 0;
  @Input() open = false;
  @Input() idReserva: number | null = null;
  @Input() motivoCancelacion: string | null = null;
  @Output() closed = new EventEmitter<void>();
  readonly eventos = signal<ActividadReservaHistorialEventoDto[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.open) { ++this.requestId; this.eventos.set([]); this.loading.set(false); return; }
    if ((changes['open'] || changes['idReserva']) && this.idReserva !== null) this.cargar();
  }
  cargar(): void {
    if (!this.open || this.idReserva === null) return;
    const id = ++this.requestId;
    this.loading.set(true); this.error.set(''); this.eventos.set([]);
    this.consulta.consultarHistorial(this.idReserva).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: eventos => {
        if (id !== this.requestId) return;
        if (!Array.isArray(eventos)) { this.error.set('El historial devolvió un formato no reconocido.'); this.loading.set(false); return; }
        this.eventos.set([...eventos].sort((a, b) => b.fechaEvento.localeCompare(a.fechaEvento) || b.idEvento - a.idEvento));
        this.loading.set(false);
      },
      error: () => { if (id !== this.requestId) return; this.error.set('No se pudo consultar el historial. Intente nuevamente.'); this.loading.set(false); }
    });
  }
  etiqueta(tipo: string): string {
    return ({ CREACION: 'Creación', MODIFICACION: 'Modificación', REPROGRAMACION: 'Reprogramación', CANCELACION: 'Cancelación' } as Record<string, string>)[tipo] ?? 'Movimiento';
  }
  icono(tipo: string): string {
    return ({ CREACION: 'icon-plus-circle', MODIFICACION: 'icon-edit-2', REPROGRAMACION: 'icon-calendar', CANCELACION: 'icon-x-circle' } as Record<string, string>)[tipo] ?? 'icon-info';
  }
  texto(value: string | number | null | undefined): string { return value === null || value === undefined || value === '' ? 'No disponible' : String(value); }
  cambioParticipantes(item: ActividadReservaHistorialEventoDto): boolean {
    return item.participantesAnterior !== null && item.participantesNuevo !== null && item.participantesAnterior !== item.participantesNuevo;
  }
}
