import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import Swal from 'sweetalert2';
import { AuthService } from 'src/app/core/services/auth.service';
import { EmpresaContextService } from 'src/app/core/services/empresa-context.service';
import { AttendanceAnalyzerService } from './attendance-analyzer';
import { AttendanceControlPageComponent } from './attendance-control-page.component';
import { durationLabel, parseDeviceTimestamp } from './attendance-date';
import { AttendanceFileParserService, AttendanceImportError, BIOSTAR_FACE_EVENT } from './attendance-parser';
import { attendancePeriod, moveAttendancePeriod } from './attendance-period';

const headers = 'Fecha,Puertas,ID Dispositivo,Dispositivos,Grupo Usuario,Usuarios,Evento';
const row = (date: string, user = '0025(ANA MARÍA (MORA))', department = 'Limpieza', event = BIOSTAR_FACE_EVENT): string =>
  `${date},,F2,FaceStation F2,${department},${user},${event}`;

describe('Attendance Control V1', () => {
  const parser = new AttendanceFileParserService();
  const analyzer = new AttendanceAnalyzerService();

  it('lee BOM, CRLF, columnas reordenadas, comillas y códigos con ceros iniciales', () => {
    const csv =
      '\uFEFFUsuarios,Evento,Fecha,Grupo Usuario,Puertas,Dispositivos,ID Dispositivo\r\n' +
      `"0025(ANA, MARÍA (MORA))",${BIOSTAR_FACE_EVENT},2026-11-30 07:00:15,Salon,,"FaceStation ""F2""",F2\r\n`;
    const parsed = parser.parseText(csv);
    expect(parsed.totalRecords).toBe(1);
    expect(parsed.punches[0].employeeCode).toBe('0025');
    expect(parsed.punches[0].employeeName).toBe('ANA, MARÍA (MORA)');
    expect(parsed.punches[0].department).toBe('Salón');
    expect(parsed.punches[0].deviceName).toBe('FaceStation "F2"');
  });

  it('acepta solo el evento facial exacto y conserva advertencias del dispositivo', () => {
    const parsed = parser.parseText(
      [
        headers,
        row('2026-11-30 07:00:15'),
        row('2026-11-30 08:00:15', '', '', 'Device time changed'),
        row('2026-11-30 09:00:15', '', '', 'Authentication failed (Timeout)')
      ].join('\n')
    );
    expect(parsed.totalRecords).toBe(3);
    expect(parsed.punches.length).toBe(1);
    expect(parsed.ignoredEvents).toBe(2);
    expect(parsed.deviceTimeChangedEvents).toBe(1);
  });

  it('excluye fechas, usuarios y duplicados exactos inválidos sin perder las filas originales', () => {
    const valid = row('2026-02-28 07:00:15');
    const parsed = parser.parseText(
      [headers, valid, valid, row('2026-02-29 07:00:15'), row('2026-02-28 08:00:15', 'SIN CODIGO')].join('\n')
    );
    expect(parsed.totalRecords).toBe(4);
    expect(parsed.rawRecords.length).toBe(4);
    expect(parsed.punches.length).toBe(1);
    expect(parsed.exactDuplicateRecords).toBe(1);
    expect(parsed.invalidRecords).toBe(2);
    expect(parseDeviceTimestamp('2024-02-29 23:59:59')).not.toBeNull();
  });

  it('rechaza estructuras CSV inválidas y archivos sin eventos utilizables', () => {
    expect(() => parser.parseText('Fecha,Usuarios\n2026-11-01,x')).toThrowError(AttendanceImportError);
    expect(() => parser.parseText(`${headers}\n"sin cerrar`)).toThrowError(AttendanceImportError);
    expect(() => parser.parseText(`${headers}\n${row('2026-11-01 08:00:00', '', '', 'Device started')}`)).toThrowError(
      AttendanceImportError
    );
  });

  it('respeta límites de archivo, extensión y codificación UTF-8', async () => {
    await expectAsync(parser.parseFile(new File(['x'], 'marcaciones.xlsx'))).toBeRejectedWithError(AttendanceImportError);
    await expectAsync(parser.parseFile(new File([], 'marcaciones.csv'))).toBeRejectedWithError(AttendanceImportError);
    await expectAsync(parser.parseFile(new File([new Uint8Array([0xff])], 'marcaciones.csv'))).toBeRejectedWithError(AttendanceImportError);
    await expectAsync(parser.parseFile(new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'grande.csv'))).toBeRejectedWithError(
      AttendanceImportError
    );
    expect(() => parser.parseText(`${headers}\n${'x\n'.repeat(100001)}`)).toThrowError(AttendanceImportError);
  });

  it('lee saltos de línea dentro de campos entre comillas sin desalinear las filas', () => {
    const csv = `${headers}\n2026-11-01 07:00:00,,F2,"FaceStation\nF2",Cocina,0025(ANA),${BIOSTAR_FACE_EVENT}\n${row('2026-11-01 16:00:00')}`;
    const parsed = parser.parseText(csv);
    expect(parsed.totalRecords).toBe(2);
    expect(parsed.punches[0].deviceName).toBe('FaceStation\nF2');
    expect(parsed.punches[1].sourceRowNumber).toBe(4);
  });

  it('acepta columnas adicionales y clasifica un departamento vacío sin alterar el origen', () => {
    const csv = `${headers},Extra\n${row('2026-11-01 07:00:00', '0025(ANA)', '')},valor`;
    const parsed = parser.parseText(csv);
    expect(parsed.punches[0].department).toBe('Sin departamento');
    expect(parsed.punches[0].rawDepartment).toBe('');
    expect(parsed.issues.map((entry) => entry.code)).toContain('MISSING_DEPARTMENT');
  });

  it('conserva departamentos observados, usa el último válido y avisa cambios de nombre', () => {
    const parsed = parser.parseText(
      [
        headers,
        row('2026-11-01 07:00:00', '0025(ANA)', 'Cocina'),
        row('2026-11-01 16:00:00', '0025(ANA)', 'Limpieza'),
        row('2026-11-02 07:00:00', '0025(ANA MARÍA)', '')
      ].join('\n')
    );
    const result = analyzer.analyze(parsed, 'synthetic.csv', 1000);
    expect(result.employees.length).toBe(1);
    expect(result.employees[0].department).toBe('Limpieza');
    expect(result.employees[0].hasDepartmentConflict).toBeTrue();
    expect(result.employees[0].hasNameConflict).toBeTrue();
    expect(result.days[0].issues.map((entry) => entry.code)).toContain('DEPARTMENT_CONFLICT');
  });

  it('marca intervalos atípicos y repeticiones a través de medianoche sin fusionar fechas', () => {
    const parsed = parser.parseText(
      [
        headers,
        row('2026-11-01 23:59:30'),
        row('2026-11-02 00:00:00'),
        row('2026-11-03 07:00:00', 'A(OTRO)'),
        row('2026-11-03 07:20:00', 'A(OTRO)'),
        row('2026-11-04 01:00:00', 'B(TERCERO)'),
        row('2026-11-04 23:00:00', 'B(TERCERO)')
      ].join('\n')
    );
    const result = analyzer.analyze(parsed, 'synthetic.csv', 1000);
    expect(result.summary.possibleDuplicatePunches).toBe(1);
    expect(result.days[0].issues.map((entry) => entry.code)).toContain('POSSIBLE_DUPLICATE');
    expect(result.days[2].issues.map((entry) => entry.code)).toContain('SHORT_INTERVAL');
    expect(result.days[3].issues.map((entry) => entry.code)).toContain('LONG_INTERVAL');
    expect(result.days[0].date).not.toBe(result.days[1].date);
  });

  it('clasifica jornadas sin inventar horas trabajadas y detecta repeticiones y noches', () => {
    const parsed = parser.parseText(
      [
        headers,
        row('2026-11-01 07:00:00'),
        row('2026-11-01 16:00:00'),
        row('2026-11-02 07:00:00'),
        row('2026-11-03 07:00:00'),
        row('2026-11-03 07:01:00'),
        row('2026-11-03 16:00:00'),
        row('2026-11-04 22:00:00'),
        row('2026-11-05 06:00:00')
      ].join('\n')
    );
    const result = analyzer.analyze(parsed, 'synthetic.csv', 1000);
    expect(result.days[0].status).toBe('INTERPRETABLE');
    expect(result.days[0].elapsedSeconds).toBe(9 * 3600);
    expect(result.days[0].estimatedWorkedSeconds).toBeNull();
    expect(result.days[1].status).toBe('INCOMPLETE');
    expect(result.days[1].lastPunch).toBeNull();
    expect(result.days[2].status).toBe('REVIEW_REQUIRED');
    expect(result.days[2].issues.map((entry) => entry.code)).toContain('POSSIBLE_DUPLICATE');
    expect(result.summary.possibleDuplicatePunches).toBe(1);
    expect(result.days[3].issues.map((entry) => entry.code)).toContain('POSSIBLE_OVERNIGHT_SHIFT');
    expect(result.days[4].relatedPunches.length).toBe(1);
    expect(durationLabel(176 * 3600 + 35 * 60)).toBe('176:35');
  });

  it('mantiene cuatro y cinco marcaciones como jornadas por revisar sin emparejar descansos', () => {
    const parsed = parser.parseText(
      [
        headers,
        row('2026-11-01 07:00:00'),
        row('2026-11-01 12:00:00'),
        row('2026-11-01 13:00:00'),
        row('2026-11-01 16:00:00'),
        row('2026-11-02 07:00:00'),
        row('2026-11-02 09:00:00'),
        row('2026-11-02 12:00:00'),
        row('2026-11-02 13:00:00'),
        row('2026-11-02 16:00:00')
      ].join('\n')
    );
    const result = analyzer.analyze(parsed, 'synthetic.csv', 1000);
    expect(result.days.map((day) => day.status)).toEqual(['REVIEW_REQUIRED', 'REVIEW_REQUIRED']);
    expect(result.days[0].issues.map((entry) => entry.code)).toContain('MULTIPLE_PUNCHES');
    expect(result.days[1].issues.map((entry) => entry.code)).toContain('ODD_PUNCH_COUNT');
    expect(result.days[0].estimatedWorkedSeconds).toBeNull();
    expect(result.summary.oddPunchCountDays).toBe(1);
  });

  it('no marca como duplicada una separación superior a 60 segundos', () => {
    const parsed = parser.parseText([headers, row('2026-11-01 07:00:00'), row('2026-11-01 07:01:01')].join('\n'));
    const result = analyzer.analyze(parsed, 'synthetic.csv', 1000);
    expect(result.summary.possibleDuplicatePunches).toBe(0);
    expect(result.days[0].issues.map((entry) => entry.code)).not.toContain('POSSIBLE_DUPLICATE');
  });

  it('genera semanas, quincenas y meses civiles, incluso febrero bisiesto', () => {
    expect(attendancePeriod('2026-11-04', 'week').dates).toEqual([
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-11-05',
      '2026-11-06',
      '2026-11-07',
      '2026-11-08'
    ]);
    expect(attendancePeriod('2024-02-20', 'half-month').end).toBe('2024-02-29');
    expect(attendancePeriod('2026-02-20', 'month').dates.length).toBe(28);
    expect(moveAttendancePeriod('2026-12-10', 'month', 1)).toBe('2027-01-01');
  });
});

