import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from 'src/environments/environment';

export type ModoPrecio = 'R' | 'N';

export interface ServicioListaPrecioApiItem {
  ReglaPrecioID?: number;
  CodServicio?: string;
  NomServicio?: string;
  MPV05_CodLstPrecio?: string;
  MPV01_CodCategoria?: string;
  MPV01_CodGrupo?: string;
  MPV05_CodProducto?: string;
  MPV05_DesProducto?: string;
  MPV05_NomCorto?: string;
  MPV05_PrecioTotal?: number | string | null;
  MPV05_CostoProdu?: number | string | null;
  MPV05_Impuesto?: number | string | null;
  MPV05_Moneda?: string;
  MPV00_NomCategoria?: string;
  CodGrupo?: string;
  codGrupo?: string;
  mpV01_CodGrupo?: string;
  AreaProdu?: string;
  areaProdu?: string;
  Area?: string;
  area?: string;
  UMedida?: string;
  MPV01_UMedida?: string;
  mpV01_UMedida?: string;
  uMedida?: string;
  unidadMedida?: string;
  PorImp?: number | string | null;
  PorImpuesto?: number | string | null;
  PPV01_PorImp?: number | string | null;
  porImp?: number | string | null;
  porImpuesto?: number | string | null;
  Impuesto?: number | string | null;
  Moneda?: string;
  Precios: Array<{
    tipoPax?: string | null;
    descripcion?: string | null;
    precio?: number | null;
    montoComision?: number | null;
    comision?: number | null;
    // Compatibilidad con variantes anteriores.
    tipo?: string | null;
  }>;
}

export interface ServicioListaPrecioApiResponse {
  datos?: ServicioListaPrecioApiItem[];
}

export interface ServicioListaPrecioItem {
  reglaPrecioId: number;
  codigoServicio: string;
  nombreServicio: string;
  precioUnitario: number;
  moneda: string;
  areaProdu: string;
  area: string;
  uMedida: string;
  porImp: number;
}

@Injectable({ providedIn: 'root' })
export class ServiciosListaPrecioService {
  private readonly apiUrl = `${environment.apiUrl}/detalle-lista-precio`;

  constructor(private http: HttpClient) {}

  getServiciosLista(
    codLista: string,
    pageNumber: number,
    pageSize: number,
    searchTerm?: string
  ): Observable<ServicioListaPrecioApiItem[]> {
    const codLstPrecio = (codLista || '').trim();
    if (!codLstPrecio) {
      return of([]);
    }

    return this.http
      .get<ServicioListaPrecioApiResponse>(`${this.apiUrl}/todos/${encodeURIComponent(codLstPrecio)}`)
      .pipe(
        map((res) => {
          const term = (searchTerm || '').trim().toLocaleLowerCase();
          const filtered = (res?.datos ?? []).filter((item) => {
            if (!term) return true;
            const code = this.readString(item, 'MPV05_CodProducto', 'CodServicio');
            const name = this.readString(item, 'MPV05_DesProducto', 'NomServicio');
            const shortName = this.readString(item, 'MPV05_NomCorto');
            return `${code} ${name} ${shortName}`.toLocaleLowerCase().includes(term);
          });
          const start = Math.max(0, pageNumber - 1) * pageSize;
          return filtered.slice(start, start + pageSize);
        })
      );
  }

  mapServicios(items: ServicioListaPrecioApiItem[], modoPrecio: ModoPrecio): ServicioListaPrecioItem[] {
    return (items ?? [])
      .map((item) => this.mapServicio(item, modoPrecio))
      .filter((item): item is ServicioListaPrecioItem => !!item);
  }

  private mapServicio(item: ServicioListaPrecioApiItem, modoPrecio: ModoPrecio): ServicioListaPrecioItem | null {
    if (!item) return null;

    const paxRow = (item.Precios ?? []).find((precio) => this.normalizeTipoPax(precio?.tipoPax || precio?.tipo) === 'PAX');
    const precioUnitario =
      modoPrecio === 'N'
        ? this.toNumber(paxRow?.montoComision ?? paxRow?.comision ?? this.readValue(item, 'MPV05_PrecioTotal'))
        : this.toNumber(paxRow?.precio ?? this.readValue(item, 'MPV05_PrecioTotal'));

    return {
      reglaPrecioId: Number(item.ReglaPrecioID ?? 0) || 0,
      codigoServicio: this.readString(item, 'MPV05_CodProducto', 'CodServicio'),
      nombreServicio: this.readString(item, 'MPV05_DesProducto', 'NomServicio', 'MPV05_NomCorto', 'MPV05_CodProducto', 'CodServicio'),
      precioUnitario,
      moneda: this.readString(item, 'MPV05_Moneda', 'Moneda').toUpperCase(),
      areaProdu: this.readString(item, 'AreaProdu', 'areaProdu', 'MPV01_CodGrupo', 'mpV01_CodGrupo', 'CodGrupo', 'codGrupo'),
      area: this.readString(item, 'Area', 'area', 'MPV01_CodGrupo', 'mpV01_CodGrupo', 'CodGrupo', 'codGrupo'),
      uMedida: this.readString(item, 'UMedida', 'uMedida', 'MPV01_UMedida', 'mpV01_UMedida', 'unidadMedida'),
      // MPV05_Impuesto es un indicador del producto; la tasa se resuelve por centro de costo.
      porImp: this.toNumber(this.readValue(item, 'PorImp', 'porImp', 'PorImpuesto', 'porImpuesto', 'PPV01_PorImp', 'Impuesto'))
    };
  }

  private readString(item: ServicioListaPrecioApiItem, ...keys: string[]): string {
    const value = this.readValue(item, ...keys);
    return (value ?? '').toString().trim();
  }

  private readValue(
    item: ServicioListaPrecioApiItem,
    ...keys: string[]
  ): string | number | null | undefined {
    const record = item as unknown as Record<string, unknown>;
    for (const key of keys) {
      const value = record[key];
      if (value !== undefined && value !== null && value !== '') {
        return value as string | number | null | undefined;
      }
    }
    return undefined;
  }

  private normalizeTipoPax(value?: string | null): string {
    return (value || '')
      .toString()
      .trim()
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  private toNumber(value?: number | string | null): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  }

}
