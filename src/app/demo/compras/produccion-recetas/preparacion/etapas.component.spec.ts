import { TestBed } from '@angular/core/testing';
import { ConsumoReceta, IngredienteSimulado, SimulacionReceta } from '../produccion-recetas.models';
import { EtapaConsumosComponent } from './etapa-consumos.component';
import { EtapaSimulacionComponent } from './etapa-simulacion.component';

describe('Etapas de producción de recetas', () => {
  const consumo = (idConsumo: number, origenConsumo: string, codReceta: string): ConsumoReceta => ({
    idConsumo, origenConsumo, puntoVentaProceso: 'PL', puntoVenta: 'PL', centroCosto: 'A', codReceta,
    nomReceta: codReceta, unidadMedida: 'UN', cantidad: 1, costoReceta: 10, totalConsumo: 10,
    lineasOrigen: 2
  });
  const ingrediente = (idIngrediente: number, codAlmacen: string | null): IngredienteSimulado => ({
    idIngrediente, idConsumo: 1, origenConsumo: 'VT', puntoVentaProceso: 'PL', puntoVenta: 'PL',
    centroCosto: 'A', codRecetaRaiz: 'R1', nomRecetaRaiz: 'Receta', codRecetaPadre: 'R1',
    nomRecetaPadre: 'Receta', nivel: 1, tipoIngrediente: 'DIRECTO', codProducto: `P${idIngrediente}`,
    nomProducto: 'Producto', codLinea: 'L', unidadPrincipal: 'UN', unidadSecundaria: null,
    codEquivalencia: null, factorEquivalencia: null, cantidadConsumo: 1, cantidadIngrediente: 1,
    cantidadDescarga: 1, costoIngrediente: idIngrediente === 1 ? null : 10,
    costoTotalDescarga: idIngrediente === 1 ? null : 10, factorConsumo: 1, rutaExpansion: 'R1',
    codListaPrecio: '001', codAlmacen, estadoAsignacion: codAlmacen ? 'ASIGNADO' : null
  });
  const sim: SimulacionReceta = {
    exito: true, mensaje: 'Simulación ejecutada', puedeConfirmar: false, requiereAceptarAdvertencias: true,
    requiereAutorizarSinDescargo: false,
    resumen: { puntoVenta: 'PL', fechaProceso: '2026-12-29', lineasOrigen: 2, consumosConsolidados: 1,
      recetasDiferentes: 1, ingredientesCalculados: 2, productosDiferentes: 2, ingredientesDirectos: 2,
      ingredientesSubrecetas: 0, ingredientesNivel1: 2, ingredientesNivel2: 0, ingredientesNivel3OMas: 0,
      nivelMaximoExpansion: 1, costoCalculado: null, ingredientesSinCosto: 1, codListaPrecio: '001',
      ingredientesAsignados: 1, ingredientesSinAlmacen: 1, almacenesDiferentes: 1, totalErrores: 1,
      totalAdvertencias: 1, estadoSimulacion: 'CON_ERRORES' },
    ingredientes: [ingrediente(1, null), ingrediente(2, 'INV01')],
    incidencias: [
      { idIncidencia: 1, idConsumo: 1, severidad: 'ADVERTENCIA', codigo: 'CST001', origenConsumo: 'VT', codRecetaRaiz: 'R1', codRecetaPadre: 'R1', codProducto: 'P1', descripcion: 'Costo nulo', rutaExpansion: 'R1' },
      { idIncidencia: 2, idConsumo: 1, severidad: 'ERROR', codigo: 'ALM001', origenConsumo: 'VT', codRecetaRaiz: 'R1', codRecetaPadre: 'R1', codProducto: 'P1', descripcion: 'Sin almacén', rutaExpansion: 'R1' }
    ],
    productosConsolidados: [], almacenes: [
      { codAlmacen: null, nomAlmacen: null, lineasIngredientes: 1, productosDiferentes: 1, costoTotalDescarga: null, lineasSinCosto: 1 },
      { codAlmacen: 'INV01', nomAlmacen: 'Almacén', lineasIngredientes: 1, productosDiferentes: 1, costoTotalDescarga: 10, lineasSinCosto: 0 }
    ]
  };

  it('calcula consumos globales y filtra por un origen desconocido sin consulta adicional', () => {
    const fixture = TestBed.createComponent(EtapaConsumosComponent);
    fixture.componentRef.setInput('consumos', [consumo(1, 'VT', 'R1'), consumo(2, 'XX', 'R2')]);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    expect(component.totalLineas()).toBe(4);
    expect(component.recetasDiferentes()).toBe(2);
    expect(component.costoReferencia()).toBe(20);
    expect(component.origenes().find((item) => item.codigo === 'XX')?.cantidad).toBe(1);
    component.filtrarOrigen('XX');
    expect(component.filtrados().map((item) => item.codReceta)).toEqual(['R2']);
    expect(component.totalLineas()).toBe(4);
  });

  it('conserva costos nulos y permite filtrar ingredientes sin almacén', () => {
    const fixture = TestBed.createComponent(EtapaSimulacionComponent);
    fixture.componentRef.setInput('simulacion', sim);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    expect(component.costosIncompletos()).toBeTrue();
    expect(component.ingredientesCostoParcial()).toBeTrue();
    component.almacen.set('__SIN_ASIGNAR__');
    expect(component.ingredientesFiltrados().map((item) => item.codProducto)).toEqual(['P1']);
    expect(component.subtotalIngredientes()).toBeNull();
  });

  it('prioriza errores SQL sin reclasificar advertencias y conserva filtros por pestaña', () => {
    const fixture = TestBed.createComponent(EtapaSimulacionComponent);
    fixture.componentRef.setInput('simulacion', sim);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.elegirTab('incidencias');
    expect(component.incidenciasFiltradas().map((item) => item.codigo)).toEqual(['ALM001', 'CST001']);
    component.severidad.set('ADVERTENCIA');
    expect(component.incidenciasFiltradas().map((item) => item.codigo)).toEqual(['CST001']);
    component.elegirTab('ingredientes');
    component.elegirTab('incidencias');
    expect(component.severidad()).toBe('ADVERTENCIA');
  });
});
