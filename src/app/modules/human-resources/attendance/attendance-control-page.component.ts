import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import Swal from 'sweetalert2';
import { AuthService } from 'src/app/core/services/auth.service';
import { EmpresaContextService } from 'src/app/core/services/empresa-context.service';
import { AttendanceAnalyzerService, countedAttendanceSeconds } from './attendance-analyzer';
import { displayDate, durationLabel, durationLabelExact, parseDeviceTimestamp } from './attendance-date';
import { AttendanceDay, AttendanceEmployee, AttendanceImportResult, AttendanceParsedFile, AttendancePunch, AttendanceStatus } from './attendance.models';
import { AttendanceFileParserService } from './attendance-parser';
import { AttendancePeriodMode, attendancePeriod, moveAttendancePeriod, periodIntersects } from './attendance-period';
import { AttendanceExportInput, attendanceExportFileName, buildAttendanceWorkbook } from './attendance-export';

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
interface PunchEdit {
  excluded: boolean;
  time?: string;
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
  readonly exporting = signal(false);
  readonly error = signal('');
  readonly mode = signal<AttendancePeriodMode>('week');
  readonly reference = signal('');
  readonly departmentFilter = signal('');
  readonly employeeFilter = signal('');
  readonly statusFilter = signal<AttendanceStatus | ''>('');
  readonly selectedDay = signal<AttendanceDay | null>(null);
  readonly summaryOpen = signal(false);
  readonly collapsedDepartments = signal<ReadonlySet<string>>(new Set());
  readonly punchEdits = signal<ReadonlyMap<string, PunchEdit>>(new Map());
  readonly manualPunches = signal<ReadonlyMap<string, AttendancePunch>>(new Map());
  readonly manualRole = signal<'ENTRY' | 'EXIT'>('ENTRY');
  readonly manualTime = signal('');
  readonly manualPunchError = signal('');
  readonly editingPunchId = signal<string | null>(null);
  readonly editedPunchTime = signal('');
  readonly punchEditError = signal('');
  private sourceParsed: AttendanceParsedFile | null = null;
  private sourceFileName = '';
  private sourceFileSize = 0;
  private nextManualPunchId = 1;
  private importedUser = '';
  private importedCompany = '';

