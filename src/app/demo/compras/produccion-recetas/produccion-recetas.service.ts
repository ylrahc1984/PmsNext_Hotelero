import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { HANDLE_FORBIDDEN_INLINE } from 'src/app/core/interceptors/http-context.tokens';
import { environment } from 'src/environments/environment';
import { AnulacionReceta, AnularReceta, ConfirmacionReceta, ConfirmarReceta, ConfirmarAsientoReceta, ConsolidadoProductoReceta, ConsumoReceta, DetalleHistoricoReceta, EstadoDiarioReceta, FiltroHistorialProduccionRecetas, FiltroPeriodoProduccionRecetas, JornadaReceta, ProduccionRecetaHistorial, ResumenAlmacenReceta, ResultadoAsientoReceta, SimulacionAsientoReceta, SimulacionReceta, SolicitudAsientoReceta } from './produccion-recetas.models';

interface ApiResponse<T> {
  exito: boolean;
  datos: T;
  mensaje?: string;
}

@Injectable({ providedIn: 'root' })
export class ProduccionRecetasService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/produccion-recetas`;

  simularAsiento(solicitud: SolicitudAsientoReceta): Observable<SimulacionAsientoReceta> {
    return this.http.post<ApiResponse<SimulacionAsientoReceta> | SimulacionAsientoReceta>(
      `${this.url}/asiento/simular`, solicitud, { context: this.context() }
    ).pipe(map((response) => {
      // exito=false es un resultado funcional que conserva detalle e incidencias.
      const result = 'datos' in response ? response.datos : response;
      if (!result?.resumen || !Array.isArray(result.detalle) || !Array.isArray(result.incidencias) ||
          !Array.isArray(result.distribucion) || typeof result.puedeConfirmar !== 'boolean') {
        throw new Error('El servidor no devolvió una simulación contable válida.');
      }
      return result;
    }));
  }

  confirmarAsiento(solicitud: ConfirmarAsientoReceta): Observable<ResultadoAsientoReceta> {
    // Una escritura incierta requiere verificar el detalle; nunca se reintenta automáticamente.
    return this.http.post<ApiResponse<ResultadoAsientoReceta> | ResultadoAsientoReceta>(
      `${this.url}/asiento/confirmar`, solicitud, { context: this.context() }
    ).pipe(map((response) => {
      const result = 'datos' in response ? response.datos : response;
      if (!result || typeof result.exito !== 'boolean' || !result.numeroOperacion ||
          !result.puntoVenta || !result.fechaProduccion || !result.empresa ||
          typeof result.esPrueba !== 'boolean' || !result.estado) {
        throw new Error('La respuesta contable es incompleta; verifique el detalle de producción.');
      }
      return result;
    }));
  }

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

  consultarEstadoDiario(fecha: string): Observable<EstadoDiarioReceta[]> {
    return this.http.get<ApiResponse<EstadoDiarioReceta[]> | EstadoDiarioReceta[]>(
      `${this.url}/estado-diario`, { params: new HttpParams().set('fecha', fecha), context: this.context() }
    ).pipe(map((response) => {
      const items = this.unwrapArray(response, 'estados diarios');
      for (const item of items) {
        for (const key of ['totalListasPrincipales', 'totalConfiguraciones', 'recetasConfiguradas', 'almacenesConfigurados', 'totalIngredientes', 'productosDiferentes', 'almacenesUtilizados'] as const) {
          this.safeInteger(item[key], key);
        }
      }
      return items;
    }));
  }

  consultarConsumos(puntoVenta: string, fecha: string): Observable<ConsumoReceta[]> {
    return this.http.get<ApiResponse<ConsumoReceta[]> | ConsumoReceta[]>(`${this.url}/consumos`, {
      params: new HttpParams().set('puntoVenta', puntoVenta).set('fecha', fecha), context: this.context()
    }).pipe(map((response) => {
      const items = this.unwrapArray(response, 'consumos');
      for (const item of items) {
        this.safeInteger(item.idConsumo, 'idConsumo');
        this.safeInteger(item.lineasOrigen, 'lineasOrigen');
      }
      return items;
    }));
  }

  simularProduccion(solicitud: JornadaReceta): Observable<SimulacionReceta> {
    return this.http.post<ApiResponse<SimulacionReceta> | SimulacionReceta>(`${this.url}/simular`, solicitud, { context: this.context() })
      .pipe(map((response) => {
        const result = this.unwrap(response);
        if (result?.exito !== true || !result.resumen || !Array.isArray(result.ingredientes) || !Array.isArray(result.incidencias) ||
            !Array.isArray(result.productosConsolidados) || !Array.isArray(result.almacenes) ||
            typeof result.puedeConfirmar !== 'boolean') throw new Error('El servidor no devolvió una simulación válida.');
        for (const key of ['lineasOrigen', 'consumosConsolidados', 'recetasDiferentes', 'ingredientesCalculados', 'productosDiferentes', 'ingredientesDirectos', 'ingredientesSubrecetas', 'ingredientesNivel1', 'ingredientesNivel2', 'ingredientesNivel3OMas', 'nivelMaximoExpansion', 'ingredientesSinCosto', 'ingredientesAsignados', 'ingredientesSinAlmacen', 'almacenesDiferentes', 'totalErrores', 'totalAdvertencias'] as const) {
          this.safeInteger(result.resumen[key], key);
        }
        for (const item of result.ingredientes) { this.safeInteger(item.idIngrediente, 'idIngrediente'); this.safeInteger(item.idConsumo, 'idConsumo'); this.safeInteger(item.nivel, 'nivel'); this.safeInteger(item.codEquivalencia, 'codEquivalencia'); }
        for (const item of result.incidencias) { this.safeInteger(item.idIncidencia, 'idIncidencia'); this.safeInteger(item.idConsumo, 'idConsumo'); }
        for (const item of result.productosConsolidados) { this.safeInteger(item.lineasIngredientes, 'lineasIngredientes'); this.safeInteger(item.lineasSinCosto, 'lineasSinCosto'); }
        for (const item of result.almacenes) { this.safeInteger(item.lineasIngredientes, 'lineasIngredientes'); this.safeInteger(item.productosDiferentes, 'productosDiferentes'); this.safeInteger(item.lineasSinCosto, 'lineasSinCosto'); }
        return result;
      }));
  }

  confirmarProduccion(solicitud: ConfirmarReceta): Observable<ConfirmacionReceta> {
    // Sin retry: el procedimiento puede registrar la operación antes de perderse la respuesta HTTP.
    return this.http.post<ApiResponse<ConfirmacionReceta> | ConfirmacionReceta>(`${this.url}/confirmar`, solicitud, { context: this.context() })
      .pipe(map((response) => {
        const result = this.unwrap(response);
        if (!result || typeof result.esPrueba !== 'boolean' || !result.estado || !result.numeroOperacion?.trim() ||
            !Number.isFinite(result.totalRegistrado)) {
          throw new Error('La respuesta de confirmación es incompleta; verifique el estado diario.');
        }
        this.safeInteger(result.lineasDetalle, 'lineasDetalle');
        this.safeInteger(result.advertencias, 'advertencias');
        return result;
      }));
  }

  anularProduccion(solicitud: AnularReceta): Observable<AnulacionReceta> {
    // Operación de escritura: un error de comunicación no implica que el procedimiento haya revertido.
    return this.http.post<ApiResponse<AnulacionReceta> | AnulacionReceta>(`${this.url}/anular`, solicitud, { context: this.context() })
      .pipe(map((response) => {
        const result = this.unwrap(response);
        if (!result || !result.tipoOperacion?.trim() || !result.numeroOperacion?.trim() ||
            !result.puntoVenta?.trim() || !result.fechaProceso || typeof result.esPrueba !== 'boolean' ||
            !result.estado?.trim() || (result.totalEncabezado !== null && !Number.isFinite(result.totalEncabezado)) ||
            !Number.isFinite(result.totalDetalle)) {
          throw new Error('La respuesta de anulación es incompleta; verifique el historial antes de repetir la operación.');
        }
        this.safeInteger(result.lineasDetalle, 'lineasDetalle');
        return result;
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
    return this.getProductosConsolidados(new HttpParams().set('numeroOperacion', numeroOperacion));
  }

  consultarConsolidadoPeriodo(filtros: FiltroPeriodoProduccionRecetas): Observable<ConsolidadoProductoReceta[]> {
    return this.getProductosConsolidados(this.paramsPeriodo(filtros));
  }

  private getProductosConsolidados(params: HttpParams): Observable<ConsolidadoProductoReceta[]> {
    return this.http.get<ApiResponse<ConsolidadoProductoReceta[]> | ConsolidadoProductoReceta[]>(
      `${this.url}/consolidado-productos`, { params, context: this.context() }
    ).pipe(map((response) => {
      const items = this.unwrapArray(response, 'productos consolidados');
      for (const item of items) for (const key of ['totalRegistros', 'recetasDiferentes', 'procesosDiferentes', 'puntosVentaDiferentes'] as const) this.safeInteger(item[key], key);
      return items;
    }));
  }

  consultarResumenAlmacenes(numeroOperacion: string): Observable<ResumenAlmacenReceta[]> {
    return this.getResumenAlmacenes(new HttpParams().set('numeroOperacion', numeroOperacion));
  }

  consultarResumenPeriodo(filtros: FiltroPeriodoProduccionRecetas): Observable<ResumenAlmacenReceta[]> {
    return this.getResumenAlmacenes(this.paramsPeriodo(filtros));
  }

  private getResumenAlmacenes(params: HttpParams): Observable<ResumenAlmacenReceta[]> {
    return this.http.get<ApiResponse<ResumenAlmacenReceta[]> | ResumenAlmacenReceta[]>(
      `${this.url}/resumen-almacenes`, { params, context: this.context() }
    ).pipe(map((response) => {
      const items = this.unwrapArray(response, 'resumen por almacén');
      for (const item of items) for (const key of ['totalIngredientes', 'productosDiferentes', 'recetasDiferentes', 'procesosDiferentes', 'puntosVentaDiferentes'] as const) this.safeInteger(item[key], key);
      return items;
    }));
  }

  private paramsPeriodo(filtros: FiltroPeriodoProduccionRecetas): HttpParams {
    let params = new HttpParams().set('fechaInicio', filtros.fechaInicio).set('fechaFin', filtros.fechaFin);
    if (filtros.puntoVenta?.trim()) params = params.set('puntoVenta', filtros.puntoVenta.trim());
    if (filtros.almacen?.trim()) params = params.set('almacen', filtros.almacen.trim());
    return params;
  }

  private context(): HttpContext { return new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true); }

  private unwrap<T>(response: ApiResponse<T> | T): T {
    if (response && typeof response === 'object' && 'datos' in response) {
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
