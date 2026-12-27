import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from 'src/environments/environment';
import { KardexAnalisis, KardexFiltro, KardexRespuesta } from '../models/analisis-kardex.model';

@Injectable({ providedIn: 'root' })
export class AnalisisKardexService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/analisis-kardex`;

  consultar(filtro: KardexFiltro): Observable<KardexAnalisis> {
    const params = new HttpParams()
      .set('codAlmacen', filtro.codAlmacen)
      .set('codProducto', filtro.codProducto)
      .set('fechaInicial', filtro.fechaInicial)
      .set('fechaFinal', filtro.fechaFinal);
    return this.http.get<KardexRespuesta>(this.url, { params }).pipe(map((response) => {
      if (!response?.exito || !response.datos) throw new Error(response?.mensaje || 'La consulta no devolvió un Kardex válido.');
      const datos = response.datos;
      if (!datos.resumen || !Array.isArray(datos.movimientos) || !Array.isArray(datos.resumenPorTipo) || !Array.isArray(datos.evolucionDiaria)) {
        throw new Error('La consulta no devolvió un Kardex válido.');
      }
      return datos;
    }));
  }
}
