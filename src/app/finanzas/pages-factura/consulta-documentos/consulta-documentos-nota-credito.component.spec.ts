import { TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { AuthService } from 'src/app/core/services/auth.service';
import { DocumentPrintService } from 'src/app/core/printing/document-print.service';
import { PosDocumentPrintService } from 'src/app/core/printing/pos-document-print.service';
import { UsuarioService } from 'src/app/demo/administracion/usuarios/usuario.service';
import { ConsultaDocumentosService } from '../../services/consulta-documentos.service';
import { DocumentoDetalleService } from '../../services/documento-detalle.service';
import { DocumentoDetalleResponse } from '../documento-detalle/documento-detalle.interface';
import { ConsultaDocumentosComponent } from './consulta-documentos.component';
import { Documento } from './consulta-documentos.interface';

describe('ConsultaDocumentosComponent - nota de crédito', () => {
  const documento = { tipoDocu: 'FAC', PPV00_Serie: '001', numDocu: '000238', estDocu: 'C', operador: 'OPERADOR' } as Documento;
  const detalle = (electronic: string, internal = 'C') => ({
    encabezado: { ppV15_Estado_Comprobante: electronic, ppV00_EstDocu: internal }
  }) as DocumentoDetalleResponse;
  let component: ConsultaDocumentosComponent;
  let detailService: jasmine.SpyObj<DocumentoDetalleService>;
  let router: jasmine.SpyObj<Router>;

  beforeEach(() => {
    detailService = jasmine.createSpyObj<DocumentoDetalleService>('DocumentoDetalleService', ['getDetalle']);
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    TestBed.configureTestingModule({
      imports: [ReactiveFormsModule, ConsultaDocumentosComponent],
      providers: [
        { provide: DocumentoDetalleService, useValue: detailService },
        { provide: ConsultaDocumentosService, useValue: jasmine.createSpyObj('ConsultaDocumentosService', ['buscarDocumentos']) },
        { provide: PosDocumentPrintService, useValue: {} },
        { provide: DocumentPrintService, useValue: {} },
        { provide: UsuarioService, useValue: {} },
        { provide: AuthService, useValue: { getCurrentUser: () => ({ usuario: 'OPERADOR' }) } },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { data: {} } } }
      ]
    });
    TestBed.overrideComponent(ConsultaDocumentosComponent, { set: { template: '' } });
    component = TestBed.createComponent(ConsultaDocumentosComponent).componentInstance;
  });

  it('habilita la acción para un comprobante aceptado aunque estDocu sea C', () => {
    const pending = new Subject<DocumentoDetalleResponse>();
    detailService.getDetalle.and.returnValue(pending.asObservable());
    component.onAccionesOpenChange(true, documento);
    expect(detailService.getDetalle).toHaveBeenCalledOnceWith('FAC', '001', '000238', 'OPERADOR');
    expect(component.canCrearNotaCredito(documento)).toBeFalse();
    expect(component.isVerificandoNotaCredito(documento)).toBeTrue();
    pending.next(detalle(' Aceptado '));
    pending.complete();
    expect(component.canCrearNotaCredito(documento)).toBeTrue();
    component.onAccionesOpenChange(true, documento);
    expect(detailService.getDetalle).toHaveBeenCalledTimes(1);
    component.crearNotaCredito(documento);
    expect(router.navigate).toHaveBeenCalledWith(['/finanzas/notas-credito/nueva'], {
      queryParams: { tipoDocu: 'FAC', serie: '001', numero: '000238', origen: 'consulta-documentos' }
    });
  });

  it('bloquea comprobantes rechazados o anulados', () => {
    detailService.getDetalle.and.returnValue(of(detalle('RECHAZADO')));
    component.onAccionesOpenChange(true, documento);
    expect(component.canCrearNotaCredito(documento)).toBeFalse();
    expect(component.getNotaCreditoDisabledReason(documento)).toContain('rechazado');
    const anulado = { ...documento, estDocu: 'A', numDocu: '000239' };
    component.onAccionesOpenChange(true, anulado);
    expect(detailService.getDetalle).toHaveBeenCalledTimes(1);
    expect(component.canCrearNotaCredito(anulado)).toBeFalse();
    expect(component.getNotaCreditoDisabledReason(anulado)).toContain('anulado');
  });

  it('bloquea si el detalle indica anulación aunque el estado electrónico sea aceptado', () => {
    detailService.getDetalle.and.returnValue(of(detalle('ACEPTADO', 'A')));
    component.onAccionesOpenChange(true, documento);
    expect(component.canCrearNotaCredito(documento)).toBeFalse();
    expect(component.getNotaCreditoDisabledReason(documento)).toContain('anulado');
  });

  it('permite reintentar la verificación tras un error sin habilitar la acción antes', () => {
    detailService.getDetalle.and.returnValue(throwError(() => new Error('Sin conexión')));
    component.onAccionesOpenChange(true, documento);
    expect(component.canCrearNotaCredito(documento)).toBeFalse();
    expect(component.getNotaCreditoDisabledReason(documento)).toContain('reintentar');
    detailService.getDetalle.and.returnValue(of(detalle('ACEPTADO')));
    component.onAccionesOpenChange(true, documento);
    expect(component.canCrearNotaCredito(documento)).toBeTrue();
    expect(detailService.getDetalle).toHaveBeenCalledTimes(2);
  });
});
