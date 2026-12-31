import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { AplicarDescuentoRestauranteResponse, AutorizacionesDescuentoRestaurante, DescuentoAcumuladoRestaurante, NotaDescuentoRestaurante } from '../../interfaces/restaurant-descuento.interface';
import { RestaurantDescuentoService } from '../../services/restaurant-descuento.service';

export interface DescuentoLineaContexto { bruto: number; descuento: number; neto: number; total: number; }
export interface RestaurantDescuentoContexto {
  nota: NotaDescuentoRestaurante;
  alcance: 'individual' | 'general';
  idCuenta: number;
  idProducto: number | null;
  producto: string;
  cantidad: number;
  moneda: string;
  lineas: DescuentoLineaContexto[];
}

@Component({
  selector: 'app-restaurant-descuento-modal', standalone: true, imports: [CommonModule, FormsModule],
  templateUrl: './restaurant-descuento-modal.component.html', styleUrls: ['./restaurant-descuento-modal.component.scss']
})
export class RestaurantDescuentoModalComponent implements OnInit {
  private readonly service = inject(RestaurantDescuentoService);
  private readonly destroyRef = inject(DestroyRef);
  @Input({ required: true }) context!: RestaurantDescuentoContexto;
  @Output() cerrado = new EventEmitter<void>();
  @Output() aplicado = new EventEmitter<AplicarDescuentoRestauranteResponse>();

  autorizacion: AutorizacionesDescuentoRestaurante | null = null;
  acumulado: DescuentoAcumuladoRestaurante | null = null;
  cargando = true;
  guardando = false;
  error = '';
  modo: 'porcentaje' | 'monto' = 'porcentaje';
  valor: number | null = null;
  motivo = '';
  readonly sugeridos = [5, 10, 15, 20, 30, 40, 50];

  ngOnInit(): void { this.cargarContexto(); }
  get importeActual(): number { return this.context.lineas.reduce((sum, line) => sum + line.total, 0); }
  get netoActual(): number { return this.context.lineas.reduce((sum, line) => sum + line.neto, 0); }
  get porcentajeEquivalente(): number {
    if (!this.valor || this.importeActual <= 0) return 0;
    return this.modo === 'porcentaje' ? this.valor : this.valor / this.importeActual * 100;
  }
  get opcionesRapidas(): number[] {
    const maximo = Number(this.autorizacion?.porcentajeMaximoAutorizado || 0);
    const opciones = this.sugeridos.filter((value) => value <= maximo);
    return maximo > 0 && !opciones.includes(maximo) ? [...opciones, maximo] : opciones;
  }
  get descuentoEstimado(): number { return this.importeActual * this.porcentajeEquivalente / 100; }
  get motivoValido(): boolean { return this.motivo.trim().length > 0 && this.motivo.trim().length <= 50; }
  get validacion(): string {
    if (this.cargando) return 'Consultando autorización...';
    if (!this.autorizacion) return this.error || 'No se pudo verificar la autorización.';
    if (this.autorizacion.estadoNota.trim() !== '0') return 'La nota de pedido no se encuentra abierta.';
    if (this.context.idCuenta <= 0) return 'Seleccione una cuenta válida.';
    if (this.context.alcance === 'individual' && !this.context.idProducto) return 'El producto no es elegible.';
    if (!(this.context.alcance === 'individual' ? this.autorizacion.permiteDescuentoIndividual : this.autorizacion.permiteDescuentoGeneral)) return 'No tiene autorización para este tipo de descuento.';
    if (!this.context.lineas.length || this.importeActual <= 0 || this.netoActual <= 0) return 'No existe saldo elegible para descuento.';
    if (!Number.isFinite(this.valor) || !this.valor || this.valor <= 0) return 'Ingrese un valor mayor que cero.';
    if (this.modo === 'porcentaje' && !/^\d+(\.\d{1,4})?$/.test(String(this.valor))) return 'Use como máximo cuatro decimales en el porcentaje.';
    if (this.modo === 'monto' && !/^\d+(\.\d{1,2})?$/.test(String(this.valor))) return 'Use como máximo dos decimales en el monto.';
    if (this.modo === 'monto' && this.valor > this.importeActual) return 'El descuento supera el saldo disponible.';
    const porcentaje = this.porcentajeEquivalente;
    if (porcentaje > Number(this.autorizacion.porcentajeMaximoAutorizado) || porcentaje > 100) return 'Supera el porcentaje máximo autorizado.';
    if (this.context.lineas.some((line) => line.bruto > 0 && line.descuento + line.neto * porcentaje / 100 > line.bruto * Number(this.autorizacion!.porcentajeMaximoAutorizado) / 100 + 0.0001)) return 'El descuento acumulado supera el límite autorizado.';
    if (!this.motivoValido) return 'Indique el motivo del descuento (máximo 50 caracteres).';
    return '';
  }

  seleccionarModo(modo: 'porcentaje' | 'monto'): void { this.modo = modo; this.valor = null; this.error = ''; }
  cargarContexto(): void {
    this.cargando = true;
    this.error = '';
    this.service.autorizaciones(this.context.nota).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.cargando = false)).subscribe({
      next: (autorizacion) => { this.autorizacion = autorizacion; },
      error: () => { this.error = 'No se pudo consultar la autorización del operador. Vuelva a intentarlo.'; }
    });
    this.service.acumulado(this.context.nota, this.context.idCuenta).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (acumulado) => { this.acumulado = acumulado; },
      error: () => { /* El detalle de la nota conserva los importes para la vista previa. */ }
    });
  }
  confirmar(): void {
    if (this.guardando || this.validacion) return;
    this.guardando = true;
    this.error = '';
    this.service.aplicar({
      ...this.context.nota,
      proceso: this.context.alcance === 'individual' ? (this.modo === 'porcentaje' ? 1 : 2) : (this.modo === 'porcentaje' ? 3 : 4),
      idCuenta: this.context.idCuenta,
      idProducto: this.context.alcance === 'individual' ? this.context.idProducto : null,
      porcentaje: this.modo === 'porcentaje' ? this.valor : null,
      mtoDescuento: this.modo === 'monto' ? this.valor : null,
      motivo: this.motivo.trim()
    }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.guardando = false)).subscribe({
      next: (response) => this.aplicado.emit(response),
      error: (error: unknown) => {
        const validationErrors = error instanceof HttpErrorResponse ? Object.values(error.error?.errors || {}).flat() : [];
        this.error = error instanceof HttpErrorResponse && error.status === 0
          ? 'No se pudo confirmar la respuesta. Actualice la cuenta y revise el historial antes de intentar nuevamente.'
          : error instanceof HttpErrorResponse
            ? String(error.error?.mensaje || validationErrors[0] || error.error?.message || error.message)
            : 'No se pudo aplicar el descuento.';
      }
    });
  }
}
