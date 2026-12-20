import { SimpleChange } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActividadAgendaHospedajeDto, ActividadAgendaSesionDto } from '../../models/actividad-agenda.models';
import { ReservaFormComponent } from './reserva-form.component';

describe('ReservaFormComponent', () => {
  const hospedaje = { codReserva: 'HT1', idDesglose: '0001', totalHuespedes: 4,
    adultos: 3, ninos: 1 } as ActividadAgendaHospedajeDto;
  const sesion = { idSesion: 10, cuposDisponibles: 3, permiteReservas: true } as ActividadAgendaSesionDto;
  let form: ReservaFormComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    form = TestBed.runInInjectionContext(() => new ReservaFormComponent());
    form.hospedaje = hospedaje;
    form.sesion = sesion;
    form.open = true;
    form.ngOnChanges({ open: new SimpleChange(false, true, true) });
  });

  it('inicializa participantes al mínimo de huéspedes, cupos y 32767', () => {
    expect(form.maximo).toBe(3);
    expect(form.form.controls.participantes.value).toBe(3);
    form.sesion = { ...sesion, cuposDisponibles: 1 };
    expect(form.maximo).toBe(1);
    expect(form.form.controls.participantes.value).toBe(3);
    expect(form.puedeGuardar).toBeFalse();
  });

  it('valida enteros, límites, observaciones y emite solo campos editables', () => {
    spyOn(form.save, 'emit');
    form.form.controls.participantes.setValue(0);
    form.guardar();
    expect(form.save.emit).not.toHaveBeenCalled();
    form.form.controls.participantes.setValue(2.5);
    expect(form.puedeGuardar).toBeFalse();
    form.form.controls.participantes.setValue(2);
    form.form.controls.observaciones.setValue('x'.repeat(501));
    expect(form.puedeGuardar).toBeFalse();
    form.form.controls.observaciones.setValue('  Familiar  ');
    form.guardar();
    expect(form.save.emit).toHaveBeenCalledWith({ participantes: 2, observaciones: 'Familiar' });
  });

  it('permite incremento manual y bloquea guardado sin cupos o durante escritura', () => {
    form.form.controls.participantes.setValue(1);
    form.ajustar(1);
    expect(form.form.controls.participantes.value).toBe(2);
    form.saving = true;
    expect(form.puedeGuardar).toBeFalse();
    form.saving = false;
    form.sesion = { ...sesion, cuposDisponibles: 0, permiteReservas: false };
    expect(form.puedeGuardar).toBeFalse();
  });
});
