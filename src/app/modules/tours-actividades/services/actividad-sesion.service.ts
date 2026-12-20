import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import {
  ActividadSesionCambiarEstado, ActividadSesionCancelar, ActividadSesionDto,
  ActividadSesionFiltro, ActividadSesionGenerar, ActividadSesionGenerarRespuesta,
  ActividadSesionModificar
} from '../models/actividad-sesion.models';

@Injectable({ providedIn: 'root' })
export class ActividadSesionService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl.replace(/\/+$/, '')}/actividades/sesiones`;

  generar(payload: ActividadSesionGenerar): Observable<ActividadSesionGenerarRespuesta> {
    return this.http.post<ActividadSesionGenerarRespuesta>(`${this.url}/generar`, payload);
  }

  modificar(id: number, payload: ActividadSesionModificar): Observable<unknown> {
    return this.http.put<unknown>(`${this.url}/${encodeURIComponent(String(id))}`, payload);
  }

  consultar(id: number): Observable<ActividadSesionDto> {
    return this.http.get<ActividadSesionDto>(`${this.url}/${encodeURIComponent(String(id))}`);
  }

  listar(filtro: ActividadSesionFiltro = {}): Observable<ActividadSesionDto[]> {
    let params = new HttpParams();
    if (filtro.fechaInicio !== undefined && filtro.fechaInicio !== null) params = params.set('fechaInicio', filtro.fechaInicio);
    if (filtro.fechaFin !== undefined && filtro.fechaFin !== null) params = params.set('fechaFin', filtro.fechaFin);
    if (filtro.idServicio !== undefined && filtro.idServicio !== null) params = params.set('idServicio', String(filtro.idServicio));
    if (filtro.idHorario !== undefined && filtro.idHorario !== null) params = params.set('idHorario', String(filtro.idHorario));
    if (filtro.estado !== undefined && filtro.estado !== null) params = params.set('estado', filtro.estado);
    return this.http.get<ActividadSesionDto[]>(this.url, { params });
  }

  cambiarEstado(id: number, payload: ActividadSesionCambiarEstado): Observable<unknown> {
    return this.http.patch<unknown>(`${this.url}/${encodeURIComponent(String(id))}/estado`, payload);
  }

  cancelar(id: number, payload: ActividadSesionCancelar): Observable<unknown> {
    return this.http.patch<unknown>(`${this.url}/${encodeURIComponent(String(id))}/cancelar`, payload);
  }
}
