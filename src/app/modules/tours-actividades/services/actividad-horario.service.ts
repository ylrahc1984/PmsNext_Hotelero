import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import {
  ActividadHorarioCrear, ActividadHorarioDto, ActividadHorarioEstado,
  ActividadHorarioFiltro, ActividadHorarioModificar
} from '../models/actividad-horario.models';

@Injectable({ providedIn: 'root' })
export class ActividadHorarioService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl.replace(/\/+$/, '')}/actividades/horarios`;

  crear(payload: ActividadHorarioCrear): Observable<unknown> {
    return this.http.post<unknown>(this.url, payload);
  }

  modificar(id: number, payload: ActividadHorarioModificar): Observable<unknown> {
    return this.http.put<unknown>(`${this.url}/${encodeURIComponent(String(id))}`, payload);
  }

  consultar(id: number): Observable<ActividadHorarioDto> {
    return this.http.get<ActividadHorarioDto>(`${this.url}/${encodeURIComponent(String(id))}`);
  }

  listar(filtro: ActividadHorarioFiltro = {}): Observable<ActividadHorarioDto[]> {
    let params = new HttpParams();
    if (filtro.idServicio !== undefined && filtro.idServicio !== null) params = params.set('idServicio', String(filtro.idServicio));
    if (filtro.activo !== undefined && filtro.activo !== null) params = params.set('activo', String(filtro.activo));
    return this.http.get<ActividadHorarioDto[]>(this.url, { params });
  }

  cambiarEstado(id: number, payload: ActividadHorarioEstado): Observable<unknown> {
    return this.http.patch<unknown>(`${this.url}/${encodeURIComponent(String(id))}/estado`, payload);
  }
}
