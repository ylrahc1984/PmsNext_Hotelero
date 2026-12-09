import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from 'src/environments/environment';
import { RecetaModificadorDisponible } from '../interfaces/receta-modificador-disponible.interface';
import { RecetaModificadorService } from './receta-modificador.service';

describe('RecetaModificadorService', () => {
  let service: RecetaModificadorService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(RecetaModificadorService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('uses the configured API URL, encodes the recipe code, and sends the active price list', () => {
    service.obtenerDisponibles('CRC/0047', 'LSTRE').subscribe();
    const request = httpMock.expectOne((candidate) => candidate.url.endsWith('/recetas/CRC%2F0047/modificadores/disponibles'));
    expect(request.request.method).toBe('GET');
    expect(request.request.url).toBe(`${environment.apiUrl}/recetas/CRC%2F0047/modificadores/disponibles`);
    expect(request.request.params.get('codLstPrecio')).toBe('LSTRE');
    request.flush([]);
  });

  it('returns the direct modifier array and an empty array unchanged', () => {
    const modifier = { id: 1, codReceta: 'CRC-0047', codModificador: 'CRC-0278', nombreModificador: 'CHICKEN', nombreCorto: 'CHICKEN', codCategoria: '026', codGrupo: 'ALIMEN', unidadMedida: 'Os', urlImagen: '', cabys: '6332000000000', codListaPrecio: 'LSTRE', precio: 2000, codigoImpuesto: 1, moneda: 'COL', orden: 1 } satisfies RecetaModificadorDisponible;
    let result: RecetaModificadorDisponible[] | undefined;
    service.obtenerDisponibles('CRC-0047', 'LSTRE').subscribe((items) => result = items);
    httpMock.expectOne((candidate) => candidate.url.endsWith('/recetas/CRC-0047/modificadores/disponibles')).flush([modifier]);
    expect(result).toEqual([modifier]);

    service.obtenerDisponibles('CRC-0056', 'LSTRE').subscribe((items) => result = items);
    httpMock.expectOne((candidate) => candidate.url.endsWith('/recetas/CRC-0056/modificadores/disponibles')).flush([]);
    expect(result).toEqual([]);
  });

  it('propagates HTTP errors', () => {
    let status = 0;
    service.obtenerDisponibles('CRC-0047', 'LSTRE').subscribe({ error: (error) => status = error.status });
    httpMock.expectOne((candidate) => candidate.url.endsWith('/recetas/CRC-0047/modificadores/disponibles'))
      .flush({ message: 'failed' }, { status: 500, statusText: 'Server Error' });
    expect(status).toBe(500);
  });
});
