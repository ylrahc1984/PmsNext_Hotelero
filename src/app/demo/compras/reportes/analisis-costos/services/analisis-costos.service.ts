import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { normalizePmsDateInputDDMMYYYY } from 'src/app/core/utils/pms-date.util';
import { environment } from 'src/environments/environment';
import { AnalisisCostos, AnalisisCostosFiltro, AnalisisCostosHistorial, AnalisisCostosHistorialFiltro } from '../models/analisis-costos.model';

interface ConsultaResponse<T> {
  exito: boolean;
  mensaje: string;
  datos: T[] | null;
}

type TextoFiltro = 'linea' | 'categoria' | 'codProducto' | 'busqueda';
type BooleanoFiltro = 'soloAumentos' | 'soloDisminuciones' | 'soloAlertas';
type NumeroFiltro = 'porcentajeVariacion' | 'porcentajeAlerta';

@Injectable({ providedIn: 'root' })
export class AnalisisCostosService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/analisis-costos`;

  consultarAnalisisCostos(filtros: AnalisisCostosFiltro): Observable<AnalisisCostos[]> {
    const params = this.filtros(filtros, ['linea', 'categoria', 'codProducto', 'busqueda'], ['soloAumentos', 'soloDisminuciones', 'soloAlertas'], ['porcentajeVariacion', 'porcentajeAlerta']);
    return this.http.get<ConsultaResponse<AnalisisCostos>>(this.url, { params }).pipe(map((response) => this.datos(response)));
  }

  consultarHistorialProducto(codProducto: string, filtros: AnalisisCostosHistorialFiltro = {}): Observable<AnalisisCostosHistorial[]> {
    if (!codProducto?.trim()) throw new Error('El código de producto es obligatorio.');
    const url = `${this.url}/productos/${encodeURIComponent(codProducto)}/historial`;
    const params = this.filtros(filtros);
    return this.http.get<ConsultaResponse<AnalisisCostosHistorial>>(url, { params }).pipe(map((response) => this.datos(response)));
  }

  private filtros(
    filtros: AnalisisCostosFiltro,
    texto: TextoFiltro[] = [],
    booleanos: BooleanoFiltro[] = [],
    numeros: NumeroFiltro[] = []
  ): HttpParams {
    let params = new HttpParams();
    for (const key of ['fechaInicio', 'fechaFin'] as const) {
      const value = filtros[key];
      if (value !== undefined && value !== '') {
        const normalized = normalizePmsDateInputDDMMYYYY(value);
        if (!normalized) throw new Error('Las fechas deben tener el formato dd/MM/yyyy.');
        params = params.set(key, normalized);
      }
    }
    const camposTexto = ['almacen', 'codProveedor', 'moneda', 'unidadMedida', ...texto] as const;
    for (const key of camposTexto) {
      const value = filtros[key];
      if (value !== undefined && value !== '') params = params.set(key, value);
    }
    for (const key of booleanos) {
      const value = filtros[key];
      if (value !== undefined) params = params.set(key, String(value));
    }
    for (const key of numeros) {
      const value = filtros[key];
      if (value !== undefined) params = params.set(key, String(value));
    }
    return params;
  }

  private datos<T>(response: ConsultaResponse<T>): T[] {
    const mensaje = 'La consulta no devolvió una respuesta válida.';
    if (!response?.exito) throw new Error(response?.mensaje || mensaje);
    if (!Array.isArray(response.datos)) throw new Error(mensaje);
    return response.datos;
  }
}
