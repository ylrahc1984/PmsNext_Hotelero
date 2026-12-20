import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import Swal from 'sweetalert2';
import { ToastService } from 'src/app/core/services/toast.service';
import { ActividadServicioCrear, ActividadServicioDto, ActividadServicioModificar } from '../../models/actividad-servicio.models';
import { ActividadServicioService } from '../../services/actividad-servicio.service';
import { ActividadServicioFormComponent, actividadIconoClase } from '../../dialogs/servicio-form/servicio-form.component';

type EstadoFiltro = 'todos' | 'activos' | 'inactivos';

@Component({
  selector: 'app-actividad-configuracion-servicios',
  standalone: true,
  imports: [CommonModule, FormsModule, ActividadServicioFormComponent],
  templateUrl: './configuracion-servicios.component.html',
  styleUrls: ['./configuracion-servicios.component.scss']
})
export class ConfiguracionServiciosComponent implements OnInit {
  private readonly service = inject(ActividadServicioService);
  private readonly toast = inject(ToastService);

  readonly servicios = signal<ActividadServicioDto[]>([]);
  readonly cargando = signal(true);
  readonly errorConsulta = signal('');
  readonly busqueda = signal('');
  readonly filtroEstado = signal<EstadoFiltro>('todos');
  readonly seleccionado = signal<ActividadServicioDto | null>(null);
  readonly formularioAbierto = signal(false);
  readonly editando = signal(false);
  readonly cargandoSeleccionado = signal(false);
  readonly errorFormulario = signal('');
  readonly guardando = signal(false);
  readonly cambiandoEstadoId = signal<number | null>(null);

  readonly totalServicios = computed(() => this.servicios().length);
  readonly totalActivos = computed(() => this.servicios().filter((item) => item.activo).length);
  readonly totalInactivos = computed(() => this.totalServicios() - this.totalActivos());
  readonly serviciosFiltrados = computed(() => {
    const query = this.busqueda().trim().toLocaleLowerCase();
    const estado = this.filtroEstado();
    return this.servicios().filter((item) =>
      (!query || `${item.codigo} ${item.nombre}`.toLocaleLowerCase().includes(query)) &&
      (estado === 'todos' || item.activo === (estado === 'activos'))
    );
  });

  private readonly destroyRef = inject(DestroyRef);
  private listRequestId = 0;
  private selectedRequestId = 0;

  ngOnInit(): void { this.cargar(); }

  cargar(): void {
    const requestId = ++this.listRequestId;
    this.cargando.set(true);
    this.errorConsulta.set('');
    this.service.listar().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => {
        if (requestId !== this.listRequestId) return;
        if (!Array.isArray(data)) {
          this.servicios.set([]);
          this.errorConsulta.set('El catálogo devolvió un formato no reconocido.');
        } else {
          this.servicios.set([...data].sort((a, b) => a.orden - b.orden));
        }
        this.cargando.set(false);
      },
      error: (error: unknown) => {
        if (requestId !== this.listRequestId) return;
        this.servicios.set([]);
        this.errorConsulta.set(this.mensajeError(error, 'No se pudieron consultar los servicios.'));
        this.cargando.set(false);
      }
    });
  }

  nuevo(): void {
    this.selectedRequestId++;
    this.seleccionado.set(null);
    this.editando.set(false);
    this.errorFormulario.set('');
    this.cargandoSeleccionado.set(false);
    this.formularioAbierto.set(true);
  }

  editar(item: ActividadServicioDto): void {
    const requestId = ++this.selectedRequestId;
    this.seleccionado.set(null);
    this.editando.set(true);
    this.errorFormulario.set('');
    this.cargandoSeleccionado.set(true);
    this.formularioAbierto.set(true);
    this.service.consultar(item.idServicio).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (detalle) => {
        if (requestId !== this.selectedRequestId) return;
        if (!detalle || typeof detalle !== 'object' || detalle.idServicio !== item.idServicio) {
          this.errorFormulario.set('No se pudo reconocer el detalle del servicio.');
        } else {
          this.seleccionado.set(detalle);
        }
        this.cargandoSeleccionado.set(false);
      },
      error: (error: unknown) => {
        if (requestId !== this.selectedRequestId) return;
        this.errorFormulario.set(this.mensajeError(error, 'No se pudo cargar el servicio.'));
        this.cargandoSeleccionado.set(false);
      }
    });
  }

  cerrarFormulario(): void {
    if (this.guardando()) return;
    this.selectedRequestId++;
    this.formularioAbierto.set(false);
    this.seleccionado.set(null);
    this.errorFormulario.set('');
  }

  guardar(payload: ActividadServicioCrear | ActividadServicioModificar): void {
    if (this.guardando()) return;
    const selected = this.seleccionado();
    if (this.editando() && !selected) return;
    this.guardando.set(true);
    this.errorFormulario.set('');
    const request = selected
      ? this.service.modificar(selected.idServicio, payload)
      : this.service.crear(payload as ActividadServicioCrear);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.guardando.set(false);
        this.cerrarFormulario();
        this.toast.success(selected ? 'Servicio actualizado correctamente.' : 'Servicio registrado correctamente.');
        this.cargar();
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        this.errorFormulario.set(this.mensajeError(error, 'No se pudo guardar el servicio.'));
      }
    });
  }

  async cambiarEstado(item: ActividadServicioDto): Promise<void> {
    if (this.cambiandoEstadoId() !== null || this.guardando()) return;
    const activar = !item.activo;
    if (!activar) {
      const confirmation = await Swal.fire({
        title: 'Desactivar servicio',
        text: 'Al desactivar este servicio se impedirá su utilización para nuevas reservas y la generación de nuevas sesiones, según las reglas del sistema.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Desactivar',
        cancelButtonText: 'Cancelar'
      });
      if (!confirmation.isConfirmed) return;
    }
    this.cambiandoEstadoId.set(item.idServicio);
    this.service.cambiarEstado(item.idServicio, { activo: activar })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.cambiandoEstadoId.set(null);
          this.toast.success(activar ? 'Servicio activado correctamente.' : 'Servicio desactivado correctamente.');
          this.cargar();
        },
        error: (error: unknown) => {
          this.cambiandoEstadoId.set(null);
          this.toast.error(this.mensajeError(error, 'No se pudo cambiar el estado del servicio.'));
        }
      });
  }

  iconoClase(id: string | null): string { return actividadIconoClase(id); }
  trackById(_: number, item: ActividadServicioDto): number { return item.idServicio; }

  private mensajeError(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 400) return 'Revise los datos del servicio e intente nuevamente.';
      if (error.status === 401 || error.status === 403) return 'No tiene autorización para administrar servicios.';
      if (error.status === 404) return 'El servicio solicitado ya no existe.';
      if (error.status === 409) return 'El código ya existe o la operación entra en conflicto con reservas confirmadas.';
      if (error.status === 0) return 'No fue posible conectar con el servidor.';
    }
    return fallback;
  }
}
