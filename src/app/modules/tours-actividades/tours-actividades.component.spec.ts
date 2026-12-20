import { TestBed } from '@angular/core/testing';
import { SimpleChange } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { CdkDrag, CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { of, Subject } from 'rxjs';
import Swal, { SweetAlertResult } from 'sweetalert2';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ToastService } from 'src/app/core/services/toast.service';
import { ActividadAgendaDto, ActividadAgendaHospedajeDto, ActividadAgendaReservaDto, ActividadAgendaSesionDto } from './models/actividad-agenda.models';
import { SesionFormComponent } from './dialogs/sesion-form/sesion-form.component';
import { ActividadSesionDto } from './models/actividad-sesion.models';
import { ActividadAgendaService } from './services/actividad-agenda.service';
import { ActividadSesionService } from './services/actividad-sesion.service';
import { ActividadReservaService } from './services/actividad-reserva.service';
import { ActividadReservaDto } from './models/actividad-reserva.models';
import { ActividadHospedajeDragData } from './tours-actividades.component';
import { ToursActividadesComponent } from './tours-actividades.component';

describe('ToursActividadesComponent — agenda real', () => {
  let component: ToursActividadesComponent;
  let requests: Subject<ActividadAgendaDto>[];
  let consultar: jasmine.Spy;
  let fechaOperativa: string;
  let sesionesService: jasmine.SpyObj<ActividadSesionService>;
  let toast: jasmine.SpyObj<ToastService>;
  let generacion: Subject<{ exito: boolean; mensaje: string; generadas: number }>;
  let escritura: Subject<unknown>;
  let reservaService: jasmine.SpyObj<ActividadReservaService>;
  let registro: Subject<unknown>;

  const sesion = (idSesion: number, idServicio: number, nombreServicio: string, horaInicio: string, ordenServicio = 1) => ({
    idSesion, idServicio, nombreServicio, horaInicio, ordenServicio,
    iconoServicio: 'hiking', descripcionServicio: null, estadoSesion: 'ACT',
    fechaActividad: '2026-12-21', servicioActivo: true, haIniciado: false, participantesReservados: 0,
    permiteReservas: true, cuposDisponibles: 10, capacidad: 10
  }) as ActividadAgendaSesionDto;
  const hospedaje = (codReserva: string, idDesglose: string, numHabitacion: string, estadoHospedaje: 'IN_HOUSE' | 'LLEGADA' = 'IN_HOUSE') => ({
    codReserva, idDesglose, numHabitacion, nombreReserva: 'Familia López', estadoHospedaje,
    totalHuespedes: 4, adultos: 3, ninos: 1
  }) as ActividadAgendaHospedajeDto;
  const agenda = (sesiones: ActividadAgendaSesionDto[], hospedajes: ActividadAgendaHospedajeDto[] = [], reservas: ActividadAgendaReservaDto[] = [], pendientes = 0): ActividadAgendaDto => ({
    indicadores: { fechaAgenda: '2026-12-21', totalSesiones: sesiones.length, horariosPendientesGeneracion: pendientes } as ActividadAgendaDto['indicadores'],
    sesiones, hospedajes, reservas
  });
  const reserva = (idReserva = 90, idSesion = 5): ActividadAgendaReservaDto => ({
    idReserva, idSesion, codReserva: 'R1', idDesglose: '0001', estadoReserva: 'CON',
    participantes: 3, nombreReserva: 'Familia López', requiereRevision: false
  }) as ActividadAgendaReservaDto;
  const detalleReserva = (item: ActividadAgendaReservaDto, totalHuespedes: number | null = 4): ActividadReservaDto => ({
    idReserva: item.idReserva, idSesion: item.idSesion, codReserva: item.codReserva, idDesglose: item.idDesglose,
    estado: 'CON', participantes: item.participantes, totalHuespedes, observaciones: 'Original'
  }) as ActividadReservaDto;

  beforeEach(() => {
    requests = [];
    fechaOperativa = '21/12/2026';
    generacion = new Subject();
    escritura = new Subject();
    registro = new Subject();
    reservaService = jasmine.createSpyObj<ActividadReservaService>('ActividadReservaService', ['crear', 'consultar', 'modificar', 'reprogramar', 'cancelar']);
    reservaService.crear.and.returnValue(registro.asObservable());
    sesionesService = jasmine.createSpyObj<ActividadSesionService>('ActividadSesionService', ['generar', 'consultar', 'modificar', 'cambiarEstado', 'cancelar']);
    sesionesService.generar.and.returnValue(generacion.asObservable());
    sesionesService.modificar.and.returnValue(escritura.asObservable());
    sesionesService.cambiarEstado.and.returnValue(escritura.asObservable());
    sesionesService.cancelar.and.returnValue(escritura.asObservable());
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    consultar = jasmine.createSpy('consultar').and.callFake(() => {
      const response = new Subject<ActividadAgendaDto>();
      requests.push(response);
      return response.asObservable();
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: ActividadAgendaService, useValue: { consultar } },
        { provide: ActividadSesionService, useValue: sesionesService },
        { provide: ActividadReservaService, useValue: reservaService },
        { provide: ToastService, useValue: toast },
        { provide: OperationalDateService, useValue: { operationalDate: () => fechaOperativa, ensureLoaded: () => of(fechaOperativa) } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new ToursActividadesComponent());
    component.ngOnInit();
  });

  it('consulta la fecha operativa y recarga al cambiarla sin aceptar una respuesta anterior', () => {
    expect(consultar).toHaveBeenCalledWith({ fecha: '2026-12-21', incluirCanceladas: false });
    component.onDateChange('2026-12-22');
    expect(component.cargandoAgenda()).toBeTrue();
    expect(component.agenda()).toBeNull();
    expect(consultar).toHaveBeenCalledWith({ fecha: '2026-12-22', incluirCanceladas: false });
    requests[0].next(agenda([sesion(1, 1, 'Anterior', '08:00:00')]));
    expect(component.agenda()).toBeNull();
    requests[1].next(agenda([sesion(2, 2, 'Actual', '09:00:00')]));
    expect(component.idSesionSeleccionada()).toBe(2);
    component.today();
    expect(consultar).toHaveBeenCalledWith({ fecha: '2026-12-21', incluirCanceladas: false });
  });

  it('agrupa por idServicio, ordena sesiones y conserva la selección en una recarga', () => {
    const primero = sesion(3, 4, 'Mismo nombre', '11:00:00', 2);
    const segundo = sesion(2, 4, 'Mismo nombre', '09:00:00', 2);
    const tercero = sesion(1, 7, 'Mismo nombre', '08:00:00', 1);
    requests[0].next(agenda([primero, segundo, tercero]));
    expect(component.gruposServicio().map(item => item.idServicio)).toEqual([7, 4]);
    expect(component.gruposServicio()[1].sesiones.map(item => item.idSesion)).toEqual([2, 3]);
    component.seleccionarSesion(primero);
    component.cargarAgenda();
    requests[1].next(agenda([primero, segundo, tercero]));
    expect(component.idSesionSeleccionada()).toBe(3);
  });

  it('mantiene idDesglose como texto y muestra reservas sin hospedaje elegible', () => {
    const roomA = hospedaje('R1', '0001', '101');
    const roomB = hospedaje('R1', '0002', '101', 'LLEGADA');
    const booking = { idReserva: 90, idSesion: 5, codReserva: 'R2' } as ActividadAgendaReservaDto;
    requests[0].next(agenda([sesion(5, 2, 'Tour', '08:00:00')], [roomA, roomB], [booking]));
    expect(component.trackHospedaje(0, roomA)).not.toBe(component.trackHospedaje(0, roomB));
    expect(roomA.idDesglose).toBe('0001');
    expect(component.reservasSeleccionadas()).toEqual([booking]);
    component.busquedaHospedajes.set('R1');
    component.filtroHospedajes.set('LLEGADA');
    expect(component.hospedajesFiltrados()).toEqual([roomB]);
  });

  it('expone el error y permite reintentar sin sustituirlo por datos demo', () => {
    requests[0].error(new Error('Sin conexión'));
    expect(component.agenda()).toBeNull();
    expect(component.errorAgenda()).toContain('No se pudo consultar');
    component.cargarAgenda();
    expect(requests.length).toBe(2);
    expect(component.cargandoAgenda()).toBeTrue();
  });

  it('incluye canceladas mediante una nueva consulta de lectura', () => {
    requests[0].next(agenda([]));
    component.cambiarCanceladas(true);
    expect(consultar).toHaveBeenCalledWith({ fecha: '2026-12-21', incluirCanceladas: true });
  });

  it('omite la fecha inicial si no hay fecha operativa confirmada y adopta fechaAgenda', () => {
    fechaOperativa = '';
    const sinFecha = TestBed.runInInjectionContext(() => new ToursActividadesComponent());
    sinFecha.ngOnInit();
    expect(consultar).toHaveBeenCalledWith({ incluirCanceladas: false });
    requests[1].next(agenda([]));
    expect(sinFecha.fechaSeleccionada()).toBe('2026-12-21');
  });

  it('prepara la agenda una sola vez y recarga datos al terminar', () => {
    const item = sesion(5, 2, 'Tour', '08:00:00');
    requests[0].next(agenda([item], [], [], 2));
    component.prepararAgenda();
    component.prepararAgenda();
    expect(sesionesService.generar).toHaveBeenCalledOnceWith({ fecha: '2026-12-21' });
    expect(component.navegacionBloqueada()).toBeTrue();
    component.onDateChange('2026-12-22');
    expect(component.fechaSeleccionada()).toBe('2026-12-21');
    generacion.next({ exito: true, mensaje: 'OK', generadas: 2 });
    expect(toast.success).toHaveBeenCalledWith('Se generaron 2 sesiones correctamente.');
    expect(requests.length).toBe(2);
    requests[1].next(agenda([item]));
    expect(component.idSesionSeleccionada()).toBe(5);
  });

  it('acepta generación de cero sesiones y distingue error de recarga posterior', () => {
    requests[0].next(agenda([], [], [], 1));
    component.prepararAgenda();
    generacion.next({ exito: true, mensaje: 'OK', generadas: 0 });
    expect(toast.success).toHaveBeenCalledWith('No existen nuevas sesiones pendientes de generar.');
    requests[1].error(new Error('Falló la consulta'));
    expect(component.errorAgenda()).toContain('La operación se completó');
  });

  it('consulta la sesión actual antes de modificar y conserva su selección', () => {
    const item = { ...sesion(7, 2, 'Tour', '08:00:00'), participantesReservados: 3 };
    const detalle = { idSesion: 7, fecha: '2026-12-21', estado: 'ACT', capacidad: 10,
      participantesReservados: 3, observaciones: 'Original' } as ActividadSesionDto;
    const consulta = new Subject<ActividadSesionDto>();
    sesionesService.consultar.and.returnValue(consulta.asObservable());
    requests[0].next(agenda([item]));
    component.abrirModificar(item);
    expect(component.cargandoSesion()).toBeTrue();
    expect(component.sesionFormulario()).toBeNull();
    consulta.next(detalle);
    component.guardarSesion({ capacidad: 12, observaciones: null });
    expect(sesionesService.modificar).toHaveBeenCalledOnceWith(7, { capacidad: 12, observaciones: null });
    escritura.next({ mensaje: 'OK' });
    expect(requests.length).toBe(2);
    requests[1].next(agenda([item]));
    expect(component.idSesionSeleccionada()).toBe(7);
  });

  it('valida capacidad mínima y observaciones en el formulario lateral', () => {
    const form = TestBed.runInInjectionContext(() => new SesionFormComponent());
    form.open = true;
    form.ngOnChanges({ open: new SimpleChange(false, true, true) });
    form.selected = { idSesion: 7, estado: 'ACT', capacidad: 10, participantesReservados: 8, observaciones: null } as ActividadSesionDto;
    form.ngOnChanges({ selected: new SimpleChange(null, form.selected, false) });
    spyOn(form.save, 'emit');
    form.form.controls.capacidad.setValue(7);
    expect(form.capacidadInsuficiente).toBeTrue();
    form.guardar();
    expect(form.save.emit).not.toHaveBeenCalled();
    form.form.controls.capacidad.setValue(8);
    form.form.controls.observaciones.setValue('x'.repeat(501));
    expect(form.puedeGuardar).toBeFalse();
    form.form.controls.observaciones.setValue('');
    form.guardar();
    expect(form.save.emit).toHaveBeenCalledWith({ capacidad: 8, observaciones: null });
  });

  it('cierra y reabre con confirmación, sin bloquear el cierre de una sesión iniciada', async () => {
    const confirmar = spyOn(Swal, 'fire').and.returnValue(Promise.resolve({ isConfirmed: true } as SweetAlertResult));
    const activa = { ...sesion(8, 2, 'Tour', '08:00:00'), haIniciado: true };
    requests[0].next(agenda([activa]));
    await component.cambiarEstadoSesion(activa);
    expect(confirmar).toHaveBeenCalled();
    expect(sesionesService.cambiarEstado).toHaveBeenCalledOnceWith(8, { estado: 'CER' });
    escritura.next({ mensaje: 'OK' });
    requests[1].next(agenda([{ ...activa, estadoSesion: 'CER', haIniciado: false }]));
    const cerrada = component.agenda()!.sesiones[0];
    await component.cambiarEstadoSesion(cerrada);
    expect(sesionesService.cambiarEstado).toHaveBeenCalledWith(8, { estado: 'ACT' });
  });

  it('requiere motivo para cancelar y no ofrece acciones a sesiones canceladas', () => {
    const item = sesion(9, 2, 'Tour', '08:00:00');
    requests[0].next(agenda([item]));
    component.abrirCancelacion(item);
    component.motivoCancelacion.set('   ');
    component.confirmarCancelacion();
    expect(sesionesService.cancelar).not.toHaveBeenCalled();
    component.motivoCancelacion.set('Lluvia');
    component.confirmarCancelacion();
    expect(sesionesService.cancelar).toHaveBeenCalledOnceWith(9, { motivoCancelacion: 'Lluvia' });
    escritura.next({ mensaje: 'OK' });
    requests[1].next(agenda([]));
    expect(component.idSesionSeleccionada()).toBeNull();
    const cancelada = { ...item, estadoSesion: 'CAN' as const };
    expect(component.puedeModificar(cancelada)).toBeFalse();
    expect(component.puedeCerrar(cancelada)).toBeFalse();
    expect(component.puedeReabrir(cancelada)).toBeFalse();
    expect(component.puedeCancelar(cancelada)).toBeFalse();
  });

  it('conserva la agenda y permite reintentar tras un error de escritura', () => {
    requests[0].next(agenda([], [], [], 1));
    component.prepararAgenda();
    generacion.error(new Error('Fallo'));
    expect(component.agenda()).not.toBeNull();
    expect(toast.error).toHaveBeenCalled();
    expect(component.puedePrepararAgenda()).toBeTrue();
  });

  it('mantiene abierto el formulario y sus datos cuando falla la modificación', () => {
    const item = sesion(11, 2, 'Tour', '08:00:00');
    const detalle = { idSesion: 11, fecha: '2026-12-21', estado: 'ACT', capacidad: 10,
      participantesReservados: 2, observaciones: 'Texto previo' } as ActividadSesionDto;
    sesionesService.consultar.and.returnValue(of(detalle));
    requests[0].next(agenda([item]));
    component.abrirModificar(item);
    component.guardarSesion({ capacidad: 12, observaciones: 'Cambio' });
    escritura.error(new Error('Conflicto'));
    expect(component.formularioAbierto()).toBeTrue();
    expect(component.sesionFormulario()).toBe(detalle);
    expect(component.errorFormulario()).toContain('No se pudo modificar');
    expect(component.agenda()).not.toBeNull();
  });

  it('no celebra un rechazo explícito de generación como éxito', () => {
    requests[0].next(agenda([], [], [], 1));
    component.prepararAgenda();
    generacion.next({ exito: false, mensaje: 'Rechazado', generadas: 0 });
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
    expect(requests.length).toBe(1);
  });

  it('acepta hospedajes elegibles en Drag y abre el formulario tras el Drop sin registrar', () => {
    const room = hospedaje('HT1', '000125', '101', 'LLEGADA');
    const item = sesion(101, 2, 'Tour', '08:00:00');
    requests[0].next(agenda([item], [room]));
    const data = component.datosArrastre(room);
    expect(data).toEqual({ tipo: 'HOSPEDAJE', codReserva: 'HT1', idDesglose: '000125' });
    expect(component.puedeArrastrar(room)).toBeTrue();
    expect(component.predicadoEntrada(
      { data } as CdkDrag<ActividadHospedajeDragData>, { data: 101 } as CdkDropList<number>
    )).toBeTrue();
    component.recibirDrop({ item: { data }, container: { data: 101 } } as unknown as CdkDragDrop<number, unknown, ActividadHospedajeDragData>);
    expect(component.reservaAbierta()).toBeTrue();
    expect(component.reservaHospedaje()).toBe(room);
    expect(component.idSesionSeleccionada()).toBe(101);
    expect(reservaService.crear).not.toHaveBeenCalled();
    component.cerrarReserva();
    expect(reservaService.crear).not.toHaveBeenCalled();
  });

  it('rechaza Drop en sesiones cerradas, agotadas e iniciadas según permiteReservas', () => {
    const room = hospedaje('HT1', '001', '101');
    const cerrada = { ...sesion(1, 2, 'Tour', '08:00:00'), estadoSesion: 'CER' as const, permiteReservas: false };
    const agotada = { ...sesion(2, 2, 'Tour', '09:00:00'), cuposDisponibles: 0, permiteReservas: false };
    const iniciada = { ...sesion(3, 2, 'Tour', '10:00:00'), haIniciado: true, permiteReservas: false };
    requests[0].next(agenda([cerrada, agotada, iniciada], [room]));
    for (const item of [cerrada, agotada, iniciada]) {
      expect(component.puedeRecibirDrop(item)).toBeFalse();
      component.recibirDrop({ item: { data: component.datosArrastre(room) }, container: { data: item.idSesion } } as unknown as CdkDragDrop<number, unknown, ActividadHospedajeDragData>);
      expect(component.reservaAbierta()).toBeFalse();
    }
  });

  it('resuelve dos hospedajes de igual habitación por código e idDesglose', () => {
    const primero = hospedaje('HT1', '0001', '101');
    const segundo = hospedaje('HT1', '0002', '101');
    const item = sesion(4, 2, 'Tour', '08:00:00');
    requests[0].next(agenda([item], [primero, segundo]));
    component.recibirDrop({ item: { data: component.datosArrastre(segundo) }, container: { data: 4 } } as unknown as CdkDragDrop<number, unknown, ActividadHospedajeDragData>);
    expect(component.reservaHospedaje()).toBe(segundo);
    expect(component.reservaHospedaje()?.idDesglose).toBe('0002');
  });

  it('impide reserva duplicada CON y permite una nueva si la anterior está CAN', () => {
    const room = hospedaje('HT1', '0001', '101');
    const item = sesion(5, 2, 'Tour', '08:00:00');
    const existente = { idReserva: 88, idSesion: 5, codReserva: 'HT1', idDesglose: '0001', estadoReserva: 'CON' } as ActividadAgendaReservaDto;
    requests[0].next(agenda([item], [room], [existente]));
    component.abrirReserva(room, item);
    expect(component.reservaAbierta()).toBeFalse();
    expect(toast.error).toHaveBeenCalled();
    component.agenda.set(agenda([item], [room], [{ ...existente, estadoReserva: 'CAN' }]));
    component.abrirReserva(room, item);
    expect(component.reservaAbierta()).toBeTrue();
  });

  it('permite registro tradicional mediante búsqueda y el mismo formulario', () => {
    const room = hospedaje('HT1', '0001', '101');
    const item = sesion(6, 2, 'Tour', '08:00:00');
    requests[0].next(agenda([item], [room]));
    component.abrirSelectorHospedaje(item);
    component.busquedaSelector.set('HT1');
    expect(component.hospedajesSelector()).toEqual([room]);
    component.elegirHospedaje(room);
    expect(component.selectorHospedajeAbierto()).toBeFalse();
    expect(component.reservaAbierta()).toBeTrue();
    expect(reservaService.crear).not.toHaveBeenCalled();
  });

  it('registra una sola vez, conserva cupos locales hasta recargar y mantiene la sesión', () => {
    const room = hospedaje('HT1', '0001', '101');
    const item = sesion(7, 2, 'Tour', '08:00:00');
    requests[0].next(agenda([item], [room]));
    component.abrirReserva(room, item);
    component.registrarReserva({ participantes: 3, observaciones: null });
    component.registrarReserva({ participantes: 3, observaciones: null });
    expect(reservaService.crear).toHaveBeenCalledOnceWith({ idSesion: 7, codReserva: 'HT1', idDesglose: '0001', participantes: 3, observaciones: null });
    expect(component.agenda()?.sesiones[0].cuposDisponibles).toBe(10);
    expect(component.reservaAbierta()).toBeTrue();
    registro.next({ mensaje: 'OK' });
    expect(component.reservaAbierta()).toBeFalse();
    expect(requests.length).toBe(2);
    const nueva = { idReserva: 99, idSesion: 7, codReserva: 'HT1', idDesglose: '0001', estadoReserva: 'CON' } as ActividadAgendaReservaDto;
    requests[1].next(agenda([{ ...item, cuposDisponibles: 7 }], [room], [nueva]));
    expect(component.idSesionSeleccionada()).toBe(7);
    expect(component.reservasSeleccionadas()).toEqual([nueva]);
    expect(component.agenda()?.sesiones[0].cuposDisponibles).toBe(7);
  });

  it('bloquea nuevo registro tras resultado incierto hasta actualizar la disponibilidad', () => {
    const room = hospedaje('HT1', '0001', '101');
    const item = sesion(8, 2, 'Tour', '08:00:00');
    requests[0].next(agenda([item], [room]));
    component.abrirReserva(room, item);
    component.registrarReserva({ participantes: 2, observaciones: null });
    registro.error(new HttpErrorResponse({ status: 0 }));
    expect(component.reservaAbierta()).toBeTrue();
    expect(component.reservaRequiereActualizacion()).toBeTrue();
    expect(component.agendaDesactualizada()).toBeTrue();
    component.actualizarContextoReserva();
    requests[1].next(agenda([{ ...item, cuposDisponibles: 1 }], [room]));
    expect(component.reservaRequiereActualizacion()).toBeFalse();
    expect(component.reservaSesion()?.cuposDisponibles).toBe(1);
  });

  it('distingue reserva confirmada de error de recarga y bloquea escrituras hasta recuperar agenda', () => {
    const room = hospedaje('HT1', '0001', '101');
    const item = sesion(9, 2, 'Tour', '08:00:00');
    requests[0].next(agenda([item], [room]));
    component.abrirReserva(room, item);
    component.registrarReserva({ participantes: 1, observaciones: null });
    registro.next({ mensaje: 'OK' });
    requests[1].error(new Error('Sin conexión'));
    expect(component.errorAgenda()).toContain('La operación se completó');
    expect(component.agendaDesactualizada()).toBeTrue();
    component.abrirReserva(room, item);
    expect(component.reservaAbierta()).toBeFalse();
    component.cargarAgenda();
    requests[2].next(agenda([item], [room]));
    expect(component.agendaDesactualizada()).toBeFalse();
  });

  it('edita tras consultar detalle y recarga agenda al confirmar', () => {
    const item = reserva();
    const origen = { ...sesion(5, 2, 'Tour', '08:00:00'), participantesReservados: 8, cuposDisponibles: 2 };
    reservaService.consultar.and.returnValue(of(detalleReserva(item)));
    const cambio = new Subject<unknown>();
    reservaService.modificar.and.returnValue(cambio.asObservable());
    requests[0].next(agenda([origen], [], [item]));
    component.abrirEditarReserva(item);
    expect(reservaService.consultar).toHaveBeenCalledOnceWith(90);
    expect(component.detalleReservaEditar()?.participantes).toBe(3);
    component.guardarEdicionReserva({ participantes: 6, observaciones: 'Demasiados' });
    expect(reservaService.modificar).not.toHaveBeenCalled();
    component.guardarEdicionReserva({ participantes: 4, observaciones: 'Cambio' });
    expect(reservaService.modificar).toHaveBeenCalledOnceWith(90, { participantes: 4, observaciones: 'Cambio' });
    cambio.next({ mensaje: 'OK' });
    expect(requests.length).toBe(2);
    requests[1].next(agenda([origen], [], [{ ...item, participantes: 4 }]));
    expect(component.idSesionSeleccionada()).toBe(5);
  });

  it('reprograma solo a otra sesión compatible después de confirmación explícita', () => {
    const item = reserva();
    const origen = sesion(5, 2, 'Tour', '08:00:00');
    const destino = sesion(6, 2, 'Tour', '11:00:00');
    const ajena = sesion(7, 3, 'Otra', '12:00:00');
    const cambio = new Subject<unknown>();
    reservaService.reprogramar.and.returnValue(cambio.asObservable());
    requests[0].next(agenda([origen, destino, ajena], [], [item]));
    expect(component.puedeReprogramarHacia(item, ajena)).toBeFalse();
    component.abrirSelectorDestino(item);
    expect(component.destinosTradicionales().map(x => x.idSesion)).toEqual([6]);
    component.elegirDestino(destino);
    expect(component.reprogramacionAbierta()).toBeTrue();
    expect(reservaService.reprogramar).not.toHaveBeenCalled();
    component.confirmarReprogramacion();
    expect(reservaService.reprogramar).toHaveBeenCalledOnceWith(90, { idSesionDestino: 6 });
    cambio.next({ mensaje: 'OK' });
    requests[1].next(agenda([origen, destino, ajena], [], [{ ...item, idSesion: 6 }]));
    expect(component.idSesionSeleccionada()).toBe(6);
  });

  it('cancela sin exigir hospedaje elegible y conserva el motivo ante error incierto', () => {
    const item = reserva();
    const origen = { ...sesion(5, 2, 'Tour', '08:00:00'), permiteReservas: false, estadoSesion: 'CER' as const };
    const cambio = new Subject<unknown>();
    reservaService.cancelar.and.returnValue(cambio.asObservable());
    requests[0].next(agenda([origen], [], [item]));
    component.abrirCancelarReserva(item);
    component.confirmarCancelarReserva('   ');
    expect(reservaService.cancelar).not.toHaveBeenCalled();
    component.confirmarCancelarReserva('  Lluvia  ');
    expect(reservaService.cancelar).toHaveBeenCalledOnceWith(90, { motivoCancelacion: 'Lluvia' });
    cambio.error(new HttpErrorResponse({ status: 0 }));
    expect(component.cancelacionReservaAbierta()).toBeTrue();
    expect(component.cancelacionReservaBloqueada()).toBeTrue();
    component.confirmarCancelarReserva('Lluvia');
    expect(reservaService.cancelar).toHaveBeenCalledTimes(1);
    component.actualizarContextoAdministracion();
    requests[1].next(agenda([origen], [], [item]));
    expect(component.cancelacionReservaBloqueada()).toBeFalse();
  });

  it('impide cambios de una reserva cancelada o de una sesión iniciada', () => {
    const item = reserva();
    const origen = { ...sesion(5, 2, 'Tour', '08:00:00'), haIniciado: true };
    requests[0].next(agenda([origen], [], [item]));
    expect(component.puedeEditarReserva(item)).toBeFalse();
    expect(component.puedeArrastrarReserva(item)).toBeFalse();
    expect(component.puedeCancelarReserva(item)).toBeFalse();
    expect(component.puedeCancelarReserva({ ...item, estadoReserva: 'CAN' })).toBeFalse();
  });

  it('distingue arrastre de reserva y hospedaje y rechaza destinos sin cupos, duplicados o iguales', () => {
    const item = reserva();
    const origen = sesion(5, 2, 'Tour', '08:00:00');
    const destino = sesion(6, 2, 'Tour', '11:00:00');
    const sinCupos = { ...sesion(7, 2, 'Tour', '13:00:00'), cuposDisponibles: 2 };
    const duplicado = { ...item, idReserva: 91, idSesion: 8 };
    const destinoDuplicado = sesion(8, 2, 'Tour', '15:00:00');
    requests[0].next(agenda([origen, destino, sinCupos, destinoDuplicado], [hospedaje('R1', '0001', '101')], [item, duplicado]));
    const data = component.datosArrastreReserva(item);
    expect(data).toEqual({ tipo: 'RESERVA', idReserva: 90, idSesionOrigen: 5 });
    expect(component.puedeReprogramarHacia(item, origen)).toBeFalse();
    expect(component.puedeReprogramarHacia(item, sinCupos)).toBeFalse();
    expect(component.puedeReprogramarHacia(item, destinoDuplicado)).toBeFalse();
    expect(component.puedeReprogramarHacia(item, destino)).toBeTrue();
    const drag = { data } as CdkDrag;
    expect(component.predicadoEntrada(drag, { data: 6 } as CdkDropList<number>)).toBeTrue();
    expect(component.predicadoEntrada(drag, { data: 7 } as CdkDropList<number>)).toBeFalse();
    expect(component.predicadoEntrada({ data: { tipo: 'DESCONOCIDO' } } as CdkDrag, { data: 6 } as CdkDropList<number>)).toBeFalse();
    const roomData = component.datosArrastre(component.agenda()!.hospedajes[0]);
    expect(component.predicadoEntrada({ data: roomData } as CdkDrag, { data: 6 } as CdkDropList<number>)).toBeTrue();
    component.recibirDrop({ item: drag, container: { data: 6 } } as CdkDragDrop<number>);
    expect(component.reprogramacionAbierta()).toBeTrue();
    expect(reservaService.reprogramar).not.toHaveBeenCalled();
  });

  it('bloquea nuevas escrituras si la edición tuvo éxito pero falló la recarga', () => {
    const item = reserva();
    const origen = sesion(5, 2, 'Tour', '08:00:00');
    reservaService.consultar.and.returnValue(of(detalleReserva(item)));
    reservaService.modificar.and.returnValue(of({ mensaje: 'OK' }));
    requests[0].next(agenda([origen], [], [item]));
    component.abrirEditarReserva(item);
    component.guardarEdicionReserva({ participantes: 2, observaciones: null });
    requests[1].error(new Error('Sin conexión'));
    expect(component.errorAgenda()).toContain('La operación se completó');
    expect(component.agendaDesactualizada()).toBeTrue();
    component.abrirCancelarReserva(item);
    expect(component.cancelacionReservaAbierta()).toBeFalse();
  });

  it('permite abrir historial de una reserva cancelada aunque la sesión haya iniciado', () => {
    const item = { ...reserva(), estadoReserva: 'CAN' as const, requiereRevision: true };
    const origen = { ...sesion(5, 2, 'Tour', '08:00:00'), haIniciado: true, permiteReservas: false };
    requests[0].next(agenda([origen], [], [item]));
    component.abrirHistorialReserva(item.idReserva);
    expect(component.historialReservaId()).toBe(item.idReserva);
    expect(component.navegacionBloqueada()).toBeTrue();
    expect(component.puedeArrastrarReserva(item)).toBeFalse();
  });
});
