import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import {
  AplicarDescuentoRestauranteRequest,
  AplicarDescuentoRestauranteResponse,
  AutorizacionesDescuentoRestaurante,
  DescuentoAcumuladoRestaurante,
  HistorialDescuentoRestaurante,
  NotaDescuentoRestaurante
} from '../interfaces/restaurant-descuento.interface';

@Injectable({ providedIn: 'root' })
export class RestaurantDescuentoService {
  private readonly http = inject(HttpClient);
  private readonly url = `${(environment.apiUrl || '').replace(/\/+$/, '')}/descuentos-restaurante`;

  autorizaciones(nota: NotaDescuentoRestaurante): Observable<AutorizacionesDescuentoRestaurante> {
    return this.http.get<AutorizacionesDescuentoRestaurante>(`${this.url}/autorizaciones`, { params: this.notaParams(nota) });
  }

  acumulado(nota: NotaDescuentoRestaurante, idCuenta: number): Observable<DescuentoAcumuladoRestaurante> {
    return this.http.get<DescuentoAcumuladoRestaurante>(`${this.url}/acumulado`, { params: this.notaParams(nota).set('idCuenta', idCuenta) });
  }

  historial(nota: NotaDescuentoRestaurante, idCuenta: number): Observable<HistorialDescuentoRestaurante[]> {
    return this.http.get<HistorialDescuentoRestaurante[]>(`${this.url}/historial`, { params: this.notaParams(nota).set('idCuenta', idCuenta) });
  }

  aplicar(request: AplicarDescuentoRestauranteRequest): Observable<AplicarDescuentoRestauranteResponse> {
    return this.http.post<AplicarDescuentoRestauranteResponse>(`${this.url}/aplicar`, request);
  }

  private notaParams(nota: NotaDescuentoRestaurante): HttpParams {
    return new HttpParams().set('tipNdp', nota.tipNdp).set('serieNdp', nota.serieNdp).set('numNdp', nota.numNdp);
  }
}
