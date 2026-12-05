import { TestBed } from '@angular/core/testing';
import { Subject, of } from 'rxjs';

import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { RoomCategoriesService } from '../../settings/room-categories/services/room-categories.service';
import { RoomGroupsService } from '../../settings/room-groups/services/room-groups.service';
import { OcupacionDiariaHabitacion, OcupacionDiariaResponse } from './models/ocupacion-diaria.model';
import { OcupacionDiariaPdfService } from './printing/ocupacion-diaria-pdf.service';
import { OcupacionDiariaService } from './services/ocupacion-diaria.service';
import { OcupacionDiariaComponent } from './ocupacion-diaria.component';

describe('OcupacionDiariaComponent', () => {
  let component: OcupacionDiariaComponent;
  let consulta: jasmine.Spy;

  beforeEach(() => {
    localStorage.removeItem('pmsnext:ocupacion-diaria:vista');
    consulta = jasmine.createSpy('consultar').and.returnValue(of(null));
    TestBed.configureTestingModule({
      imports: [OcupacionDiariaComponent],
      providers: [
        { provide: OcupacionDiariaService, useValue: { consultar: consulta } },
        { provide: OperationalDateService, useValue: { ensureLoaded: () => of('04/12/2026'), operationalDate: () => '04/12/2026' } },
        { provide: RoomCategoriesService, useValue: { getRoomCategories: () => of([]) } },
        { provide: RoomGroupsService, useValue: { getRoomGroups: () => of([]) } },
        { provide: OcupacionDiariaPdfService, useValue: {} }
      ]
    });
    component = TestBed.createComponent(OcupacionDiariaComponent).componentInstance;
  });

  afterEach(() => localStorage.removeItem('pmsnext:ocupacion-diaria:vista'));

  it('agrupa 500 habitaciones en secciones con totales reales y sin consultas al cambiar de vista', () => {
    component.habitaciones = Array.from({ length: 500 }, (_, index) => room(index + 100, index % 2 ? 'OCUPADA' : 'DISPONIBLE'));
    component['rebuildVisibleRooms']();

    expect(component.gruposVisibles.length).toBe(5);
    expect(component.gruposVisibles[0].total).toBe(100);
    expect(component.gruposVisibles[0].resumen.ocupadas).toBe(50);
    expect(component.gruposVisibles[0].resumen.disponibles).toBe(50);
    component.seleccionarVista('GRUPOS');
    component.seleccionarVista('LISTA');
    expect(consulta).not.toHaveBeenCalled();
  });

  it('separa el total del grupo de los resultados visibles y cierra un detalle filtrado', () => {
    component.habitaciones = [room(201, 'DISPONIBLE'), room(202, 'OCUPADA')];
    component['rebuildVisibleRooms']();
    component.seleccionarHabitacion(component.habitaciones[0]);
    component.seleccionarEstado('OCUPADA');

    expect(component.gruposVisibles[0].total).toBe(2);
    expect(component.gruposVisibles[0].habitaciones.map((item) => item.numeroHabitacion)).toEqual([202]);
    expect(component.habitacionSeleccionada).toBeNull();
    component.contraerTodos();
    expect(component.gruposContraidos.has('200')).toBeTrue();
    component.expandirTodos();
    expect(component.gruposContraidos.size).toBe(0);
  });

  it('mantiene habitaciones sin grupo y busca en la descripción, agencia y plan', () => {
    component.habitaciones = [
      { ...room(0, 'BLOQUEADA'), reservaDescripcion: 'Mantenimiento' },
      { ...room(301, 'RESERVADA'), reservaDescripcion: 'Llegada especial', agencia: 'Central', tipoPlan: 'DYN' }
    ];
    component['rebuildVisibleRooms']();
    expect(component.gruposVisibles.map((grupo) => grupo.etiqueta)).toEqual(['Grupo 300', 'Sin grupo']);

    component.busquedaControl.setValue('central', { emitEvent: false });
    component['rebuildVisibleRooms']();
    expect(component.habitacionesVisibles.map((item) => item.numeroHabitacion)).toEqual([301]);
    expect(component.gruposVisibles[1].total).toBe(1);
    expect(component.gruposVisibles[1].habitaciones.length).toBe(0);
  });

  it('muestra la vista compacta y abre el detalle al seleccionar una tarjeta', () => {
    consulta.and.returnValue(of({
      success: true, message: '', data: {
        fecha: '04/12/2026',
        resumen: { habitaciones: 1, disponibles: 1, reservadas: 0, ocupadas: 0, bloqueadas: 0, adultos: 0, ninos: 0 },
        habitaciones: [room(101, 'DISPONIBLE')]
      }
    }));
    const fixture = TestBed.createComponent(OcupacionDiariaComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.vistaInventario).toBe('COMPACTA');
    const card = fixture.nativeElement.querySelector('.distribution-room') as HTMLButtonElement;
    expect(card).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.room-detail')).toBeNull();
    card.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.room-detail')).toBeTruthy();
    expect(consulta).toHaveBeenCalledTimes(1);
  });

  it('descarta una respuesta anterior cuando cambia la fecha consultada', () => {
    const anterior = new Subject<OcupacionDiariaResponse>();
    const vigente = new Subject<OcupacionDiariaResponse>();
    consulta.and.returnValues(anterior.asObservable(), vigente.asObservable());
    component.filtersForm.controls.fecha.setValue('2026-12-04');
    component.consultar();
    component.filtersForm.controls.fecha.setValue('2026-12-05');
    component.consultar();

    const resumen = { habitaciones: 1, disponibles: 1, reservadas: 0, ocupadas: 0, bloqueadas: 0, adultos: 0, ninos: 0 };
    anterior.next({ success: true, message: '', data: { fecha: '04/12/2026', resumen, habitaciones: [room(101, 'OCUPADA')] } });
    vigente.next({ success: true, message: '', data: { fecha: '05/12/2026', resumen, habitaciones: [room(202, 'DISPONIBLE')] } });
    expect(component.habitaciones.map((item) => item.numeroHabitacion)).toEqual([202]);
    expect(component.fechaCargada).toBe('05/12/2026');
    anterior.complete();
    vigente.complete();
  });
});

function room(numeroHabitacion: number, estado: string): OcupacionDiariaHabitacion {
  return { numeroHabitacion, estado, reservaDescripcion: '', cantidadPax: 0, cantidadNinos: 0, agencia: '', tipoPlan: '' };
}
