import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { AuthService } from 'src/app/core/services/auth.service';
import { EmpresaContextService } from 'src/app/core/services/empresa-context.service';
import { AttendanceAnalyzerService } from './attendance-analyzer';
import { displayDate, durationLabel } from './attendance-date';
import { AttendanceDay, AttendanceEmployee, AttendanceImportResult, AttendanceStatus } from './attendance.models';
import { AttendanceFileParserService } from './attendance-parser';
import { AttendancePeriodMode, attendancePeriod, moveAttendancePeriod, periodIntersects } from './attendance-period';

interface CalendarCell {
  date: string;
  day: AttendanceDay | null;
  inRange: boolean;
  matchesStatus: boolean;
}
interface CalendarRow {
  employee: AttendanceEmployee;
  cells: CalendarCell[];
  totalSeconds: number | null;
  excludedDays: number;
}
interface CalendarGroup {
  department: string;
  rows: CalendarRow[];
}

@Component({
  selector: 'app-attendance-control-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './attendance-control-page.component.html',
  styleUrls: ['./attendance-control-page.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AttendanceControlPageComponent {
  private readonly parser = inject(AttendanceFileParserService);
  private readonly analyzer = inject(AttendanceAnalyzerService);
  private readonly auth = inject(AuthService);
  private readonly empresaContext = inject(EmpresaContextService);
  private readonly destroyRef = inject(DestroyRef);

  readonly result = signal<AttendanceImportResult | null>(null);
  readonly processing = signal(false);
  readonly error = signal('');
  readonly mode = signal<AttendancePeriodMode>('week');
  readonly reference = signal('');
  readonly departmentFilter = signal('');
  readonly employeeFilter = signal('');
  readonly statusFilter = signal<AttendanceStatus | ''>('');
  readonly selectedDay = signal<AttendanceDay | null>(null);
  readonly summaryOpen = signal(false);
  readonly collapsedDepartments = signal<ReadonlySet<string>>(new Set());
  private importedUser = '';
  private importedCompany = '';

  readonly period = computed(() => (this.reference() ? attendancePeriod(this.reference(), this.mode()) : null));
  readonly departments = computed(() =>
    [...new Set(this.result()?.employees.map((employee) => employee.department) ?? [])].sort((a, b) => a.localeCompare(b, 'es'))
  );
  readonly importWarnings = computed(
    () => this.result()?.issues.filter((issue) => issue.rowNumber && issue.code !== 'DEVICE_TIME_CHANGED') ?? []
  );
  readonly ignoredEventCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const record of this.result()?.rawRecords ?? []) {
      if (record.eventType === '1:N authentication succeeded (Face)') continue;
      counts.set(record.eventType || 'Sin tipo de evento', (counts.get(record.eventType || 'Sin tipo de evento') ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  });
  readonly groups = computed<CalendarGroup[]>(() => {
    const result = this.result();
    const period = this.period();
    if (!result || !period || !result.summary.startDate || !result.summary.endDate) return [];
    const index = new Map(result.days.map((day) => [`${day.employeeCode}\u001f${day.date}`, day]));
    const groups = new Map<string, CalendarRow[]>();
    const search = this.foldText(this.employeeFilter());
    for (const employee of result.employees) {
      if (this.departmentFilter() && employee.department !== this.departmentFilter()) continue;
      if (search && !this.foldText(`${employee.code} ${employee.name}`).includes(search)) continue;
      const cells = period.dates.map((date) => {
        const inRange = date >= result.summary.startDate! && date <= result.summary.endDate!;
        const day = inRange ? (index.get(`${employee.code}\u001f${date}`) ?? null) : null;
        return {
          date,
          day,
          inRange,
          matchesStatus: !this.statusFilter() || (inRange && (day?.status ?? 'NO_RECORD') === this.statusFilter())
        };
      });
      if (this.statusFilter() && !cells.some((cell) => cell.matchesStatus)) continue;
      const interpretable = cells.filter((cell) => cell.day?.status === 'INTERPRETABLE');
      const excludedDays = cells.filter((cell) => cell.day && cell.day.status !== 'INTERPRETABLE').length;
      const row: CalendarRow = {
        employee,
        cells,
        excludedDays,
        totalSeconds: interpretable.length ? interpretable.reduce((total, cell) => total + (cell.day?.elapsedSeconds ?? 0), 0) : null
      };
      groups.set(employee.department, [...(groups.get(employee.department) ?? []), row]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'es')).map(([department, rows]) => ({ department, rows }));
  });
  readonly canGoPrevious = computed(() => this.canMove(-1));
  readonly canGoNext = computed(() => this.canMove(1));

  constructor() {
    effect(() => {
      const company = this.empresaContext.empresa()?.MA04_Unidad ?? '';
      if (this.result() && company !== this.importedCompany) this.clearWithoutPrompt();
    });
    this.auth.currentUser$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((user) => {
      if (this.result() && (user?.usuario?.toString() ?? '') !== this.importedUser) this.clearWithoutPrompt();
    });
  }

  async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.processing()) return;
    const importUser = this.auth.getCurrentUser()?.usuario?.toString() ?? '';
    const importCompany = this.empresaContext.empresa()?.MA04_Unidad ?? '';
    this.error.set('');
    this.processing.set(true);
    try {
      const parsed = await this.parser.parseFile(file);
      const next = this.analyzer.analyze(parsed, file.name, file.size);
      if (!this.sameIdentity(importUser, importCompany)) return;
      if (this.result()) {
        const confirmation = await Swal.fire({
          title: 'Reemplazar importación',
          text: 'La importación actual se sustituirá por el archivo seleccionado.',
          icon: 'question',
          showCancelButton: true,
          confirmButtonText: 'Reemplazar',
          cancelButtonText: 'Cancelar'
        });
        if (!confirmation.isConfirmed) return;
      }
      if (!this.sameIdentity(importUser, importCompany)) return;
      this.importedUser = importUser;
      this.importedCompany = importCompany;
      this.result.set(next);
      this.reference.set(next.summary.startDate ?? '');
      this.mode.set('week');
      this.resetFilters();
      this.selectedDay.set(null);
      this.summaryOpen.set(false);
      this.collapsedDepartments.set(new Set());
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'No fue posible procesar el CSV.');
    } finally {
      this.processing.set(false);
    }
  }

  async clearImport(): Promise<void> {
    if (!this.result()) return;
    const confirmation = await Swal.fire({
      title: 'Limpiar importación',
      text: 'Se eliminarán de esta pantalla las marcaciones importadas.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Limpiar',
      cancelButtonText: 'Cancelar'
    });
    if (confirmation.isConfirmed) this.clearWithoutPrompt();
  }

  setMode(mode: AttendancePeriodMode): void {
    this.mode.set(mode);
  }
  move(direction: -1 | 1): void {
    if (this.canMove(direction)) this.reference.set(moveAttendancePeriod(this.reference(), this.mode(), direction));
  }
  toggleDepartment(department: string): void {
    const next = new Set(this.collapsedDepartments());
    if (next.has(department)) next.delete(department);
    else next.add(department);
    this.collapsedDepartments.set(next);
  }
  @HostListener('document:keydown.escape')
  closeDetailWithEscape(): void {
    if (this.selectedDay()) this.selectedDay.set(null);
  }
  openDay(employee: AttendanceEmployee, cell: CalendarCell): void {
    if (!cell.inRange) return;
    this.selectedDay.set(
      cell.day ?? {
        employeeCode: employee.code,
        employeeName: employee.name,
        department: employee.department,
        date: cell.date,
        punches: [],
        punchCount: 0,
        firstPunch: null,
        lastPunch: null,
        elapsedSeconds: null,
        estimatedWorkedSeconds: null,
        status: 'NO_RECORD',
        issues: [],
        relatedPunches: []
      }
    );
  }
  resetFilters(): void {
    this.departmentFilter.set('');
    this.employeeFilter.set('');
    this.statusFilter.set('');
  }
  formatDuration(seconds: number | null): string {
    return durationLabel(seconds);
  }
  formatDate(date: string): string {
    return displayDate(date);
  }
  statusLabel(status: AttendanceStatus): string {
    return { INTERPRETABLE: 'Interpretable', INCOMPLETE: 'Incompleta', REVIEW_REQUIRED: 'Por revisar', NO_RECORD: 'Sin marcaciones' }[
      status
    ];
  }
  dayLabel(date: string): string {
    const weekday = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][new Date(`${date}T12:00:00Z`).getUTCDay()];
    return `${weekday} ${date.slice(-2)}`;
  }
  private canMove(direction: -1 | 1): boolean {
    const result = this.result();
    if (!result?.summary.startDate || !result.summary.endDate || !this.reference()) return false;
    return periodIntersects(
      attendancePeriod(moveAttendancePeriod(this.reference(), this.mode(), direction), this.mode()),
      result.summary.startDate,
      result.summary.endDate
    );
  }
  private foldText(value: string): string {
    return value
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('es');
  }
  private sameIdentity(user: string, company: string): boolean {
    return (
      (this.auth.getCurrentUser()?.usuario?.toString() ?? '') === user &&
      (this.empresaContext.empresa()?.MA04_Unidad ?? '') === company
    );
  }
  private clearWithoutPrompt(): void {
    this.importedUser = '';
    this.importedCompany = '';
    this.result.set(null);
    this.reference.set('');
    this.error.set('');
    this.selectedDay.set(null);
    this.summaryOpen.set(false);
    this.resetFilters();
  }
}
