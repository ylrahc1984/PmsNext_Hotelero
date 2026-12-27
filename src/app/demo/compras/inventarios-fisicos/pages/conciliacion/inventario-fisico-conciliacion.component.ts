import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, forkJoin, of, catchError } from 'rxjs';
import { normalizePmsDateDDMMYYYY } from 'src/app/core/utils/pms-date.util';
import { AlmacenService } from '../../../almacen/almacen.service';
import { Almacen } from '../../../almacen/interfaces/Almacen.interface';
import { CategoriaProductoService } from '../../../categoria-producto/categoria-producto.service';
import { LineaProductoService } from '../../../linea-producto/linea-producto.service';
import { ConciliacionDetalle, ConciliacionGrupo, ConciliacionResumen, ConciliacionVigencia, InventarioFisicoAdministracion, InventarioFisicoAplicacion } from '../../models/inventario-fisico.models';
import { InventarioFisicoService } from '../../services/inventario-fisico.service';

type Vista = 'diferencias' | 'todos' | 'categorias';
type Orden = 'impactoAbsoluto' | 'impacto' | 'diferencia' | 'nombre';
type Operacion = 'conciliar' | 'invalidar' | 'aplicar';
type Linea = { codigo: string; nombre: string; diferencias: number | null; categorias: ConciliacionGrupo[] };

