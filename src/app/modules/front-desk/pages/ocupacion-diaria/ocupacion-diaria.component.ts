import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, HostListener, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, finalize, forkJoin, of } from 'rxjs';

import { OperationalDateService } from 'src/app/core/services/operational-date.service';
import { toPmsDateInputValue } from 'src/app/core/utils/pms-date.util';
import { SharedModule } from 'src/app/theme/shared/shared.module';
import { RoomCategory } from '../../settings/room-categories/models/room-category.model';
import { RoomCategoriesService } from '../../settings/room-categories/services/room-categories.service';
import { RoomGroup } from '../../settings/room-groups/models/room-group.model';
import { RoomGroupsService } from '../../settings/room-groups/services/room-groups.service';
import {
  EstadoOcupacionDiaria,
  OcupacionDiariaFilters,
  OcupacionDiariaHabitacion,
  OcupacionDiariaResumen
} from './models/ocupacion-diaria.model';
import { OcupacionDiariaService } from './services/ocupacion-diaria.service';
import { OcupacionDiariaPdfService } from './printing/ocupacion-diaria-pdf.service';

interface OcupacionDiariaForm {
  fecha: FormControl<string>;
  cateHab: FormControl<string>;
  codGrp: FormControl<string>;
  soloActivas: FormControl<boolean>;
}

interface EstadoFiltro {
  codigo: '' | EstadoOcupacionDiaria;
  etiqueta: string;
}

type VistaInventario = 'COMPACTA' | 'GRUPOS' | 'LISTA';

interface GrupoResumen {
  disponibles: number;
  reservadas: number;
  ocupadas: number;
  bloqueadas: number;
}

interface GrupoHabitacionesViewModel {
  codigo: string;
  etiqueta: string;
  total: number;
  resumen: GrupoResumen;
  habitaciones: OcupacionDiariaHabitacion[];
}

