import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { ReservaDetalleComponent } from '../../dialogs/reserva-detalle/reserva-detalle.component';
import { ReservaHistorialComponent } from '../../dialogs/reserva-historial/reserva-historial.component';
import { ActividadHorarioDto } from '../../models/actividad-horario.models';
import { ActividadReservaConsultaDto, ActividadReservaConsultaFiltro } from '../../models/actividad-reserva-consulta.models';
import { ActividadServicioDto } from '../../models/actividad-servicio.models';
import { ActividadHorarioService } from '../../services/actividad-horario.service';
import { ActividadReservaConsultaService } from '../../services/actividad-reserva-consulta.service';
import { ActividadServicioService } from '../../services/actividad-servicio.service';

export interface FiltrosReservaEditables {
  fechaInicio: string; fechaFin: string; idServicio: string; estado: '' | 'CON' | 'CAN'; busqueda: string;
  idHorario: string; idSesion: string; idReserva: string; codReserva: string; idDesglose: string; numHabitacion: string;
}
type OrdenColumna = 'fecha' | 'hora' | 'servicio' | 'habitacion' | 'participantes' | 'estado';

@Component({ selector: 'app-actividad-consulta-reservas', standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, ReservaDetalleComponent, ReservaHistorialComponent],
  templateUrl: './consulta-reservas.component.html', styleUrls: ['./consulta-reservas.component.scss'] })
export class ConsultaReservasComponent implements OnInit {
  private readonly consulta = inject(ActividadReservaConsultaService);
  private readonly servicioService = inject(ActividadServicioService);
  private readonly horarioService = inject(ActividadHorarioService);
  private readonly fechaService = inject(OperationalDateService);
  private readonly destroyRef = inject(DestroyRef);
  private consultaActiva?: Subscription;
  private consultaId = 0;
  private horariosId = 0;

  readonly filtros = signal<FiltrosReservaEditables>(this.filtrosVacios());
  readonly filtrosAplicados = signal<ActividadReservaConsultaFiltro | null>(null);
  readonly resultados = signal<ActividadReservaConsultaDto[]>([]);
  readonly cargando = signal(false);
  readonly consultado = signal(false);
  readonly error = signal('');
  readonly errorValidacion = signal('');
  readonly servicios = signal<ActividadServicioDto[]>([]);
  readonly cargandoServicios = signal(false);
  readonly errorServicios = signal('');
  readonly horarios = signal<ActividadHorarioDto[]>([]);
  readonly cargandoHorarios = signal(false);
  readonly errorHorarios = signal('');
  readonly avanzados = signal(false);
  readonly pagina = signal(1);
  readonly tamanoPagina = signal<20 | 50 | 100>(20);
  readonly orden = signal<OrdenColumna | ''>('');
  readonly direccion = signal<'asc' | 'desc'>('asc');
  readonly detalleId = signal<number | null>(null);
  readonly historialId = signal<number | null>(null);
  readonly motivoHistorial = signal<string | null>(null);

  readonly filtrosPendientes = computed(() => {
    const aplicado = this.filtrosAplicados();
    if (!aplicado) return false;
    const actual = this.construirFiltro(this.filtros());
    return !actual || JSON.stringify(actual) !== JSON.stringify(aplicado);
  });
  readonly indicadores = computed(() => {
    const items = this.resultados();
    return { total: items.length, confirmadas: items.filter(x => x.estadoReserva === 'CON').length,
      canceladas: items.filter(x => x.estadoReserva === 'CAN').length,
      participantes: items.filter(x => x.estadoReserva === 'CON').reduce((sum, x) => sum + x.participantes, 0),
      revision: items.filter(x => x.requiereRevision).length };
  });
  readonly filasOrdenadas = computed(() => {
    const items = this.resultados();
    const columna = this.orden();
    if (!columna) return items;
    const campo: Record<OrdenColumna, keyof ActividadReservaConsultaDto> = {
      fecha: 'fechaActividad', hora: 'horaInicio', servicio: 'nombreServicio', habitacion: 'numHabitacion',
      participantes: 'participantes', estado: 'estadoReserva'
    };
    const factor = this.direccion() === 'asc' ? 1 : -1;
    return [...items].sort((a, b) => {
      const left = a[campo[columna]]; const right = b[campo[columna]];
      if (typeof left === 'number' && typeof right === 'number') return (left - right) * factor;
      return String(left ?? '').localeCompare(String(right ?? ''), 'es', { numeric: true }) * factor;
    });
  });
  readonly totalPaginas = computed(() => Math.max(1, Math.ceil(this.resultados().length / this.tamanoPagina())));
  readonly filasPagina = computed(() => this.filasOrdenadas().slice((this.pagina() - 1) * this.tamanoPagina(), this.pagina() * this.tamanoPagina()));

