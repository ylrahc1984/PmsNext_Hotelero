import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import { RecetaModificadorDisponible } from '../interfaces/receta-modificador-disponible.interface';

@Injectable({ providedIn: 'root' })
export class RecetaModificadorService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  obtenerDisponibles(codReceta: string, codLstPrecio: string): Observable<RecetaModificadorDisponible[]> {
    const params = new HttpParams().set('codLstPrecio', codLstPrecio);
    return this.http.get<RecetaModificadorDisponible[]>(
      `${this.baseUrl}/recetas/${encodeURIComponent(codReceta)}/modificadores/disponibles`,
      { params }
    );
  }
}
