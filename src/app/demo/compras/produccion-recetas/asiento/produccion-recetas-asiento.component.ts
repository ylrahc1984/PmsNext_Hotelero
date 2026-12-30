import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import Swal from 'sweetalert2';
import { EmpresaContextService } from 'src/app/core/services/empresa-context.service';
import { normalizePmsDateDDMMYYYY, toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { ResultadoAsientoReceta, SimulacionAsientoReceta, SolicitudAsientoReceta } from '../produccion-recetas.models';
import { ProduccionRecetasService } from '../produccion-recetas.service';

type Pestana = 'detalle' | 'distribucion' | 'incidencias';

@Component({
  selector: 'app-produccion-recetas-asiento',
  imports: [CommonModule],
  templateUrl: './produccion-recetas-asiento.component.html',
  styleUrl: './produccion-recetas-asiento.component.scss'
})
export class ProduccionRecetasAsientoComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ProduccionRecetasService);
  private readonly empresaContext = inject(EmpresaContextService);
  private readonly destroyRef = inject(DestroyRef);
  private iniciado = false;

  readonly empresa = this.empresaContext.empresa;
  readonly numeroOperacion = signal('');
  readonly puntoVenta = signal('');
  readonly fechaProduccion = signal('');
  readonly simulacion = signal<SimulacionAsientoReceta | null>(null);
  readonly prueba = signal<ResultadoAsientoReceta | null>(null);
  readonly resultado = signal<ResultadoAsientoReceta | null>(null);
  readonly asientoVerificado = signal<string | null>(null);
  readonly pestana = signal<Pestana>('detalle');
  readonly cargando = signal(false);
  readonly procesando = signal(false);
  readonly verificando = signal(false);
  readonly dialogoAbierto = signal(false);
  readonly incierto = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly solicitud = computed<SolicitudAsientoReceta | null>(() => {
    const numeroOperacion = this.numeroOperacion().trim();
    const puntoVenta = this.puntoVenta().trim();
    const fecha = this.fechaProduccion();
    const empresa = this.empresa()?.MA04_Unidad?.trim() || '';
    return numeroOperacion && puntoVenta && /^\d{4}-\d{2}-\d{2}$/.test(fecha) &&
      toPmsDateInputValue(fecha) === fecha && empresa
      ? { numeroOperacion, puntoVenta, fecha, empresa } : null;
  });
  readonly puedeConfirmar = computed(() => {
    const sim = this.simulacion();
    return !!sim && sim.exito && !!this.solicitud() && sim.puedeConfirmar && sim.resumen.puedeConfirmar &&
      sim.resumen.estado === 'CUADRADO' && !sim.resumen.asientoActual?.trim() &&
      !this.asientoVerificado() && !this.cargando() && !this.procesando() &&
      !this.verificando() && !this.dialogoAbierto() && !this.incierto() && !this.resultado();
  });

  constructor() {
    effect(() => {
      if (this.solicitud() && !this.iniciado) {
        this.iniciado = true;
        this.actualizarSimulacion();
      }
    });
  }

  ngOnInit(): void {
    this.numeroOperacion.set(this.route.snapshot.paramMap.get('numeroOperacion') || '');
    this.puntoVenta.set(this.route.snapshot.queryParamMap.get('puntoVentaProduccion') || '');
    this.fechaProduccion.set(this.route.snapshot.queryParamMap.get('fechaProduccion') || '');
    this.empresaContext.restaurarDesdeStorage();
    this.empresaContext.cargarEmpresaPrincipal();
    if (!this.numeroOperacion() || !this.puntoVenta() ||
        toPmsDateInputValue(this.fechaProduccion()) !== this.fechaProduccion()) {
      this.error.set('Falta el número, punto de venta o fecha válida. Regrese al historial y seleccione la producción de nuevo.');
    }
  }

  fechaVisible(value = this.fechaProduccion()): string {
    return normalizePmsDateDDMMYYYY(value) || '—';
  }

  importe(value: number | null | undefined, decimales = 2): string {
    if (value == null || !Number.isFinite(value)) return '—';
    const moneda = this.resultado()?.moneda ?? this.simulacion()?.resumen.moneda;
    const numero = new Intl.NumberFormat('es-CR', { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(value);
    return `${moneda === 'COL' ? '₡' : moneda ? `${moneda} ` : ''}${numero}`;
  }
  importeLinea(value: number | null | undefined): string { return value === 0 ? '—' : this.importe(value, 4); }
  diferencia(value: number | null | undefined): string { return this.importe(value, value === 0 ? 2 : 4); }
  tipoCambio(value: number | null | undefined): string {
    return value == null || !Number.isFinite(value) ? '—' :
      new Intl.NumberFormat('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  }
  codigo(value: string | null | undefined): string { return value?.trim() || '—'; }
  esAsignado(value: string): boolean { return value === 'ASIGNADO' || value === 'CONFIGURADO'; }

  actualizarSimulacion(): void {
    const solicitud = this.solicitud();
    if (!solicitud || this.cargando() || this.procesando() || this.verificando() || this.incierto() || this.resultado()) return;
    this.simulacion.set(null);
    this.prueba.set(null);
    this.error.set('');
    this.aviso.set('');
    this.cargando.set(true);
    this.api.simularAsiento(solicitud).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (sim) => {
        this.cargando.set(false);
        if (!this.coincide(sim.resumen, solicitud)) {
          this.error.set('La simulación recibida no corresponde a la producción seleccionada.');
          return;
        }
        this.simulacion.set(sim);
        if (!sim.exito && sim.mensaje) this.aviso.set(sim.mensaje);
        if (sim.resumen.totalErrores > 0) this.pestana.set('incidencias');
      },
      error: (error: unknown) => { this.cargando.set(false); this.error.set(this.mensajeError(error, 'No se pudo cargar la simulación contable.')); }
    });
  }

  ejecutarPrueba(): void { if (this.puedeConfirmar()) this.enviar(true); }

  async confirmar(): Promise<void> {
    if (!this.puedeConfirmar()) return;
    const sim = this.simulacion()!;
    const solicitud = this.solicitud()!;
    this.dialogoAbierto.set(true);
    const answer = await Swal.fire({
      title: 'Confirmar contabilización', icon: 'question', showCancelButton: true,
      html: `<p>Se generará el asiento contable de costo de ventas correspondiente a esta producción y se asociará su número de asiento al registro de producción.</p>
        <div class="asiento-confirm-data"><span>Producción</span><strong>${this.escapar(solicitud.numeroOperacion)}</strong>
        <span>Punto de venta</span><strong>${this.escapar(solicitud.puntoVenta)}</strong>
        <span>Fecha</span><strong>${this.escapar(this.fechaVisible())}</strong>
        <span>Empresa</span><strong>${this.escapar(solicitud.empresa)}</strong>
        <span>Costo de producción</span><strong>${this.importe(sim.resumen.costoProduccion)}</strong>
        <span>Total Debe</span><strong>${this.importe(sim.resumen.totalDebe)}</strong>
        <span>Total Haber</span><strong>${this.importe(sim.resumen.totalHaber)}</strong>
        <span>Diferencia</span><strong>${this.diferencia(sim.resumen.diferencia)}</strong></div>`,
      confirmButtonText: 'Confirmar contabilización', cancelButtonText: 'Cancelar',
      didOpen: (popup) => {
        popup.style.borderRadius = '12px';
        popup.style.color = '#172b4d';
        popup.style.maxWidth = 'min(94vw, 560px)';
        const data = popup.querySelector<HTMLElement>('.asiento-confirm-data');
        if (data) {
          data.style.cssText = 'display:grid;grid-template-columns:1fr auto;gap:6px 16px;padding:12px;text-align:left;background:#f5f7fa;border-radius:10px;font-size:13px';
          data.querySelectorAll('strong').forEach((item) => { (item as HTMLElement).style.textAlign = 'right'; });
        }
      }
    });
    this.dialogoAbierto.set(false);
    if (answer.isConfirmed && this.puedeConfirmar()) this.enviar(false);
  }

  verificarResultado(): void {
    if (!this.incierto() || this.verificando() || this.procesando()) return;
    this.verificando.set(true);
    this.error.set('');
    this.api.consultarDetalle(this.numeroOperacion()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (detalle) => {
        this.verificando.set(false);
        const encabezado = detalle.encabezado;
        if (encabezado.numOpe !== this.numeroOperacion() || encabezado.puntoVenta !== this.puntoVenta() ||
            toPmsDateInputValue(encabezado.fechaProceso) !== this.fechaProduccion()) {
          this.error.set('El detalle recibido no corresponde a la producción seleccionada.');
          return;
        }
        if (encabezado.numAsiento?.trim()) {
          this.asientoVerificado.set(encabezado.numAsiento.trim());
          this.incierto.set(false);
          this.aviso.set('El detalle actualizado confirma un asiento asociado.');
        } else {
          this.incierto.set(false);
          this.simulacion.set(null);
          this.prueba.set(null);
          this.aviso.set('La producción continúa sin asiento. Actualice la simulación antes de contabilizar.');
        }
      },
      error: (error: unknown) => { this.verificando.set(false); this.error.set(this.mensajeError(error, 'No se pudo verificar el detalle.')); }
    });
  }

  volver(): void {
    const { puntoVentaProduccion: _punto, fechaProduccion: _fecha, ...filtros } = this.route.snapshot.queryParams;
    void this.router.navigate(['/compras/produccion-recetas'], { queryParams: filtros });
  }

  private enviar(modoPrueba: boolean): void {
    const solicitud = this.solicitud();
    if (!solicitud || !this.puedeConfirmar()) return;
    const sim = this.simulacion()!;
    this.procesando.set(true);
    this.error.set('');
    this.aviso.set('');
    this.api.confirmarAsiento({ ...solicitud, modoPrueba }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.procesando.set(false);
        if (!this.coincide(result, solicitud) || result.esPrueba !== modoPrueba) {
          this.marcarIncierto('La respuesta no corresponde a la operación solicitada.');
          return;
        }
        if (modoPrueba) {
          if (result.exito && result.estado === 'REVERTIDO') this.prueba.set(result);
          else this.error.set(result.mensaje || 'La prueba contable no fue revertida correctamente. Verifique el estado de la producción.');
          return;
        }
        if (result.exito && result.estado === 'CONTABILIZADO' && result.numeroAsiento?.trim()) {
          this.resultado.set(result);
          if (result.totalDebe !== sim.resumen.totalDebe || result.totalHaber !== sim.resumen.totalHaber ||
              result.diferencia !== sim.resumen.diferencia || result.costoProduccion !== sim.resumen.costoProduccion) {
            this.aviso.set('Los importes definitivos difieren de la simulación. Se muestran los valores registrados por el backend.');
          }
        } else if (!result.exito) {
          this.simulacion.set(null);
          this.error.set(result.mensaje || 'El backend no pudo contabilizar la producción. Actualice la simulación.');
        }
        else this.marcarIncierto('La respuesta definitiva es inconclusa.');
      },
      error: (error: unknown) => {
        this.procesando.set(false);
        if (!modoPrueba && (!(error instanceof HttpErrorResponse) ||
            error.status === 0 || error.status === 408 || error.status >= 500)) {
          this.marcarIncierto('No fue posible confirmar el resultado de la operación. Consulte el estado actualizado de la producción antes de intentar contabilizar nuevamente.');
        } else {
          if (!modoPrueba) this.simulacion.set(null);
          this.error.set(this.mensajeError(error, modoPrueba ? 'No se pudo completar la prueba contable.' : 'No se pudo contabilizar la producción.'));
        }
      }
    });
  }

  private marcarIncierto(mensaje: string): void {
    this.incierto.set(true);
    this.prueba.set(null);
    this.aviso.set(mensaje);
  }

  private coincide(value: { numeroOperacion: string; puntoVenta: string; fechaProduccion: string; empresa: string }, solicitud: SolicitudAsientoReceta): boolean {
    return value.numeroOperacion === solicitud.numeroOperacion && value.puntoVenta === solicitud.puntoVenta &&
      toPmsDateInputValue(value.fechaProduccion) === solicitud.fecha && value.empresa === solicitud.empresa;
  }

  private mensajeError(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      const body = error.error;
      if (body && typeof body === 'object' && 'mensaje' in body && typeof body.mensaje === 'string') return body.mensaje;
      if (error.status === 0) return 'Error de conexión. Revise la red e intente nuevamente.';
      if (error.status === 404) return 'La producción no existe o no está disponible.';
      return fallback;
    }
    return error instanceof Error ? error.message : fallback;
  }

  private escapar(value: string): string {
    return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] || char);
  }
}
