import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from 'src/environments/environment';
import { MovimientoAlmacen, MovimientoAlmacenConsultaResponse, MovimientoAlmacenDetalle, MovimientoAlmacenFiltro, MovimientoAlmacenRequest, MovimientoAlmacenWriteResponse } from './movimientos-almacen.model';

@Injectable({ providedIn: 'root' })
export class MovimientosAlmacenService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/movimientos-almacen`;
  filtrosGuardados: MovimientoAlmacenFiltro | null = null;
  refrescarAlVolver = false;

  consultar(filtro: MovimientoAlmacenFiltro): Observable<MovimientoAlmacen[]> {
    let params = new HttpParams().set('fechaInicio', filtro.fechaInicio).set('fechaFin', filtro.fechaFin);
    for (const key of ['tipoDocumento', 'numeroDocumento', 'almacenOrigen', 'almacenDestino'] as const) {
      const value = filtro[key]?.trim();
      if (value) params = params.set(key, value);
    }
    return this.http.get<MovimientoAlmacenConsultaResponse>(this.url, { params }).pipe(
      map((response) => {
        if (!response.exito || !Array.isArray(response.datos)) {
          throw new Error(response.mensaje || 'La consulta no devolvió una respuesta válida.');
        }
        return response.datos;
      })
    );
  }

  buscarExacto(tipoDocumento: string, numeroDocumento: string): Observable<MovimientoAlmacen> {
    const params = new HttpParams().set('tipoDocumento', tipoDocumento).set('numeroDocumento', numeroDocumento);
    return this.http.get<MovimientoAlmacenConsultaResponse>(`${this.url}/buscar`, { params }).pipe(
      map((response) => {
        const item = response.datos?.find((value) => value.tipoDocumento === tipoDocumento && value.numeroDocumento === numeroDocumento);
        if (!response.exito || !item) throw new Error(response.mensaje || 'No se encontró el movimiento solicitado.');
        return item;
      })
    );
  }

  detalle(tipoDocumento: string, numeroDocumento: string): Observable<MovimientoAlmacenDetalle[]> {
    const url = `${this.url}/${encodeURIComponent(tipoDocumento)}/${encodeURIComponent(numeroDocumento)}/detalle`;
    return this.http.get<{ exito: boolean; mensaje: string; datos: MovimientoAlmacenDetalle[] | null }>(url).pipe(
      map((response) => {
        if (!response.exito || !Array.isArray(response.datos)) throw new Error(response.mensaje || 'No se pudo consultar el detalle.');
        return response.datos;
      })
    );
  }

  guardar(request: MovimientoAlmacenRequest, identificacion?: { tipoDocumento: string; numeroDocumento: string }): Observable<MovimientoAlmacenWriteResponse> {
    const url = identificacion
      ? `${this.url}/${encodeURIComponent(identificacion.tipoDocumento)}/${encodeURIComponent(identificacion.numeroDocumento)}`
      : this.url;
    const result = identificacion
      ? this.http.put<MovimientoAlmacenWriteResponse>(url, request)
      : this.http.post<MovimientoAlmacenWriteResponse>(url, request);
    return result.pipe(map((response) => {
      if (!response.exito) throw new Error(response.mensaje || 'El movimiento fue rechazado.');
      return response;
    }));
  }

  anular(tipoDocumento: string, numeroDocumento: string): Observable<MovimientoAlmacenWriteResponse> {
    const url = `${this.url}/${encodeURIComponent(tipoDocumento)}/${encodeURIComponent(numeroDocumento)}`;
    return this.http.delete<MovimientoAlmacenWriteResponse>(url).pipe(map((response) => {
      if (!response.exito) throw new Error(response.mensaje || 'No se pudo anular el movimiento.');
      return response;
    }));
  }
}
