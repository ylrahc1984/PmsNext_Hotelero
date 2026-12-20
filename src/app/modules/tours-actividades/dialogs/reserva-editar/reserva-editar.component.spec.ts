import { SimpleChange } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActividadAgendaSesionDto } from '../../models/actividad-agenda.models';
import { ActividadReservaDto } from '../../models/actividad-reserva.models';
import { ReservaEditarComponent } from './reserva-editar.component';

describe('ReservaEditarComponent', () => {
  let form: ReservaEditarComponent;
  const sesion = (estadoSesion: 'ACT' | 'CER', reservados: number, capacidad: number) => ({
    estadoSesion, participantesReservados: reservados, capacidad, haIniciado: false
  }) as ActividadAgendaSesionDto;
  const detalle = (totalHuespedes: number | null, participantes = 3) => ({
    estado: 'CON', totalHuespedes, participantes, observaciones: 'Original'
  }) as ActividadReservaDto;

  beforeEach(() => {
    form = TestBed.runInInjectionContext(() => new ReservaEditarComponent());
    form.open = true;
    form.ngOnChanges({ open: new SimpleChange(false, true, true) });
  });

  it('incluye sus propios participantes al calcular capacidad y conserva el borrador al refrescar', () => {
    form.sesion = sesion('ACT', 8, 10);
    form.detalle = detalle(7);
    form.ngOnChanges({ detalle: new SimpleChange(null, form.detalle, false) });
    expect(form.maximo).toBe(5);
    form.form.controls.participantes.setValue(5);
    form.detalle = detalle(7);
    form.ngOnChanges({ detalle: new SimpleChange(null, form.detalle, false) });
    expect(form.form.controls.participantes.value).toBe(5);
    form.form.controls.participantes.setValue(6);
    expect(form.puedeGuardar).toBeFalse();
  });

  it('permite reducir en sesión cerrada e impide incrementar', () => {
    form.sesion = sesion('CER', 7, 10);
    form.detalle = detalle(6, 3);
    form.ngOnChanges({ detalle: new SimpleChange(null, form.detalle, false) });
    expect(form.maximo).toBe(3);
    form.form.controls.participantes.setValue(2);
    expect(form.puedeGuardar).toBeTrue();
    form.form.controls.participantes.setValue(4);
    expect(form.puedeGuardar).toBeFalse();
  });

  it('bloquea edición si hay sobrecapacidad o total hotelero inconsistente', () => {
    form.sesion = sesion('ACT', 12, 10);
    form.detalle = detalle(4);
    form.ngOnChanges({ detalle: new SimpleChange(null, form.detalle, false) });
    expect(form.maximo).toBe(1);
    expect(form.puedeGuardar).toBeFalse();
    form.detalle = detalle(null);
    expect(form.maximo).toBe(0);
    expect(form.puedeGuardar).toBeFalse();
    form.detalle = detalle(2);
    expect(form.maximo).toBe(0);
    expect(form.puedeGuardar).toBeFalse();
  });
});
