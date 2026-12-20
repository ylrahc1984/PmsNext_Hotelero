import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import Swal from 'sweetalert2';
import { ToastService } from 'src/app/core/services/toast.service';
import { ActividadHorarioCrear, ActividadHorarioDto, ActividadHorarioModificar } from '../../models/actividad-horario.models';
import { ActividadServicioDto } from '../../models/actividad-servicio.models';
import { ActividadHorarioService } from '../../services/actividad-horario.service';
import { ActividadServicioService } from '../../services/actividad-servicio.service';
import { actividadIconoClase } from '../../dialogs/servicio-form/servicio-form.component';
import { HorarioFormComponent } from '../../dialogs/horario-form/horario-form.component';

type EstadoFiltro = 'todos' | 'activos' | 'inactivos';

const DIAS = [
  { key: 'lunes', corto: 'L', nombre: 'Lunes' },
  { key: 'martes', corto: 'M', nombre: 'Martes' },
  { key: 'miercoles', corto: 'X', nombre: 'Miércoles' },
  { key: 'jueves', corto: 'J', nombre: 'Jueves' },
  { key: 'viernes', corto: 'V', nombre: 'Viernes' },
  { key: 'sabado', corto: 'S', nombre: 'Sábado' },
  { key: 'domingo', corto: 'D', nombre: 'Domingo' }
] as const;

