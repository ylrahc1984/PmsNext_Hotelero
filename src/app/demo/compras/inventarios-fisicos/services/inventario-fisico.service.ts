import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from 'src/environments/environment';
import { HANDLE_FORBIDDEN_INLINE } from 'src/app/core/interceptors/http-context.tokens';
import { AjusteDetalle, AjusteResumen, ApiResponse, ConciliacionDetalle, ConciliacionGrupo, ConciliacionInvalidacion, ConciliacionResultado, ConciliacionResumen, ConciliacionVigencia, ConteoGrupo, ConteoProducto, ConteoResultado, GenerarInventarioFisicoRequest, GenerarInventarioFisicoResponse, HistoricoFiltro, HistoricoProducto, HistoricoResumen, InventarioFisicoAdministracion, InventarioFisicoAplicacion, InventarioFisicoFiltro, InventarioTrazabilidad } from '../models/inventario-fisico.models';

@Injectable({ providedIn: 'root' })
export class InventarioFisicoService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/inventarios-fisicos`;
  private conteoContext(): HttpContext { return new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true); }

  consultar(filtro: InventarioFisicoFiltro): Observable<InventarioFisicoAdministracion[]> {
    let params = new HttpParams();
    for (const key of ['fechaInicio', 'fechaFin', 'codAlmacen', 'estado', 'numInventario', 'busqueda'] as const) {
      const value = filtro[key]?.trim();
      if (value) params = params.set(key, value);
    }
    if (filtro.soloAbiertos !== undefined) params = params.set('soloAbiertos', String(filtro.soloAbiertos));
    return this.http.get<ApiResponse<InventarioFisicoAdministracion[]>>(this.url, { params, context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true) }).pipe(
      map((response) => {
        if (!response?.exito || !Array.isArray(response.datos)) {
          throw new Error(response?.mensaje || 'La consulta no devolvió un listado válido.');
        }
        return response.datos;
      })
    );
  }

  generarInventario(request: GenerarInventarioFisicoRequest): Observable<GenerarInventarioFisicoResponse> {
    return this.http.post<GenerarInventarioFisicoResponse>(this.url, request, { context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true) }).pipe(map((response) => {
      if (!response?.exito || !response.numInventario?.trim()) {
        throw new Error(response?.mensaje || 'La generación no devolvió un número de inventario válido. Verifique la administración antes de repetirla.');
      }
      return response;
    }));
  }


  private conteoUrl(numero: string): string { return `${this.url}/${encodeURIComponent(numero)}`; }

  private extraer<T>(response: ApiResponse<T>, mensaje: string): T {
    if (!response?.exito || response.datos == null) throw new Error(response?.mensaje || mensaje);
    return response.datos;
  }

  gruposConteo(numero: string): Observable<ConteoGrupo[]> {
    return this.http.get<ApiResponse<ConteoGrupo[]>>(`${this.conteoUrl(numero)}/grupos`, { context: this.conteoContext() }).pipe(
      map((response) => {
        const datos = this.extraer(response, 'No se pudieron cargar los grupos.');
        if (!Array.isArray(datos)) throw new Error('El servidor no devolvió un listado de grupos válido.');
        return datos;
      })
    );
  }

  productosConteo(numero: string): Observable<ConteoProducto[]> {
    // El endpoint administrativo también envía campos económicos. Descartarlos al entrar al servicio.
    return this.http.get<ApiResponse<ConteoProducto[]>>(`${this.conteoUrl(numero)}/productos`, { context: this.conteoContext() }).pipe(
      map((response) => {
        const datos = this.extraer(response, 'No se pudieron cargar los productos.');
        if (!Array.isArray(datos)) throw new Error('El servidor no devolvió un listado de productos válido.');
        return datos.filter((item) => !!item?.codProducto).map((item) => this.proyectarProducto(item));
      })
    );
  }

  productoConteo(numero: string, codigo: string): Observable<ConteoProducto | null> {
    return this.http.get<ApiResponse<ConteoProducto>>(`${this.conteoUrl(numero)}/productos/${encodeURIComponent(codigo)}`, { context: this.conteoContext() }).pipe(
      map((response) => response?.exito ? (response.datos ? this.proyectarProducto(response.datos) : null) : this.extraer(response, 'No se pudo consultar el producto.'))
    );
  }

  private proyectarProducto(item: ConteoProducto): ConteoProducto {
    return {
      codProducto: item.codProducto, nombreProducto: item.nombreProducto, unidadMedida: item.unidadMedida,
      ubicacion: item.ubicacion, numGrupo: item.numGrupo, codLinea: item.codLinea,
      codCategoria: item.codCategoria, cantidadFisica: item.cantidadFisica, contado: item.contado,
      fechaConteo: item.fechaConteo, operadorConteo: item.operadorConteo, estadoConteo: item.estadoConteo
    };
  }

  guardarConteo(numero: string, codigo: string, cantidad: string): Observable<ConteoResultado> {
    return this.http.put<ApiResponse<ConteoResultado>>(
      `${this.conteoUrl(numero)}/productos/${encodeURIComponent(codigo)}/conteo`,
      `{"cantidad":${cantidad}}`, { headers: { 'Content-Type': 'application/json' }, context: this.conteoContext() }
    ).pipe(map((response) => this.extraer(response, 'No se confirmó el conteo.')));
  }

  guardarLote(numero: string, detalle: { codProducto: string; cantidad: string }[]): Observable<ConteoResultado> {
    const body = `{"detalle":[${detalle.map((item) => `{"codProducto":${JSON.stringify(item.codProducto)},"cantidad":${item.cantidad}}`).join(',')}]}`;
    return this.http.put<ApiResponse<ConteoResultado>>(`${this.conteoUrl(numero)}/conteos`, body,
      { headers: { 'Content-Type': 'application/json' }, context: this.conteoContext() }).pipe(map((response) => this.extraer(response, 'No se confirmó el lote.')));
  }

  agregarProducto(numero: string, codigo: string, cantidad: string | null): Observable<ConteoResultado> {
    const body = `{"codProducto":${JSON.stringify(codigo)},"cantidad":${cantidad ?? 'null'}}`;
    return this.http.post<ApiResponse<ConteoResultado>>(`${this.conteoUrl(numero)}/productos`, body,
      { headers: { 'Content-Type': 'application/json' }, context: this.conteoContext() }).pipe(map((response) => this.extraer(response, 'No se confirmó el producto nuevo.')));
  }

  restablecerConteo(numero: string, codigo: string): Observable<ConteoResultado> {
    return this.http.delete<ApiResponse<ConteoResultado>>(`${this.conteoUrl(numero)}/productos/${encodeURIComponent(codigo)}/conteo`, { context: this.conteoContext() })
      .pipe(map((response) => this.extraer(response, 'No se confirmó el restablecimiento.')));
  }

  eliminarProducto(numero: string, codigo: string): Observable<ConteoResultado> {
    return this.http.delete<ApiResponse<ConteoResultado>>(`${this.conteoUrl(numero)}/productos/${encodeURIComponent(codigo)}`, { context: this.conteoContext() })
      .pipe(map((response) => this.extraer(response, 'No se confirmó la eliminación.')));
  }

  conciliar(numero: string, tipoCosto: 0 | 1 | 2): Observable<ConciliacionResultado> {
    return this.http.post<ApiResponse<ConciliacionResultado>>(`${this.conteoUrl(numero)}/conciliar`, { tipoCosto }, { context: this.conteoContext() })
      .pipe(map((response) => this.extraer(response, 'No se confirmó la conciliación.')));
  }

  invalidarConciliacion(numero: string): Observable<ConciliacionInvalidacion | null> {
    return this.http.delete<ApiResponse<ConciliacionInvalidacion>>(`${this.conteoUrl(numero)}/conciliacion`, { context: this.conteoContext() })
      .pipe(map((response) => {
        if (!response?.exito) throw new Error(response?.mensaje || 'No se confirmó la invalidación.');
        return response.datos;
      }));
  }

  resumenConciliacion(numero: string): Observable<ConciliacionResumen> {
    return this.http.get<ApiResponse<ConciliacionResumen>>(`${this.conteoUrl(numero)}/conciliacion/resumen`, { context: this.conteoContext() })
      .pipe(map((response) => this.extraer(response, 'No se pudo cargar el resumen de conciliación.')));
  }

  detalleConciliacion(numero: string): Observable<ConciliacionDetalle[]> {
    return this.http.get<ApiResponse<ConciliacionDetalle[]>>(`${this.conteoUrl(numero)}/conciliacion/detalle`, { context: this.conteoContext() })
      .pipe(map((response) => {
        const datos = this.extraer(response, 'No se pudo cargar el detalle de conciliación.');
        if (!Array.isArray(datos)) throw new Error('El servidor no devolvió un detalle válido.');
        return datos;
      }));
  }

  gruposConciliacion(numero: string): Observable<ConciliacionGrupo[]> {
    return this.http.get<ApiResponse<ConciliacionGrupo[]>>(`${this.conteoUrl(numero)}/conciliacion/grupos`, { context: this.conteoContext() })
      .pipe(map((response) => {
        const datos = this.extraer(response, 'No se pudieron cargar las categorías de conciliación.');
        if (!Array.isArray(datos)) throw new Error('El servidor no devolvió categorías válidas.');
        return datos;
      }));
  }

  vigenciaConciliacion(numero: string): Observable<ConciliacionVigencia> {
    return this.http.get<ApiResponse<ConciliacionVigencia>>(`${this.conteoUrl(numero)}/conciliacion/vigencia`, { context: this.conteoContext() })
      .pipe(map((response) => this.extraer(response, 'No se pudo verificar la vigencia.')));
  }

  aplicarInventario(numero: string): Observable<InventarioFisicoAplicacion> {
    return this.http.post<ApiResponse<InventarioFisicoAplicacion>>(`${this.conteoUrl(numero)}/aplicar`, null, { context: this.conteoContext() })
      .pipe(map((response) => this.extraer(response, 'No se confirmó la aplicación.')));
  }

  consultarHistorico(filtro: HistoricoFiltro): Observable<HistoricoResumen[]> {
    let params = new HttpParams();
    for (const key of ['fechaInicio', 'fechaFin', 'codAlmacen', 'numInventario', 'busqueda'] as const) {
      const value = filtro[key]?.trim();
      if (value) params = params.set(key, value);
    }
    if (filtro.incluirIniciales !== undefined) params = params.set('incluirIniciales', String(filtro.incluirIniciales));
    return this.http.get<ApiResponse<HistoricoResumen[]>>(`${this.url}/historico`, { params, context: this.conteoContext() })
      .pipe(map((response) => this.extraerLista(response, 'No se pudo consultar el histórico.')));
  }

  resumenHistorico(numero: string): Observable<HistoricoResumen> {
    return this.http.get<ApiResponse<HistoricoResumen>>(`${this.conteoUrl(numero)}/historico/resumen`, { context: this.conteoContext() })
      .pipe(map((response) => this.extraer(response, 'No se pudo cargar el resumen histórico.')));
  }

  productosHistoricos(numero: string): Observable<HistoricoProducto[]> {
    return this.http.get<ApiResponse<HistoricoProducto[]>>(`${this.conteoUrl(numero)}/historico/productos`, { context: this.conteoContext() })
      .pipe(map((response) => this.extraerLista(response, 'No se pudieron cargar los productos históricos.')));
  }

  ajustesHistoricos(numero: string): Observable<AjusteResumen[]> {
    return this.http.get<ApiResponse<AjusteResumen[]>>(`${this.conteoUrl(numero)}/ajustes`, { context: this.conteoContext() })
      .pipe(map((response) => this.extraerLista(response, 'No se pudieron cargar los ajustes.')));
  }

  detalleAjusteHistorico(numero: string, ajuste: string): Observable<AjusteDetalle> {
    return this.http.get<ApiResponse<AjusteDetalle>>(`${this.conteoUrl(numero)}/ajustes/${encodeURIComponent(ajuste)}`, { context: this.conteoContext() })
      .pipe(map((response) => this.extraer(response, 'No se pudo cargar el detalle del ajuste.')));
  }

  trazabilidadHistorica(numero: string): Observable<InventarioTrazabilidad> {
    return this.http.get<ApiResponse<InventarioTrazabilidad>>(`${this.conteoUrl(numero)}/trazabilidad`, { context: this.conteoContext() })
      .pipe(map((response) => this.extraer(response, 'No se pudo cargar la trazabilidad.')));
  }

  private extraerLista<T>(response: ApiResponse<T[]>, mensaje: string): T[] {
    const datos = this.extraer(response, mensaje);
    if (!Array.isArray(datos)) throw new Error(mensaje);
    return datos;
  }
}