@Component({
  selector: 'app-inventario-fisico-conciliacion',
  imports: [CommonModule, FormsModule],
  templateUrl: './inventario-fisico-conciliacion.component.html',
  styleUrl: './inventario-fisico-conciliacion.component.scss'
})
export class InventarioFisicoConciliacionComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(InventarioFisicoService);
  private readonly almacenesApi = inject(AlmacenService);
  private readonly lineasApi = inject(LineaProductoService);
  private readonly categoriasApi = inject(CategoriaProductoService);

  numero = '';
  encabezado: InventarioFisicoAdministracion | null = null;
  resumen: ConciliacionResumen | null = null;
  detalle: ConciliacionDetalle[] = [];
  grupos: ConciliacionGrupo[] = [];
  gruposDisponibles: string[] = [];
  vigencia: ConciliacionVigencia | null = null;
  aplicacion: InventarioFisicoAplicacion | null = null;
  almacenes: Almacen[] = [];
  lineas: Linea[] = [];
  nombresLineas = new Map<string, string>();
  nombresCategorias = new Map<string, string>();
  expandidas = new Set<string>();
  cargando = true;
  procesando = false;
  preparandoAplicacion = false;
  verificando = false;
  error = '';
  aviso = '';
  errorDatos = '';
  detalleCargado = false;
  datosCompletos = false;
  bloqueoOperacion: Operacion | null = null;
  enfocado = false;
  exploradorAbierto = false;
  filtrosAbiertos = false;
  resumenExpandido = false;
  criteriosAbiertos = false;
  analisisAbierto = false;
  confirmarConciliacion = false;
  confirmarAplicacion = false;
  aceptaAplicacion = false;
  tipoCosto: 0 | 1 | 2 = 0;
  readonly costos = [
    { valor: 0 as const, nombre: 'Costo del detalle', descripcion: 'Conserva el costo registrado en el detalle del inventario.' },
    { valor: 1 as const, nombre: 'Costo del almacén', descripcion: 'Solicita el costo vigente válido del almacén.' },
    { valor: 2 as const, nombre: 'Última compra', descripcion: 'Solicita el último costo de compra válido.' }
  ];
  readonly tipos = [
    { codigo: 'TOD', nombre: 'Todos' }, { codigo: 'DIF', nombre: 'Con diferencias' },
    { codigo: 'FAL', nombre: 'Faltantes' }, { codigo: 'SOB', nombre: 'Sobrantes' },
    { codigo: 'EXA', nombre: 'Exactos' }, { codigo: 'CER', nombre: 'Contados en cero' },
    { codigo: 'NEG', nombre: 'Stock negativo' }, { codigo: 'SST', nombre: 'Sin stock registrado' }
  ];
  vista: Vista = 'diferencias';
  busqueda = '';
  grupo = '';
  linea = '';
  categoria = '';
  tipoDiferencia = 'TOD';
  soloSinCosto = false;
  orden: Orden = 'impactoAbsoluto';
  pagina = 1;
  readonly tamanoPagina = 50;
  filtrados: ConciliacionDetalle[] = [];
  visibles: ConciliacionDetalle[] = [];
  gruposVisibles: ConciliacionGrupo[] = [];
  mayoresImpactos: ConciliacionDetalle[] = [];
  mayoresCategorias: ConciliacionGrupo[] = [];

  ngOnInit(): void {
    this.numero = this.route.snapshot.paramMap.get('numInventario')?.trim() || '';
    if (!this.numero || this.numero.length > 10) { this.error = 'El número de inventario de la ruta no es válido.'; this.cargando = false; return; }
    const pendiente = sessionStorage.getItem(this.clavePendiente);
    if (pendiente === 'conciliar' || pendiente === 'invalidar' || pendiente === 'aplicar') this.bloqueoOperacion = pendiente;
    void this.cargar();
  }

  private get clavePendiente(): string { return `inventario-fisico-conciliacion-pendiente:${this.numero}`; }
  private get claveConciliacionAnterior(): string { return `inventario-fisico-conciliacion-fecha-anterior:${this.numero}`; }
  private marcarPendiente(operacion: Operacion): void {
    this.bloqueoOperacion = operacion;
    sessionStorage.setItem(this.clavePendiente, operacion);
    if (operacion === 'conciliar') sessionStorage.setItem(this.claveConciliacionAnterior, this.encabezado?.fechaConciliacion ?? '');
  }
  private limpiarPendiente(): void {
    this.bloqueoOperacion = null;
    sessionStorage.removeItem(this.clavePendiente);
    sessionStorage.removeItem(this.claveConciliacionAnterior);
  }
  get procesado(): boolean { return this.encabezado?.estado === 'PRO' || this.encabezado?.estadoOperativo === 'PROCESADO'; }
  get conciliado(): boolean { return !!(this.encabezado?.fechaConciliacion || this.encabezado?.estadoOperativo === 'CONCILIADO'); }
  get preparado(): boolean {
    return this.encabezado?.estado === 'ABI' && !this.procesado
      && this.encabezado.estadoOperativo !== 'LEGACY_SIN_TRAZABILIDAD'
      && this.encabezado.estadoOperativo !== 'SIN_PRODUCTOS'
      && this.encabezado.totalProductos != null && this.encabezado.totalProductos > 0
      && (this.encabezado.productosSinTrazabilidad == null || this.encabezado.productosSinTrazabilidad === 0);
  }
  get resultadosProvisionales(): boolean { return (this.encabezado?.productosPendientes ?? 0) > 0; }
  get inconsistenciaEstado(): string {
    const item = this.encabezado;
    if (!item || this.procesado) return '';
    if (item.productosSinTrazabilidad != null && item.productosSinTrazabilidad > 0)
      return `El servidor reporta ${this.numeroVisible(item.productosSinTrazabilidad)} productos sin trazabilidad. No equivalen a productos pendientes de conteo.`;
    if (item.totalProductos != null && item.productosContados != null && item.productosPendientes != null
      && item.productosContados + item.productosPendientes !== item.totalProductos)
      return `Los indicadores recibidos no coinciden: ${this.numeroVisible(item.productosContados)} contados y ${this.numeroVisible(item.productosPendientes)} pendientes de ${this.numeroVisible(item.totalProductos)} productos.`;
    return '';
  }
  get puedeAplicar(): boolean {
    return !!(this.encabezado?.estado === 'ABI' && this.conciliado && !this.procesado && this.resumen
      && this.vigencia?.conciliacionVigente === true && !this.bloqueoOperacion
      && !this.cargando && !this.preparandoAplicacion && !this.verificando && !this.procesando
      && !this.confirmarConciliacion);
  }
  get almacenNombre(): string { return this.almacenes.find((item) => item.CAC05_CodAlmacen === this.encabezado?.codAlmacen)?.CAC05_NomAlmacen || this.encabezado?.codAlmacen || 'Almacén desconocido'; }
  get paginas(): number { return Math.max(1, Math.ceil(this.filtrados.length / this.tamanoPagina)); }
  get diferencias(): number | null { return this.resumen?.productosConDiferencias ?? null; }
  get lineasDisponibles(): Linea[] { return this.lineas; }
  get categoriasDisponibles(): ConciliacionGrupo[] { return this.grupos.filter((item) => !this.linea || item.codLinea === this.linea); }
  get hayFiltros(): boolean { return !!(this.busqueda.trim() || this.grupo || this.linea || this.categoria || this.tipoDiferencia !== 'TOD' || this.soloSinCosto); }
  get etapa(): number { return this.procesado ? 4 : this.conciliado || this.preparado ? 3 : 2; }
  get costoElegido(): string { return this.costos.find((item) => item.valor === this.tipoCosto)?.nombre || ''; }

  fecha(valor: string | null | undefined): string { return valor ? normalizePmsDateDDMMYYYY(valor) || valor : '—'; }
  numeroVisible(valor: number | null | undefined): string { return valor == null ? '—' : new Intl.NumberFormat('es-CR', { maximumFractionDigits: 4 }).format(valor); }
  importe(valor: number | null | undefined): string { return valor == null ? '—' : new Intl.NumberFormat('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(valor); }
  importeGeneral(valor: number | null | undefined): string { return valor == null ? '—' : new Intl.NumberFormat('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(valor); }
  signo(valor: number | null | undefined): string { return valor == null ? '—' : `${valor > 0 ? '+' : ''}${this.numeroVisible(valor)}`; }
  impacto(valor: number | null | undefined): string { return valor == null ? '—' : `${valor > 0 ? '+' : ''}${this.importe(valor)}`; }
  impactoGeneral(valor: number | null | undefined): string { return valor == null ? '—' : `${valor > 0 ? '+' : ''}${this.importeGeneral(valor)}`; }
  claveCategoria(linea: string | null, categoria: string | null): string { return `${linea?.trim() || ''}|${categoria?.trim() || ''}`; }
  nombreLinea(codigo: string | null): string { return this.nombresLineas.get(codigo?.trim() || '') || codigo || 'Sin línea'; }
  nombreCategoria(item: { codLinea: string | null; codCategoria: string | null; nombreCategoria?: string | null }): string {
    return this.nombresCategorias.get(this.claveCategoria(item.codLinea, item.codCategoria)) || item.nombreCategoria?.trim() || item.codCategoria || 'Sin categoría';
  }
  trackProducto(_index: number, item: ConciliacionDetalle): string { return item.codProducto || String(_index); }
  trackGrupo = (_index: number, item: ConciliacionGrupo): string => this.claveCategoria(item.codLinea, item.codCategoria);
  trackLinea(_index: number, item: Linea): string { return item.codigo; }

  async cargar(): Promise<void> {
    this.cargando = true;
    this.error = '';
    this.errorDatos = '';
    this.detalleCargado = false;
    this.encabezado = null;
    this.resumen = null; this.detalle = []; this.grupos = []; this.gruposDisponibles = []; this.vigencia = null; this.datosCompletos = false;
    try {
      const datos = await firstValueFrom(forkJoin({
        registros: this.api.consultar({ numInventario: this.numero }),
        almacenes: this.almacenesApi.getAlmacenes().pipe(catchError(() => of([] as Almacen[])))
      }));
      const encabezado = datos.registros.find((item) => item.numInventario === this.numero);
      if (!encabezado) throw new Error('No se encontró el inventario solicitado.');
      this.encabezado = encabezado;
      this.almacenes = datos.almacenes;
      if (this.conciliado || this.procesado) await this.cargarDatosConciliacion();
      this.resolverResultadoPendiente();
    } catch (error) { this.error = this.mensajeError(error); }
    finally { this.cargando = false; }
  }

  private async cargarDatosConciliacion(): Promise<void> {
    const consultarVigencia = this.encabezado?.estado === 'ABI' && this.conciliado;
    const resultados = await Promise.allSettled([
      firstValueFrom(this.api.resumenConciliacion(this.numero)),
      firstValueFrom(this.api.detalleConciliacion(this.numero)),
      firstValueFrom(this.api.gruposConciliacion(this.numero)),
      consultarVigencia ? firstValueFrom(this.api.vigenciaConciliacion(this.numero)) : Promise.resolve(null)
    ]);
    if (resultados[0].status === 'fulfilled') this.resumen = resultados[0].value;
    if (resultados[1].status === 'fulfilled') { this.detalle = resultados[1].value; this.detalleCargado = true; }
    this.gruposDisponibles = [...new Set(this.detalle.map((item) => item.numGrupo).filter((item): item is string => !!item?.trim()))]
      .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    if (resultados[2].status === 'fulfilled') this.grupos = resultados[2].value;
    if (resultados[3].status === 'fulfilled') this.vigencia = resultados[3].value;
    this.datosCompletos = resultados.slice(0, 3).every((item) => item.status === 'fulfilled');
    const fallos = resultados.map((item, index) => item.status === 'rejected' ? `${['Resumen', 'Detalle', 'Categorías', 'Vigencia'][index]}: ${this.mensajeError(item.reason)}` : '').filter(Boolean);
    this.errorDatos = fallos.join(' ');
    await this.cargarNombres();
    this.reconstruirLineas();
    this.actualizarVista();
    this.calcularAnalisis();
  }

  private async cargarNombres(): Promise<void> {
    try {
      const lineas = await firstValueFrom(this.lineasApi.getLineas());
      for (const item of lineas) if (item.CAC02_CodLinea && item.CAC02_LineaProdu) this.nombresLineas.set(item.CAC02_CodLinea.trim(), item.CAC02_LineaProdu.trim());
    } catch { /* Los códigos del contrato siguen disponibles como respaldo. */ }
    const codigos = [...new Set([...this.grupos.map((item) => item.codLinea), ...this.detalle.map((item) => item.codLinea)].filter((item): item is string => !!item?.trim()).map((item) => item.trim()))];
    const resultados = await Promise.allSettled(codigos.map((codigo) => firstValueFrom(this.categoriasApi.getCategoriasPorLinea(codigo))));
    resultados.forEach((resultado, indice) => {
      if (resultado.status !== 'fulfilled') return;
      for (const item of resultado.value) if (item.CAC03_Categoria?.trim()) this.nombresCategorias.set(this.claveCategoria(codigos[indice], item.CAC03_CodCate), item.CAC03_Categoria.trim());
    });
  }

  private reconstruirLineas(): void {
    const porLinea = new Map<string, ConciliacionGrupo[]>();
    for (const grupo of this.grupos) {
      const codigo = grupo.codLinea || '';
      porLinea.set(codigo, [...(porLinea.get(codigo) || []), grupo]);
    }
    this.lineas = [...porLinea].map(([codigo, categorias]) => ({
      codigo, nombre: this.nombreLinea(codigo),
      diferencias: categorias.every((item) => item.productosConDiferencias != null)
        ? categorias.reduce((suma, item) => suma + (item.productosConDiferencias || 0), 0) : null,
      categorias: categorias.sort((a, b) => this.nombreCategoria(a).localeCompare(this.nombreCategoria(b), 'es'))
    })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    if (!this.expandidas.size) this.lineas.slice(0, 2).forEach((item) => this.expandidas.add(item.codigo));
  }

  seleccionarLinea(codigo: string): void { this.linea = codigo; this.categoria = ''; this.pagina = 1; this.exploradorAbierto = false; this.actualizarVista(); }
  seleccionarCategoria(item: ConciliacionGrupo): void { this.linea = item.codLinea || ''; this.categoria = this.claveCategoria(item.codLinea, item.codCategoria); this.vista = 'diferencias'; this.pagina = 1; this.exploradorAbierto = false; this.actualizarVista(); }
  alternarLinea(codigo: string): void { if (this.expandidas.has(codigo)) this.expandidas.delete(codigo); else this.expandidas.add(codigo); }
  limpiarFiltros(): void { this.busqueda = ''; this.grupo = ''; this.linea = ''; this.categoria = ''; this.tipoDiferencia = 'TOD'; this.soloSinCosto = false; this.pagina = 1; this.actualizarVista(); }
  cambiarVista(vista: Vista): void { this.vista = vista; this.pagina = 1; this.actualizarVista(); }
  cambiarPagina(pagina: number): void { this.pagina = Math.max(1, Math.min(this.paginas, pagina)); this.actualizarVista(); }
  cambiarOrden(): void { this.pagina = 1; this.actualizarVista(); }

  private coincideTipo(item: ConciliacionDetalle): boolean {
    if (this.tipoDiferencia === 'TOD') return true;
    if (this.tipoDiferencia === 'NEG') return item.stockNegativo === true;
    if (this.tipoDiferencia === 'SST') return item.sinRegistroStockActual === true;
    if (this.tipoDiferencia === 'CER') return item.contado === true && item.cantidadFisica === 0;
    if (item.diferencia == null) return false;
    return this.tipoDiferencia === 'FAL' ? item.diferencia < 0 : this.tipoDiferencia === 'SOB' ? item.diferencia > 0
      : this.tipoDiferencia === 'EXA' ? item.diferencia === 0 : this.tipoDiferencia === 'DIF' ? item.diferencia !== 0 : true;
  }
  private esDiferencia(item: ConciliacionDetalle): boolean { return item.diferencia != null && item.diferencia !== 0; }
  actualizarVista(): void {
    const texto = this.busqueda.trim().toLocaleLowerCase('es');
    this.filtrados = this.detalle.filter((item) => {
      if (this.vista === 'diferencias' && !this.esDiferencia(item)) return false;
      if (this.grupo && item.numGrupo !== this.grupo) return false;
      if (this.linea && item.codLinea !== this.linea) return false;
      if (this.categoria && this.claveCategoria(item.codLinea, item.codCategoria) !== this.categoria) return false;
      if (texto && !`${item.codProducto || ''} ${item.nombreProducto || ''}`.toLocaleLowerCase('es').includes(texto)) return false;
      if (this.soloSinCosto && item.sinCosto !== true) return false;
      return this.coincideTipo(item);
    });
    const comparar = (a: number | null, b: number | null): number =>
      a == null ? (b == null ? 0 : 1) : b == null ? -1 : b - a;
    this.filtrados.sort((a, b) => {
      const resultado = this.orden === 'nombre' ? (a.nombreProducto || '').localeCompare(b.nombreProducto || '', 'es')
        : this.orden === 'diferencia' ? comparar(a.diferencia == null ? null : Math.abs(a.diferencia), b.diferencia == null ? null : Math.abs(b.diferencia))
        : this.orden === 'impacto' ? comparar(a.valorDiferencia, b.valorDiferencia)
        : comparar(a.valorDiferencia == null ? null : Math.abs(a.valorDiferencia), b.valorDiferencia == null ? null : Math.abs(b.valorDiferencia));
      return resultado || (a.codProducto || '').localeCompare(b.codProducto || '', 'es');
    });
    this.pagina = Math.min(this.pagina, this.paginas);
    this.visibles = this.filtrados.slice((this.pagina - 1) * this.tamanoPagina, this.pagina * this.tamanoPagina);
    const filtrarCategorias = !!(texto || this.grupo || this.soloSinCosto || this.tipoDiferencia !== 'TOD');
    const categoriasCoincidentes = new Set(this.detalle.filter((item) =>
      (!texto || `${item.codProducto || ''} ${item.nombreProducto || ''}`.toLocaleLowerCase('es').includes(texto))
      && (!this.grupo || item.numGrupo === this.grupo)
      && (!this.soloSinCosto || item.sinCosto === true) && this.coincideTipo(item)
    ).map((item) => this.claveCategoria(item.codLinea, item.codCategoria)));
    this.gruposVisibles = this.grupos.filter((item) => (!this.linea || item.codLinea === this.linea)
      && (!this.categoria || this.claveCategoria(item.codLinea, item.codCategoria) === this.categoria)
      && (!filtrarCategorias || categoriasCoincidentes.has(this.claveCategoria(item.codLinea, item.codCategoria))));
  }

  private calcularAnalisis(): void {
    this.mayoresImpactos = this.detalle.filter((item) => item.valorDiferencia != null && this.esDiferencia(item))
      .sort((a, b) => Math.abs(b.valorDiferencia!) - Math.abs(a.valorDiferencia!)).slice(0, 5);
    this.mayoresCategorias = this.grupos.filter((item) => item.valorDiferenciaAbsoluta != null)
      .sort((a, b) => b.valorDiferenciaAbsoluta! - a.valorDiferenciaAbsoluta!).slice(0, 5);
  }
  estadoProducto(item: ConciliacionDetalle): string {
    if (item.contado == null) return 'Sin trazabilidad';
    if (item.contado === false) return item.diferencia != null && item.diferencia < 0 ? 'Faltante provisional' : 'Pendiente';
    if (item.diferencia == null) return 'Sin comparación';
    return item.diferencia < 0 ? 'Faltante' : item.diferencia > 0 ? 'Sobrante' : 'Exacto';
  }
  tonoProducto(item: ConciliacionDetalle): string { return item.diferencia == null ? 'neutral' : item.diferencia < 0 ? 'shortage' : item.diferencia > 0 ? 'surplus' : 'exact'; }

  abrirConciliacion(): void { if (this.preparado && !this.procesando && !this.preparandoAplicacion && !this.bloqueoOperacion) this.confirmarConciliacion = true; }
  async ejecutarConciliacion(): Promise<void> {
    if (!this.confirmarConciliacion || !this.preparado || this.procesando || this.preparandoAplicacion || this.bloqueoOperacion) return;
    this.confirmarConciliacion = false; this.procesando = true; this.error = ''; this.aviso = '';
    try { await firstValueFrom(this.api.conciliar(this.numero, this.tipoCosto)); await this.cargar(); this.aviso = 'Conciliación confirmada por el servidor.'; }
    catch (error) { await this.tratarFalloEscritura(error, 'conciliar'); }
    finally { this.procesando = false; }
  }

  async verificarVigencia(): Promise<void> {
    if (this.encabezado?.estado !== 'ABI' || !this.conciliado || this.verificando || this.procesando || this.preparandoAplicacion) return;
    this.verificando = true; this.error = '';
    try {
      this.vigencia = await firstValueFrom(this.api.vigenciaConciliacion(this.numero));
      this.aviso = this.vigencia.conciliacionVigente === false
        ? 'La conciliación dejó de estar vigente. Genere una nueva conciliación antes de aplicar.'
        : this.vigencia.conciliacionVigente === true
          ? 'Vigencia verificada. El stock puede cambiar después de esta consulta.'
          : 'No se pudo confirmar la vigencia de la conciliación. Verifíquela antes de aplicar.';
    }
    catch (error) { this.vigencia = null; this.error = this.mensajeError(error); }
    finally { this.verificando = false; }
  }
  async prepararAplicacion(): Promise<void> {
    if (!this.puedeAplicar) return;
    const anterior = this.encabezado;
    const resumenAnterior = this.resumen;
    this.preparandoAplicacion = true;
    this.aviso = '';
    try {
      await this.cargar();
      if (this.error || !this.encabezado || this.encabezado.estado !== 'ABI' || !this.conciliado || !this.resumen) return;
      if (anterior?.fechaConciliacion !== this.encabezado.fechaConciliacion
        || anterior?.productosContados !== this.encabezado.productosContados
        || anterior?.productosPendientes !== this.encabezado.productosPendientes
        || anterior?.totalProductos !== this.encabezado.totalProductos
        || resumenAnterior?.valorDiferenciaNeta !== this.resumen.valorDiferenciaNeta
        || resumenAnterior?.valorInventarioFisico !== this.resumen.valorInventarioFisico) {
        this.aviso = 'El inventario cambió desde la revisión anterior. Revise de nuevo la conciliación antes de aplicar.';
        return;
      }
      this.vigencia = await firstValueFrom(this.api.vigenciaConciliacion(this.numero));
      if (this.vigencia.conciliacionVigente !== true) {
        this.aviso = this.vigencia.conciliacionVigente === false
          ? 'La conciliación dejó de estar vigente. Genere una nueva conciliación antes de aplicar.'
          : 'No se pudo confirmar la vigencia de la conciliación. Verifíquela antes de aplicar.';
        return;
      }
      this.aceptaAplicacion = false;
      this.confirmarAplicacion = true;
    } catch (error) {
      this.vigencia = null;
      this.error = this.mensajeError(error);
    } finally {
      this.preparandoAplicacion = false;
    }
  }
  async ejecutarAplicacion(): Promise<void> {
    if (!this.confirmarAplicacion || !this.aceptaAplicacion || !this.puedeAplicar || this.procesando) return;
    this.confirmarAplicacion = false; this.procesando = true; this.error = ''; this.aviso = '';
    try {
      const anterior = this.encabezado;
      const resultado = await firstValueFrom(this.api.aplicarInventario(this.numero));
      this.aplicacion = resultado;
      if (anterior && (resultado.estado === 'PRO' || resultado.estadoOperativo === 'PROCESADO')) {
        this.encabezado = { ...anterior, estado: 'PRO', estadoOperativo: 'PROCESADO',
          fechaAplicacion: resultado.fechaAplicacion, operadorAplicacion: resultado.operadorAplicacion };
      }
      await this.cargar();
      if (this.error && anterior && (resultado.estado === 'PRO' || resultado.estadoOperativo === 'PROCESADO')) {
        this.encabezado = { ...anterior, estado: 'PRO', estadoOperativo: 'PROCESADO',
          fechaAplicacion: resultado.fechaAplicacion, operadorAplicacion: resultado.operadorAplicacion };
      }
      if (!this.error && !this.procesado && anterior && (resultado.estado === 'PRO' || resultado.estadoOperativo === 'PROCESADO')) {
        this.encabezado = { ...anterior, estado: 'PRO', estadoOperativo: 'PROCESADO',
          fechaAplicacion: resultado.fechaAplicacion, operadorAplicacion: resultado.operadorAplicacion };
        this.error = 'La aplicación fue confirmada, pero la consulta posterior aún no refleja el estado procesado. Verifique la administración.';
      }
      this.aviso = resultado.yaProcesado ? 'El servidor indicó que este inventario ya estaba procesado.' : 'Inventario aplicado correctamente';
    } catch (error) { await this.tratarFalloEscritura(error, 'aplicar'); }
    finally { this.procesando = false; }
  }
  async invalidar(): Promise<void> {
    if (!this.conciliado || this.procesado || this.procesando || this.preparandoAplicacion || this.bloqueoOperacion) return;
    if (!window.confirm('¿Invalidar esta conciliación? Los conteos físicos se conservan; la comparación actual dejará de ser válida y deberá generar otra conciliación.')) return;
    this.procesando = true; this.error = ''; this.aviso = '';
    try { await firstValueFrom(this.api.invalidarConciliacion(this.numero)); this.vista = 'diferencias'; this.limpiarFiltros(); await this.cargar(); this.aviso = 'Conciliación invalidada. Los conteos físicos se conservaron.'; }
    catch (error) { await this.tratarFalloEscritura(error, 'invalidar'); }
    finally { this.procesando = false; }
  }

  private async tratarFalloEscritura(error: unknown, operacion: Operacion): Promise<void> {
    if (error instanceof HttpErrorResponse && ([0, 408, 500, 503, 504].includes(error.status) || error.error?.resultadoDesconocido === true)) {
      this.marcarPendiente(operacion);
      this.aviso = 'No se conoce el resultado de la operación. Se consultará el estado real antes de permitir otro envío.';
      await this.cargar();
    } else this.error = this.mensajeError(error);
  }
  private resolverResultadoPendiente(): void {
    if (!this.bloqueoOperacion || !this.encabezado) return;
    const fechaAnterior = sessionStorage.getItem(this.claveConciliacionAnterior);
    const resuelto = this.bloqueoOperacion === 'aplicar' ? this.procesado
      : this.bloqueoOperacion === 'conciliar' ? fechaAnterior !== null && this.conciliado && this.datosCompletos
        && !!this.encabezado.fechaConciliacion && this.encabezado.fechaConciliacion !== fechaAnterior
      : !this.conciliado && this.encabezado.estado === 'ABI';
    if (resuelto) { this.limpiarPendiente(); this.aviso = 'Se confirmó el estado actual del inventario en el servidor.'; }
  }
  async revisarResultado(): Promise<void> { await this.cargar(); if (this.bloqueoOperacion) this.aviso = 'El resultado sigue sin aclararse. No repita la operación; revise el estado con soporte antes de un nuevo envío.'; }
  private mensajeError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) return 'Sin conexión con el servidor. No se conoce el resultado de la operación.';
      if (typeof error.error?.mensaje === 'string' && error.error.mensaje.trim()) return error.error.mensaje;
      return `No se pudo completar la operación (${error.status}).`;
    }
    return error instanceof Error ? error.message : 'No se pudo completar la operación.';
  }
  revisarConteo(): void {
    if (this.procesando || this.preparandoAplicacion || this.procesado) return;
    if (this.conciliado && !window.confirm('Una modificación efectiva del conteo puede invalidar esta conciliación. ¿Revisar el conteo físico?')) return;
    void this.router.navigate(['/compras/inventarios-fisicos', this.numero, 'conteo']);
  }
  regresar(): void { void this.router.navigate(['/compras/inventarios-fisicos']); }
}
