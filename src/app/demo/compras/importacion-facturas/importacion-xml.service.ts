import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import { CommercialRelation, ImportSupplier } from './importacion.models';

@Injectable({ providedIn: 'root' })
export class ImportacionXmlService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/compras/importacion-xml`;
  suppliers(identification: string): Observable<ImportSupplier[]> {
    return this.http.get<ImportSupplier[]>(`${this.url}/proveedor`, { params: new HttpParams().set('identificacion', identification) });
  }
  relations(supplierCode: string): Observable<CommercialRelation[]> {
    return this.http.get<CommercialRelation[]>(`${this.url}/proveedores/${encodeURIComponent(supplierCode)}/productos`);
  }
  relation(supplierCode: string, commercialCode: string): Observable<CommercialRelation[]> {
    return this.http.get<CommercialRelation[]>(`${this.url}/proveedores/${encodeURIComponent(supplierCode)}/productos/${encodeURIComponent(commercialCode)}`);
  }
}
