import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';

import { AuthService } from 'src/app/core/services/auth.service';
import { PuntoVentaUsuario } from '../models/restaurant-operacion.models';
import { RestaurantPuntoVentaService } from './restaurant-punto-venta.service';
import { RestaurantOperationContextService } from '../services/restaurant-operation-context.service';
import { SharedModule } from 'src/app/theme/shared/shared.module';

interface PuntoVentaVisual {
  icono: string;
  descripcion: string;
  color: string;
  fondoIcono: string;
}

interface PuntoVentaCard {
  puntoVenta: PuntoVentaUsuario;
  visual: PuntoVentaVisual;
}

const VISUAL_GENERICO: PuntoVentaVisual = {
  icono: 'icon-package',
  descripcion: 'Punto de venta',
  color: '#46627f',
  fondoIcono: '#edf2f7'
};

const IDENTIDADES_PUNTO_VENTA: ReadonlyArray<{ coincide: (nombre: string) => boolean; visual: PuntoVentaVisual }> = [
  { coincide: (nombre) => nombre.includes('BAR PISCINA'), visual: { icono: 'icon-droplet', descripcion: 'Bar y bebidas', color: '#0d9488', fondoIcono: '#e5f7f4' } },
  { coincide: (nombre) => nombre.includes('FRONT DESK'), visual: { icono: 'icon-bell', descripcion: 'Recepción y cargos', color: '#2563eb', fondoIcono: '#eaf1ff' } },
  { coincide: (nombre) => nombre.includes('LAGGUS'), visual: { icono: 'icon-shopping-cart', descripcion: 'Restaurante', color: '#c78316', fondoIcono: '#fff3dc' } },
  { coincide: (nombre) => nombre.includes('RIENDAS'), visual: { icono: 'icon-bell', descripcion: 'Restaurante', color: '#e26750', fondoIcono: '#fff0ec' } },
  { coincide: (nombre) => nombre.includes('GREEN LEAF SPA'), visual: { icono: 'icon-heart', descripcion: 'Bienestar y relajación', color: '#398761', fondoIcono: '#e9f7ee' } },
  { coincide: (nombre) => nombre.includes('TOUR LA MAMITA'), visual: { icono: 'icon-map', descripcion: 'Tours y actividades', color: '#087d83', fondoIcono: '#e4f5f5' } },
  { coincide: (nombre) => nombre.includes('TOUR DESK'), visual: { icono: 'icon-compass', descripcion: 'Tours y actividades', color: '#7354bb', fondoIcono: '#f1ecfb' } },
  { coincide: (nombre) => nombre.includes('RESTAURANTE') || nombre.includes('RESTAURANT'), visual: { icono: 'icon-shopping-cart', descripcion: 'Restaurante', color: '#c78316', fondoIcono: '#fff3dc' } },
  { coincide: (nombre) => nombre.includes('BAR'), visual: { icono: 'icon-droplet', descripcion: 'Bar y bebidas', color: '#0d9488', fondoIcono: '#e5f7f4' } },
  { coincide: (nombre) => nombre.includes('SPA'), visual: { icono: 'icon-heart', descripcion: 'Bienestar y relajación', color: '#398761', fondoIcono: '#e9f7ee' } },
  { coincide: (nombre) => nombre.includes('TOUR'), visual: { icono: 'icon-compass', descripcion: 'Tours y actividades', color: '#7354bb', fondoIcono: '#f1ecfb' } },
  { coincide: (nombre) => nombre.includes('FRONT') || nombre.includes('RECEPCION'), visual: { icono: 'icon-bell', descripcion: 'Recepción y cargos', color: '#2563eb', fondoIcono: '#eaf1ff' } }
];

@Component({
  selector: 'app-restaurant-punto-venta',
  standalone: true,
  imports: [CommonModule, SharedModule],
  templateUrl: './restaurant-punto-venta.component.html',
  styleUrls: ['./restaurant-punto-venta.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RestaurantPuntoVentaComponent implements OnInit {
  private readonly service = inject(RestaurantPuntoVentaService);
  private readonly operationContext = inject(RestaurantOperationContextService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  puntosVenta: PuntoVentaUsuario[] = [];
  puntosVentaCards: PuntoVentaCard[] = [];
  isLoading = false;
  errorMessage = '';

  ngOnInit(): void {
    this.cargarPuntosVenta();
  }

  cargarPuntosVenta(): void {
    this.isLoading = true;
    this.errorMessage = '';
    this.service
      .obtenerPuntosVentaPorUsuario(this.usuarioActual)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          this.puntosVenta = items;
          this.puntosVentaCards = items.map((puntoVenta) => ({
            puntoVenta,
            visual: this.getVisualPuntoVenta(puntoVenta)
          }));
          this.isLoading = false;
          this.cdr.markForCheck();
        },
        error: (error) => {
          console.error('Error al cargar puntos de venta del usuario:', error);
          this.puntosVenta = [];
          this.puntosVentaCards = [];
          this.isLoading = false;
          this.errorMessage = 'No se pudieron cargar los puntos de venta asignados.';
          this.cdr.markForCheck();
        }
      });
  }

  seleccionarPuntoVenta(item: PuntoVentaUsuario): void {
    const selected = this.operationContext.selectPointOfSale(item);
    this.router.navigate(['/restaurant/dashboard', selected.codigo]);
  }

  trackByPuntoVenta(_: number, card: PuntoVentaCard): string {
    return card.puntoVenta.MPV07_CodPntVenta;
  }

  private getVisualPuntoVenta(item: PuntoVentaUsuario): PuntoVentaVisual {
    const nombre = `${item.MPV07_NomPntVenta || ''} ${item.MPV07_CodPntVenta || ''}`
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    return IDENTIDADES_PUNTO_VENTA.find((config) => config.coincide(nombre))?.visual ?? VISUAL_GENERICO;
  }

  private get usuarioActual(): string {
    const user = this.auth.getCurrentUser();
    return (user?.usuario || user?.Usuario || user?.Operador || 'charly').toString().trim() || 'charly';
  }
}