@Component({
  selector: 'app-ocupacion-diaria',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule, SharedModule],
  templateUrl: './ocupacion-diaria.component.html',
  styleUrls: ['./ocupacion-diaria.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OcupacionDiariaComponent implements OnInit {
  private static readonly vistaStorageKey = 'pmsnext:ocupacion-diaria:vista';
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly ocupacionService = inject(OcupacionDiariaService);
  private readonly operationalDateService = inject(OperationalDateService);
  private readonly roomCategoriesService = inject(RoomCategoriesService);
  private readonly roomGroupsService = inject(RoomGroupsService);
  private readonly ocupacionPdfService = inject(OcupacionDiariaPdfService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private consultaSequence = 0;

  readonly filtersForm: FormGroup<OcupacionDiariaForm> = this.fb.group({
    fecha: this.fb.control('', { validators: [Validators.required] }),
    cateHab: this.fb.control(''),
    codGrp: this.fb.control(''),
    soloActivas: this.fb.control(true)
  });
  readonly busquedaControl = this.fb.control('');
  readonly estados: EstadoFiltro[] = [
    { codigo: '', etiqueta: 'Todas' },
    { codigo: 'DISPONIBLE', etiqueta: 'Disponibles' },
    { codigo: 'RESERVADA', etiqueta: 'Reservadas' },
    { codigo: 'OCUPADA', etiqueta: 'Ocupadas' },
    { codigo: 'BLOQUEADA', etiqueta: 'Bloqueadas' }
  ];

  categorias: RoomCategory[] = [];
  gruposHabitaciones: RoomGroup[] = [];
  habitaciones: OcupacionDiariaHabitacion[] = [];
  habitacionesVisibles: OcupacionDiariaHabitacion[] = [];
  gruposVisibles: GrupoHabitacionesViewModel[] = [];
  resumen: OcupacionDiariaResumen | null = null;
  fechaCargada = '';
  estadoLocal: '' | EstadoOcupacionDiaria = '';
  vistaInventario: VistaInventario = this.restoreVista();
  gruposContraidos = new Set<string>();
  habitacionSeleccionada: OcupacionDiariaHabitacion | null = null;
  loading = false;
  loadingCatalogos = false;
  exportingPdf = false;
  errorMessage = '';
  submitted = false;
  consultada = false;

  ngOnInit(): void {
    this.bindLocalFilters();
    this.loadCatalogs();
    this.initializeOperationalDate();
  }

  consultar(): void {
    this.submitted = true;
    this.filtersForm.markAllAsTouched();
    const fecha = this.filtersForm.controls.fecha.value;
    if (!fecha) {
      this.consultaSequence++;
      this.loading = false;
      this.errorMessage = 'Seleccione una fecha para consultar la ocupación.';
      this.habitaciones = [];
      this.habitacionesVisibles = [];
      this.gruposVisibles = [];
      this.resumen = null;
      this.habitacionSeleccionada = null;
      this.cdr.markForCheck();
      return;
    }

    const raw = this.filtersForm.getRawValue();
    const filters: OcupacionDiariaFilters = {
      fecha: raw.fecha,
      cateHab: raw.cateHab,
      codGrp: raw.codGrp,
      soloActivas: raw.soloActivas
    };
    this.loading = true;
    this.errorMessage = '';
    this.consultada = true;
    this.habitacionSeleccionada = null;
    const consultaActual = ++this.consultaSequence;

    this.ocupacionService.consultar(filters).pipe(
      catchError((error: unknown) => {
        if (consultaActual === this.consultaSequence) {
          console.error('No se pudo cargar la ocupación diaria.', error);
          this.errorMessage = 'No se pudo consultar la ocupación diaria para la fecha seleccionada.';
        }
        return of(null);
      }),
      finalize(() => {
        if (consultaActual === this.consultaSequence) {
          this.loading = false;
          this.cdr.markForCheck();
        }
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe((response) => {
      if (consultaActual !== this.consultaSequence) return;
      if (!response || response.success === false) {
        this.habitaciones = [];
        this.habitacionesVisibles = [];
        this.gruposVisibles = [];
        this.resumen = null;
        if (response?.success === false) {
          this.errorMessage = response.message || 'El backend no confirmó la consulta de ocupación diaria.';
        }
        return;
      }

      this.habitaciones = response.data?.habitaciones ?? [];
      this.resumen = response.data?.resumen ?? null;
      this.fechaCargada = response.data?.fecha || filters.fecha;
      this.rebuildVisibleRooms();
    });
  }

  limpiar(): void {
    const operationalDate = this.operationalDateService.operationalDate();
    const date = toPmsDateInputValue(operationalDate);
    this.filtersForm.reset({ fecha: date, cateHab: '', codGrp: '', soloActivas: true });
    this.busquedaControl.setValue('', { emitEvent: false });
    this.estadoLocal = '';
    this.submitted = false;
    this.consultar();
  }

  seleccionarEstado(codigo: '' | EstadoOcupacionDiaria): void {
    this.estadoLocal = codigo;
    this.rebuildVisibleRooms();
  }

  seleccionarVista(vista: VistaInventario): void {
    this.vistaInventario = vista;
    try { localStorage.setItem(OcupacionDiariaComponent.vistaStorageKey, vista); } catch { /* Preferencia opcional. */ }
  }

  alternarGrupo(codigo: string): void {
    const siguiente = new Set(this.gruposContraidos);
    if (siguiente.has(codigo)) siguiente.delete(codigo);
    else siguiente.add(codigo);
    this.gruposContraidos = siguiente;
  }

  expandirTodos(): void { this.gruposContraidos = new Set<string>(); }

  contraerTodos(): void { this.gruposContraidos = new Set(this.gruposVisibles.map((grupo) => grupo.codigo)); }

  seleccionarHabitacion(habitacion: OcupacionDiariaHabitacion): void { this.habitacionSeleccionada = habitacion; }

  cerrarDetalle(): void { this.habitacionSeleccionada = null; }

  @HostListener('document:keydown.escape')
  cerrarDetalleConEscape(): void { this.cerrarDetalle(); }

  async exportarPdf(): Promise<void> {
    if (this.loading || this.exportingPdf || !this.consultada || !this.resumen || !this.habitaciones.length) {
      return;
    }

    this.exportingPdf = true;
    this.errorMessage = '';
    this.cdr.markForCheck();

    try {
      await this.ocupacionPdfService.open({
        fecha: this.resumenFecha(),
        resumen: this.resumen,
        habitaciones: this.habitaciones
      });
    } catch (error) {
      console.error('No se pudo generar el reporte PDF de ocupación diaria.', error);
      this.errorMessage = 'No se pudo generar el reporte PDF de ocupación diaria.';
    } finally {
      this.exportingPdf = false;
      this.cdr.markForCheck();
    }
  }

  estadoLabel(estado: string): string {
    const normalized = this.normalizeEstado(estado);
    switch (normalized) {
      case 'DISPONIBLE': return 'Disponible';
      case 'RESERVADA': return 'Reservada';
      case 'OCUPADA': return 'Ocupada';
      case 'BLOQUEADA': return 'Bloqueada';
      default: return estado || 'Sin estado';
    }
  }

  estadoClass(estado: string): string {
    return `occupancy-status--${this.normalizeEstado(estado).toLowerCase() || 'default'}`;
  }

  estadoCount(codigo: '' | EstadoOcupacionDiaria, resumen: OcupacionDiariaResumen): number {
    switch (codigo) {
      case 'DISPONIBLE': return resumen.disponibles;
      case 'RESERVADA': return resumen.reservadas;
      case 'OCUPADA': return resumen.ocupadas;
      case 'BLOQUEADA': return resumen.bloqueadas;
      default: return resumen.habitaciones;
    }
  }

  normalizeEstado(estado: string): '' | EstadoOcupacionDiaria {
    const normalized = (estado ?? '').trim().toUpperCase();
    return ['DISPONIBLE', 'RESERVADA', 'OCUPADA', 'BLOQUEADA'].includes(normalized)
      ? normalized as EstadoOcupacionDiaria
      : '';
  }

  displayText(value: string | number | null | undefined, fallback = '—'): string {
    const text = String(value ?? '').trim();
    return text || fallback;
  }

  grupoDeHabitacion(habitacion: OcupacionDiariaHabitacion): string {
    const numero = Number(habitacion.numeroHabitacion);
    return Number.isFinite(numero) && numero > 0
      ? String(numero < 100 ? 1 : Math.floor(numero / 100) * 100)
      : 'Sin grupo';
  }

  trackByHabitacion(_: number, habitacion: OcupacionDiariaHabitacion): number { return habitacion.numeroHabitacion; }

  trackByGrupo(_: number, grupo: GrupoHabitacionesViewModel): string { return grupo.codigo; }

  private initializeOperationalDate(): void {
    this.loading = true;
    this.operationalDateService.ensureLoaded().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (date) => {
        const inputDate = toPmsDateInputValue(date);
        this.filtersForm.controls.fecha.setValue(inputDate, { emitEvent: false });
        this.consultar();
      },
      error: () => {
        this.loading = false;
        this.errorMessage = 'No se pudo obtener la fecha operativa para consultar la ocupación.';
        this.cdr.markForCheck();
      }
    });
  }

  private loadCatalogs(): void {
    this.loadingCatalogos = true;
    forkJoin({
      categorias: this.roomCategoriesService.getRoomCategories().pipe(catchError(() => of([] as RoomCategory[]))),
      grupos: this.roomGroupsService.getRoomGroups().pipe(catchError(() => of([] as RoomGroup[])))
    }).pipe(
      finalize(() => {
        this.loadingCatalogos = false;
        this.cdr.markForCheck();
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(({ categorias, grupos }) => {
      this.categorias = categorias;
      this.gruposHabitaciones = grupos;
    });
  }

  private bindLocalFilters(): void {
    this.busquedaControl.valueChanges.pipe(
      debounceTime(120),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => this.rebuildVisibleRooms());
  }

  private rebuildVisibleRooms(): void {
    const term = this.normalizeSearch(this.busquedaControl.value);
    this.habitacionesVisibles = this.habitaciones.filter((habitacion) => {
      const matchesState = !this.estadoLocal || this.normalizeEstado(habitacion.estado) === this.estadoLocal;
      const searchable = this.normalizeSearch([
        habitacion.numeroHabitacion,
        habitacion.reservaDescripcion,
        habitacion.agencia,
        habitacion.tipoPlan
      ].join(' '));
      return matchesState && (!term || searchable.includes(term));
    });
    this.gruposVisibles = this.buildGroups(this.habitaciones, this.habitacionesVisibles);
    if (this.habitacionSeleccionada && !this.habitacionesVisibles.some((habitacion) => habitacion.numeroHabitacion === this.habitacionSeleccionada?.numeroHabitacion)) {
      this.habitacionSeleccionada = null;
    }
    this.cdr.markForCheck();
  }

  private buildGroups(allRooms: OcupacionDiariaHabitacion[], visibleRooms: OcupacionDiariaHabitacion[]): GrupoHabitacionesViewModel[] {
    const groups = new Map<string, GrupoHabitacionesViewModel>();
    const visibleNumbers = new Set(visibleRooms.map((room) => room.numeroHabitacion));
    for (const room of allRooms) {
      const grupoNumerico = this.grupoDeHabitacion(room);
      const codigo = grupoNumerico === 'Sin grupo' ? 'sin-grupo' : grupoNumerico;
      let group = groups.get(codigo);
      if (!group) {
        group = {
          codigo, etiqueta: codigo === 'sin-grupo' ? 'Sin grupo' : `Grupo ${codigo}`,
          total: 0, resumen: { disponibles: 0, reservadas: 0, ocupadas: 0, bloqueadas: 0 }, habitaciones: []
        };
        groups.set(codigo, group);
      }
      group.total++;
      const estado = this.normalizeEstado(room.estado);
      if (estado === 'DISPONIBLE') group.resumen.disponibles++;
      if (estado === 'RESERVADA') group.resumen.reservadas++;
      if (estado === 'OCUPADA') group.resumen.ocupadas++;
      if (estado === 'BLOQUEADA') group.resumen.bloqueadas++;
      if (visibleNumbers.has(room.numeroHabitacion)) group.habitaciones.push(room);
    }
    return [...groups.values()]
      .sort((left, right) => left.codigo === 'sin-grupo' ? 1 : right.codigo === 'sin-grupo' ? -1 : Number(left.codigo) - Number(right.codigo))
      .map((group) => ({ ...group, habitaciones: group.habitaciones.sort((left, right) => Number(left.numeroHabitacion) - Number(right.numeroHabitacion)) }));
  }

  private restoreVista(): VistaInventario {
    try {
      const saved = localStorage.getItem(OcupacionDiariaComponent.vistaStorageKey);
      if (saved === 'COMPACTA' || saved === 'GRUPOS' || saved === 'LISTA') return saved;
    } catch { /* Se usa la vista predeterminada. */ }
    return 'COMPACTA';
  }

  private normalizeSearch(value: string | number | null | undefined): string {
    return String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  resumenFecha(): string {
    return this.fechaCargada || this.filtersForm.controls.fecha.value;
  }
}
