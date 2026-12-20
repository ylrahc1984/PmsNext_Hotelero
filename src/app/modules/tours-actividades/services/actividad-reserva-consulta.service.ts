import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import {
  ActividadReservaConsultaDto, ActividadReservaConsultaFiltro,
  ActividadReservaHistorialEventoDto, ActividadReservaHospedajeFiltro
} from '../models/actividad-reserva-consulta.models';

@Injectable({ providedIn: 'root' })
export class ActividadReservaConsultaService {
  private readonly http = inject(HttpClient);
  private readonly reservasUrl = `${environment.apiUrl.replace(/\/+$/, '')}/actividades/reservas`;
  private readonly sesionesUrl = `${environment.apiUrl.replace(/\/+$/, '')}/actividades/sesiones`;

  listar(filtro: ActividadReservaConsultaFiltro): Observable<ActividadReservaConsultaDto[]> {
    let params = new HttpParams()
      .set('fechaInicio', filtro.fechaInicio)
      .set('fechaFin', filtro.fechaFin);
    if (filtro.idServicio !== undefined && filtro.idServicio !== null) params = params.set('idServicio', String(filtro.idServicio));
    if (filtro.idHorario !== undefined && filtro.idHorario !== null) params = params.set('idHorario', String(filtro.idHorario));
    if (filtro.idSesion !== undefined && filtro.idSesion !== null) params = params.set('idSesion', String(filtro.idSesion));
    if (filtro.idReserva !== undefined && filtro.idReserva !== null) params = params.set('idReserva', String(filtro.idReserva));
    if (filtro.codReserva !== undefined && filtro.codReserva !== null) params = params.set('codReserva', filtro.codReserva);
    if (filtro.idDesglose !== undefined && filtro.idDesglose !== null) params = params.set('idDesglose', filtro.idDesglose);
    if (filtro.numHabitacion !== undefined && filtro.numHabitacion !== null) params = params.set('numHabitacion', filtro.numHabitacion);
    if (filtro.estado !== undefined && filtro.estado !== null) params = params.set('estado', filtro.estado);
    if (filtro.busqueda !== undefined && filtro.busqueda !== null) params = params.set('busqueda', filtro.busqueda);
    return this.http.get<ActividadReservaConsultaDto[]>(this.reservasUrl, { params });
  }

  consultarDetalle(id: number): Observable<ActividadReservaConsultaDto> {
    return this.http.get<ActividadReservaConsultaDto>(`${this.reservasUrl}/${encodeURIComponent(String(id))}/detalle`);
  }

  listarPorHospedaje(codReserva: string, filtro: ActividadReservaHospedajeFiltro = {}): Observable<ActividadReservaConsultaDto[]> {
    let params = new HttpParams();
    if (filtro.idDesglose !== undefined && filtro.idDesglose !== null) params = params.set('idDesglose', filtro.idDesglose);
    if (filtro.estado !== undefined && filtro.estado !== null) params = params.set('estado', filtro.estado);
    if (filtro.fechaInicio !== undefined && filtro.fechaInicio !== null) params = params.set('fechaInicio', filtro.fechaInicio);
    if (filtro.fechaFin !== undefined && filtro.fechaFin !== null) params = params.set('fechaFin', filtro.fechaFin);
    return this.http.get<ActividadReservaConsultaDto[]>(
      `${this.reservasUrl}/hospedaje/${encodeURIComponent(codReserva)}`, { params }
    );
  }

  listarPorSesion(idSesion: number): Observable<ActividadReservaConsultaDto[]> {
    return this.http.get<ActividadReservaConsultaDto[]>(
      `${this.sesionesUrl}/${encodeURIComponent(String(idSesion))}/reservas/detalle`
    );
  }

  consultarHistorial(id: number): Observable<ActividadReservaHistorialEventoDto[]> {
    return this.http.get<ActividadReservaHistorialEventoDto[]>(
      `${this.reservasUrl}/${encodeURIComponent(String(id))}/historial`
    );
  }
}