describe('Attendance Control page', () => {
  const user$ = new BehaviorSubject<{ usuario: string } | null>({ usuario: 'admin' });
  const company = signal<{ MA04_Unidad: string } | null>({ MA04_Unidad: 'HOTEL1' });

  beforeEach(async () => {
    user$.next({ usuario: 'admin' });
    company.set({ MA04_Unidad: 'HOTEL1' });
    await TestBed.configureTestingModule({
      imports: [AttendanceControlPageComponent],
      providers: [
        { provide: AuthService, useValue: { currentUser$: user$.asObservable(), getCurrentUser: () => user$.value } },
        { provide: EmpresaContextService, useValue: { empresa: company.asReadonly() } }
      ]
    }).compileComponents();
  });

  it('muestra estado vacío e importa solo en memoria con filtros y períodos', async () => {
    const fixture = TestBed.createComponent(AttendanceControlPageComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    expect(fixture.nativeElement.textContent).toContain('No hay marcaciones importadas');
    const file = new File([[headers, row('2026-11-02 07:00:00'), row('2026-11-02 16:00:00')].join('\n')], 'synthetic.csv', {
      type: 'text/csv'
    });
    await page.importFile({ target: { files: [file], value: 'synthetic.csv' } } as unknown as Event);
    fixture.detectChanges();
    expect(page.result()?.summary.validPunches).toBe(2);
    expect(page.period()?.start).toBe('2026-11-02');
    expect(page.groups().length).toBe(1);
    page.statusFilter.set('REVIEW_REQUIRED');
    expect(page.groups().length).toBe(0);
    page.resetFilters();
    page.openDay(page.groups()[0].rows[0].employee, page.groups()[0].rows[0].cells[0]);
    expect(page.selectedDay()?.punchCount).toBe(2);
  });

  it('conserva la importación anterior si el reemplazo se cancela y la limpia al cambiar de empresa', async () => {
    const fixture = TestBed.createComponent(AttendanceControlPageComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    const file = new File([[headers, row('2026-11-02 07:00:00')].join('\n')], 'first.csv');
    await page.importFile({ target: { files: [file], value: 'first.csv' } } as unknown as Event);
    const alert = spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: false } as never);
    await page.importFile({ target: { files: [file], value: 'first.csv' } } as unknown as Event);
    expect(alert).toHaveBeenCalled();
    expect(page.result()?.summary.fileName).toBe('first.csv');
    company.set({ MA04_Unidad: 'HOTEL2' });
    fixture.detectChanges();
    expect(page.result()).toBeNull();
    await page.importFile({ target: { files: [file], value: 'first.csv' } } as unknown as Event);
    expect(page.result()).not.toBeNull();
    user$.next(null);
    expect(page.result()).toBeNull();
  });

  it('conserva la importación si el nuevo CSV es inválido y confirma antes de limpiar', async () => {
    const fixture = TestBed.createComponent(AttendanceControlPageComponent);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    const valid = new File([[headers, row('2026-11-02 07:00:00')].join('\n')], 'first.csv');
    await page.importFile({ target: { files: [valid], value: 'first.csv' } } as unknown as Event);
    const invalid = new File(['Fecha,Usuarios\n2026-11-03,x'], 'invalid.csv');
    await page.importFile({ target: { files: [invalid], value: 'invalid.csv' } } as unknown as Event);
    expect(page.result()?.summary.fileName).toBe('first.csv');
    expect(page.error()).toContain('Faltan columnas');
    spyOn(Swal, 'fire').and.resolveTo({ isConfirmed: true } as never);
    await page.clearImport();
    expect(page.result()).toBeNull();
  });
});
