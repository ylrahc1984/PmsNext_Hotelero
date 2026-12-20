import { SimpleChange } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { ActividadReservaHistorialEventoDto } from '../../models/actividad-reserva-consulta.models';
import { ActividadReservaConsultaService } from '../../services/actividad-reserva-consulta.service';
import { ReservaHistorialComponent } from './reserva-historial.component';

describe('ReservaHistorialComponent', () => {
  const evento = (idEvento: number, tipoEvento: string, fechaEvento: string) => ({ idEvento, tipoEvento, fechaEvento,
    participantesAnterior: null, participantesNuevo: null } as ActividadReservaHistorialEventoDto);
  it('consulta al abrir, ordena una copia y distingue los cuatro eventos y desconocidos', () => {
    const respuesta = new Subject<ActividadReservaHistorialEventoDto[]>();
    const consultarHistorial = jasmine.createSpy().and.returnValue(respuesta.asObservable());
    TestBed.configureTestingModule({ providers: [{ provide: ActividadReservaConsultaService, useValue: { consultarHistorial } }] });
    const component = TestBed.runInInjectionContext(() => new ReservaHistorialComponent());
    component.open = true; component.idReserva = 7;
    component.ngOnChanges({ open: new SimpleChange(false, true, true) });
    expect(consultarHistorial).toHaveBeenCalledOnceWith(7);
    const source = [evento(1, 'CREACION', '2026-12-01T08:00:00'), evento(2, 'MODIFICACION', '2026-12-02T08:00:00'),
      evento(3, 'REPROGRAMACION', '2026-12-03T08:00:00'), evento(4, 'CANCELACION', '2026-12-04T08:00:00'), evento(5, 'OTRO', '2026-12-05T08:00:00')];
    respuesta.next(source);
    expect(component.eventos().map(x => x.idEvento)).toEqual([5, 4, 3, 2, 1]);
    expect(source[0].idEvento).toBe(1);
    expect(component.etiqueta('CREACION')).toBe('Creación');
    expect(component.etiqueta('MODIFICACION')).toBe('Modificación');
    expect(component.etiqueta('REPROGRAMACION')).toBe('Reprogramación');
    expect(component.etiqueta('CANCELACION')).toBe('Cancelación');
    expect(component.etiqueta('OTRO')).toBe('Movimiento');
    expect(component.cambioParticipantes({ participantesAnterior: 2, participantesNuevo: 2 } as ActividadReservaHistorialEventoDto)).toBeFalse();
  });
  it('permite reintentar tras un error y muestra un historial vacío sin inventar eventos', () => {
    const first = new Subject<ActividadReservaHistorialEventoDto[]>();
    const second = new Subject<ActividadReservaHistorialEventoDto[]>();
    const consultarHistorial = jasmine.createSpy().and.returnValues(first.asObservable(), second.asObservable());
    TestBed.configureTestingModule({ providers: [{ provide: ActividadReservaConsultaService, useValue: { consultarHistorial } }] });
    const component = TestBed.runInInjectionContext(() => new ReservaHistorialComponent());
    component.open = true; component.idReserva = 7;
    component.ngOnChanges({ open: new SimpleChange(false, true, true) });
    first.error(new Error('red'));
    expect(component.error()).toContain('No se pudo consultar');
    component.cargar(); second.next([]);
    expect(component.error()).toBe('');
    expect(component.eventos()).toEqual([]);
  });
});
