import { CommonModule } from '@angular/common';
import { Component, DestroyRef, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HistorialDescuentoRestaurante, NotaDescuentoRestaurante } from '../../interfaces/restaurant-descuento.interface';
import { RestaurantDescuentoService } from '../../services/restaurant-descuento.service';

@Component({
  selector: 'app-restaurant-descuento-historial', standalone: true, imports: [CommonModule],
  templateUrl: './restaurant-descuento-historial.component.html', styleUrls: ['./restaurant-descuento-historial.component.scss']
})
export class RestaurantDescuentoHistorialComponent implements OnInit {
  private readonly service = inject(RestaurantDescuentoService);
  private readonly destroyRef = inject(DestroyRef);
  @Input({ required: true }) nota!: NotaDescuentoRestaurante;
  @Input() idCuenta = 0;
  @Input() moneda = '';
  @Output() cerrado = new EventEmitter<void>();
  registros: HistorialDescuentoRestaurante[] = [];
  cargando = true;
  error = '';
  ngOnInit(): void { this.cargar(); }
  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.service.historial(this.nota, this.idCuenta).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (registros) => { this.registros = registros; this.cargando = false; },
      error: () => { this.error = 'No se pudo consultar el historial. Intente nuevamente.'; this.cargando = false; }
    });
  }
}