@Component({
  selector: 'app-actividad-configuracion-horarios',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, HorarioFormComponent],
  templateUrl: './configuracion-horarios.component.html',
  styleUrls: ['./configuracion-horarios.component.scss']
})
export class ConfiguracionHorariosComponent implements OnInit {
  private readonly serviciosService = inject(ActividadServicioService);
  private readonly horariosService = inject(ActividadHorarioService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly servicios = signal<ActividadServicioDto[]>([]);
  readonly servicioSeleccionado = signal<ActividadServicioDto | null>(null);
  readonly horarios = signal<ActividadHorarioDto[]>([]);
  readonly cargandoServicios = signal(true);
  readonly cargandoHorarios = signal(false);
  readonly errorServicios = signal('');
  readonly errorHorarios = signal('');
  readonly busqueda = signal('');
  readonly filtroEstado = signal<EstadoFiltro>('todos');
  readonly formularioAbierto = signal(false);
  readonly editando = signal(false);
  readonly formularioServicio = signal<ActividadServicioDto | null>(null);
  readonly horarioSeleccionado = signal<ActividadHorarioDto | null>(null);
  readonly cargandoHorario = signal(false);
  readonly errorFormulario = signal('');
  readonly guardando = signal(false);
  readonly cambiandoEstadoId = signal<number | null>(null);

  readonly serviciosFiltrados = computed(() => {
    const query = this.busqueda().trim().toLocaleLowerCase();
    return this.servicios().filter(item => !query || `${item.codigo} ${item.nombre}`.toLocaleLowerCase().includes(query));
  });
  readonly horariosFiltrados = computed(() => this.horarios()
    .filter(item => this.filtroEstado() === 'todos' || item.activo === (this.filtroEstado() === 'activos'))
    .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio)));
  readonly totalHorarios = computed(() => this.horarios().length);
  readonly totalActivos = computed(() => this.horarios().filter(item => item.activo).length);
  readonly totalInactivos = computed(() => this.totalHorarios() - this.totalActivos());
  readonly dias = DIAS;

  private catalogoRequestId = 0;
  private horariosRequestId = 0;
  private detalleRequestId = 0;

  ngOnInit(): void { this.cargarServicios(); }

  cargarServicios(): void {
    const requestId = ++this.catalogoRequestId;
    this.cargandoServicios.set(true);
    this.errorServicios.set('');
    this.serviciosService.listar().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => {
        if (requestId !== this.catalogoRequestId) return;
        if (!Array.isArray(data)) {
          this.servicios.set([]);
          this.errorServicios.set('El catálogo devolvió un formato no reconocido.');
          this.cargandoServicios.set(false);
          return;
        }
        const items = [...data].sort((a, b) => a.orden - b.orden);
        this.servicios.set(items);
        const anterior = this.servicioSeleccionado();
        const actual = items.find(item => item.idServicio === anterior?.idServicio)
          ?? items.find(item => item.activo) ?? items[0] ?? null;
        if (actual?.idServicio !== anterior?.idServicio) {
          this.seleccionarServicio(actual);
        } else {
          this.servicioSeleccionado.set(actual);
        }
        this.cargandoServicios.set(false);
      },
      error: error => {
        if (requestId !== this.catalogoRequestId) return;
        this.errorServicios.set(this.mensajeError(error, 'No se pudieron consultar los servicios.'));
        this.cargandoServicios.set(false);
      }
    });
  }

  seleccionarServicio(item: ActividadServicioDto | null): void {
    if (item?.idServicio === this.servicioSeleccionado()?.idServicio) return;
    this.servicioSeleccionado.set(item);
    this.filtroEstado.set('todos');
    this.horarios.set([]);
    this.errorHorarios.set('');
    ++this.horariosRequestId;
    if (item) this.cargarHorarios(item.idServicio);
    else this.cargandoHorarios.set(false);
  }

  cargarHorarios(idServicio = this.servicioSeleccionado()?.idServicio): void {
    if (idServicio === undefined || this.servicioSeleccionado()?.idServicio !== idServicio) return;
    const requestId = ++this.horariosRequestId;
    this.cargandoHorarios.set(true);
    this.errorHorarios.set('');
    this.horarios.set([]);
    this.horariosService.listar({ idServicio }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: data => {
        if (requestId !== this.horariosRequestId || this.servicioSeleccionado()?.idServicio !== idServicio) return;
        if (!Array.isArray(data)) this.errorHorarios.set('Los horarios devolvieron un formato no reconocido.');
        else this.horarios.set(data);
        this.cargandoHorarios.set(false);
      },
      error: error => {
        if (requestId !== this.horariosRequestId || this.servicioSeleccionado()?.idServicio !== idServicio) return;
        this.errorHorarios.set(this.mensajeError(error, 'No se pudieron consultar los horarios.'));
        this.cargandoHorarios.set(false);
      }
    });
  }

  nuevo(): void {
    const servicio = this.servicioSeleccionado();
    if (!servicio?.activo || this.guardando()) return;
    ++this.detalleRequestId;
    this.formularioServicio.set(servicio);
    this.horarioSeleccionado.set(null);
    this.editando.set(false);
    this.cargandoHorario.set(false);
    this.errorFormulario.set('');
    this.formularioAbierto.set(true);
  }

  editar(item: ActividadHorarioDto): void {
    const servicio = this.servicioSeleccionado();
    if (!servicio || this.guardando()) return;
    const requestId = ++this.detalleRequestId;
    this.formularioServicio.set(servicio);
    this.horarioSeleccionado.set(null);
    this.editando.set(true);
    this.cargandoHorario.set(true);
    this.errorFormulario.set('');
    this.formularioAbierto.set(true);
    this.horariosService.consultar(item.idHorario).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: detalle => {
        if (requestId !== this.detalleRequestId) return;
        if (!detalle || detalle.idHorario !== item.idHorario || detalle.idServicio !== servicio.idServicio) {
          this.errorFormulario.set('No se pudo reconocer el detalle del horario.');
        } else this.horarioSeleccionado.set(detalle);
        this.cargandoHorario.set(false);
      },
      error: error => {
        if (requestId !== this.detalleRequestId) return;
        this.errorFormulario.set(this.mensajeError(error, 'No se pudo cargar el horario.'));
        this.cargandoHorario.set(false);
      }
    });
  }

  cerrarFormulario(): void {
    if (this.guardando()) return;
    ++this.detalleRequestId;
    this.formularioAbierto.set(false);
    this.horarioSeleccionado.set(null);
    this.formularioServicio.set(null);
    this.errorFormulario.set('');
  }

  guardar(payload: ActividadHorarioCrear | ActividadHorarioModificar): void {
    if (this.guardando()) return;
    const servicio = this.formularioServicio();
    const horario = this.horarioSeleccionado();
    if (!servicio || (this.editando() && !horario) || (!this.editando() && !servicio.activo)) return;
    this.guardando.set(true);
    this.errorFormulario.set('');
    const request = horario
      ? this.horariosService.modificar(horario.idHorario, payload as ActividadHorarioModificar)
      : this.horariosService.crear({ ...payload, idServicio: servicio.idServicio } as ActividadHorarioCrear);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.guardando.set(false);
        this.cerrarFormulario();
        this.toast.success(horario ? 'Horario actualizado correctamente.' : 'Horario registrado correctamente.');
        if (this.servicioSeleccionado()?.idServicio === servicio.idServicio) this.cargarHorarios(servicio.idServicio);
        this.cargarServicios();
      },
      error: error => {
        this.guardando.set(false);
        this.errorFormulario.set(this.mensajeError(error, 'No se pudo guardar el horario.'));
      }
    });
  }

  async cambiarEstado(item: ActividadHorarioDto): Promise<void> {
    if (this.cambiandoEstadoId() !== null || this.guardando()) return;
    const servicio = this.servicioSeleccionado();
    if (!servicio || (!item.activo && !servicio.activo)) return;
    const activar = !item.activo;
    if (!activar) {
      const confirmation = await Swal.fire({
        title: 'Desactivar horario',
        text: 'Al desactivar este horario se impedirá la generación de nuevas sesiones. Las sesiones y reservas existentes no serán canceladas.',
        icon: 'warning', showCancelButton: true, confirmButtonText: 'Desactivar', cancelButtonText: 'Cancelar'
      });
      if (!confirmation.isConfirmed) return;
    }
    this.cambiandoEstadoId.set(item.idHorario);
    this.horariosService.cambiarEstado(item.idHorario, { activo: activar })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.cambiandoEstadoId.set(null);
          this.toast.success(activar ? 'Horario activado correctamente.' : 'Horario desactivado correctamente.');
          if (this.servicioSeleccionado()?.idServicio === servicio.idServicio) this.cargarHorarios(servicio.idServicio);
          this.cargarServicios();
        },
        error: error => {
          this.cambiandoEstadoId.set(null);
          this.toast.error(this.mensajeError(error, 'No se pudo cambiar el estado del horario.'));
        }
      });
  }

  iconoClase(id: string | null): string { return actividadIconoClase(id); }
  trackServicio(_: number, item: ActividadServicioDto): number { return item.idServicio; }
  trackHorario(_: number, item: ActividadHorarioDto): number { return item.idHorario; }
  diaActivo(item: ActividadHorarioDto, key: typeof DIAS[number]['key']): boolean { return item[key]; }
  duracion(item: ActividadHorarioDto): string {
    const inicio = this.segundosDesdeMedianoche(item.horaInicio);
    const fin = this.segundosDesdeMedianoche(item.horaFin);
    if (inicio === null || fin === null || fin <= inicio) return `${item.duracionMinutos} min`;
    const diferencia = fin - inicio;
    return `${Math.floor(diferencia / 60)} min${diferencia % 60 ? ` ${diferencia % 60} s` : ''}`;
  }

  private segundosDesdeMedianoche(hora: string): number | null {
    const match = /^(\d{2}):(\d{2}):(\d{2})/.exec(hora);
    if (!match) return null;
    return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  }

  private mensajeError(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) return 'No fue posible conectar con el servidor.';
      if (error.status === 400) return 'Revise los datos del horario e intente nuevamente.';
      if (error.status === 401 || error.status === 403) return 'No tiene autorización para administrar horarios.';
      if (error.status === 404) return 'El horario o servicio solicitado ya no existe.';
      if (error.status === 409) return 'La operación entra en conflicto con otro horario activo del servicio.';
    }
    return fallback;
  }
}
