import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, HostListener, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgbDropdownModule } from '@ng-bootstrap/ng-bootstrap';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, forkJoin, of, catchError } from 'rxjs';
import { normalizePmsDateDDMMYYYY } from 'src/app/core/utils/pms-date.util';
import { AlmacenService } from '../../../almacen/almacen.service';
import { Almacen } from '../../../almacen/interfaces/Almacen.interface';
import { CategoriaProductoService } from '../../../categoria-producto/categoria-producto.service';
import { LineaProductoService } from '../../../linea-producto/linea-producto.service';
import { ProductoService } from '../../../producto-list/producto.service';
import { ConteoGrupo, ConteoIndicadores, ConteoProducto, ConteoResultado, InventarioFisicoAdministracion } from '../../models/inventario-fisico.models';
import { InventarioFisicoService } from '../../services/inventario-fisico.service';
import { cantidadParaApi, mismaCantidad } from './cantidad-conteo.util';

type FiltroEstado = 'todos' | 'pendientes' | 'contados' | 'cero' | 'sin-guardar';
type ProductoOpcion = { codigo: string; nombre: string; unidad: string };
type CategoriaExplorador = { clave: string; codigo: string; nombre: string; total: number; contados: number; sinTrazabilidad: number; porcentaje: number | null; completa: boolean };
type LineaExplorador = { clave: string; codigo: string; nombre: string; total: number; contados: number; sinTrazabilidad: number; porcentaje: number | null; categorias: CategoriaExplorador[] };

