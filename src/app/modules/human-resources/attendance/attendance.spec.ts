import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import Swal from 'sweetalert2';
import { AuthService } from 'src/app/core/services/auth.service';
import { EmpresaContextService } from 'src/app/core/services/empresa-context.service';
import { AttendanceAnalyzerService } from './attendance-analyzer';
import { AttendanceControlPageComponent } from './attendance-control-page.component';
import { buildAttendanceWorkbook } from './attendance-export';
import { AttendanceDraftStore } from './attendance-draft-store';
import { durationLabel, durationLabelExact, parseDeviceTimestamp } from './attendance-date';
import { AttendanceFileParserService, AttendanceImportError, BIOSTAR_FACE_EVENT } from './attendance-parser';
import { attendancePeriod, moveAttendancePeriod } from './attendance-period';

const headers = 'Fecha,Puertas,ID Dispositivo,Dispositivos,Grupo Usuario,Usuarios,Evento';
const row = (date: string, user = '0025(ANA MARÍA (MORA))', department = 'Limpieza', event = BIOSTAR_FACE_EVENT): string =>
  `${date},,F2,FaceStation F2,${department},${user},${event}`;

describe('Attendance Control V1', () => {
  const parser = new AttendanceFileParserService();
  const analyzer = new AttendanceAnalyzerService();

  it('guarda, actualiza y elimina un borrador en IndexedDB', async () => {
    const store = new AttendanceDraftStore();
    const scope = `test-${Date.now()}-${Math.random()}`;
    const parsed = parser.parseText([headers, row('2026-11-02 08:00:00')].join('\n'));
    const source = { parsed, fileName: 'borrador.csv', fileSize: 123 };
    const state = {
      version: 1 as const, punchEdits: [] as [string, { excluded: boolean; time?: string }][], manualPunches: [],
      nextManualPunchId: 1, confirmations: [], mode: 'week' as const, reference: '2026-11-02',
      departmentFilter: '', employeeFilter: '', statusFilter: '' as const, collapsedDepartments: [],
      summaryOpen: false, selectedDayKey: null
    };
    try {
      await store.replace(scope, source, state);
      expect((await store.load(scope))?.source.parsed.punches.length).toBe(1);
      expect(await store.load(`${scope}-otra-unidad`)).toBeNull();
      await store.saveState(scope, { ...state, mode: 'month' });
      expect((await store.load(scope))?.state.mode).toBe('month');
    } finally {
      await store.clear(scope);
    }
    expect(await store.load(scope)).toBeNull();
  });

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
    expect(durationLabelExact(176 * 3600 + 35 * 60 + 42)).toBe('176:35:42');
  });

  it('propone dos tramos para cuatro marcaciones y deja cinco por revisar', () => {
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
    expect(result.days[0].estimatedWorkedSeconds).toBe(8 * 3600);
    expect(result.days[0].confirmedWorkedSeconds).toBeNull();
    expect(result.days[1].estimatedWorkedSeconds).toBeNull();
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

  it('exporta duraciones numéricas y el ancho correcto para semana, quincena y mes', async () => {
    const XLSX = await import('xlsx-js-style');
    const parsed = parser.parseText([
      headers,
      row('2026-11-02 08:00:00'),
      row('2026-11-02 17:30:15')
    ].join('\n'));
    const result = analyzer.analyze(parsed, 'prueba.csv', 1000);
    for (const mode of ['week', 'half-month', 'month'] as const) {
      const period = attendancePeriod('2026-11-02', mode);
      const days = period.dates.map((date) => result.days.find((day) => day.date === date) ?? null);
      const workbook = buildAttendanceWorkbook(XLSX, {
        result, period, mode,
        rows: [{ employee: result.employees[0], days, totalSeconds: result.days[0].elapsedSeconds, excludedDays: 0 }],
        originalPunches: result.punches,
        punchEdits: new Map(), manualPunches: [],
        filters: { department: '', employee: '', status: '' }
      });
      expect(workbook.SheetNames).toEqual(['Calendario', 'Jornadas', 'Marcaciones']);
      const calendar = workbook.Sheets['Calendario'];
      const totalCell = calendar[XLSX.utils.encode_cell({ r: 7, c: period.dates.length + 3 })];
      expect(totalCell.v).toBeCloseTo((9 * 3600 + 30 * 60 + 15) / 86400, 10);
      expect(totalCell.z).toBe('[h]:mm:ss');
      const exportedRows = XLSX.utils.sheet_to_json(calendar, { header: 1, raw: true }) as unknown[][];
      expect(exportedRows[6].length).toBe(period.dates.length + 5);
      const saved = XLSX.read(XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }), { type: 'array' });
      expect(saved.SheetNames).toEqual(workbook.SheetNames);
    }
  });

  it('muestra en el Excel la marca excluida y las horas realmente computadas', async () => {
    const XLSX = await import('xlsx-js-style');
    const parsed = parser.parseText([
      headers,
      row('2026-11-04 13:36:29'),
      row('2026-11-04 13:36:33'),
      row('2026-11-04 20:22:51')
    ].join('\n'));
    const excluded = parsed.punches.find((punch) => punch.time === '13:36:33')!;
    const result = analyzer.analyze({ ...parsed, punches: parsed.punches.filter((punch) => punch.id !== excluded.id) }, 'ajustado.csv', 1000);
    const period = attendancePeriod('2026-11-04', 'week');
    const workbook = buildAttendanceWorkbook(XLSX, {
      result, period, mode: 'week',
      rows: [{
        employee: result.employees[0],
        days: period.dates.map((date) => result.days.find((day) => day.date === date) ?? null),
        totalSeconds: result.days[0].elapsedSeconds, excludedDays: 0
      }],
      originalPunches: parsed.punches,
      punchEdits: new Map([[excluded.id, { excluded: true }]]), manualPunches: [],
      filters: { department: 'Limpieza', employee: '', status: '' }
    });
    const jornadas = XLSX.utils.sheet_to_json(workbook.Sheets['Jornadas'], { header: 1, raw: true }) as unknown[][];
    expect(jornadas[7][5]).toBe(3);
    expect(jornadas[7][6]).toBe(2);
    expect(jornadas[7][13]).toBeCloseTo((6 * 3600 + 46 * 60 + 22) / 86400, 10);
    const marcaciones = XLSX.utils.sheet_to_json(workbook.Sheets['Marcaciones'], { header: 1, raw: true, defval: '' }) as unknown[][];
    expect(marcaciones.some((row) => row[7] === '' && row[8] === 'Excluida')).toBeTrue();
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
        { provide: EmpresaContextService, useValue: { empresa: company.asReadonly() } },
        { provide: AttendanceDraftStore, useValue: {
          load: async () => null,
          replace: async () => undefined,
          saveState: async () => undefined,
          clear: async () => undefined
        } }
      ]
    }).compileComponents();
  });

  it('restaura tras recrear la página la importación, ajustes, confirmaciones y período', async () => {
    const store = TestBed.inject(AttendanceDraftStore);
    let saved: Awaited<ReturnType<AttendanceDraftStore['load']>> = null;
    store.load = async () => saved;
    store.replace = async (_scope, source, state) => { saved = { source, state }; };
    store.saveState = async (_scope, state) => { if (saved) saved = { ...saved, state }; };
    store.clear = async () => { saved = null; };
    const firstFixture = TestBed.createComponent(AttendanceControlPageComponent);
    firstFixture.detectChanges();
    const first = firstFixture.componentInstance;
    const file = new File([[
      headers,
      row('2026-11-07 05:06:10'), row('2026-11-07 13:36:41'),
      row('2026-11-07 16:51:08'), row('2026-11-07 21:13:20'),
      row('2026-11-08 13:36:29'), row('2026-11-08 13:36:33'), row('2026-11-08 20:22:51')
    ].join('\n')], 'persistente.csv');
    await first.importFile({ target: { files: [file], value: 'persistente.csv' } } as unknown as Event);
    const duplicate = first.result()!.days[1].punches[1];
    first.togglePunch(first.result()!.days[1], duplicate);
    first.confirmSplitShift(first.result()!.days[0]);
    first.mode.set('month');
    first.departmentFilter.set('Limpieza');
    firstFixture.detectChanges();
    await firstFixture.whenStable();
    expect(saved?.state.confirmations.length).toBe(1);
    firstFixture.destroy();
    const nextFixture = TestBed.createComponent(AttendanceControlPageComponent);
    nextFixture.detectChanges();
    await nextFixture.whenStable();
    const restored = nextFixture.componentInstance;
    expect(restored.result()?.summary.fileName).toBe('persistente.csv');
    expect(restored.punchEdit(duplicate)?.excluded).toBeTrue();
    expect(restored.result()?.days[0].confirmedWorkedSeconds).toBe(12 * 3600 + 52 * 60 + 43);
    expect(restored.mode()).toBe('month');
    expect(restored.departmentFilter()).toBe('Limpieza');
  });

  it('valida dos marcas de una jornada extensa y suma sus horas exactas', async () => {
    const fixture = TestBed.createComponent(AttendanceControlPageComponent);
    const page = fixture.componentInstance;
    const file = new File([[
      headers,
      row('2026-11-07 05:08:04', '1361(MARLEN VANESA)', 'Cocina'),
      row('2026-11-07 21:54:53', '1361(MARLEN VANESA)', 'Cocina')
    ].join('\n')], 'extensa.csv');
    await page.importFile({ target: { files: [file], value: 'extensa.csv' } } as unknown as Event);
    const day = page.result()!.days[0];
    expect(day.status).toBe('REVIEW_REQUIRED');
    expect(day.elapsedSeconds).toBe(16 * 3600 + 46 * 60 + 49);
    expect(page.groups()[0].rows[0].totalSeconds).toBeNull();
    page.confirmLongInterval(day);
    expect(page.selectedDay()?.status).toBe('INTERPRETABLE');
    expect(page.selectedDay()?.confirmedLongInterval).toBeTrue();
    expect(page.groups()[0].rows[0].totalSeconds).toBe(day.elapsedSeconds);
    expect(page.visibleIssues(page.selectedDay()!)).toEqual([]);
    page.revokeLongInterval(page.selectedDay()!);
    expect(page.selectedDay()?.status).toBe('REVIEW_REQUIRED');
    expect(page.groups()[0].rows[0].totalSeconds).toBeNull();
  });

  it('excluye y restaura una marca repetida sin perder el registro original ni el recálculo', async () => {
    const fixture = TestBed.createComponent(AttendanceControlPageComponent);
    const page = fixture.componentInstance;
    const file = new File([[
      headers,
      row('2026-11-04 13:36:29', '1369(Giovanni Romero García)', 'Cocina'),
      row('2026-11-04 13:36:33', '1369(Giovanni Romero García)', 'Cocina'),
      row('2026-11-04 20:22:51', '1369(Giovanni Romero García)', 'Cocina')
    ].join('\n')], 'repetida.csv');
    await page.importFile({ target: { files: [file], value: 'repetida.csv' } } as unknown as Event);
    const initial = page.result()!.days[0];
    const repeated = initial.punches[1];
    expect(initial.status).toBe('REVIEW_REQUIRED');
    page.togglePunch(initial, repeated);
    const corrected = page.selectedDay()!;
    expect(corrected.punchCount).toBe(2);
    expect(corrected.status).toBe('INTERPRETABLE');
    expect(corrected.elapsedSeconds).toBe(6 * 3600 + 46 * 60 + 22);
    expect(page.originalPunches(corrected).length).toBe(3);
    expect(page.punchEdit(repeated)?.excluded).toBeTrue();
    expect(page.hasDayAdjustment(corrected)).toBeTrue();
    expect(page.groups()[0].rows[0].totalSeconds).toBe(corrected.elapsedSeconds);
    page.togglePunch(corrected, corrected.punches[0]);
    expect(page.selectedDay()?.punchCount).toBe(1);
    page.togglePunch(page.selectedDay()!, corrected.punches[1]);
    expect(page.selectedDay()?.punchCount).toBe(1);
    expect(page.punchEditError()).toContain('al menos una');
    page.togglePunch(page.selectedDay()!, corrected.punches[0]);
    page.togglePunch(corrected, repeated);
    expect(page.selectedDay()?.status).toBe('REVIEW_REQUIRED');
    expect(page.selectedDay()?.punchCount).toBe(3);
    expect(page.hasDayAdjustment(page.selectedDay()!)).toBeFalse();
  });

  it('corrige una hora local y permite restaurar el valor importado', async () => {
    const fixture = TestBed.createComponent(AttendanceControlPageComponent);
    const page = fixture.componentInstance;
    const file = new File([[
      headers,
      row('2026-11-04 13:36:29'),
      row('2026-11-04 20:22:51')
    ].join('\n')], 'hora.csv');
    await page.importFile({ target: { files: [file], value: 'hora.csv' } } as unknown as Event);
    const first = page.result()!.days[0].punches[0];
    page.startPunchTimeEdit(first);
    page.editedPunchTime.set('25:00:00');
    page.savePunchTime(page.result()!.days[0], first);
    expect(page.punchEditError()).toContain('hora válida');
    expect(page.result()!.days[0].elapsedSeconds).toBe(6 * 3600 + 46 * 60 + 22);
    page.editedPunchTime.set('13:30:00');
    page.savePunchTime(page.result()!.days[0], first);
    expect(page.selectedDay()?.elapsedSeconds).toBe(6 * 3600 + 52 * 60 + 51);
    expect(page.originalPunches(page.selectedDay()!)[0].time).toBe('13:36:29');
    const last = page.originalPunches(page.selectedDay()!)[1];
    page.startPunchTimeEdit(last);
    page.editedPunchTime.set('20:30:00');
    page.savePunchTime(page.selectedDay()!, last);
    expect(page.selectedDay()?.elapsedSeconds).toBe(7 * 3600);
    page.restorePunchTime(page.selectedDay()!, first);
    expect(page.selectedDay()?.elapsedSeconds).toBe(6 * 3600 + 53 * 60 + 31);
    page.restorePunchTime(page.selectedDay()!, last);
    expect(page.selectedDay()?.elapsedSeconds).toBe(6 * 3600 + 46 * 60 + 22);
  });

  it('asigna un ingreso o una salida faltante sin alterar la marca original', async () => {
    const fixture = TestBed.createComponent(AttendanceControlPageComponent);
    const page = fixture.componentInstance;
    const file = new File([[
      headers,
      row('2026-11-06 22:13:03', '1384(SEBASTIAN MORENO SALAZAR)', 'Cocina')
    ].join('\n')], 'incompleta.csv');
    await page.importFile({ target: { files: [file], value: 'incompleta.csv' } } as unknown as Event);
    const original = page.result()!.days[0];
    expect(original.status).toBe('INCOMPLETE');
    page.manualRole.set('ENTRY');
    page.manualTime.set('13:30:00');
    page.addManualPunch(original);
    expect(page.selectedDay()?.status).toBe('INTERPRETABLE');
    expect(page.selectedDay()?.elapsedSeconds).toBe(8 * 3600 + 43 * 60 + 3);
    expect(page.originalPunches(page.selectedDay()!).map((punch) => punch.time)).toEqual(['22:13:03']);
    expect(page.manualPunchCount()).toBe(1);
    const assigned = page.dayManualPunches(page.selectedDay()!)[0];
    page.removeManualPunch(page.selectedDay()!, assigned);
    expect(page.selectedDay()?.status).toBe('INCOMPLETE');
    page.manualRole.set('EXIT');
    page.manualTime.set('23:00:00');
    page.addManualPunch(page.selectedDay()!);
    expect(page.selectedDay()?.elapsedSeconds).toBe(46 * 60 + 57);
  });

  it('permite asignar ingreso y salida en un día sin marcas originales del período', async () => {
    const fixture = TestBed.createComponent(AttendanceControlPageComponent);
    const page = fixture.componentInstance;
    const file = new File([[
      headers,
      row('2026-11-02 08:00:00'),
      row('2026-11-02 16:00:00'),
      row('2026-11-04 08:00:00'),
      row('2026-11-04 16:00:00')
    ].join('\n')], 'faltante.csv');
    await page.importFile({ target: { files: [file], value: 'faltante.csv' } } as unknown as Event);
    const calendarRow = page.groups()[0].rows[0];
    page.openDay(calendarRow.employee, calendarRow.cells.find((cell) => cell.date === '2026-11-03')!);
    expect(page.selectedDay()?.status).toBe('NO_RECORD');
    page.manualRole.set('ENTRY');
    page.manualTime.set('08:30:00');
    page.addManualPunch(page.selectedDay()!);
    expect(page.selectedDay()?.status).toBe('INCOMPLETE');
    page.manualRole.set('EXIT');
    page.manualTime.set('16:30:00');
    page.addManualPunch(page.selectedDay()!);
    expect(page.selectedDay()?.status).toBe('INTERPRETABLE');
    expect(page.selectedDay()?.elapsedSeconds).toBe(8 * 3600);
    expect(page.originalPunches(page.selectedDay()!)).toEqual([]);
  });

  it('suma un horario partido solo después de confirmarlo y permite deshacerlo', () => {
    const fixture = TestBed.createComponent(AttendanceControlPageComponent);
    const page = fixture.componentInstance;
    const parsed = new AttendanceFileParserService().parseText([
      headers,
      row('2026-11-07 05:06:10'),
      row('2026-11-07 13:36:41'),
      row('2026-11-07 16:51:08'),
      row('2026-11-07 21:13:20'),
      row('2026-11-08 05:13:59'),
      row('2026-11-08 13:04:00')
    ].join('\n'));
    page.result.set(new AttendanceAnalyzerService().analyze(parsed, 'split.csv', 1000));
    page.reference.set('2026-11-07');
    const day = page.result()!.days[0];
    expect(day.elapsedSeconds).toBe(16 * 3600 + 7 * 60 + 10);
    expect(day.estimatedWorkedSeconds).toBe(12 * 3600 + 52 * 60 + 43);
    expect(day.issues.map((entry) => entry.code)).not.toContain('POSSIBLE_OVERNIGHT_SHIFT');
    expect(page.groups()[0].rows[0].totalSeconds).toBe(7 * 3600 + 50 * 60 + 1);
    expect(page.groups()[0].rows[0].excludedDays).toBe(1);
    page.confirmSplitShift(day);
    expect(page.groups()[0].rows[0].totalSeconds).toBe(day.estimatedWorkedSeconds! + 7 * 3600 + 50 * 60 + 1);
    expect(page.groups()[0].rows[0].excludedDays).toBe(0);
    expect(page.selectedDay()?.status).toBe('INTERPRETABLE');
    expect(page.selectedDay()?.confirmedWorkedSeconds).toBe(day.estimatedWorkedSeconds);
    page.revokeSplitShift(page.selectedDay()!);
    expect(page.groups()[0].rows[0].totalSeconds).toBe(7 * 3600 + 50 * 60 + 1);
    expect(page.groups()[0].rows[0].excludedDays).toBe(1);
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
