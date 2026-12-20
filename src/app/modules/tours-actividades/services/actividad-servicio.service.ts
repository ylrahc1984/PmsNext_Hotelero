import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import {
  ActividadServicioCrear, ActividadServicioDto, ActividadServicioEstado,
  ActividadServicioFiltro, ActividadServicioModificar
} from '../models/actividad-servicio.models';

@Injectable({ providedIn: 'root' })
export class ActividadServicioService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl.replace(/\/+$/, '')}/actividades/servicios`;

  crear(payload: ActividadServicioCrear): Observable<unknown> {
    return this.http.post<unknown>(this.url, payload);
  }

  modificar(id: number, payload: ActividadServicioModificar): Observable<unknown> {
    return this.http.put<unknown>(`${this.url}/${encodeURIComponent(String(id))}`, payload);
  }

  consultar(id: number): Observable<ActividadServicioDto> {
    return this.http.get<ActividadServicioDto>(`${this.url}/${encodeURIComponent(String(id))}`);
  }

  listar(filtro: ActividadServicioFiltro = {}): Observable<ActividadServicioDto[]> {
    let params = new HttpParams();
    if (filtro.activo !== undefined && filtro.activo !== null) params = params.set('activo', String(filtro.activo));
    if (filtro.busqueda !== undefined && filtro.busqueda !== null) params = params.set('busqueda', filtro.busqueda);
    return this.http.get<ActividadServicioDto[]>(this.url, { params });
  }

  cambiarEstado(id: number, payload: ActividadServicioEstado): Observable<unknown> {
    return this.http.patch<unknown>(`${this.url}/${encodeURIComponent(String(id))}/estado`, payload);
  }
}
