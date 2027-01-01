import { convertToParamMap, ActivatedRoute, Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { DetalleListaPrecioHotelService } from '../listas-precios/services/detalle-lista-precio-hotel.service';
import { ListaPrecioService } from '../listas-precios/lista-precio.service';
import { ServicioUI, ServiciosService } from './servicios.service';
import { ServiciosComponent } from './servicios.component';

function receta(codReceta: string, codCateg: string): ServicioUI {
  return {
    codCateg,
    codGrupo: 'AL',
    codReceta,
    nomReceta: codReceta,
    nomCorto: '',
    uMedida: 'UN',
    numPorciones: 1,
    ctoReceta: 0,
    ctoProduccion: 0,
    ctoNeto: 0,
    utilidad: 0,
    totalCUtilidad: 0,
    ctoTotal: 0,
    descripcion: '',
    visible: 1,
    urlImagen: '',
    cabys: '',
    compuesto: 'N',
    ctoIva: 0
  };
}

describe('Catálogo Comercial · búsqueda por ingrediente', () => {
  let component: ServiciosComponent;
  let buscar: jasmine.Spy;

  beforeEach(() => {
    buscar = jasmine.createSpy('buscarRecetasPorIngrediente').and.returnValue(of([]));
    TestBed.configureTestingModule({
      providers: [
        { provide: ServiciosService, useValue: { buscarRecetasPorIngrediente: buscar } },
        { provide: ListaPrecioService, useValue: {} },
        { provide: DetalleListaPrecioHotelService, useValue: {} },
        { provide: Router, useValue: { url: '/restaurante/configuracion/servicios' } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new ServiciosComponent());
  });

  it('filtra categoría y grupo antes de paginar, y reutiliza los resultados al cambiar página', () => {
    buscar.and.returnValue(of([receta('001', 'POST'), receta('002', 'POST'), receta('003', 'OTRA')]));
    component.modoBusqueda = 'ingrediente';
    component.filterNombre = ' leche ';
    component.filterCategoria = 'POST';
    component.pageSize = 1;

    component.onBuscar();

    expect(buscar).toHaveBeenCalledOnceWith('leche', 1);
    expect(component.ingredienteAplicado).toBe('leche');
    expect(component.totalRegistros).toBe(2);
    expect(component.totalPages).toBe(2);
    expect(component.filteredServicios.map((item) => item.codReceta)).toEqual(['001']);

    component.goToPageRelative(1);
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(component.filteredServicios.map((item) => item.codReceta)).toEqual(['002']);
  });

  it('ignora una respuesta anterior cuando se ejecuta otra búsqueda', () => {
    const primera = new Subject<ServicioUI[]>();
    const segunda = new Subject<ServicioUI[]>();
    buscar.and.returnValues(primera.asObservable(), segunda.asObservable());
    component.modoBusqueda = 'ingrediente';
    component.filterNombre = 'leche';
    component.onBuscar();
    component.filterNombre = 'café';
    component.onBuscar();

    primera.next([receta('001', 'POST')]);
    segunda.next([receta('002', 'POST')]);

    expect(component.ingredienteAplicado).toBe('café');
    expect(component.filteredServicios.map((item) => item.codReceta)).toEqual(['002']);
  });
});