@Component({
  selector: 'app-inventario-fisico-conteo',
  imports: [CommonModule, FormsModule, NgbDropdownModule],
  templateUrl: './inventario-fisico-conteo.component.html',
  styleUrl: './inventario-fisico-conteo.component.scss'
})
export class InventarioFisicoConteoComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly element: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly api = inject(InventarioFisicoService);
  private readonly almacenesApi = inject(AlmacenService);
  private readonly categoriasApi = inject(CategoriaProductoService);
  private readonly lineasApi = inject(LineaProductoService);
  private readonly productosApi = inject(ProductoService);

  numero = '';
  encabezado: InventarioFisicoAdministracion | null = null;
  productos: ConteoProducto[] = [];
  grupos: ConteoGrupo[] = [];
  almacenes: Almacen[] = [];
  indicadores: ConteoIndicadores = { totalProductos: null, productosContados: null, productosPendientes: null, productosContadosCero: null, porcentajeAvance: null };
  borradores = new Map<string, string>();
  errores = new Map<string, string>();
  desconocidos = new Set<string>();
  revisar = new Set<string>();
  guardando = new Set<string>();
  guardandoLote = false;
  verificando = false;
  cargando = true;
  productosCargados = false;
  sinTrazabilidadLocal = false;
  error = '';
  aviso = '';
  avisoConciliacion = '';
  verificacionGlobal = false;
  busqueda = '';
  filtroEstado: FiltroEstado = 'todos';
  grupo = '';
  categoria = '';
  pagina = 1;
  readonly tamanoPagina = 40;
  filtrados: ConteoProducto[] = [];
  visibles: ConteoProducto[] = [];
  readonly filtros: { id: FiltroEstado; nombre: string }[] = [
    { id: 'todos', nombre: 'Todos' }, { id: 'pendientes', nombre: 'Pendientes' },
    { id: 'contados', nombre: 'Contados' }, { id: 'cero', nombre: 'En cero' },
    { id: 'sin-guardar', nombre: 'Sin guardar' }
  ];
  nombresCategorias = new Map<string, string>();
  nombresLineas = new Map<string, string>();
  lineasConsultadas = new Set<string>();
  private lineasCargando = new Map<string, Promise<boolean>>();
  private catalogoLineasCargado = false;
  cargandoNombres = false;
  avisoCatalogos = '';
  explorador: LineaExplorador[] = [];
  expandidos = new Set<string>();
  exploradorAbierto = false;
  filtrosAbiertos = false;
  enfocado = false;
  avisoTeclado = '';
  categoriaCompletada: CategoriaExplorador | null = null;
  ultimoGuardado = '';
  agregando = false;
  buscandoProducto = false;
  agregandoProducto = false;
  consultaProducto = '';
  opcionesProducto: ProductoOpcion[] = [];
  productoElegido: ProductoOpcion | null = null;
  cantidadNueva = '';
  errorProducto = '';

  ngOnInit(): void {
    this.numero = this.route.snapshot.paramMap.get('numInventario')?.trim() || '';
    if (!this.numero || this.numero.length > 10) {
      this.error = 'El número de inventario de la ruta no es válido.';
      this.cargando = false;
      return;
    }
    void this.cargar();
  }

  async cargar(): Promise<void> {
    this.cargando = true;
    this.productosCargados = false;
    this.error = '';
    try {
      const cabecera = await firstValueFrom(forkJoin({
        registros: this.api.consultar({ numInventario: this.numero }),
        almacenes: this.almacenesApi.getAlmacenes().pipe(catchError(() => of([] as Almacen[])))
      }));
      const encabezado = cabecera.registros.find((item) => item.numInventario === this.numero);
      if (!encabezado) throw new Error('No se encontró el inventario solicitado.');
      this.encabezado = encabezado;
      this.almacenes = cabecera.almacenes;
      const [productos, grupos] = await Promise.allSettled([
        firstValueFrom(this.api.productosConteo(this.numero)),
        firstValueFrom(this.api.gruposConteo(this.numero))
      ]);
      const problemas: string[] = [];
      if (productos.status === 'fulfilled') {
        this.productos = productos.value;
        this.productosCargados = true;
        this.sinTrazabilidadLocal = this.productos.some((item) => item.contado == null);
      } else {
        this.productos = [];
        this.sinTrazabilidadLocal = false;
        problemas.push(`Productos: ${this.mensajeError(productos.reason)}`);
      }
      if (grupos.status === 'fulfilled') this.grupos = grupos.value;
      else { this.grupos = []; problemas.push(`Grupos: ${this.mensajeError(grupos.reason)}`); }
      this.indicadores = {
        totalProductos: encabezado.totalProductos,
        productosContados: encabezado.productosContados,
        productosPendientes: encabezado.productosPendientes,
        porcentajeAvance: encabezado.porcentajeAvance,
        productosContadosCero: this.productosCargados ? this.cerosConocidos(this.productos, encabezado.totalProductos) : null
      };
      this.error = problemas.join(' ');
      if (this.productosCargados || this.grupos.length) await this.cargarNombresCatalogo();
      this.reconstruirExplorador();
      this.actualizarVista();
    } catch (error) {
      this.error = this.mensajeError(error);
    } finally {
      this.cargando = false;
    }
  }

  private cerosConocidos(productos: ConteoProducto[], total: number | null): number | null {
    if (total == null || total !== productos.length || productos.some((item) => item.contado == null)) return null;
    return productos.filter((item) => item.contado === true && item.cantidadFisica === 0).length;
  }

  get almacenNombre(): string {
    const codigo = this.encabezado?.codAlmacen;
    return this.almacenes.find((item) => item.CAC05_CodAlmacen === codigo)?.CAC05_NomAlmacen || codigo || 'Almacén desconocido';
  }
  get fecha(): string { return normalizePmsDateDDMMYYYY(this.encabezado?.fechaInventario || '') || '—'; }
  get editable(): boolean {
    return !this.cargando && this.productosCargados && this.encabezado?.estado === 'ABI' && this.encabezado.estadoOperativo !== 'LEGACY_SIN_TRAZABILIDAD';
  }
  get puedeAbrirConciliacion(): boolean {
    return this.encabezado?.estado === 'ABI' && this.productosCargados
      && this.encabezado.totalProductos != null && this.encabezado.totalProductos > 0
      && this.productos.length === this.encabezado.totalProductos
      && this.encabezado.estadoOperativo !== 'LEGACY_SIN_TRAZABILIDAD'
      && (this.encabezado.productosSinTrazabilidad == null || this.encabezado.productosSinTrazabilidad === 0)
      && !this.sinTrazabilidadLocal
      && !this.hayGuardado && !this.verificacionGlobal && !this.desconocidos.size;
  }
  get hayGuardado(): boolean { return this.guardandoLote || this.guardando.size > 0 || this.agregandoProducto; }
  get paginas(): number { return Math.max(1, Math.ceil(this.filtrados.length / this.tamanoPagina)); }
  get categoriasDisponibles(): { codigo: string; nombre: string }[] {
    const categorias = new Map<string, string>();
    for (const item of this.productos) {
      if (this.grupo && this.claveGrupo(item) !== this.grupo) continue;
      const codigo = item.codCategoria;
      if (codigo) {
        const clave = this.claveCategoria(item.codLinea, codigo);
        const nombre = this.nombresCategorias.get(clave) || codigo;
        const grupo = this.grupos.find((grupo) => grupo.codLinea?.trim() === item.codLinea?.trim());
        const linea = grupo ? this.nombreGrupo(grupo) : this.nombresLineas.get(item.codLinea?.trim() || '') || item.codLinea || '';
        categorias.set(clave, this.grupo ? nombre : `${linea} · ${nombre}`);
      }
    }
    return [...categorias].map(([codigo, nombre]) => ({ codigo, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  claveGrupo(item: Pick<ConteoProducto, 'numGrupo' | 'codLinea'>): string { return item.numGrupo || item.codLinea || ''; }
  private claveCategoria(linea: string | null, categoria: string | null): string { return `${linea?.trim() || ''}|${categoria?.trim() || ''}`; }
  nombreGrupo(grupo: ConteoGrupo): string { return this.nombresLineas.get(grupo.codLinea?.trim() || '') || grupo.descripcionLinea?.trim() || grupo.codLinea || grupo.numGrupo || 'Grupo sin nombre'; }
  nombreCategoria(item: ConteoProducto): string { return this.nombresCategorias.get(this.claveCategoria(item.codLinea, item.codCategoria)) || item.codCategoria || 'Sin categoría'; }
  get nombreGrupoActivo(): string { return this.explorador.find((item) => item.clave === this.grupo)?.nombre || ''; }
  get nombreCategoriaActiva(): string { return this.explorador.flatMap((item) => item.categorias).find((item) => item.clave === this.categoria)?.nombre || ''; }
  get nombreEstadoActivo(): string { return this.filtros.find((item) => item.id === this.filtroEstado)?.nombre || ''; }
  get hayFiltrosActivos(): boolean { return !!(this.grupo || this.categoria || this.filtroEstado !== 'todos'); }
  alternarGrupo(clave: string): void {
    if (this.expandidos.has(clave)) this.expandidos.delete(clave);
    else this.expandidos.add(clave);
  }
  seleccionarCategoria(linea: LineaExplorador, categoria: CategoriaExplorador): void {
    this.grupo = linea.clave;
    this.categoria = categoria.clave;
    this.pagina = 1;
    this.exploradorAbierto = false;
    this.filtrosAbiertos = false;
    this.actualizarVista();
  }
  limpiarFiltros(): void {
    this.grupo = '';
    this.categoria = '';
    this.filtroEstado = 'todos';
    this.pagina = 1;
    this.actualizarVista();
  }
  alternarEnfoque(): void {
    this.enfocado = !this.enfocado;
    this.exploradorAbierto = false;
    this.filtrosAbiertos = false;
  }
  progreso(valor: number | null): number { return valor == null ? 0 : Math.max(0, Math.min(100, valor)); }
  mostrarNumero(valor: number | null): string { return valor == null ? '—' : String(valor); }
  trackProducto(_index: number, item: ConteoProducto): string { return item.codProducto; }

  seleccionarGrupo(codigo: string): void {
    this.grupo = codigo;
    this.categoria = '';
    this.pagina = 1;
    this.exploradorAbierto = false;
    this.actualizarVista();
    const linea = this.grupos.find((item) => (item.numGrupo || item.codLinea || '') === codigo)?.codLinea;
    if (linea) void this.cargarCategorias(linea).then((ok) => {
      if (!ok) this.avisoCatalogos = 'No se pudieron cargar algunos nombres del catálogo. Se muestran códigos donde faltan descripciones.';
      else this.reconstruirExplorador();
    });
  }
  private cargarCategorias(codigoLinea: string): Promise<boolean> {
    const linea = codigoLinea.trim();
    if (this.lineasConsultadas.has(linea)) return Promise.resolve(true);
    const pendiente = this.lineasCargando.get(linea);
    if (pendiente) return pendiente;
    const consulta = firstValueFrom(this.categoriasApi.getCategoriasPorLinea(linea)).then((categorias) => {
      for (const item of categorias) {
        const nombre = item.CAC03_Categoria?.trim();
        if (nombre) this.nombresCategorias.set(this.claveCategoria(linea, item.CAC03_CodCate), nombre);
      }
      this.lineasConsultadas.add(linea);
      return true;
    }).catch(() => false).finally(() => this.lineasCargando.delete(linea));
    this.lineasCargando.set(linea, consulta);
    return consulta;
  }
  async cargarNombresCatalogo(): Promise<void> {
    if (this.cargandoNombres) return;
    this.cargandoNombres = true;
    this.avisoCatalogos = '';
    let fallo = false;
    try {
      if (!this.catalogoLineasCargado) {
        try {
          const lineas = await firstValueFrom(this.lineasApi.getLineas());
          for (const item of lineas) {
            const codigo = item.CAC02_CodLinea?.trim();
            const nombre = item.CAC02_LineaProdu?.trim();
            if (codigo && nombre) this.nombresLineas.set(codigo, nombre);
          }
          this.catalogoLineasCargado = true;
        } catch { fallo = true; }
      }
      const lineas = new Set([...this.grupos.map((item) => item.codLinea), ...this.productos.map((item) => item.codLinea)]
        .map((item) => item?.trim()).filter((item): item is string => !!item));
      const resultados = await Promise.all([...lineas].map((linea) => this.cargarCategorias(linea)));
      if (resultados.some((ok) => !ok)) fallo = true;
      if (this.grupos.some((item) => item.codLinea && !item.descripcionLinea?.trim() && !this.nombresLineas.has(item.codLinea.trim()))) fallo = true;
      if (this.productos.some((item) => item.codCategoria && !this.nombresCategorias.has(this.claveCategoria(item.codLinea, item.codCategoria)))) fallo = true;
      if (fallo) this.avisoCatalogos = 'No se pudieron cargar algunos nombres del catálogo. Se muestran códigos donde faltan descripciones.';
      this.reconstruirExplorador();
    } finally { this.cargandoNombres = false; }
  }
  reintentarCatalogos(): void {
    this.catalogoLineasCargado = false;
    this.lineasConsultadas.clear();
    void this.cargarNombresCatalogo();
  }
  private reconstruirExplorador(): void {
    const grupos = this.grupos.length ? this.grupos.map((item) => ({
      clave: item.numGrupo || item.codLinea || '', codigo: item.codLinea || '', nombre: this.nombreGrupo(item)
    })) : [...new Set(this.productos.map((item) => this.claveGrupo(item)))].map((clave) => ({
      clave, codigo: this.productos.find((item) => this.claveGrupo(item) === clave)?.codLinea || '',
      nombre: this.nombresLineas.get(this.productos.find((item) => this.claveGrupo(item) === clave)?.codLinea?.trim() || '') || clave
    }));
    this.explorador = grupos.map((grupo) => {
      const productos = this.productos.filter((item) => this.claveGrupo(item) === grupo.clave);
      const categorias = new Map<string, CategoriaExplorador>();
      for (const item of productos) {
        const clave = this.claveCategoria(item.codLinea, item.codCategoria);
        let categoria = categorias.get(clave);
        if (!categoria) {
          categoria = { clave, codigo: item.codCategoria || '', nombre: this.nombreCategoria(item), total: 0, contados: 0,
            sinTrazabilidad: 0, porcentaje: null, completa: false };
          categorias.set(clave, categoria);
        }
        categoria.total++;
        if (item.contado === true) categoria.contados++;
        if (item.contado == null) categoria.sinTrazabilidad++;
      }
      for (const categoria of categorias.values()) {
        categoria.porcentaje = categoria.sinTrazabilidad ? null : categoria.total ? categoria.contados * 100 / categoria.total : null;
        categoria.completa = categoria.total > 0 && !categoria.sinTrazabilidad && categoria.contados === categoria.total;
      }
      const contados = productos.filter((item) => item.contado === true).length;
      const sinTrazabilidad = productos.filter((item) => item.contado == null).length;
      return { ...grupo, total: productos.length, contados, sinTrazabilidad,
        porcentaje: sinTrazabilidad ? null : productos.length ? contados * 100 / productos.length : null,
        categorias: [...categorias.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) };
    });
    if (!this.expandidos.size) this.explorador.slice(0, 2).forEach((item) => this.expandidos.add(item.clave));
  }
  private clavesCompletas(): Set<string> {
    return new Set(this.explorador.flatMap((linea) => linea.categorias.filter((item) => item.completa).map((item) => item.clave)));
  }
  private anunciarCategoriaCompletada(antes: Set<string>, codigos: string[]): void {
    const afectados = new Set(codigos.map((codigo) => {
      const item = this.productos.find((producto) => producto.codProducto === codigo);
      return item ? this.claveCategoria(item.codLinea, item.codCategoria) : '';
    }));
    this.categoriaCompletada = this.explorador.flatMap((linea) => linea.categorias)
      .find((item) => afectados.has(item.clave) && item.completa && !antes.has(item.clave)) || null;
  }
  actualizarVista(): void {
    const texto = this.busqueda.trim().toLocaleLowerCase('es');
    this.filtrados = this.productos.filter((item) => {
      if (this.grupo && this.claveGrupo(item) !== this.grupo) return false;
      if (this.categoria && this.claveCategoria(item.codLinea, item.codCategoria) !== this.categoria) return false;
      if (texto && !`${item.codProducto} ${item.nombreProducto}`.toLocaleLowerCase('es').includes(texto)) return false;
      const pendiente = this.borradores.has(item.codProducto);
      if (this.filtroEstado === 'sin-guardar') return pendiente;
      if (this.filtroEstado === 'pendientes') return item.contado === false;
      if (this.filtroEstado === 'contados') return item.contado === true;
      if (this.filtroEstado === 'cero') return item.contado === true && item.cantidadFisica === 0;
      return true;
    });
    this.pagina = Math.min(this.pagina, this.paginas);
    this.visibles = this.filtrados.slice((this.pagina - 1) * this.tamanoPagina, this.pagina * this.tamanoPagina);
  }
  cambiarPagina(pagina: number): void { this.pagina = Math.max(1, Math.min(this.paginas, pagina)); this.actualizarVista(); }
  cambiarFiltro(filtro: FiltroEstado): void { this.filtroEstado = filtro; this.pagina = 1; this.actualizarVista(); }

  textoCantidad(item: ConteoProducto): string {
    return this.borradores.get(item.codProducto) ?? (item.contado === true && item.cantidadFisica != null ? String(item.cantidadFisica) : '');
  }
  cambiarCantidad(item: ConteoProducto, texto: string): void {
    const codigo = item.codProducto;
    this.avisoTeclado = '';
    if (this.ultimoGuardado === codigo) this.ultimoGuardado = '';
    this.errores.delete(codigo);
    this.revisar.delete(codigo);
    if (!texto.trim() || (item.contado === true && item.cantidadFisica != null && mismaCantidad(texto, String(item.cantidadFisica)))) {
      this.borradores.delete(codigo);
    } else {
      this.borradores.set(codigo, texto);
    }
    this.actualizarVista();
  }
  errorCantidad(item: ConteoProducto): string {
    const texto = this.borradores.get(item.codProducto);
    return texto == null ? '' : cantidadParaApi(texto).error;
  }
  estadoProducto(item: ConteoProducto): string {
    const codigo = item.codProducto;
    if (this.guardando.has(codigo)) return 'Guardando';
    if (this.desconocidos.has(codigo)) return 'Por verificar';
    if (this.errores.has(codigo)) return 'Error';
    if (this.borradores.has(codigo)) return 'Sin guardar';
    if (this.ultimoGuardado === codigo) return 'Guardado';
    if (item.contado == null) return 'Sin trazabilidad';
    if (item.contado === false) return 'Pendiente';
    return item.cantidadFisica === 0 ? 'En cero' : 'Contado';
  }
  tonoProducto(item: ConteoProducto): string {
    return ({ Guardando: 'saving', 'Por verificar': 'unknown', Error: 'error', 'Sin guardar': 'draft',
      'Sin trazabilidad': 'legacy', Pendiente: 'pending', 'En cero': 'zero', Contado: 'counted', Guardado: 'counted' } as Record<string, string>)[this.estadoProducto(item)];
  }
  enterCantidad(event: KeyboardEvent): void {
    event.preventDefault();
    const campos = Array.from(this.element.nativeElement.querySelectorAll<HTMLInputElement>('.quantity-input')).filter((input) => input.offsetParent !== null && !input.disabled);
    const actual = campos.indexOf(event.target as HTMLInputElement);
    if (actual >= 0 && actual + 1 < campos.length) {
      campos[actual + 1].focus();
      campos[actual + 1].select();
    } else if (actual >= 0) {
      this.avisoTeclado = 'Último producto visible. El borrador permanece sin guardar.';
    }
  }

  descartarBorradores(): void {
    if (!this.borradores.size || this.hayGuardado) return;
    if (this.desconocidos.size || this.verificacionGlobal) {
      this.aviso = 'Verifique primero las operaciones de resultado desconocido antes de descartar borradores.';
      return;
    }
    if (!window.confirm(`¿Descartar ${this.borradores.size} cantidades locales sin guardar? Los conteos confirmados no cambiarán.`)) return;
    this.borradores.clear();
    this.errores.clear();
    this.revisar.clear();
    this.categoriaCompletada = null;
    this.aviso = 'Se descartaron los cambios locales.';
    this.actualizarVista();
  }

  private aplicarResultado(resultado: ConteoResultado): void {
    const teniaConciliacion = this.encabezado?.fechaConciliacion != null;
    this.indicadores = {
      totalProductos: resultado.totalProductos, productosContados: resultado.productosContados,
      productosPendientes: resultado.productosPendientes, productosContadosCero: resultado.productosContadosCero,
      porcentajeAvance: resultado.porcentajeAvance
    };
    if (this.encabezado) {
      this.encabezado = { ...this.encabezado, estadoOperativo: resultado.estadoOperativo,
        fechaConciliacion: resultado.fechaConciliacion, totalProductos: resultado.totalProductos,
        productosContados: resultado.productosContados, productosPendientes: resultado.productosPendientes,
        porcentajeAvance: resultado.porcentajeAvance };
    }
    if (teniaConciliacion && resultado.fechaConciliacion == null) this.avisoConciliacion = 'El cambio invalidó la conciliación anterior. Será necesario conciliar de nuevo cuando corresponda.';
  }

  private async recargarProductos(): Promise<void> {
    const datos = await firstValueFrom(forkJoin({
      productos: this.api.productosConteo(this.numero), grupos: this.api.gruposConteo(this.numero),
      registros: this.api.consultar({ numInventario: this.numero })
    }));
    this.productos = datos.productos;
    this.productosCargados = true;
    this.sinTrazabilidadLocal = this.productos.some((item) => item.contado == null);
    this.grupos = datos.grupos;
    const actual = datos.registros.find((item) => item.numInventario === this.numero);
    if (actual) {
      this.encabezado = actual;
      this.indicadores = {
        totalProductos: actual.totalProductos, productosContados: actual.productosContados,
        productosPendientes: actual.productosPendientes, porcentajeAvance: actual.porcentajeAvance,
        productosContadosCero: this.cerosConocidos(datos.productos, actual.totalProductos) ?? this.indicadores.productosContadosCero
      };
    }
    this.actualizarVista();
    this.reconstruirExplorador();
    void this.cargarNombresCatalogo();
  }

  private async recargarProducto(codigo: string): Promise<void> {
    const datos = await firstValueFrom(forkJoin({
      producto: this.api.productoConteo(this.numero, codigo),
      grupos: this.api.gruposConteo(this.numero),
      registros: this.api.consultar({ numInventario: this.numero })
    }));
    if (!datos.producto || datos.producto.codProducto !== codigo) throw new Error('El producto no pudo verificarse en el servidor.');
    const indice = this.productos.findIndex((item) => item.codProducto === codigo);
    if (indice < 0) throw new Error('El producto no pertenece al listado cargado.');
    this.productos = this.productos.map((item, posicion) => posicion === indice ? datos.producto! : item);
    this.sinTrazabilidadLocal = this.productos.some((item) => item.contado == null);
    this.grupos = datos.grupos;
    const actual = datos.registros.find((item) => item.numInventario === this.numero);
    if (actual) {
      this.encabezado = actual;
      this.indicadores = {
        totalProductos: actual.totalProductos, productosContados: actual.productosContados,
        productosPendientes: actual.productosPendientes, porcentajeAvance: actual.porcentajeAvance,
        productosContadosCero: this.cerosConocidos(this.productos, actual.totalProductos) ?? this.indicadores.productosContadosCero
      };
    }
    this.actualizarVista();
    this.reconstruirExplorador();
  }

  private confirmarValores(detalle: { codProducto: string; cantidad: string }[]): boolean {
    let completos = true;
    const porCodigo = new Map(this.productos.map((item) => [item.codProducto, item]));
    for (const item of detalle) {
      const confirmado = porCodigo.get(item.codProducto);
      if (confirmado?.contado === true && confirmado.cantidadFisica != null && mismaCantidad(item.cantidad, String(confirmado.cantidadFisica))) {
        this.borradores.delete(item.codProducto);
        this.desconocidos.delete(item.codProducto);
        this.revisar.delete(item.codProducto);
        this.errores.delete(item.codProducto);
      } else {
        completos = false;
        this.desconocidos.add(item.codProducto);
      }
    }
    this.actualizarVista();
    return completos;
  }

  async guardarUno(item: ConteoProducto): Promise<void> {
    const codigo = item.codProducto;
    const texto = this.borradores.get(codigo);
    if (!this.editable || texto == null || this.hayGuardado || this.verificacionGlobal || this.desconocidos.has(codigo) || this.revisar.has(codigo)) return;
    const cantidad = cantidadParaApi(texto);
    if (cantidad.error || cantidad.valor == null) { this.errores.set(codigo, cantidad.error); return; }
    this.guardando.add(codigo);
    this.error = '';
    const completasAntes = this.clavesCompletas();
    try {
      const resultado = await firstValueFrom(this.api.guardarConteo(this.numero, codigo, cantidad.valor));
      this.aplicarResultado(resultado);
      try {
        await this.recargarProducto(codigo);
        if (!this.confirmarValores([{ codProducto: codigo, cantidad: cantidad.valor }])) {
          this.aviso = 'El servidor confirmó la operación, pero el producto muestra otro estado. Verifique antes de repetirla.';
        } else {
          this.aviso = '';
          this.ultimoGuardado = codigo;
          window.setTimeout(() => { if (this.ultimoGuardado === codigo) this.ultimoGuardado = ''; }, 2500);
          this.anunciarCategoriaCompletada(completasAntes, [codigo]);
        }
      } catch {
        this.desconocidos.add(codigo);
        this.aviso = 'El guardado respondió correctamente, pero no fue posible releer el producto. Verifique antes de repetirlo.';
      }
    } catch (error) {
      this.falloEscritura(error, [codigo]);
    } finally {
      this.guardando.delete(codigo);
    }
  }

  async guardarPendientes(): Promise<void> {
    if (!this.editable || this.hayGuardado || this.verificacionGlobal || !this.borradores.size) return;
    const detalle: { codProducto: string; cantidad: string }[] = [];
    this.error = '';
    for (const [codProducto, texto] of this.borradores) {
      if (this.desconocidos.has(codProducto) || this.revisar.has(codProducto)) {
        this.error = 'Verifique los resultados pendientes de revisión antes de guardar el lote.';
        return;
      }
      const validacion = cantidadParaApi(texto);
      if (validacion.error || validacion.valor == null) {
        this.errores.set(codProducto, validacion.error);
        this.error = `Corrija la cantidad del producto ${codProducto}.`;
        return;
      }
      detalle.push({ codProducto, cantidad: validacion.valor });
    }
    if (detalle.length > 1000 && !window.confirm(`Se enviarán ${Math.ceil(detalle.length / 1000)} lotes independientes de hasta 1000 productos. ¿Continuar?`)) return;
    this.guardandoLote = true;
    try {
      for (let inicio = 0; inicio < detalle.length; inicio += 1000) {
        const lote = detalle.slice(inicio, inicio + 1000);
        const completasAntes = this.clavesCompletas();
        lote.forEach((item) => this.guardando.add(item.codProducto));
        try {
          const resultado = await firstValueFrom(this.api.guardarLote(this.numero, lote));
          this.aplicarResultado(resultado);
          try {
            await this.recargarProductos();
            if (!this.confirmarValores(lote)) {
              this.aviso = 'El lote respondió correctamente, pero hay cantidades sin confirmar. Verifique antes de continuar.';
              break;
            }
            this.anunciarCategoriaCompletada(completasAntes, lote.map((item) => item.codProducto));
            this.aviso = `Lote ${Math.floor(inicio / 1000) + 1} confirmado. Los lotes son operaciones independientes.`;
          } catch {
            lote.forEach((item) => this.desconocidos.add(item.codProducto));
            this.aviso = 'El lote respondió correctamente, pero no fue posible verificar sus productos. Se detuvo el proceso.';
            break;
          }
        } catch (error) {
          this.falloEscritura(error, lote.map((item) => item.codProducto));
          break;
        } finally {
          lote.forEach((item) => this.guardando.delete(item.codProducto));
        }
      }
    } finally {
      this.guardandoLote = false;
      this.actualizarVista();
    }
  }

  private falloEscritura(error: unknown, codigos: string[]): void {
    const mensaje = this.mensajeError(error);
    if (this.resultadoDesconocido(error)) {
      codigos.forEach((codigo) => this.desconocidos.add(codigo));
      this.aviso = 'No se conoce el resultado del guardado. Los borradores siguen aquí. Verifique el servidor antes de reintentar.';
    } else {
      codigos.forEach((codigo) => this.errores.set(codigo, mensaje));
      this.error = mensaje;
    }
  }
  private resultadoDesconocido(error: unknown): boolean {
    return error instanceof HttpErrorResponse && ([0, 408, 500, 503, 504].includes(error.status) || error.error?.resultadoDesconocido === true);
  }
  private mensajeError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) return 'Sin conexión con el servidor. Se conservaron los cambios locales.';
      if (typeof error.error?.mensaje === 'string' && error.error.mensaje.trim()) return error.error.mensaje;
      return `No se pudo completar la operación (${error.status}).`;
    }
    return error instanceof Error ? error.message : 'No se pudo completar la operación.';
  }

  async verificarResultados(): Promise<void> {
    if (this.hayGuardado || this.verificando) return;
    this.verificando = true;
    this.error = '';
    try {
      if (this.desconocidos.size === 1 && !this.verificacionGlobal) {
        await this.recargarProducto([...this.desconocidos][0]);
      } else {
        await this.recargarProductos();
      }
      const detalle = [...this.desconocidos].map((codProducto) => ({ codProducto, cantidad: cantidadParaApi(this.borradores.get(codProducto) || '').valor || '' }));
      for (const item of detalle) {
        const confirmado = this.productos.find((producto) => producto.codProducto === item.codProducto);
        if (item.cantidad && confirmado?.contado === true && confirmado.cantidadFisica != null && mismaCantidad(item.cantidad, String(confirmado.cantidadFisica))) {
          this.borradores.delete(item.codProducto);
          this.desconocidos.delete(item.codProducto);
          this.errores.delete(item.codProducto);
        } else {
          this.desconocidos.delete(item.codProducto);
          this.revisar.add(item.codProducto);
          this.errores.set(item.codProducto, 'El valor del servidor no coincide. Revise el producto y edite la cantidad antes de volver a guardar.');
        }
      }
      this.verificacionGlobal = false;
      this.aviso = this.revisar.size ? 'Hay productos cuyo valor difiere del borrador. Revise cada uno antes de guardar.' : 'Estado del servidor verificado.';
      this.actualizarVista();
    } catch (error) { this.error = this.mensajeError(error); }
    finally { this.verificando = false; }
  }

  async restablecer(item: ConteoProducto): Promise<void> {
    if (!this.editable || this.hayGuardado || this.verificacionGlobal || this.desconocidos.has(item.codProducto) || this.revisar.has(item.codProducto) || !window.confirm(`¿Restablecer el conteo de ${item.codProducto} a pendiente?`)) return;
    if (this.borradores.has(item.codProducto) && !window.confirm('Este producto tiene un cambio sin guardar. ¿Descartarlo y restablecer el conteo?')) return;
    this.guardando.add(item.codProducto);
    try {
      const resultado = await firstValueFrom(this.api.restablecerConteo(this.numero, item.codProducto));
      this.aplicarResultado(resultado);
      await this.recargarProductos();
      this.borradores.delete(item.codProducto);
      this.aviso = `Conteo de ${item.codProducto} restablecido.`;
    } catch (error) { this.falloAccion(error); }
    finally { this.guardando.delete(item.codProducto); this.actualizarVista(); }
  }
  async eliminar(item: ConteoProducto): Promise<void> {
    if (!this.editable || this.hayGuardado || this.verificacionGlobal || this.desconocidos.has(item.codProducto) || this.revisar.has(item.codProducto) || item.contado !== false) return;
    if (this.borradores.has(item.codProducto) && !window.confirm('Este producto tiene un cambio sin guardar. ¿Descartarlo y eliminarlo?')) return;
    if (!window.confirm(`¿Eliminar el producto ${item.codProducto} de este inventario?`)) return;
    this.guardando.add(item.codProducto);
    try {
      const resultado = await firstValueFrom(this.api.eliminarProducto(this.numero, item.codProducto));
      this.aplicarResultado(resultado);
      await this.recargarProductos();
      this.borradores.delete(item.codProducto);
      this.aviso = `Producto ${item.codProducto} eliminado.`;
    } catch (error) { this.falloAccion(error); }
    finally { this.guardando.delete(item.codProducto); this.actualizarVista(); }
  }
  private falloAccion(error: unknown): void {
    if (this.resultadoDesconocido(error)) {
      this.verificacionGlobal = true;
      this.aviso = 'No se conoce el resultado de la operación. Consulte el estado del servidor antes de otra escritura.';
    } else this.error = this.mensajeError(error);
  }

  abrirAgregar(): void { this.agregando = true; this.errorProducto = ''; this.opcionesProducto = []; this.productoElegido = null; this.cantidadNueva = ''; }
  cerrarAgregar(): void { if (!this.agregandoProducto) this.agregando = false; }
  async buscarProducto(): Promise<void> {
    const texto = this.consultaProducto.trim();
    if (!texto) { this.errorProducto = 'Ingrese un código o nombre.'; return; }
    this.buscandoProducto = true;
    this.errorProducto = '';
    try {
      const porCodigo = !texto.includes(' ') && texto.length <= 15
        ? await firstValueFrom(this.productosApi.getProductos({ pageNumber: 1, pageSize: 10, codProducto: texto }))
        : null;
      const resultado = porCodigo?.datos?.length ? porCodigo : await firstValueFrom(this.productosApi.getProductos({ pageNumber: 1, pageSize: 10, nomProducto: texto }));
      this.opcionesProducto = (resultado.datos || []).map((item) => ({ codigo: item.MAC02_CodProducto, nombre: item.MAC02_NomProducto, unidad: item.MAC02_UnmProdu }));
      if (!this.opcionesProducto.length) this.errorProducto = 'No se encontraron productos.';
    } catch (error) { this.errorProducto = this.mensajeError(error); }
    finally { this.buscandoProducto = false; }
  }
  async agregarProducto(): Promise<void> {
    const codigo = this.productoElegido?.codigo;
    if (!codigo || this.hayGuardado || this.verificacionGlobal || !this.editable) return;
    if (this.productos.some((item) => item.codProducto === codigo)) { this.errorProducto = 'El producto ya pertenece a este inventario.'; return; }
    const cantidad = this.cantidadNueva.trim() ? cantidadParaApi(this.cantidadNueva) : { valor: null, error: '' };
    if (cantidad.error) { this.errorProducto = cantidad.error; return; }
    this.agregandoProducto = true;
    this.errorProducto = '';
    try {
      const resultado = await firstValueFrom(this.api.agregarProducto(this.numero, codigo, cantidad.valor));
      this.aplicarResultado(resultado);
      await this.recargarProductos();
      this.agregando = false;
      this.aviso = `Producto ${codigo} incorporado.`;
    } catch (error) { this.falloAccion(error); this.errorProducto = this.mensajeError(error); }
    finally { this.agregandoProducto = false; }
  }

  regresar(): void { void this.router.navigate(['/compras/inventarios-fisicos']); }
  abrirConciliacion(): void {
    if (!this.puedeAbrirConciliacion) return;
    void this.router.navigate(['/compras/inventarios-fisicos', this.numero, 'conciliacion']);
  }
  confirmarSalida(): boolean {
    if (!this.borradores.size && !this.verificacionGlobal && !this.desconocidos.size && !this.hayGuardado) return true;
    return window.confirm(`Hay ${this.borradores.size} cantidades sin guardar o una operación por verificar. ¿Salir de la estación?`);
  }
  @HostListener('window:beforeunload', ['$event'])
  protegerRecarga(event: BeforeUnloadEvent): void {
    if (this.borradores.size || this.verificacionGlobal || this.desconocidos.size || this.hayGuardado) { event.preventDefault(); event.returnValue = ''; }
  }
}
