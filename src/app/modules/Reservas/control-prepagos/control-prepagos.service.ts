import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import { ControlPrepagosFiltro, EstadoPagoReserva, HistorialPrepagoReserva, IndicadoresPrepagos, ResumenPrepagosAgencia } from './control-prepagos.models';

@Injectable({ providedIn: 'root' })
export class ControlPrepagosService {
  private readonly http = inject(HttpClient);
  private readonly base = `${(environment.apiUrl ?? '').toString().replace(/\/+$/, '')}/reservas/control-prepagos`;

  obtenerDetalle(filtros: ControlPrepagosFiltro): Observable<EstadoPagoReserva[]> {
    return this.http.get<EstadoPagoReserva[]>(`${this.base}/detalle`, { params: this.params(filtros) });
  }
  obtenerAgencias(filtros: ControlPrepagosFiltro): Observable<ResumenPrepagosAgencia[]> {
    return this.http.get<ResumenPrepagosAgencia[]>(`${this.base}/agencias`, { params: this.params(filtros) });
  }
  obtenerHistorial(codReserva: string): Observable<HistorialPrepagoReserva[]> {
    return this.http.get<HistorialPrepagoReserva[]>(`${this.base}/${encodeURIComponent(codReserva)}/historial`);
  }
  obtenerIndicadores(filtros: ControlPrepagosFiltro): Observable<IndicadoresPrepagos[]> {
    return this.http.get<IndicadoresPrepagos[]>(`${this.base}/indicadores`, { params: this.params(filtros) });
  }

  private params(filtros: ControlPrepagosFiltro): HttpParams {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filtros)) {
      if (value !== undefined && value !== null && (value !== '' || key === 'estados')) {
        params = params.set(key, String(value));
      }
    }
    return params;
  }
}
