import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { normalizePmsDateInputDDMMYYYY } from 'src/app/core/utils/pms-date.util';
import { environment } from 'src/environments/environment';
import { AnalisisInventarioFiltro } from '../models/analisis-inventario-filtro.model';
import { AnalisisInventario } from '../models/analisis-inventario.model';
import { AnalisisProveedorProducto } from '../models/analisis-proveedor-producto.model';

interface ConsultaResponse<T> {
  exito: boolean;
  mensaje: string;
  datos: T[] | null;
}

@Injectable({ providedIn: 'root' })
export class AnalisisInventarioService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/analisis-inventario`;

  consultarInventario(filtro: AnalisisInventarioFiltro = {}): Observable<AnalisisInventario[]> {
    let params = new HttpParams();
    for (const key of ['almacen', 'linea', 'categoria', 'codProducto', 'busqueda', 'estadoStock', 'estadoActividad', 'codProveedor'] as const) {
      const value = filtro[key];
      if (value !== undefined && value !== '') params = params.set(key, value);
    }
    for (const key of ['soloConExistencia', 'soloSinCosto', 'soloInmovilizado', 'soloAlertas'] as const) {
      const value = filtro[key];
      if (value !== undefined) params = params.set(key, String(value));
    }
    if (filtro.diasInmovilizado !== undefined) params = params.set('diasInmovilizado', String(filtro.diasInmovilizado));
    if (filtro.fechaCorte !== undefined) params = params.set('fechaCorte', this.fechaCorte(filtro.fechaCorte));
    return this.http.get<ConsultaResponse<AnalisisInventario>>(this.url, { params }).pipe(
      map((response) => this.datos(response))
    );
  }

  consultarProveedoresProducto(codProducto: string, fechaCorte?: string): Observable<AnalisisProveedorProducto[]> {
    if (!codProducto) throw new Error('El código de producto es obligatorio.');
    const url = `${this.url}/productos/${encodeURIComponent(codProducto)}/proveedores`;
    const params = fechaCorte === undefined ? new HttpParams() : new HttpParams().set('fechaCorte', this.fechaCorte(fechaCorte));
    return this.http.get<ConsultaResponse<AnalisisProveedorProducto>>(url, { params }).pipe(
      map((response) => this.datos(response))
    );
  }

  private fechaCorte(value: string): string {
    const normalized = normalizePmsDateInputDDMMYYYY(value);
    if (!normalized) throw new Error('La fecha de corte debe tener el formato dd/MM/yyyy.');
    return normalized;
  }

  private datos<T>(response: ConsultaResponse<T>): T[] {
    if (!response.exito || !Array.isArray(response.datos)) {
      throw new Error(response.mensaje || 'La consulta no devolvió una respuesta válida.');
    }
    return response.datos;
  }
}
