import { TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from 'src/app/core/services/auth.service';
import { EmpresaContextService } from 'src/app/core/services/empresa-context.service';
import { DocumentoDetalleService } from 'src/app/finanzas/services/documento-detalle.service';
import { DocumentoNotaCreditoService } from 'src/app/finanzas/services/documento-nota-credito.service';
import { MotivoAnulacionService } from 'src/app/finanzas/services/motivo-anulacion.service';
import { DocumentoNotaCredito } from '../interfaces/documento-nota-credito.interface';
import { NotasCreditoService } from '../services/notas-credito.service';
import { NuevaNotaCreditoComponent } from './nueva-nota-credito.component';

describe('NuevaNotaCreditoComponent - tipo NC', () => {
  const tipo = (codigo: string, notaC: number, venta: number) => ({
    CA04_CodDocu: codigo, CA04_NomDocu: `Tipo ${codigo}`, CA04_NotaC: notaC,
    CA04_Venta: venta, CA04_Serie: 3, CA04_Numero: 42
  }) as DocumentoNotaCredito;
  let component: NuevaNotaCreditoComponent;
  let catalogo: jasmine.SpyObj<DocumentoNotaCreditoService>;

  beforeEach(() => {
    catalogo = jasmine.createSpyObj<DocumentoNotaCreditoService>('DocumentoNotaCreditoService', ['getTipos']);
    catalogo.getTipos.and.returnValue(of([tipo('NCC', 1, 0), tipo('FAC', 0, 1)]));
    TestBed.configureTestingModule({
      imports: [ReactiveFormsModule, NuevaNotaCreditoComponent],
      providers: [
        { provide: DocumentoNotaCreditoService, useValue: catalogo },
        { provide: MotivoAnulacionService, useValue: { getMotivos: () => of([]) } },
        { provide: NotasCreditoService, useValue: {} },
        { provide: DocumentoDetalleService, useValue: {} },
        { provide: AuthService, useValue: {} },
        { provide: EmpresaContextService, useValue: { empresa: () => null } },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
        { provide: Router, useValue: jasmine.createSpyObj('Router', ['navigate']) }
      ]
    });
    TestBed.overrideComponent(NuevaNotaCreditoComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(NuevaNotaCreditoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('selecciona documentos de nota de crédito aunque Venta sea 0', () => {
    expect(catalogo.getTipos).toHaveBeenCalledOnceWith(1);
    expect(component.tiposNotaCredito.map((item) => item.CA04_CodDocu)).toEqual(['NCC']);
    expect(component.form.controls.tipNC.value).toBe('NCC');
    expect(component.form.controls.serieNC.value).toBe('3');
    expect(component.form.controls.numNC.value).toBe('42');
    expect(component.tiposNotaCreditoError).toBe('');
  });

  it('informa si no hay tipos válidos y limpia una selección previa', () => {
    catalogo.getTipos.and.returnValue(of([tipo('FAC', 0, 1)]));
    component.reintentarTiposNotaCredito();
    expect(component.tiposNotaCredito).toEqual([]);
    expect(component.form.controls.tipNC.value).toBe('');
    expect(component.form.controls.serieNC.value).toBe('');
    expect(component.tiposNotaCreditoError).toContain('No hay tipos');
  });

  it('muestra el error de consulta y permite reintentar', () => {
    catalogo.getTipos.and.returnValue(throwError(() => new Error('Sin conexión')));
    component.reintentarTiposNotaCredito();
    expect(component.tiposNotaCreditoError).toContain('Sin conexión');
    catalogo.getTipos.and.returnValue(of([tipo('NC2', 1, 0)]));
    component.reintentarTiposNotaCredito();
    expect(component.form.controls.tipNC.value).toBe('NC2');
    expect(component.tiposNotaCreditoError).toBe('');
  });
});
