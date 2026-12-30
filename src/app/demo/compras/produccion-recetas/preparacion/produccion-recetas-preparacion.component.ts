import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { combineLatest, Subscription } from 'rxjs';
import Swal from 'sweetalert2';
import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { normalizePmsDateDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { MonedaService } from 'src/app/demo/administracion/monedas/moneda.service';
import { PuntosVentaRestauranteService } from 'src/app/demo/restaurante/puntos-venta-restaurante/puntos-venta-restaurante.service';
import { ConfirmacionReceta, ConfirmarReceta, ConsumoReceta, ErrorProduccionReceta, EstadoDiarioReceta, IncidenciaReceta, SimulacionReceta } from '../produccion-recetas.models';
import { ProduccionRecetasService } from '../produccion-recetas.service';
import { importeReceta } from './preparacion-format';
import { EtapaConsumosComponent } from './etapa-consumos.component';
import { EtapaSimulacionComponent } from './etapa-simulacion.component';
import { EtapaConfirmacionComponent } from './etapa-confirmacion.component';

type Etapa = 1 | 2 | 3;

@Component({
  selector: 'app-produccion-recetas-preparacion',
  imports: [CommonModule, RouterModule, EtapaConsumosComponent, EtapaSimulacionComponent, EtapaConfirmacionComponent],
  templateUrl: './produccion-recetas-preparacion.component.html',
  styleUrl: './produccion-recetas-preparacion.component.scss'
})
export class ProduccionRecetasPreparacionComponent implements OnInit {
  private readonly api = inject(ProduccionRecetasService);
  private readonly fechas = inject(OperationalDateService);
  private readonly puntosApi = inject(PuntosVentaRestauranteService);
  private readonly monedasApi = inject(MonedaService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private contextRequest?: Subscription;
  private consumosRequest?: Subscription;
  private simulacionRequest?: Subscription;
  private confirmarRequest?: Subscription;
  private version = 0;
  private simulacionVersion = 0;

  readonly puntoVenta = signal('');
  readonly fecha = signal('');
  readonly nombre = signal('');
  readonly moneda = signal('');
  readonly estado = signal<EstadoDiarioReceta | null>(null);
  readonly etapa = signal<Etapa>(1);
  readonly cargandoContexto = signal(true);
  readonly cargandoConsumos = signal(false);
  readonly cargandoSimulacion = signal(false);
  readonly enviandoConfirmacion = signal(false);
  readonly dialogoAbierto = signal(false);
  readonly verificando = signal(false);
  readonly verificacionPendiente = signal(false);
  readonly resultadoIncierto = signal(false);
  readonly errorContexto = signal('');
  readonly errorConsumos = signal('');
  readonly errorSimulacion = signal('');
  readonly errorConfirmacion = signal('');
  readonly incidenciasBackend = signal<IncidenciaReceta[]>([]);
  readonly consumos = signal<ConsumoReceta[] | null>(null);
  readonly simulacion = signal<SimulacionReceta | null>(null);
  readonly resultadoPrueba = signal<ConfirmacionReceta | null>(null);
  readonly resultado = signal<ConfirmacionReceta | null>(null);
  readonly descripcion = signal('');
  readonly aceptarAdvertencias = signal(false);
  readonly permitirSinDescargo = signal(false);

  readonly puedeContinuarSimulacion = computed(() => this.estado()?.estado === 'PENDIENTE' && this.consumos() !== null && !this.cargandoConsumos());
  readonly simulacionVigente = computed(() => {
    const data = this.simulacion();
    return !!data?.exito && data.resumen.puntoVenta === this.puntoVenta() &&
      toPmsDateInputValue(data.resumen.fechaProceso) === this.fecha();
  });
  readonly puedeContinuarConfirmacion = computed(() => this.simulacionVigente() && !!this.simulacion()?.puedeConfirmar && this.estado()?.estado === 'PENDIENTE');
  readonly puedeConfirmar = computed(() => this.puedeContinuarConfirmacion() && this.etapa() === 3 &&
    !!this.descripcion().trim() && this.descripcion().trim().length <= 50 &&
    (!this.simulacion()?.requiereAceptarAdvertencias || this.aceptarAdvertencias()) &&
    (!this.simulacion()?.requiereAutorizarSinDescargo || this.permitirSinDescargo()) &&
    !this.enviandoConfirmacion() && !this.dialogoAbierto() && !this.verificando() &&
    !this.resultadoIncierto() && !this.resultado());
  readonly diferencia = computed(() => {
    const calculated = this.simulacion()?.resumen.costoCalculado;
    const recorded = this.resultado()?.totalRegistrado;
    return calculated == null || recorded == null ? null : recorded - calculated;
  });

  ngOnInit(): void {
    this.monedasApi.getAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { const item = items.find((currency) => currency.primario === 1); this.moneda.set(item?.simbolo?.trim() || item?.codMoneda?.trim() || ''); },
      error: () => this.moneda.set('')
    });
    combineLatest([this.route.queryParamMap, this.fechas.ensureLoaded()]).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ([params, operational]) => {
        if (this.enviandoConfirmacion()) return;
        const point = params.get('puntoVenta')?.trim() || '';
        const date = params.get('fecha') || '';
        const maxDate = toPmsDateInputValue(normalizePmsDateDDMMYYYY(operational));
        this.resetContext();
        if (!/^[A-Za-z0-9]{1,2}$/.test(point) || !this.validDate(date) || !this.validDate(maxDate) || date > maxDate) {
          this.cargandoContexto.set(false);
          this.errorContexto.set('El punto de venta o la fecha de producción no son válidos. Regrese al centro y seleccione un contexto válido.');
          return;
        }
        this.puntoVenta.set(point);
        this.fecha.set(date);
        this.nombre.set(point);
        this.descripcion.set(`PROCESO DE PRODUCCION RECETAS : ${point}`);
        this.cargarContexto();
        this.puntosApi.getPuntosVenta().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: (items) => { const item = items.find((entry) => entry.codPntVenta === point); if (item) this.nombre.set(item.nomPntVenta?.trim() || point); },
          error: () => undefined
        });
      },
      error: () => { this.cargandoContexto.set(false); this.errorContexto.set('No fue posible obtener la fecha operativa del hotel.'); }
    });
  }

  puedeSalir(): boolean { return !this.enviandoConfirmacion(); }

  @HostListener('window:beforeunload', ['$event'])
  antesDeSalir(event: BeforeUnloadEvent): void {
    if (this.enviandoConfirmacion()) { event.preventDefault(); event.returnValue = ''; }
  }

  volverCentro(): void {
    if (!this.puedeSalir()) return;
    const { puntoVenta: _point, puntoVentaHistorial, ...params } = this.route.snapshot.queryParams;
    void this.router.navigate(['/compras/produccion-recetas/centro-procesamiento'], {
      queryParams: { ...params, fecha: this.fecha(), ...(puntoVentaHistorial ? { puntoVenta: puntoVentaHistorial } : {}) }
    });
  }

  detalleQueryParams(): Record<string, string | number> {
    const { puntoVenta: _point, puntoVentaHistorial, ...params } = this.route.snapshot.queryParams;
    return { ...params, ...(puntoVentaHistorial ? { puntoVenta: puntoVentaHistorial } : {}), origen: 'centro', fecha: this.fecha() };
  }

  actualizarConsumos(): void {
    if (this.estado()?.estado !== 'PENDIENTE' || this.cargandoConsumos() || this.enviandoConfirmacion() || this.resultadoIncierto()) return;
    this.invalidarSimulacion();
    this.etapa.set(1);
    this.cargarConsumos();
  }

  iniciarSimulacion(): void {
    if (!this.puedeContinuarSimulacion() || this.cargandoSimulacion() || this.enviandoConfirmacion() || this.resultadoIncierto()) return;
    this.invalidarSimulacion();
    this.etapa.set(2);
    this.cargandoSimulacion.set(true);
    const version = ++this.simulacionVersion;
    this.simulacionRequest = this.api.simularProduccion({ puntoVenta: this.puntoVenta(), fecha: this.fecha() })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (data) => {
          if (version !== this.simulacionVersion) return;
          this.cargandoSimulacion.set(false);
          if (data.resumen.puntoVenta !== this.puntoVenta() || toPmsDateInputValue(data.resumen.fechaProceso) !== this.fecha()) {
            this.errorSimulacion.set('La simulación recibida no corresponde al punto de venta y fecha seleccionados.');
            return;
          }
          this.simulacion.set(data);
        },
        error: (error: unknown) => {
          if (version !== this.simulacionVersion) return;
          this.cargandoSimulacion.set(false);
          this.errorSimulacion.set(this.mensajeError(error, 'No se pudo ejecutar la simulación.'));
          this.incidenciasBackend.set(this.extraerIncidencias(error));
        }
      });
  }

  simularNuevamente(): void { if (!this.cargandoSimulacion()) this.iniciarSimulacion(); }
  irAConsumos(): void { if (!this.enviandoConfirmacion()) this.etapa.set(1); }
  irASimulacion(): void { if (!this.enviandoConfirmacion() && this.consumos() !== null) this.etapa.set(2); }
  irAConfirmacion(): void {
    if (!this.puedeContinuarConfirmacion() || this.enviandoConfirmacion()) return;
    this.aceptarAdvertencias.set(false);
    this.permitirSinDescargo.set(false);
    this.resultadoPrueba.set(null);
    this.etapa.set(3);
  }

  async ejecutarPrueba(): Promise<void> {
    if (!this.puedeConfirmar()) return;
    this.dialogoAbierto.set(true);
    const answer = await Swal.fire({ title: 'Ejecutar prueba revertida', text: 'Se ejecutará una prueba de producción que el backend deberá revertir. No se registrará una producción definitiva.', icon: 'question', showCancelButton: true, confirmButtonText: 'Ejecutar prueba', cancelButtonText: 'Cancelar' });
    this.dialogoAbierto.set(false);
    if (answer.isConfirmed && this.puedeConfirmar()) this.enviarConfirmacion(true);
  }

  async confirmar(): Promise<void> {
    if (!this.puedeConfirmar()) return;
    const simulation = this.simulacion()!;
    this.dialogoAbierto.set(true);
    const answer = await Swal.fire({
      title: 'Confirmar producción de recetas', icon: 'warning', showCancelButton: true,
      text: `Se registrará la producción de ${this.puntoVenta()} · ${this.nombre()} para ${this.fecha()}. Ingredientes: ${simulation.resumen.ingredientesCalculados}. Costo calculado: ${this.importe(simulation.resumen.costoCalculado, 8)}. Advertencias autorizadas: ${this.aceptarAdvertencias() ? simulation.resumen.totalAdvertencias : 0}. Sin descargo: ${this.permitirSinDescargo() ? 'sí' : 'no'}. El sistema volverá a validar y calcular los consumos antes de registrar.`,
      confirmButtonText: 'Confirmar producción', cancelButtonText: 'Cancelar'
    });
    this.dialogoAbierto.set(false);
    if (answer.isConfirmed && this.puedeConfirmar()) this.enviarConfirmacion(false);
  }

  verificarResultado(): void { if (this.resultadoIncierto() && !this.verificando()) this.verificarEstado(); }

  reiniciarTrasVerificacion(): void {
    if (!this.verificacionPendiente() || this.estado()?.estado !== 'PENDIENTE') return;
    this.resultadoIncierto.set(false);
    this.verificacionPendiente.set(false);
    this.invalidarSimulacion();
    this.etapa.set(1);
    this.cargarConsumos();
  }

  importe(value: number | null, decimals = 4): string { return importeReceta(value, this.moneda(), decimals); }
  fechaVisible(value: string): string { return normalizePmsDateDDMMYYYY(value); }

  private resetContext(): void {
    ++this.version;
    this.contextRequest?.unsubscribe(); this.consumosRequest?.unsubscribe(); this.simulacionRequest?.unsubscribe();
    this.estado.set(null); this.consumos.set(null); this.simulacion.set(null); this.resultadoPrueba.set(null); this.resultado.set(null);
    this.etapa.set(1); this.cargandoContexto.set(true); this.cargandoConsumos.set(false); this.cargandoSimulacion.set(false);
    this.errorContexto.set(''); this.errorConsumos.set(''); this.errorSimulacion.set(''); this.errorConfirmacion.set('');
    this.resultadoIncierto.set(false); this.verificacionPendiente.set(false); this.incidenciasBackend.set([]);
    this.aceptarAdvertencias.set(false); this.permitirSinDescargo.set(false);
  }

  private cargarContexto(): void {
    const version = this.version;
    this.contextRequest = this.api.consultarEstadoDiario(this.fecha()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        if (version !== this.version) return;
        this.cargandoContexto.set(false);
        const item = items.find((entry) => entry.puntoVenta === this.puntoVenta());
        if (!item) { this.errorContexto.set('No se encontró el punto de venta en el estado diario.'); return; }
        this.estado.set(item);
        if (item.estado === 'PENDIENTE') this.cargarConsumos();
      },
      error: (error: unknown) => {
        if (version !== this.version) return;
        this.cargandoContexto.set(false);
        this.errorContexto.set(this.mensajeError(error, 'No se pudo consultar el estado diario.'));
      }
    });
  }

  reintentarContexto(): void { if (!this.cargandoContexto() && this.fecha()) { this.cargandoContexto.set(true); this.errorContexto.set(''); this.cargarContexto(); } }

  private cargarConsumos(): void {
    this.consumosRequest?.unsubscribe();
    const version = this.version;
    this.consumos.set(null); this.errorConsumos.set(''); this.cargandoConsumos.set(true);
    this.consumosRequest = this.api.consultarConsumos(this.puntoVenta(), this.fecha()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => { if (version === this.version) { this.consumos.set(items); this.cargandoConsumos.set(false); } },
      error: (error: unknown) => { if (version === this.version) { this.cargandoConsumos.set(false); this.errorConsumos.set(this.mensajeError(error, 'No se pudieron recuperar los consumos.')); } }
    });
  }

  private invalidarSimulacion(): void {
    ++this.simulacionVersion;
    this.simulacionRequest?.unsubscribe();
    this.cargandoSimulacion.set(false);
    this.simulacion.set(null); this.errorSimulacion.set(''); this.incidenciasBackend.set([]);
    this.resultadoPrueba.set(null); this.aceptarAdvertencias.set(false); this.permitirSinDescargo.set(false);
  }

  private enviarConfirmacion(modoPrueba: boolean): void {
    if (!this.puedeConfirmar()) return;
    const solicitud: ConfirmarReceta = {
      puntoVenta: this.puntoVenta(), fecha: this.fecha(), descripcion: this.descripcion().trim(),
      aceptarAdvertencias: this.aceptarAdvertencias(), permitirSinDescargo: this.permitirSinDescargo(), modoPrueba
    };
    this.errorConfirmacion.set(''); this.resultadoPrueba.set(null); this.enviandoConfirmacion.set(true);
    this.confirmarRequest = this.api.confirmarProduccion(solicitud).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.enviandoConfirmacion.set(false);
        if (result.esPrueba === modoPrueba && result.estado === (modoPrueba ? 'REVERTIDO' : 'REGISTRADO') &&
            result.puntoVenta === this.puntoVenta() && toPmsDateInputValue(result.fechaProceso) === this.fecha()) {
          if (modoPrueba) this.resultadoPrueba.set(result);
          else this.resultado.set(result);
          return;
        }
        this.errorConfirmacion.set('La respuesta no confirma el estado esperado. Se verificará el estado diario antes de repetir.');
        this.resultadoIncierto.set(true);
        this.verificarEstado();
      },
      error: (error: unknown) => {
        this.enviandoConfirmacion.set(false);
        const status = error instanceof HttpErrorResponse ? error.status : 0;
        this.errorConfirmacion.set(this.mensajeError(error, 'No se pudo verificar el resultado de la producción.'));
        this.incidenciasBackend.set(this.extraerIncidencias(error));
        if (status === 422) { this.invalidarSimulacion(); this.etapa.set(2); this.errorSimulacion.set(this.errorConfirmacion()); this.incidenciasBackend.set(this.extraerIncidencias(error)); }
        else if (status === 409 || status === 0 || status >= 500) {
          this.resultadoIncierto.set(true);
          this.verificarEstado();
        }
      }
    });
  }

  private verificarEstado(): void {
    if (this.verificando()) return;
    this.verificando.set(true); this.verificacionPendiente.set(false);
    this.api.consultarEstadoDiario(this.fecha()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (items) => {
        this.verificando.set(false);
        const item = items.find((entry) => entry.puntoVenta === this.puntoVenta());
        if (!item) { this.errorConfirmacion.set('No se pudo verificar el punto de venta. No repita la operación.'); return; }
        this.estado.set(item);
        if (item.estado === 'PENDIENTE') {
          this.verificacionPendiente.set(true);
          this.errorConfirmacion.set('El estado diario sigue pendiente. Puede actualizar consumos y simular nuevamente antes de un intento manual.');
        } else if (item.estado === 'PROCESADO' || item.estado === 'PROCESADO_SIN_DESCARGO') {
          this.errorConfirmacion.set('El estado diario indica que existe una producción registrada. Consulte el detalle antes de continuar.');
        } else this.errorConfirmacion.set(`Estado verificado: ${item.estado}. No repita la operación.`);
      },
      error: () => { this.verificando.set(false); this.errorConfirmacion.set('No se pudo verificar el estado diario. No repita la operación; consulte de nuevo.'); }
    });
  }

  private mensajeError(error: unknown, fallback: string): string {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 401 || error.status === 403) return 'No tiene autorización para esta operación.';
    if (error.status === 404) return 'No se encontró la información solicitada.';
    if (error.status === 409) return 'Este punto de venta ya fue procesado para la fecha seleccionada.';
    if (error.status === 500 || error.status === 0) return fallback;
    const body = error.error as Partial<ErrorProduccionReceta> | null;
    return typeof body?.mensaje === 'string' && body.mensaje.trim() ? body.mensaje : fallback;
  }

  private extraerIncidencias(error: unknown): IncidenciaReceta[] {
    if (!(error instanceof HttpErrorResponse)) return [];
    const body = error.error as Partial<ErrorProduccionReceta> | null;
    return Array.isArray(body?.incidencias) ? body.incidencias : [];
  }

  private validDate(value: string): boolean {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '1753-01-01' && value <= '9999-12-30' && toPmsDateInputValue(value) === value;
  }
}
