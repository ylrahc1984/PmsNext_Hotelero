import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import {
  ActividadReservaCancelar, ActividadReservaCrear, ActividadReservaDto,
  ActividadReservaModificar, ActividadReservaReprogramar
} from '../models/actividad-reserva.models';

@Injectable({ providedIn: 'root' })
export class ActividadReservaService {
  private readonly http = inject(HttpClient);
  private readonly reservasUrl = `${environment.apiUrl.replace(/\/+$/, '')}/actividades/reservas`;
  private readonly sesionesUrl = `${environment.apiUrl.replace(/\/+$/, '')}/actividades/sesiones`;

  crear(payload: ActividadReservaCrear): Observable<unknown> {
    return this.http.post<unknown>(this.reservasUrl, payload);
  }

  modificar(id: number, payload: ActividadReservaModificar): Observable<unknown> {
    return this.http.put<unknown>(`${this.reservasUrl}/${encodeURIComponent(String(id))}`, payload);
  }

  consultar(id: number): Observable<ActividadReservaDto> {
    return this.http.get<ActividadReservaDto>(`${this.reservasUrl}/${encodeURIComponent(String(id))}`);
  }

  listarPorSesion(idSesion: number): Observable<ActividadReservaDto[]> {
    return this.http.get<ActividadReservaDto[]>(`${this.sesionesUrl}/${encodeURIComponent(String(idSesion))}/reservas`);
  }

  reprogramar(id: number, payload: ActividadReservaReprogramar): Observable<unknown> {
    return this.http.patch<unknown>(`${this.reservasUrl}/${encodeURIComponent(String(id))}/reprogramar`, payload);
  }

  cancelar(id: number, payload: ActividadReservaCancelar): Observable<unknown> {
    return this.http.patch<unknown>(`${this.reservasUrl}/${encodeURIComponent(String(id))}/cancelar`, payload);
  }
}
