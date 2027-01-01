import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, forkJoin } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import Swal from 'sweetalert2';
import { AlmacenService } from '../../compras/almacen/almacen.service';
import { Almacen } from '../../compras/almacen/interfaces/Almacen.interface';
import { LineaProductoService } from '../../compras/linea-producto/linea-producto.service';
import { LineaProducto } from '../../compras/linea-producto/interfaces/LineaProducto.interface';
import { ListaPrecioService } from '../listas-precios/lista-precio.service';
import { ListaPrecioUI } from '../listas-precios/lista-precio.models';
import { ServiciosService, ServicioUI } from './servicios.service';
import { AlmacenesDescargaRecetasService } from './almacenes-descarga-recetas.service';
import {
  ComposicionDescarga,
  ConfiguracionDescarga,
  DESCARGA_ESTADOS,
  DiagnosticoLineaDescarga,
  DiagnosticoListaDescarga,
  LineaDescarga
} from './almacenes-descarga-recetas.models';

type Dialogo = 'asignar' | 'editar' | 'regularizar' | 'eliminar' | null;

@Component({
  selector: 'app-almacenes-descarga-recetas',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './almacenes-descarga-recetas.component.html',
  styleUrls: ['./almacenes-descarga-recetas.component.scss']
})
export class AlmacenesDescargaRecetasComponent implements OnInit {
  private readonly api = inject(AlmacenesDescargaRecetasService);
  private readonly recetas = inject(ServiciosService);
  private readonly listasApi = inject(ListaPrecioService);
  private readonly almacenesApi = inject(AlmacenService);
  private readonly lineasApi = inject(LineaProductoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private contextVersion = 0;
  private recetaVersion = 0;
  private readonly estados = DESCARGA_ESTADOS;

  codReceta = '';
  receta: ServicioUI | null = null;
  listas: ListaPrecioUI[] = [];
  lista: ListaPrecioUI | null = null;
  lineas: LineaDescarga[] = [];
  diagnosticos: DiagnosticoLineaDescarga[] = [];
  originales: ConfiguracionDescarga[] = [];
  composicion: ComposicionDescarga | null = null;
  estadosLista: Record<string, string> = {};
  almacenes: Almacen[] = [];
  catalogoLineas: LineaProducto[] = [];
  vistaLista = false;
  composicionVisible = false;
  diagnosticoGeneral: DiagnosticoListaDescarga[] | null = null;
  buscarGeneral = '';
  filtroGeneral = '';
  ordenGeneral: 'codReceta' | 'nomReceta' | 'estado' = 'codReceta';
  paginaGeneral = 1;
  tamanoGeneral = 20;
  loadingReceta = true;
  loadingListas = true;
  loadingLineas = true;
  loadingDiagnostico = false;
  loadingOriginales = false;
  loadingGeneral = false;
  loadingAlmacenes = false;
  guardando = false;
  errorReceta = '';
  errorListas = '';
  errorContexto = '';
  errorGeneral = '';
  errorDialogo = '';
  dialogo: Dialogo = null;
  fila: DiagnosticoLineaDescarga | null = null;
  original: ConfiguracionDescarga | null = null;
  nuevaLinea = '';
  nuevoAlmacen = '';
  buscarAlmacen = '';
  firmaOriginales = '';

  ngOnInit(): void {
    this.codReceta = this.route.snapshot.queryParamMap.get('codReceta') ?? '';
    if (!this.codReceta) {
      this.loadingReceta = false;
      this.errorReceta = 'Falta el código de receta.';
      return;
    }
    this.cargarReceta();
    this.cargarListas();
    this.cargarLineas();
  }

  get catalogoRoute(): string {
    return this.router.url.startsWith('/restaurante/') ? '/restaurante/configuracion/servicios' : '/catalogos/servicios';
  }
  volver(): void {
    const q = this.route.snapshot.queryParamMap;
    void this.router.navigateByUrl(
      this.router.createUrlTree([this.catalogoRoute], {
        queryParams: {
          nombre: q.get('nombre'),
          categoria: q.get('categoria'),
          grupo: q.get('grupo'),
          visible: q.get('visible'),
          pagina: q.get('pagina'),
          tamano: q.get('tamano'),
          modo: q.get('modo'),
          ingrediente: q.get('ingrediente')
        }
      })
    );
  }
  cargarReceta(): void {
    const codigo = this.codReceta,
      version = ++this.recetaVersion;
    this.loadingReceta = true;
    this.errorReceta = '';
    this.recetas
      .getServicioByCodigo(codigo)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          if (version !== this.recetaVersion) return;
          this.receta = value;
          this.loadingReceta = false;
          if (!value) this.errorReceta = 'Receta no encontrada.';
        },
        error: () => {
          if (version !== this.recetaVersion) return;
          this.loadingReceta = false;
          this.errorReceta = 'No se pudo cargar la receta.';
        }
      });
  }
  cargarListas(): void {
    this.loadingListas = true;
    this.errorListas = '';
    this.listasApi
      .getListas({ pageNumber: 1, pageSize: 1000 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.listas = value.data;
          this.loadingListas = false;
          const requested = this.route.snapshot.queryParamMap.get('codLstPrecio');
          this.seleccionarLista(this.listas.find((item) => item.codigo === requested) ?? this.listas[0] ?? null);
        },
        error: () => {
          this.loadingListas = false;
          this.errorListas = 'No se pudieron cargar las listas de precios.';
        }
      });
  }
  cargarLineas(): void {
    const codigo = this.codReceta;
    this.loadingLineas = true;
    this.api
      .lineas(codigo)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          if (codigo !== this.codReceta) return;
          this.lineas = value.data?.lineas ?? [];
          this.composicion = value.data?.diagnosticoComposicion ?? null;
          this.loadingLineas = false;
        },
        error: () => {
          if (codigo !== this.codReceta) return;
          this.loadingLineas = false;
        }
      });
  }
  seleccionarLista(lista: ListaPrecioUI | null): void {
    const version = ++this.contextVersion;
    if (this.lista?.codigo !== lista?.codigo) this.diagnosticoGeneral = null;
    this.lista = lista;
    this.diagnosticos = [];
    this.originales = [];
    this.errorContexto = '';
    if (!lista) return;
    this.loadingDiagnostico = true;
    this.loadingOriginales = true;
    forkJoin({
      diagnostico: this.api.diagnosticoReceta(lista.codigo, this.codReceta),
      originales: this.api.configuraciones(lista.codigo, this.codReceta)
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          if (version !== this.contextVersion) return;
          this.diagnosticos = value.diagnostico.data?.lineas ?? [];
          this.composicion = value.diagnostico.data?.diagnosticoComposicion ?? this.composicion;
          this.originales = value.originales.data ?? [];
          this.estadosLista[lista.codigo] = this.diagnosticos.some((row) => this.necesitaAtencion(row.estado))
            ? 'Requiere atención'
            : 'Consultada';
          this.loadingDiagnostico = false;
          this.loadingOriginales = false;
        },
        error: () => {
          if (version !== this.contextVersion) return;
          this.loadingDiagnostico = false;
          this.loadingOriginales = false;
          this.errorContexto = 'No se pudo cargar la configuración. Intente de nuevo.';
        }
      });
  }
  get metricas(): Array<{ etiqueta: string; valor: number; tono: string }> {
    const rows = this.diagnosticos;
    return [
      { etiqueta: 'Configuradas', valor: rows.filter((x) => x.estado === 'CONFIGURADO').length, tono: 'ok' },
      { etiqueta: 'Pendientes', valor: rows.filter((x) => x.estado === 'PENDIENTE').length, tono: 'warn' },
      { etiqueta: 'Duplicadas', valor: rows.filter((x) => x.tieneDuplicados).length, tono: 'warn' },
      { etiqueta: 'Conflictos', valor: rows.filter((x) => x.tieneConflicto).length, tono: 'bad' },
      { etiqueta: 'Inválidas', valor: rows.filter((x) => x.estado === 'INVALIDO').length, tono: 'bad' },
      { etiqueta: 'Listas disponibles', valor: this.listas.length, tono: 'info' }
    ];
  }
  etiqueta(estado: string): string {
    return this.estados[estado]?.texto ?? estado;
  }
  tono(estado: string): string {
    return this.estados[estado]?.tono ?? 'neutral';
  }
  necesitaAtencion(estado: string): boolean {
    return ['PENDIENTE', 'DUPLICADO', 'CONFLICTO', 'INVALIDO', 'REVISAR', 'REVISAR_COMPOSICION'].includes(estado);
  }
  get recomendaciones(): DiagnosticoLineaDescarga[] {
    const prioridad: Record<string, number> = {
      INVALIDO: 1,
      CONFLICTO: 2,
      DUPLICADO: 3,
      REVISAR_COMPOSICION: 4,
      PENDIENTE: 5,
      NO_REQUERIDO: 6
    };
    return this.diagnosticos.filter((x) => prioridad[x.estado]).sort((a, b) => prioridad[a.estado] - prioridad[b.estado]);
  }
  irALinea(row: DiagnosticoLineaDescarga): void {
    document.getElementById(`linea-${row.codLinea || 'vacia'}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  originalesLinea(linea: string | null): ConfiguracionDescarga[] {
    return this.originales.filter((x) => (x.codLinea ?? '') === (linea ?? ''));
  }
  registrosLinea(linea: string | null): number {
    return this.diagnosticos.find((x) => (x.codLinea ?? '') === (linea ?? ''))?.cantidadRegistros ?? this.originalesLinea(linea).length;
  }
  get almacenesFiltrados(): Almacen[] {
    const q = this.buscarAlmacen.toLocaleLowerCase();
    return this.almacenes.filter((x) => `${x.CAC05_CodAlmacen} ${x.CAC05_NomAlmacen}`.toLocaleLowerCase().includes(q));
  }
  abrirDialogo(tipo: Exclude<Dialogo, null>, fila: DiagnosticoLineaDescarga, original?: ConfiguracionDescarga): void {
    this.dialogo = tipo;
    this.fila = fila;
    this.original = original ?? null;
    this.errorDialogo = '';
    this.nuevaLinea = tipo === 'regularizar' ? '' : (fila.codLinea ?? '');
    this.nuevoAlmacen = '';
    this.buscarAlmacen = '';
    this.firmaOriginales = this.firma(this.originalesLinea(fila.codLinea));
    if (tipo !== 'eliminar' && !this.almacenes.length) this.cargarAlmacenes();
    if ((tipo === 'editar' || tipo === 'regularizar') && !this.catalogoLineas.length) this.cargarCatalogoLineas();
  }
  cerrarDialogo(): void {
    if (!this.guardando) {
      this.dialogo = null;
      this.fila = null;
      this.original = null;
    }
  }
  cargarAlmacenes(): void {
    this.loadingAlmacenes = true;
    this.almacenesApi
      .getAlmacenes()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          this.almacenes = value;
          this.loadingAlmacenes = false;
        },
        error: () => {
          this.loadingAlmacenes = false;
          this.errorDialogo = 'No se pudieron cargar los almacenes.';
        }
      });
  }
  cargarCatalogoLineas(): void {
    this.lineasApi
      .getLineas()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (value) => (this.catalogoLineas = value) });
  }
  private firma(items: ConfiguracionDescarga[]): string {
    return JSON.stringify(
      items
        .map((x) => [x.codLinea, x.codAlmacen, x.operador, x.cantidadRegistros])
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
    );
  }
  async guardar(): Promise<void> {
    const fila = this.fila,
      lista = this.lista,
      tipo = this.dialogo;
    if (!fila || !lista || !tipo || this.guardando) return;
    if ((tipo === 'eliminar' || tipo === 'editar') && !this.original) {
      this.errorDialogo = 'No se encontró la asignación original. Actualice la configuración.';
      return;
    }
    if (tipo !== 'eliminar' && (!this.nuevoAlmacen || !this.nuevaLinea)) {
      this.errorDialogo = 'Seleccione la línea y el almacén de destino.';
      return;
    }
    const base = { codLstPrecio: lista.codigo, codReceta: this.codReceta, codLinea: this.original?.codLinea ?? fila.codLinea ?? '' };
    const expected = this.registrosLinea(fila.codLinea);
    this.guardando = true;
    this.errorDialogo = '';
    try {
      if (tipo === 'regularizar') {
        const fresh = (await firstValueFrom(this.api.configuraciones(lista.codigo, this.codReceta))).data ?? [];
        const current = fresh.filter((x) => (x.codLinea ?? '') === base.codLinea);
        if (this.firma(current) !== this.firmaOriginales) {
          this.originales = fresh;
          this.firmaOriginales = this.firma(current);
          const refreshed = (await firstValueFrom(this.api.diagnosticoReceta(lista.codigo, this.codReceta))).data;
          this.diagnosticos = refreshed?.lineas ?? [];
          this.composicion = refreshed?.diagnosticoComposicion ?? this.composicion;
          this.fila = this.diagnosticos.find((item) => (item.codLinea ?? '') === base.codLinea) ?? fila;
          this.errorDialogo = 'Las configuraciones cambiaron. Revise los registros y confirme nuevamente.';
          return;
        }
        await firstValueFrom(
          this.api.regularizar({ ...base, nuevaLinea: this.nuevaLinea, nuevoAlmacen: this.nuevoAlmacen, registrosEsperados: expected })
        );
      } else if (tipo === 'asignar') {
        await firstValueFrom(this.api.registrar({ ...base, codLinea: this.nuevaLinea, codAlmacen: this.nuevoAlmacen }));
      } else if (this.original) {
        const codAlmacen = this.original.codAlmacen ?? '';
        if (tipo === 'editar') {
          if (expected !== 1) {
            this.errorDialogo = 'Hay varios registros. Use Regularizar.';
            return;
          }
          await firstValueFrom(
            this.api.modificar({
              ...base,
              codAlmacen,
              nuevaLinea: this.nuevaLinea,
              nuevoAlmacen: this.nuevoAlmacen,
              registrosEsperados: expected
            })
          );
        } else {
          await firstValueFrom(this.api.eliminar({ ...base, codAlmacen, registrosEsperados: expected }));
        }
      }
      this.dialogo = null;
      this.diagnosticoGeneral = null;
      this.seleccionarLista(lista);
      void Swal.fire({
        toast: true,
        position: 'top-end',
        timer: 2500,
        showConfirmButton: false,
        icon: 'success',
        title: 'Configuración actualizada'
      });
    } catch (error: unknown) {
      const status = typeof error === 'object' && error !== null && 'status' in error ? Number(error.status) : 0;
      this.errorDialogo =
        status === 403
          ? 'No tiene permisos para esta operación.'
          : status === 409
            ? 'La configuración cambió. Revise la información actualizada.'
            : status === 404
              ? 'La configuración ya no existe. Revise la información.'
              : status === 400
                ? 'Revise los datos ingresados.'
                : 'No se pudo completar la operación.';
      if (status === 409 || status === 404) {
        this.dialogo = null;
        this.seleccionarLista(lista);
        void Swal.fire({ icon: 'warning', title: 'Revise la configuración', text: this.errorDialogo });
      }
    } finally {
      this.guardando = false;
    }
  }
  abrirGeneral(): void {
    this.vistaLista = true;
    if (this.lista && !this.diagnosticoGeneral) this.cargarGeneral();
  }
  cargarGeneral(): void {
    if (!this.lista) return;
    const codigo = this.lista.codigo;
    this.loadingGeneral = true;
    this.errorGeneral = '';
    this.api
      .diagnosticoLista(codigo)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (value) => {
          if (this.lista?.codigo !== codigo) return;
          this.diagnosticoGeneral = value.data ?? [];
          this.loadingGeneral = false;
        },
        error: () => {
          if (this.lista?.codigo !== codigo) return;
          this.loadingGeneral = false;
          this.errorGeneral = 'No se pudo cargar el diagnóstico de lista.';
        }
      });
  }
  get resultadosGeneral(): DiagnosticoListaDescarga[] {
    const query = this.buscarGeneral.toLocaleLowerCase();
    return (this.diagnosticoGeneral ?? [])
      .filter(
        (x) =>
          (!this.filtroGeneral || x.estado === this.filtroGeneral) &&
          `${x.codReceta} ${x.nomReceta ?? ''}`.toLocaleLowerCase().includes(query)
      )
      .sort((a, b) => String(a[this.ordenGeneral] ?? '').localeCompare(String(b[this.ordenGeneral] ?? '')));
  }
  get metricasGeneral(): Array<{ etiqueta: string; valor: number; tono: string }> {
    const rows = this.diagnosticoGeneral ?? [];
    return [
      { etiqueta: 'Recetas', valor: rows.length, tono: 'info' },
      { etiqueta: 'Configuradas', valor: rows.filter((x) => x.estado === 'CONFIGURADO').length, tono: 'ok' },
      { etiqueta: 'Pendientes', valor: rows.filter((x) => x.pendientes > 0).length, tono: 'warn' },
      { etiqueta: 'Con duplicados', valor: rows.filter((x) => x.duplicadas > 0).length, tono: 'warn' },
      { etiqueta: 'Con conflictos', valor: rows.filter((x) => x.conflictos > 0).length, tono: 'bad' },
      { etiqueta: 'Inválidas', valor: rows.filter((x) => x.invalidas > 0).length, tono: 'bad' },
      {
        etiqueta: 'Requieren revisión',
        valor: rows.filter((x) => x.estado === 'REVISAR' || x.estado === 'REVISAR_COMPOSICION').length,
        tono: 'warn'
      }
    ];
  }
  get paginaResultados(): DiagnosticoListaDescarga[] {
    return this.resultadosGeneral.slice((this.paginaGeneral - 1) * this.tamanoGeneral, this.paginaGeneral * this.tamanoGeneral);
  }
  administrar(row: DiagnosticoListaDescarga): void {
    this.codReceta = row.codReceta;
    this.vistaLista = false;
    this.receta = null;
    this.diagnosticoGeneral = null;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { codReceta: row.codReceta, codLstPrecio: this.lista?.codigo },
      queryParamsHandling: 'merge'
    });
    this.cargarReceta();
    this.cargarLineas();
    this.seleccionarLista(this.lista);
  }
  trackLista(_index: number, item: ListaPrecioUI): string {
    return item.codigo;
  }
  trackLinea(_index: number, item: DiagnosticoLineaDescarga): string {
    return item.codLinea ?? '';
  }
  trackGeneral(_index: number, item: DiagnosticoListaDescarga): string {
    return item.codReceta;
  }
}
