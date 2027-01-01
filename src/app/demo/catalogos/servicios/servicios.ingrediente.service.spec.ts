import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from 'src/app/core/services/auth.service';
import { environment } from 'src/environments/environment';
import { ServiciosService } from './servicios.service';

describe('ServiciosService · búsqueda por ingrediente', () => {
  let service: ServiciosService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: {} }]
    });
    service = TestBed.inject(ServiciosService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('envía únicamente el nombre del producto y la visibilidad, y mapea el arreglo devuelto', () => {
    service.buscarRecetasPorIngrediente('  leche condensada  ', 0).subscribe((result) => {
      expect(result.length).toBe(1);
      expect(result[0].codReceta).toBe('00153');
      expect(result[0].codCateg).toBe('POST');
    });

    const request = http.expectOne((candidate) => candidate.url === `${environment.apiUrl}/encreceta/buscar-por-producto`);
    expect(request.request.method).toBe('GET');
    expect(request.request.params.keys().sort()).toEqual(['nomProducto', 'visible']);
    expect(request.request.params.get('nomProducto')).toBe('leche condensada');
    expect(request.request.params.get('visible')).toBe('0');
    request.flush([{ MPV01_CodReceta: '00153', MPV01_CodCategoria: 'post', MPV01_CodGrupo: 'AL', MPV01_NomReceta: 'Postre' }]);
  });
});
