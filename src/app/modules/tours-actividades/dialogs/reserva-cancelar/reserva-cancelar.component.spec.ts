import { SimpleChange } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActividadAgendaReservaDto, ActividadAgendaSesionDto } from '../../models/actividad-agenda.models';
import { ReservaCancelarComponent } from './reserva-cancelar.component';

describe('ReservaCancelarComponent', () => {
  it('exige motivo, recorta espacios y mantiene el texto al recibir un error', () => {
    const form = TestBed.runInInjectionContext(() => new ReservaCancelarComponent());
    form.open = true;
    form.reserva = { estadoReserva: 'CON' } as ActividadAgendaReservaDto;
    form.sesion = { haIniciado: false } as ActividadAgendaSesionDto;
    form.ngOnChanges({ open: new SimpleChange(false, true, true) });
    spyOn(form.confirm, 'emit');
    form.form.controls.motivo.setValue('   ');
    form.confirmar();
    expect(form.confirm.emit).not.toHaveBeenCalled();
    form.form.controls.motivo.setValue('  Solicitud del huésped  ');
    form.confirmar();
    expect(form.confirm.emit).toHaveBeenCalledOnceWith('Solicitud del huésped');
    form.blocked = true;
    form.error = 'Actualice la agenda';
    form.ngOnChanges({ error: new SimpleChange('', form.error, false) });
    expect(form.form.controls.motivo.value).toBe('  Solicitud del huésped  ');
    form.form.controls.motivo.setValue('x'.repeat(501));
    expect(form.puedeConfirmar).toBeFalse();
  });
});
