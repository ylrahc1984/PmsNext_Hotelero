import { SimpleChange } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { ActividadReservaConsultaDto } from '../../models/actividad-reserva-consulta.models';
import { ActividadReservaConsultaService } from '../../services/actividad-reserva-consulta.service';
import { ReservaDetalleComponent } from './reserva-detalle.component';

describe('ReservaDetalleComponent', () => {
  it('consulta detalle enriquecido, descarta una reserva anterior y representa nulos', () => {
    const pendientes: Subject<ActividadReservaConsultaDto>[] = [];
    const consultarDetalle = jasmine.createSpy().and.callFake(() => { const s = new Subject<ActividadReservaConsultaDto>(); pendientes.push(s); return s.asObservable(); });
    TestBed.configureTestingModule({ providers: [{ provide: ActividadReservaConsultaService, useValue: { consultarDetalle } }] });
    const component = TestBed.runInInjectionContext(() => new ReservaDetalleComponent());
    component.open = true; component.idReserva = 1;
    component.ngOnChanges({ open: new SimpleChange(false, true, true) });
    expect(consultarDetalle).toHaveBeenCalledOnceWith(1);
    component.idReserva = 2;
    component.ngOnChanges({ idReserva: new SimpleChange(1, 2, false) });
    pendientes[0].next({ idReserva: 1 } as ActividadReservaConsultaDto);
    expect(component.detalle()).toBeNull();
    pendientes[1].next({ idReserva: 2, totalHuespedes: null, reservaHoteleraExiste: false, desgloseValido: false } as ActividadReservaConsultaDto);
    expect(component.detalle()?.idReserva).toBe(2);
    expect(component.texto(component.detalle()?.totalHuespedes)).toBe('No disponible');
    expect(component.detalle()?.reservaHoteleraExiste).toBeFalse();
  });
});
