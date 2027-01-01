import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import {
  ConfiguracionDescarga,
  DescargaApiResponse,
  DiagnosticoLineaDescarga,
  DiagnosticoListaDescarga,
  EliminarDescarga,
  LineaDescarga,
  LineasDescarga,
  ModificarDescarga,
  RegistrarDescarga,
  RegularizarDescarga,
  ResultadoDescarga
} from './almacenes-descarga-recetas.models';

@Injectable({ providedIn: 'root' })
export class AlmacenesDescargaRecetasService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/almacenes-descarga-recetas`;
  configuraciones(codLstPrecio: string, codReceta: string): Observable<DescargaApiResponse<ConfiguracionDescarga[]>> {
    return this.http.get<DescargaApiResponse<ConfiguracionDescarga[]>>(`${this.base}/configuraciones`, {
      params: { codLstPrecio, codReceta }
    });
  }
  lineas(codReceta: string): Observable<DescargaApiResponse<LineasDescarga<LineaDescarga>>> {
    return this.http.get<DescargaApiResponse<LineasDescarga<LineaDescarga>>>(`${this.base}/lineas`, { params: { codReceta } });
  }
  diagnosticoReceta(codLstPrecio: string, codReceta: string): Observable<DescargaApiResponse<LineasDescarga<DiagnosticoLineaDescarga>>> {
    return this.http.get<DescargaApiResponse<LineasDescarga<DiagnosticoLineaDescarga>>>(`${this.base}/diagnostico/receta`, {
      params: { codLstPrecio, codReceta }
    });
  }
  diagnosticoLista(codLstPrecio: string): Observable<DescargaApiResponse<DiagnosticoListaDescarga[]>> {
    return this.http.get<DescargaApiResponse<DiagnosticoListaDescarga[]>>(`${this.base}/diagnostico/lista`, { params: { codLstPrecio } });
  }
  registrar(payload: RegistrarDescarga): Observable<DescargaApiResponse<ResultadoDescarga | null>> {
    return this.http.post<DescargaApiResponse<ResultadoDescarga | null>>(`${this.base}/configuraciones`, payload);
  }
  modificar(payload: ModificarDescarga): Observable<DescargaApiResponse<ResultadoDescarga | null>> {
    return this.http.put<DescargaApiResponse<ResultadoDescarga | null>>(`${this.base}/configuraciones`, payload);
  }
  eliminar(payload: EliminarDescarga): Observable<DescargaApiResponse<ResultadoDescarga | null>> {
    const params = new HttpParams()
      .set('codLstPrecio', payload.codLstPrecio)
      .set('codReceta', payload.codReceta)
      .set('codLinea', payload.codLinea)
      .set('codAlmacen', payload.codAlmacen)
      .set('registrosEsperados', payload.registrosEsperados);
    return this.http.delete<DescargaApiResponse<ResultadoDescarga | null>>(`${this.base}/configuraciones`, { params });
  }
  regularizar(payload: RegularizarDescarga): Observable<DescargaApiResponse<ResultadoDescarga | null>> {
    return this.http.post<DescargaApiResponse<ResultadoDescarga | null>>(`${this.base}/regularizar`, payload);
  }
}
