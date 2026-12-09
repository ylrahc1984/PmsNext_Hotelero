import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';

import { environment } from 'src/environments/environment';
import { BlockedRoom, BlockedRoomsService } from './blocked-rooms.service';

describe('BlockedRoomsService', () => {
  let service: BlockedRoomsService;
  let http: HttpTestingController;
  const room: BlockedRoom = {
    roomNumber: 101,
    categoryCode: 'STD',
    roomDescription: 'Estándar',
    startDate: '10/12/2026',
    endDate: '12/12/2026',
    description: 'Mantenimiento',
    observations: 'Revisar aire',
    operator: 'ANTERIOR'
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(BlockedRoomsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('updates both dates using the room number and preserves block details', () => {
    service.modifyBlockedRoomDates(room, '11/12/2026', '14/12/2026', 'OPERADOR').subscribe();

    const request = http.expectOne(`${environment.apiUrl}/bloqueo-habitacion/101`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({
      proceso: 2,
      numeroHabitacion: 101,
      categoriaHabitacion: 'STD',
      descripcionHabitacion: 'Estándar',
      fechaInicial: '11/12/2026',
      fechaFin: '14/12/2026',
      descripcion: 'Mantenimiento',
      observaciones: 'Revisar aire',
      operador: 'OPERADOR',
      respuesta: ''
    });
    request.flush({ mensaje: 'OK' });
  });

  it('keeps the original start date when extending a block', () => {
    service.extendBlockedRoom(room, '15/12/2026', 'Nueva observación', 'OPERADOR').subscribe();

    const request = http.expectOne(`${environment.apiUrl}/bloqueo-habitacion/101`);
    expect(request.request.body.fechaInicial).toBe('10/12/2026');
    expect(request.request.body.fechaFin).toBe('15/12/2026');
    expect(request.request.body.observaciones).toBe('Nueva observación');
    request.flush({ mensaje: 'OK' });
  });
});