  ngOnInit(): void {
    this.cargarServicios();
    const operativa = this.fechaPms(this.fechaService.operationalDate());
    if (operativa) { this.iniciarRango(operativa); return; }
    this.fechaService.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: value => this.iniciarRango(this.fechaPms(value) || this.fechaCivilLocal()),
      error: () => this.iniciarRango(this.fechaCivilLocal())
    });
  }
  private iniciarRango(fin: string): void {
    this.filtros.set({ ...this.filtrosVacios(), fechaInicio: `${fin.slice(0, 7)}-01`, fechaFin: fin });
    this.consultar();
  }
  cargarServicios(): void {
    this.cargandoServicios.set(true); this.errorServicios.set('');
    this.servicioService.listar({}).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: items => {
        if (Array.isArray(items)) this.servicios.set(items);
        else this.errorServicios.set('El catálogo de servicios devolvió un formato no reconocido.');
        this.cargandoServicios.set(false);
      },
      error: () => { this.errorServicios.set('No se pudo cargar el catálogo de servicios.'); this.cargandoServicios.set(false); }
    });
  }
  cambiarServicio(value: string): void {
    this.filtros.update(actual => ({ ...actual, idServicio: value, idHorario: '', idSesion: '' }));
    this.horarios.set([]); this.errorHorarios.set('');
    const id = ++this.horariosId;
    if (!value) { this.cargandoHorarios.set(false); return; }
    const idServicio = this.enteroSeguro(value, 2147483647);
    if (idServicio === null) { this.cargandoHorarios.set(false); this.errorHorarios.set('Seleccione un servicio válido.'); return; }
    this.cargandoHorarios.set(true);
    this.horarioService.listar({ idServicio }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: items => {
        if (id !== this.horariosId) return;
        if (Array.isArray(items)) this.horarios.set(items);
        else this.errorHorarios.set('El catálogo de horarios devolvió un formato no reconocido.');
        this.cargandoHorarios.set(false);
      },
      error: () => { if (id !== this.horariosId) return; this.errorHorarios.set('No se pudieron cargar los horarios.'); this.cargandoHorarios.set(false); }
    });
  }
  consultar(): void {
    const filtro = this.construirFiltro(this.filtros());
    if (!filtro) { this.errorValidacion.set('Revise las fechas y los identificadores numéricos. La fecha final debe ser igual o posterior a la inicial.'); return; }
    this.errorValidacion.set(''); this.error.set(''); this.cargando.set(true);
    const id = ++this.consultaId;
    this.consultaActiva?.unsubscribe();
    this.consultaActiva = this.consulta.listar(filtro).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: items => {
        if (id !== this.consultaId) return;
        if (!Array.isArray(items)) { this.error.set('La consulta devolvió un formato no reconocido.'); this.cargando.set(false); return; }
        this.resultados.set(items); this.filtrosAplicados.set(filtro); this.consultado.set(true);
        this.pagina.set(1); this.cargando.set(false);
      },
      error: () => { if (id !== this.consultaId) return; this.error.set('No se pudieron consultar las reservas. Intente nuevamente.'); this.cargando.set(false); }
    });
  }
  limpiar(): void {
    const fecha = this.fechaPms(this.fechaService.operationalDate()) || this.fechaCivilLocal();
    this.filtros.set({ ...this.filtrosVacios(), fechaInicio: `${fecha.slice(0, 7)}-01`, fechaFin: fecha });
    this.horarios.set([]); this.errorHorarios.set(''); ++this.horariosId;
    this.errorValidacion.set(''); this.avanzados.set(false);
  }
  actualizarFiltro(campo: keyof FiltrosReservaEditables, value: string): void {
    this.filtros.update(actual => ({ ...actual, [campo]: value }));
  }
  toggleAvanzados(): void { this.avanzados.update(value => !value); }
  toggleDireccion(): void { this.direccion.update(value => value === 'asc' ? 'desc' : 'asc'); }
  abrirDetalle(id: number): void { this.historialId.set(null); this.detalleId.set(id); }
  abrirHistorial(id: number): void {
    this.motivoHistorial.set(this.resultados().find(item => item.idReserva === id)?.motivoCancelacion ?? null);
    this.detalleId.set(null); this.historialId.set(id);
  }
  abrirHistorialDesdeDetalle(value: { idReserva: number; motivoCancelacion: string | null }): void {
    this.abrirHistorial(value.idReserva);
    this.motivoHistorial.set(value.motivoCancelacion);
  }
  ordenar(columna: string): void {
    if (columna !== 'fecha' && columna !== 'hora' && columna !== 'servicio' && columna !== 'habitacion' && columna !== 'participantes' && columna !== 'estado') {
      this.orden.set(''); return;
    }
    if (this.orden() === columna) this.direccion.update(value => value === 'asc' ? 'desc' : 'asc');
    else { this.orden.set(columna); this.direccion.set('asc'); }
    this.pagina.set(1);
  }
  cambiarTamano(value: number | string): void {
    if (value === 20 || value === 50 || value === 100 || value === '20' || value === '50' || value === '100') {
      this.tamanoPagina.set(Number(value) as 20 | 50 | 100); this.pagina.set(1);
    }
  }
  irPagina(value: number): void { if (Number.isInteger(value) && value >= 1 && value <= this.totalPaginas()) this.pagina.set(value); }
  trackReserva(_: number, item: ActividadReservaConsultaDto): number { return item.idReserva; }

  construirFiltro(value: FiltrosReservaEditables): ActividadReservaConsultaFiltro | null {
    if (!this.fechaValida(value.fechaInicio) || !this.fechaValida(value.fechaFin) || value.fechaFin < value.fechaInicio) return null;
    const filtro: ActividadReservaConsultaFiltro = { fechaInicio: value.fechaInicio, fechaFin: value.fechaFin };
    const numeros: Array<['idServicio' | 'idHorario' | 'idSesion' | 'idReserva', number]> = [
      ['idServicio', 2147483647], ['idHorario', 2147483647], ['idSesion', Number.MAX_SAFE_INTEGER], ['idReserva', Number.MAX_SAFE_INTEGER]
    ];
    for (const [key, maximo] of numeros) {
      const raw = value[key].trim();
      if (!raw) continue;
      const id = this.enteroSeguro(raw, maximo);
      if (id === null) return null;
      filtro[key] = id;
    }
    if (value.estado) filtro.estado = value.estado;
    if (value.codReserva.trim()) filtro.codReserva = value.codReserva.trim();
    if (value.idDesglose.trim()) filtro.idDesglose = value.idDesglose.trim();
    if (value.numHabitacion.trim()) filtro.numHabitacion = value.numHabitacion.trim();
    if (value.busqueda.trim()) filtro.busqueda = value.busqueda.trim();
    if ((filtro.codReserva?.length ?? 0) > 20 || (filtro.idDesglose?.length ?? 0) > 10 ||
      (filtro.numHabitacion?.length ?? 0) > 20 || (filtro.busqueda?.length ?? 0) > 150) return null;
    return filtro;
  }
  private enteroSeguro(value: string, maximo: number): number | null {
    if (!/^[1-9]\d*$/.test(value)) return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed <= maximo ? parsed : null;
  }
  private fechaPms(value: string): string {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    const iso = match ? `${match[3]}-${match[2]}-${match[1]}` : '';
    return this.fechaValida(iso) ? iso : '';
  }
  private fechaCivilLocal(): string {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }
  private fechaValida(value: string): boolean {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return false;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return date.getFullYear() === Number(match[1]) && date.getMonth() === Number(match[2]) - 1 && date.getDate() === Number(match[3]);
  }
  private filtrosVacios(): FiltrosReservaEditables {
    return { fechaInicio: '', fechaFin: '', idServicio: '', estado: '', busqueda: '', idHorario: '', idSesion: '',
      idReserva: '', codReserva: '', idDesglose: '', numHabitacion: '' };
  }
}
