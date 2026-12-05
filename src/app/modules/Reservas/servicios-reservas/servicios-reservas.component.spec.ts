import { TestBed } from '@angular/core/testing';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { ReservaServicios } from '../models/reporte-arribos.model';
import { ReservaTagsService } from '../services/reserva-tags.service';
import { ReporteArribosService } from '../services/reporte-arribos.service';
import { ServiciosReservasComponent } from './servicios-reservas.component';

describe('ServiciosReservasComponent: detalle de etiquetas', () => {
  const reserva: ReservaServicios = {
    reservaId: 'EE260160851', reservaDescripcion: 'Reserva de prueba',
    fechaIngreso: '2026-12-05', fechaSalida: '2026-12-07', estadoReserva: 'CCR',
    observacionReserva: '', nombreAgencia: 'Agencia de prueba', codigoPlan: 'PLAN',
    totalNoches: 2, agenciaId: 'AG01', cantidadAdultos: 2, cantidadNinos: 0,
    totalHuespedes: 2, servicios: [], tags: [{
      idCategoria: 1, categoria: 'Operación', ordenCategoria: 1, idTag: 7,
      nombre: 'Atención especial', descripcion: 'Preparar la habitación antes de la llegada.',
      color: '#DDEEFF', icono: 'tag', prioridad: 1, esAlerta: true,
      observacion: 'Confirmar con recepción.', tipoAsignacion: 'MANUAL'
    }]
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ServiciosReservasComponent],
      providers: [
        { provide: OperationalDateService, useValue: { operationalDate: () => '05/12/2026' } },
        { provide: ReporteArribosService, useValue: {} },
        { provide: ReservaTagsService, useValue: {} },
        { provide: ToastService, useValue: {} }
      ]
    }).compileComponents();
  });

  it('abre y cierra el detalle de un tag desde el listado', () => {
    const fixture = TestBed.createComponent(ServiciosReservasComponent);
    fixture.componentInstance.reservas.set([reserva]);
    fixture.componentInstance.hasSearched.set(true);
    fixture.detectChanges();

    const tag = fixture.nativeElement.querySelector('.reservation-row .reservation-tag--button') as HTMLButtonElement;
    expect(tag).toBeTruthy();
    tag.click();
    fixture.detectChanges();

    const modal = fixture.nativeElement.querySelector('.tag-details-modal--compact') as HTMLElement;
    expect(modal).toBeTruthy();
    expect(modal.textContent).toContain('Preparar la habitación antes de la llegada.');
    expect(modal.textContent).toContain('Confirmar con recepción.');
    expect(modal.textContent).toContain('Reserva EE260160851');

    (modal.querySelector('button[aria-label="Cerrar detalle de etiquetas"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.tag-details-modal')).toBeNull();
  });
});
