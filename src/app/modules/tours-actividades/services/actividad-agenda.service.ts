import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import { ActividadAgendaDto, ActividadAgendaFiltro } from '../models/actividad-agenda.models';

@Injectable({ providedIn: 'root' })
export class ActividadAgendaService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl.replace(/\/+$/, '')}/actividades/agenda`;

  consultar(filtro: ActividadAgendaFiltro = {}): Observable<ActividadAgendaDto> {
    let params = new HttpParams();
    if (filtro.fecha !== undefined && filtro.fecha !== null) params = params.set('fecha', filtro.fecha);
    if (filtro.incluirCanceladas !== undefined && filtro.incluirCanceladas !== null) {
      params = params.set('incluirCanceladas', String(filtro.incluirCanceladas));
    }
    return this.http.get<ActividadAgendaDto>(this.url, { params });
  }
}
