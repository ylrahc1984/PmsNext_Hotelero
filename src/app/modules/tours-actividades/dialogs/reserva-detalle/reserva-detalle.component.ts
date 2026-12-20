import { CommonModule } from '@angular/common';
import { Component, DestroyRef, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActividadReservaConsultaDto } from '../../models/actividad-reserva-consulta.models';
import { ActividadReservaConsultaService } from '../../services/actividad-reserva-consulta.service';

@Component({ selector: 'app-actividad-reserva-detalle', standalone: true, imports: [CommonModule],
  templateUrl: './reserva-detalle.component.html', styleUrls: ['./reserva-detalle.component.scss'] })
export class ReservaDetalleComponent implements OnChanges {
  private readonly consulta = inject(ActividadReservaConsultaService);
  private readonly destroyRef = inject(DestroyRef);
  private requestId = 0;
  @Input() open = false;
  @Input() idReserva: number | null = null;
  @Output() closed = new EventEmitter<void>();
  @Output() history = new EventEmitter<{ idReserva: number; motivoCancelacion: string | null }>();
  readonly detalle = signal<ActividadReservaConsultaDto | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.open) { ++this.requestId; this.detalle.set(null); this.loading.set(false); return; }
    if ((changes['open'] || changes['idReserva']) && this.idReserva !== null) this.cargar();
  }
  cargar(): void {
    if (!this.open || this.idReserva === null) return;
    const id = ++this.requestId;
    this.detalle.set(null); this.loading.set(true); this.error.set('');
    this.consulta.consultarDetalle(this.idReserva).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: detalle => {
        if (id !== this.requestId) return;
        if (!detalle || detalle.idReserva !== this.idReserva) this.error.set('El detalle de la reserva no corresponde a la selección actual.');
        else this.detalle.set(detalle);
        this.loading.set(false);
      },
      error: () => { if (id !== this.requestId) return; this.error.set('No se pudo consultar el detalle. Intente nuevamente.'); this.loading.set(false); }
    });
  }
  texto(value: string | number | null | undefined): string { return value === null || value === undefined || value === '' ? 'No disponible' : String(value); }
  verHistorial(): void {
    if (this.idReserva !== null) this.history.emit({ idReserva: this.idReserva, motivoCancelacion: this.detalle()?.motivoCancelacion ?? null });
  }
}