  readonly period = computed(() => (this.reference() ? attendancePeriod(this.reference(), this.mode()) : null));
  readonly departments = computed(() =>
    [...new Set(this.result()?.employees.map((employee) => employee.department) ?? [])].sort((a, b) => a.localeCompare(b, 'es'))
  );
  readonly importWarnings = computed(
    () => this.result()?.issues.filter((issue) => issue.rowNumber && issue.code !== 'DEVICE_TIME_CHANGED') ?? []
  );
  readonly excludedPunchCount = computed(() => [...this.punchEdits().values()].filter((edit) => edit.excluded).length);
  readonly correctedPunchCount = computed(() => [...this.punchEdits().values()].filter((edit) => !!edit.time).length);
  readonly manualPunchCount = computed(() => this.manualPunches().size);
  readonly adjustedDayKeys = computed(() => {
    this.result();
    const edits = this.punchEdits();
    const manualPunches = this.manualPunches();
    const keys = new Set<string>();
    for (const punch of this.sourceParsed?.punches ?? []) {
      if (edits.has(punch.id)) keys.add(`${punch.employeeCode}\u001f${punch.date}`);
    }
    for (const punch of manualPunches.values()) keys.add(`${punch.employeeCode}\u001f${punch.date}`);
    return keys;
  });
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
      const excludedDays = cells.filter((cell) => cell.day && this.countedSeconds(cell.day) === null).length;
      const row: CalendarRow = {
        employee,
        cells,
        excludedDays,
        totalSeconds: cells.some((cell) => this.countedSeconds(cell.day) !== null)
          ? cells.reduce((total, cell) => total + (this.countedSeconds(cell.day) ?? 0), 0)
          : null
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
      this.sourceParsed = parsed;
      this.sourceFileName = file.name;
      this.sourceFileSize = file.size;
      this.punchEdits.set(new Map());
      this.manualPunches.set(new Map());
      this.nextManualPunchId = 1;
      this.editingPunchId.set(null);
      this.punchEditError.set('');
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

  async exportExcel(): Promise<void> {
    const result = this.result();
    const period = this.period();
    if (!result || !period || !this.sourceParsed || !this.groups().length || this.exporting()) return;
    const input: AttendanceExportInput = {
      result,
      period,
      mode: this.mode(),
      rows: this.groups().flatMap((group) => group.rows.map((row) => ({
        employee: row.employee,
        days: row.cells.map((cell) => cell.day),
        totalSeconds: row.totalSeconds,
        excludedDays: row.excludedDays
      }))),
      originalPunches: this.sourceParsed.punches,
      punchEdits: this.punchEdits(),
      manualPunches: [...this.manualPunches().values()],
      filters: {
        department: this.departmentFilter(),
        employee: this.employeeFilter(),
        status: this.statusFilter()
      }
    };
    this.exporting.set(true);
    this.error.set('');
    try {
      const XLSX = await import('xlsx-js-style');
      const workbook = buildAttendanceWorkbook(XLSX, input);
      XLSX.writeFile(workbook, attendanceExportFileName(input), { compression: true });
    } catch {
      this.error.set('No fue posible generar el Excel de asistencia. Intente nuevamente.');
    } finally {
      this.exporting.set(false);
    }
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
    this.editingPunchId.set(null);
    this.punchEditError.set('');
    this.manualPunchError.set('');
    this.manualTime.set('');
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
        confirmedWorkedSeconds: null,
        confirmedLongInterval: false,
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
  formatDurationExact(seconds: number | null): string {
    return durationLabelExact(seconds);
  }
  segmentSeconds(day: AttendanceDay, start: number, end: number): number | null {
    const first = day.punches[start];
    const last = day.punches[end];
    if (!first || !last) return null;
    const startSeconds = parseDeviceTimestamp(first.timestamp)?.seconds;
    const endSeconds = parseDeviceTimestamp(last.timestamp)?.seconds;
    return startSeconds === undefined || endSeconds === undefined ? null : endSeconds - startSeconds;
  }
  originalPunches(day: AttendanceDay): AttendancePunch[] {
    return this.sourceParsed?.punches.filter((punch) => punch.employeeCode === day.employeeCode && punch.date === day.date) ?? [];
  }
  dayManualPunches(day: AttendanceDay): AttendancePunch[] {
    return [...this.manualPunches().values()]
      .filter((punch) => punch.employeeCode === day.employeeCode && punch.date === day.date)
      .sort((a, b) => a.time.localeCompare(b.time));
  }
  addManualPunch(day: AttendanceDay): void {
    const entered = this.manualTime();
    const time = /^\d{2}:\d{2}$/.test(entered) ? `${entered}:00` : entered;
    if (!parseDeviceTimestamp(`${day.date} ${time}`)) {
      this.manualPunchError.set('Ingrese una hora válida con segundos (HH:mm:ss).');
      return;
    }
    if (day.punchCount === 1) {
      const existingTime = day.punches[0].time;
      if ((this.manualRole() === 'ENTRY' && time >= existingTime) ||
          (this.manualRole() === 'EXIT' && time <= existingTime)) {
        this.manualPunchError.set('La entrada debe ser anterior y la salida posterior a la marca existente.');
        return;
      }
    }
    const punch: AttendancePunch = {
      id: `manual-${this.nextManualPunchId++}`,
      sourceRowNumber: 0,
      employeeCode: day.employeeCode,
      employeeName: day.employeeName,
      department: day.department,
      rawDepartment: day.department,
      timestamp: `${day.date} ${time}`,
      date: day.date,
      time,
      deviceId: '',
      deviceName: '',
      eventType: 'MANUAL_ADJUSTMENT',
      manualRole: this.manualRole()
    };
    const punches = new Map(this.manualPunches());
    punches.set(punch.id, punch);
    this.manualPunches.set(punches);
    this.manualTime.set('');
    this.manualPunchError.set('');
    this.refreshAdjustedResult(day);
  }
  removeManualPunch(day: AttendanceDay, punch: AttendancePunch): void {
    if (!this.manualPunches().has(punch.id)) return;
    if (day.punchCount <= 1 && this.originalPunches(day).length) {
      this.manualPunchError.set('Restaure primero una marcación original para no dejar la jornada sin marcas activas.');
      return;
    }
    const punches = new Map(this.manualPunches());
    punches.delete(punch.id);
    this.manualPunches.set(punches);
    this.manualPunchError.set('');
    this.refreshAdjustedResult(day);
  }
  hasDayAdjustment(day: AttendanceDay): boolean {
    return this.adjustedDayKeys().has(`${day.employeeCode}\u001f${day.date}`);
  }
  punchEdit(punch: AttendancePunch): PunchEdit | undefined {
    return this.punchEdits().get(punch.id);
  }
  activePunchTime(punch: AttendancePunch): string {
    return this.punchEdit(punch)?.time ?? punch.time;
  }
  togglePunch(day: AttendanceDay, punch: AttendancePunch): void {
    const current = this.punchEdit(punch);
    if (!current?.excluded && day.punchCount <= 1) {
      this.punchEditError.set('Debe quedar al menos una marcación activa en la jornada.');
      return;
    }
    const edits = new Map(this.punchEdits());
    if (current?.excluded && !current.time) edits.delete(punch.id);
    else edits.set(punch.id, { ...current, excluded: !current?.excluded });
    this.punchEdits.set(edits);
    this.punchEditError.set('');
    this.editingPunchId.set(null);
    this.refreshAdjustedResult(day);
  }
  startPunchTimeEdit(punch: AttendancePunch): void {
    this.editingPunchId.set(punch.id);
    this.editedPunchTime.set(this.activePunchTime(punch));
    this.punchEditError.set('');
  }
  savePunchTime(day: AttendanceDay, punch: AttendancePunch): void {
    const entered = this.editedPunchTime();
    const time = /^\d{2}:\d{2}$/.test(entered) ? `${entered}:00` : entered;
    if (!parseDeviceTimestamp(`${punch.date} ${time}`)) {
      this.punchEditError.set('Ingrese una hora válida con segundos (HH:mm:ss).');
      return;
    }
    const edits = new Map(this.punchEdits());
    const previous = edits.get(punch.id);
    if (time === punch.time && !previous?.excluded) edits.delete(punch.id);
    else edits.set(punch.id, { ...previous, excluded: previous?.excluded ?? false, time: time === punch.time ? undefined : time });
    this.punchEdits.set(edits);
    this.editingPunchId.set(null);
    this.punchEditError.set('');
    this.refreshAdjustedResult(day);
  }
  restorePunchTime(day: AttendanceDay, punch: AttendancePunch): void {
    const edits = new Map(this.punchEdits());
    const previous = edits.get(punch.id);
    if (!previous?.time) return;
    if (previous.excluded) edits.set(punch.id, { excluded: true });
    else edits.delete(punch.id);
    this.punchEdits.set(edits);
    this.refreshAdjustedResult(day);
  }
  countedSeconds(day: AttendanceDay | null): number | null {
    return countedAttendanceSeconds(day);
  }
  hasLongIntervalIssue(day: AttendanceDay): boolean {
    return day.punchCount === 2 && day.issues.some((entry) => entry.code === 'LONG_INTERVAL');
  }
  confirmLongInterval(day: AttendanceDay): void {
    if (!this.hasLongIntervalIssue(day) || day.confirmedLongInterval) return;
    this.updateLongInterval(day, true);
  }
  revokeLongInterval(day: AttendanceDay): void {
    if (!day.confirmedLongInterval) return;
    this.updateLongInterval(day, false);
  }
  confirmSplitShift(day: AttendanceDay): void {
    if (day.estimatedWorkedSeconds === null || day.confirmedWorkedSeconds !== null) return;
    this.updateSplitShift(day, day.estimatedWorkedSeconds);
  }
  revokeSplitShift(day: AttendanceDay): void {
    if (day.confirmedWorkedSeconds === null) return;
    this.updateSplitShift(day, null);
  }
  visibleIssues(day: AttendanceDay): AttendanceDay['issues'] {
    return day.issues.filter((entry) => {
      if (day.confirmedWorkedSeconds !== null && (entry.code === 'MULTIPLE_PUNCHES' || entry.code === 'LONG_INTERVAL')) return false;
      return !(day.confirmedLongInterval && entry.code === 'LONG_INTERVAL');
    });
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
  private updateSplitShift(day: AttendanceDay, confirmedWorkedSeconds: number | null): void {
    const result = this.result();
    if (!result) return;
    const status: AttendanceStatus = confirmedWorkedSeconds !== null ? this.splitShiftStatus(day) : 'REVIEW_REQUIRED';
    const updated = { ...day, confirmedWorkedSeconds, status };
    const days = result.days.map((entry) => entry === day ? updated : entry);
    this.result.set({
      ...result,
      days,
      summary: {
        ...result.summary,
        interpretableDays: days.filter((entry) => entry.status === 'INTERPRETABLE').length,
        reviewRequiredDays: days.filter((entry) => entry.status === 'REVIEW_REQUIRED').length
      }
    });
    this.selectedDay.set(updated);
  }
  private updateLongInterval(day: AttendanceDay, confirmedLongInterval: boolean): void {
    const result = this.result();
    if (!result) return;
    const updated: AttendanceDay = {
      ...day,
      confirmedLongInterval,
      status: confirmedLongInterval && day.issues.every((entry) => entry.code === 'LONG_INTERVAL')
        ? 'INTERPRETABLE' : 'REVIEW_REQUIRED'
    };
    const days = result.days.map((entry) => entry === day ? updated : entry);
    this.result.set({
      ...result,
      days,
      summary: {
        ...result.summary,
        interpretableDays: days.filter((entry) => entry.status === 'INTERPRETABLE').length,
        reviewRequiredDays: days.filter((entry) => entry.status === 'REVIEW_REQUIRED').length
      }
    });
    this.selectedDay.set(updated);
  }
  private refreshAdjustedResult(changedDay: AttendanceDay): void {
    if (!this.sourceParsed) return;
    const edits = this.punchEdits();
    const punches = this.sourceParsed.punches
      .filter((punch) => !edits.get(punch.id)?.excluded)
      .map((punch) => {
        const time = edits.get(punch.id)?.time;
        return time ? { ...punch, time, timestamp: `${punch.date} ${time}` } : punch;
      });
    punches.push(...this.manualPunches().values());
    const next = this.analyzer.analyze({ ...this.sourceParsed, punches }, this.sourceFileName, this.sourceFileSize);
    const previousDays = new Map(this.result()?.days.map((day) => [`${day.employeeCode}\u001f${day.date}`, day]) ?? []);
    const changedKey = `${changedDay.employeeCode}\u001f${changedDay.date}`;
    const days = next.days.map((day) => {
      const key = `${day.employeeCode}\u001f${day.date}`;
      const previous = previousDays.get(key);
      if (key !== changedKey && previous?.confirmedLongInterval && previous.elapsedSeconds === day.elapsedSeconds &&
          this.hasLongIntervalIssue(day)) {
        return {
          ...day,
          confirmedLongInterval: true,
          status: day.issues.every((entry) => entry.code === 'LONG_INTERVAL') ? 'INTERPRETABLE' as const : 'REVIEW_REQUIRED' as const
        };
      }
      if (key === changedKey || previous?.confirmedWorkedSeconds === null || previous?.confirmedWorkedSeconds === undefined ||
          previous.confirmedWorkedSeconds !== day.estimatedWorkedSeconds) return day;
      return {
        ...day,
        confirmedWorkedSeconds: previous.confirmedWorkedSeconds,
        status: this.splitShiftStatus(day)
      };
    });
    const result = {
      ...next,
      days,
      summary: {
        ...next.summary,
        interpretableDays: days.filter((day) => day.status === 'INTERPRETABLE').length,
        reviewRequiredDays: days.filter((day) => day.status === 'REVIEW_REQUIRED').length
      }
    };
    this.result.set(result);
    this.selectedDay.set(days.find((day) => day.employeeCode === changedDay.employeeCode && day.date === changedDay.date) ?? null);
  }
  private splitShiftStatus(day: AttendanceDay): AttendanceStatus {
    return day.issues.every((entry) => entry.code === 'MULTIPLE_PUNCHES' || entry.code === 'LONG_INTERVAL')
      ? 'INTERPRETABLE' : 'REVIEW_REQUIRED';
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
    this.sourceParsed = null;
    this.sourceFileName = '';
    this.sourceFileSize = 0;
    this.punchEdits.set(new Map());
    this.manualPunches.set(new Map());
    this.nextManualPunchId = 1;
    this.editingPunchId.set(null);
    this.punchEditError.set('');
    this.manualPunchError.set('');
    this.manualTime.set('');
    this.result.set(null);
    this.reference.set('');
    this.error.set('');
    this.selectedDay.set(null);
    this.summaryOpen.set(false);
    this.resetFilters();
  }
}
