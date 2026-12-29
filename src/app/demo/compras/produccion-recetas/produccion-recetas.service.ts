import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { HANDLE_FORBIDDEN_INLINE } from 'src/app/core/interceptors/http-context.tokens';
import { environment } from 'src/environments/environment';
import { ConsolidadoProductoReceta, DetalleHistoricoReceta, FiltroHistorialProduccionRecetas, ProduccionRecetaHistorial, ResumenAlmacenReceta } from './produccion-recetas.models';

interface ApiResponse<T> {
  exito: boolean;
  datos: T;
  mensaje?: string;
}

@Injectable({ providedIn: 'root' })
export class ProduccionRecetasService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/produccion-recetas`;

  consultarHistorial(filtros: FiltroHistorialProduccionRecetas): Observable<ProduccionRecetaHistorial[]> {
    let params = new HttpParams().set('fechaInicio', filtros.fechaInicio);
    for (const key of ['fechaFin', 'puntoVenta', 'numeroOperacion', 'busqueda'] as const) {
      const value = filtros[key]?.trim();
      if (value) params = params.set(key, value);
    }
    return this.http.get<ApiResponse<ProduccionRecetaHistorial[]> | ProduccionRecetaHistorial[]>(
      `${this.url}/historial`, { params, context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true) }
    ).pipe(map((response) => {
      if (Array.isArray(response)) return response;
      if (!response?.exito || !Array.isArray(response.datos)) {
        throw new Error(response?.mensaje || 'El servidor no devolvió un historial válido.');
      }
      return response.datos;
    }));
  }

  consultarDetalle(numeroOperacion: string): Observable<DetalleHistoricoReceta> {
    return this.http.get<ApiResponse<DetalleHistoricoReceta> | DetalleHistoricoReceta>(
      `${this.url}/${encodeURIComponent(numeroOperacion)}/detalle`, { context: this.context() }
    ).pipe(map((response) => {
      const data = this.unwrap(response);
      if (!data || !data.encabezado || !Array.isArray(data.ingredientes)) {
        throw new Error('El servidor no devolvió un detalle histórico válido.');
      }
      for (const item of data.ingredientes) this.safeInteger(item.codEquivalencia, 'codEquivalencia');
      return data;
    }));
  }

  consultarProductosConsolidados(numeroOperacion: string): Observable<ConsolidadoProductoReceta[]> {
    return this.http.get<ApiResponse<ConsolidadoProductoReceta[]> | ConsolidadoProductoReceta[]>(
      `${this.url}/consolidado-productos`, { params: new HttpParams().set('numeroOperacion', numeroOperacion), context: this.context() }
    ).pipe(map((response) => {
      const items = this.unwrapArray(response, 'productos consolidados');
      for (const item of items) for (const key of ['totalRegistros', 'recetasDiferentes', 'procesosDiferentes', 'puntosVentaDiferentes'] as const) this.safeInteger(item[key], key);
      return items;
    }));
  }

  consultarResumenAlmacenes(numeroOperacion: string): Observable<ResumenAlmacenReceta[]> {
    return this.http.get<ApiResponse<ResumenAlmacenReceta[]> | ResumenAlmacenReceta[]>(
      `${this.url}/resumen-almacenes`, { params: new HttpParams().set('numeroOperacion', numeroOperacion), context: this.context() }
    ).pipe(map((response) => {
      const items = this.unwrapArray(response, 'resumen por almacén');
      for (const item of items) for (const key of ['totalIngredientes', 'productosDiferentes', 'recetasDiferentes', 'procesosDiferentes', 'puntosVentaDiferentes'] as const) this.safeInteger(item[key], key);
      return items;
    }));
  }

  private context(): HttpContext { return new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true); }

  private unwrap<T>(response: ApiResponse<T> | T): T {
    if (response && typeof response === 'object' && 'exito' in response) {
      if (!response.exito || response.datos == null) throw new Error(response.mensaje || 'La consulta no devolvió datos válidos.');
      return response.datos;
    }
    return response as T;
  }

  private unwrapArray<T>(response: ApiResponse<T[]> | T[], name: string): T[] {
    const data = this.unwrap(response);
    if (!Array.isArray(data)) throw new Error(`El servidor no devolvió un listado válido de ${name}.`);
    return data;
  }

  private safeInteger(value: number | null, field: string): void {
    if (value !== null && !Number.isSafeInteger(value)) throw new Error(`El campo ${field} excede el rango entero seguro de JavaScript o no es válido.`);
  }
}
