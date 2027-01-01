import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { DetalleListaPrecioHotelService } from '../listas-precios/services/detalle-lista-precio-hotel.service';
import { ListaPrecioService } from '../listas-precios/lista-precio.service';
import { ServicioUI, ServiciosService } from './servicios.service';
import { ServiciosComponent } from './servicios.component';

const receta: ServicioUI = {
  codCateg: 'POST',
  codGrupo: 'AL',
  codReceta: '00153',
  nomReceta: 'Postre de leche con un nombre de receta extenso',
  nomCorto: 'Postre',
  uMedida: 'UN',
  numPorciones: 1,
  ctoReceta: 125,
  ctoProduccion: 125,
  ctoNeto: 150,
  utilidad: 20,
  totalCUtilidad: 30,
  ctoTotal: 180,
  descripcion: '',
  visible: 1,
  urlImagen: '',
  cabys: '',
  compuesto: 'N',
  ctoIva: 0
};

describe('Catálogo Comercial · layout adaptable', () => {
  let fixture: ComponentFixture<ServiciosComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ServiciosComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: ServiciosService,
          useValue: {
            getCategoriaOptions: () => of([]),
            getCentroCostoOptions: () => of([]),
            consultarServiciosPorGrupo: () => of({ data: [receta], totalRegistros: 1, paginaActual: 1, pageSize: 10, totalPages: 1 })
          }
        },
        { provide: ListaPrecioService, useValue: {} },
        { provide: DetalleListaPrecioHotelService, useValue: {} }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(ServiciosComponent);
    fixture.nativeElement.style.display = 'block';
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('presenta fichas sin desbordamiento horizontal en un espacio estrecho', async () => {
    const shell = fixture.nativeElement.querySelector('.commercial-table-shell') as HTMLElement;
    const table = shell.querySelector('.commercial-table') as HTMLElement;
    const filters = fixture.nativeElement.querySelector('.filters-card') as HTMLElement;
    const header = fixture.nativeElement.querySelector('.app-card-header') as HTMLElement;
    for (const width of ['320px', '370px']) {
      fixture.nativeElement.style.width = width;
      fixture.detectChanges();
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(getComputedStyle(table).display).toBe('block');
      expect(shell.scrollWidth).toBeLessThanOrEqual(shell.clientWidth + 1);
      expect(filters.scrollWidth).toBeLessThanOrEqual(filters.clientWidth + 1);
      expect(header.scrollWidth).toBeLessThanOrEqual(header.clientWidth + 1);
    }
    expect(shell.querySelector('[data-label="Acciones"]')).not.toBeNull();
  });

  it('mantiene las fichas en tablet y la tabla desplazable con acciones visibles en escritorio compacto', async () => {
    const shell = fixture.nativeElement.querySelector('.commercial-table-shell') as HTMLElement;
    const table = shell.querySelector('.commercial-table') as HTMLElement;

    fixture.nativeElement.style.width = '820px';
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(getComputedStyle(table).display).toBe('block');
    expect(shell.scrollWidth).toBeLessThanOrEqual(shell.clientWidth + 1);

    fixture.nativeElement.style.width = '1120px';
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(getComputedStyle(table).display).toBe('table');
    expect(shell.scrollWidth).toBeGreaterThan(shell.clientWidth);
    expect(getComputedStyle(shell.querySelector('.action-cell') as HTMLElement).position).toBe('sticky');
  });
});
