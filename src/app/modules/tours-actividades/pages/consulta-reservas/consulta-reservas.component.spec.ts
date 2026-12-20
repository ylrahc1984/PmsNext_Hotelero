import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ActividadReservaConsultaDto } from '../../models/actividad-reserva-consulta.models';
import { ActividadHorarioService } from '../../services/actividad-horario.service';
import { ActividadReservaConsultaService } from '../../services/actividad-reserva-consulta.service';
import { ActividadServicioService } from '../../services/actividad-servicio.service';
import { ConsultaReservasComponent } from './consulta-reservas.component';

describe('ConsultaReservasComponent', () => {
  let component: ConsultaReservasComponent;
  let solicitudes: Subject<ActividadReservaConsultaDto[]>[];
  let servicio: jasmine.SpyObj<ActividadServicioService>;
  let horario: jasmine.SpyObj<ActividadHorarioService>;
  const item = (idReserva: number, estadoReserva: 'CON' | 'CAN', participantes: number) => ({
    idReserva, estadoReserva, participantes, requiereRevision: idReserva === 1, fechaActividad: '2026-12-21',
    horaInicio: '09:00:00', nombreServicio: 'Tour', numHabitacion: '101'
  }) as ActividadReservaConsultaDto;

  beforeEach(() => {
    solicitudes = [];
    servicio = jasmine.createSpyObj('ActividadServicioService', ['listar']);
    horario = jasmine.createSpyObj('ActividadHorarioService', ['listar']);
    servicio.listar.and.returnValue(of([{ idServicio: 2, nombre: 'Inactivo', activo: false }] as never));
    horario.listar.and.returnValue(of([]));
    TestBed.configureTestingModule({ providers: [
      { provide: ActividadReservaConsultaService, useValue: { listar: () => { const s = new Subject<ActividadReservaConsultaDto[]>(); solicitudes.push(s); return s.asObservable(); } } },
      { provide: ActividadServicioService, useValue: servicio },
      { provide: ActividadHorarioService, useValue: horario },
      { provide: OperationalDateService, useValue: { operationalDate: () => '21/12/2026', ensureLoaded: () => of('21/12/2026') } }
    ] });
    component = TestBed.runInInjectionContext(() => new ConsultaReservasComponent());
    component.ngOnInit();
  });

  it('usa fecha operativa, incluye servicios inactivos y carga la primera consulta', () => {
    expect(component.filtros().fechaInicio).toBe('2026-12-01');
    expect(component.filtros().fechaFin).toBe('2026-12-21');
    expect(servicio.listar).toHaveBeenCalledOnceWith({});
    expect(component.servicios()[0].activo).toBeFalse();
    expect(solicitudes.length).toBe(1);
  });

  it('valida fechas e identificadores y conserva ceros iniciales del desglose', () => {
    component.actualizarFiltro('fechaFin', '2026-11-30');
    component.consultar();
    expect(solicitudes.length).toBe(1);
    component.actualizarFiltro('fechaFin', '2026-12-21');
    component.actualizarFiltro('idReserva', '9007199254740992');
    component.consultar();
    expect(solicitudes.length).toBe(1);
    component.actualizarFiltro('idReserva', '7.5');
    component.consultar();
    expect(solicitudes.length).toBe(1);
    component.actualizarFiltro('idReserva', '');
    component.actualizarFiltro('idDesglose', '00001');
    expect(component.construirFiltro(component.filtros())?.idDesglose).toBe('00001');
    expect(component.construirFiltro(component.filtros())?.estado).toBeUndefined();
  });

  it('descarta respuestas obsoletas y separa filtros editados de aplicados', () => {
    component.consultar();
    solicitudes[1].next([item(1, 'CON', 3)]);
    expect(component.indicadores().total).toBe(1);
    component.actualizarFiltro('busqueda', 'Otro');
    expect(component.filtrosPendientes()).toBeTrue();
    component.consultar();
    solicitudes[2].next([item(2, 'CAN', 4)]);
    solicitudes[1].next([item(3, 'CON', 5)]);
    expect(component.resultados()[0].idReserva).toBe(2);
    expect(component.filtrosAplicados()?.busqueda).toBe('Otro');
  });

  it('calcula indicadores sobre toda la colección y pagina sin nuevas peticiones', () => {
    solicitudes[0].next([item(1, 'CON', 3), item(2, 'CAN', 9), ...Array.from({ length: 20 }, (_, i) => item(i + 3, 'CON', 1))]);
    expect(component.indicadores()).toEqual({ total: 22, confirmadas: 21, canceladas: 1, participantes: 23, revision: 1 });
    expect(component.filasPagina().length).toBe(20);
    component.irPagina(2);
    expect(component.filasPagina().length).toBe(2);
    expect(solicitudes.length).toBe(1);
    component.cambiarTamano(50);
    expect(component.filasPagina().length).toBe(22);
  });

  it('limpia horario y sesión al cambiar servicio y conserva horarios inactivos', () => {
    horario.listar.and.returnValue(of([{ idHorario: 5, activo: false }] as never));
    component.actualizarFiltro('idHorario', '5'); component.actualizarFiltro('idSesion', '100');
    component.cambiarServicio('2');
    expect(component.filtros().idHorario).toBe('');
    expect(component.filtros().idSesion).toBe('');
    expect(horario.listar).toHaveBeenCalledOnceWith({ idServicio: 2 });
    expect(component.horarios()[0].activo).toBeFalse();
  });
});
