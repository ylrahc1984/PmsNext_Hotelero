import { countedAttendanceSeconds } from './attendance-analyzer';
import { displayDate, parseDeviceTimestamp } from './attendance-date';
import { AttendanceDay, AttendanceEmployee, AttendanceImportResult, AttendancePunch } from './attendance.models';
import { AttendancePeriod, AttendancePeriodMode } from './attendance-period';

type XlsxModule = typeof import('xlsx-js-style');

export interface AttendanceExportRow {
  employee: AttendanceEmployee;
  days: (AttendanceDay | null)[];
  totalSeconds: number | null;
  excludedDays: number;
}

export interface AttendanceExportInput {
  result: AttendanceImportResult;
  period: AttendancePeriod;
  mode: AttendancePeriodMode;
  rows: AttendanceExportRow[];
  originalPunches: AttendancePunch[];
  punchEdits: ReadonlyMap<string, { excluded: boolean; time?: string }>;
  manualPunches: AttendancePunch[];
  filters: { department: string; employee: string; status: string };
}

const durationValue = (seconds: number | null): number | null => seconds === null ? null : seconds / 86400;
const punchKey = (punch: AttendancePunch): string => `${punch.employeeCode}\u001f${punch.date}`;
const dayKey = (day: AttendanceDay): string => `${day.employeeCode}\u001f${day.date}`;
const statusText = (status: AttendanceDay['status']): string => ({
  INTERPRETABLE: 'Interpretable', INCOMPLETE: 'Incompleta', REVIEW_REQUIRED: 'Por revisar', NO_RECORD: 'Sin marcaciones'
})[status];
const span = (first: AttendancePunch, last: AttendancePunch): number =>
  (parseDeviceTimestamp(last.timestamp)?.seconds ?? 0) - (parseDeviceTimestamp(first.timestamp)?.seconds ?? 0);

function makeSheet(
  XLSX: XlsxModule,
  title: string,
  input: AttendanceExportInput,
  headers: string[],
  data: (string | number | null)[][],
  widths: number[],
  durationColumns: number[],
  rowFills?: (row: number, column: number) => string | null
): import('xlsx-js-style').WorkSheet {
  const mode = { week: 'Semana', 'half-month': 'Quincena', month: 'Mes' }[input.mode];
  const selectedStatus = input.filters.status
    ? statusText(input.filters.status as AttendanceDay['status'])
    : 'Todos';
  const filters = `Departamento: ${input.filters.department || 'Todos'} · Colaborador: ${input.filters.employee || 'Todos'} · Estado para seleccionar colaboradores: ${selectedStatus}`;
  const sheet = XLSX.utils.aoa_to_sheet([
    [title],
    [`${mode}: ${displayDate(input.period.start)} al ${displayDate(input.period.end)}`],
    [`Archivo de origen: ${input.result.summary.fileName}`],
    [filters],
    ['Las duraciones son valores numéricos de Excel en formato [h]:mm:ss. Solo se suman jornadas interpretables o validadas.'],
    [],
    headers,
    ...data
  ]);
  const lastColumn = headers.length - 1;
  sheet['!merges'] = [0, 1, 2, 3, 4].map((row) => ({ s: { r: row, c: 0 }, e: { r: row, c: lastColumn } }));
  sheet['!cols'] = widths.map((wch) => ({ wch }));
  sheet['!rows'] = [{ hpt: 28 }, { hpt: 20 }, { hpt: 18 }, { hpt: 18 }, { hpt: 26 }, {}, { hpt: 28 }];
  if (data.length) sheet['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 6, c: 0 }, e: { r: 6 + data.length, c: lastColumn } }) };
  const baseFont = { name: 'Aptos', sz: 10, color: { rgb: '243447' } };
  for (let row = 0; row < 7 + data.length; row++) {
    for (let column = 0; column < headers.length; column++) {
      const address = XLSX.utils.encode_cell({ r: row, c: column });
      const cell = sheet[address];
      if (!cell) continue;
      const fill = rowFills && row >= 7 ? rowFills(row - 7, column) : null;
      cell.s = {
        font: row === 0
          ? { name: 'Aptos', sz: 16, bold: true, color: { rgb: 'FFFFFF' } }
          : row === 6
            ? { name: 'Aptos', sz: 10, bold: true, color: { rgb: 'FFFFFF' } }
            : row < 5
              ? { ...baseFont, italic: row === 4 }
              : baseFont,
        fill: { fgColor: { rgb: row === 0 ? '17365D' : row === 6 ? '28558B' : fill ?? (row % 2 ? 'FFFFFF' : 'F4F7FB') } },
        alignment: { vertical: 'center', wrapText: row === 4 || row === 6 },
        border: row >= 6 ? { bottom: { style: 'hair', color: { rgb: 'DCE5F0' } } } : undefined
      };
      if (row >= 7 && durationColumns.includes(column) && cell.t === 'n') cell.z = '[h]:mm:ss';
    }
  }
  return sheet;
}

export function buildAttendanceWorkbook(XLSX: XlsxModule, input: AttendanceExportInput): import('xlsx-js-style').WorkBook {
  const workbook = XLSX.utils.book_new();
  const originalByDay = new Map<string, AttendancePunch[]>();
  for (const punch of input.originalPunches) {
    const key = punchKey(punch);
    originalByDay.set(key, [...(originalByDay.get(key) ?? []), punch]);
  }
  const selectedCodes = new Set(input.rows.map((row) => row.employee.code));
  const calendarHeaders = ['Departamento', 'Código', 'Colaborador', ...input.period.dates.map((date) => displayDate(date)), 'Total computado', 'Jornadas sin sumar'];
  const calendarData = input.rows.map((row) => [
    row.employee.department,
    row.employee.code,
    row.employee.name,
    ...row.days.map((day) => day ? durationValue(countedAttendanceSeconds(day)) ?? 'Revisar' : null),
    durationValue(row.totalSeconds),
    row.excludedDays
  ]);
  const calendar = makeSheet(
    XLSX, 'Control de asistencia', input, calendarHeaders, calendarData,
    [22, 13, 34, ...input.period.dates.map(() => 15), 19, 20],
    [...input.period.dates.map((_, index) => index + 3), input.period.dates.length + 3],
    (rowIndex, column) => {
      if (column < 3 || column >= input.period.dates.length + 3) return null;
      const day = input.rows[rowIndex].days[column - 3];
      return day?.status === 'REVIEW_REQUIRED' ? 'FFF0D2' : day?.status === 'INCOMPLETE' ? 'FCE9EB' : day ? 'E7F5EB' : null;
    }
  );
  XLSX.utils.book_append_sheet(workbook, calendar, 'Calendario');

  const dayHeaders = [
    'Departamento', 'Código', 'Colaborador', 'Fecha', 'Estado', 'Marcas originales', 'Marcas activas',
    'Primera', 'Última', 'Tiempo transcurrido', 'Tramo 1', 'Intervalo excluido', 'Tramo 2',
    'Horas computadas', 'Validación', 'Marcas originales (hora y fila)', 'Marcas aplicadas', 'Incidencias pendientes', 'Ajustes'
  ];
  const dayRows = input.rows.flatMap((row) => row.days.filter((day): day is AttendanceDay => !!day).map((day) => {
    const originals = originalByDay.get(dayKey(day)) ?? [];
    const split = day.punchCount === 4 ? day.punches : null;
    const activeIssues = day.issues.filter((entry) =>
      !(day.confirmedWorkedSeconds !== null && (entry.code === 'MULTIPLE_PUNCHES' || entry.code === 'LONG_INTERVAL')) &&
      !(day.confirmedLongInterval && entry.code === 'LONG_INTERVAL')
    );
    const adjustments = originals.filter((punch) => input.punchEdits.has(punch.id)).length +
      day.punches.filter((punch) => !!punch.manualRole).length;
    return [
      day.department, day.employeeCode, day.employeeName, displayDate(day.date), statusText(day.status),
      originals.length, day.punchCount, day.firstPunch, day.lastPunch, durationValue(day.elapsedSeconds),
      split ? durationValue(span(split[0], split[1])) : null,
      split ? durationValue(span(split[1], split[2])) : null,
      split ? durationValue(span(split[2], split[3])) : null,
      durationValue(countedAttendanceSeconds(day)),
      day.confirmedWorkedSeconds !== null ? 'Horario partido confirmado' : day.confirmedLongInterval ? 'Jornada extensa validada' : '—',
      originals.map((punch) => `${punch.time} (fila ${punch.sourceRowNumber})`).join(' | '),
      day.punches.map((punch) => `${punch.time}${punch.manualRole ? ` (${punch.manualRole === 'ENTRY' ? 'ingreso manual' : 'salida manual'})` : ''}`).join(' | '),
      activeIssues.map((entry) => entry.message).join(' | '), adjustments ? `${adjustments} ajuste(s)` : '—'
    ];
  }));
  const daySheet = makeSheet(
    XLSX, 'Detalle de jornadas', input, dayHeaders, dayRows,
    [22, 13, 32, 14, 17, 18, 17, 13, 13, 20, 16, 19, 16, 20, 29, 44, 44, 60, 16],
    [9, 10, 11, 12, 13],
    (rowIndex) => dayRows[rowIndex][4] === 'Por revisar' ? 'FFF9EA' : dayRows[rowIndex][4] === 'Incompleta' ? 'FFF1F2' : null
  );
  XLSX.utils.book_append_sheet(workbook, daySheet, 'Jornadas');

  const punchHeaders = ['Departamento', 'Código', 'Colaborador', 'Fecha', 'Origen', 'Tipo manual', 'Hora original', 'Hora aplicada', 'Estado', 'Fila CSV', 'Dispositivo', 'Grupo original'];
  const punchRows = [...input.originalPunches, ...input.manualPunches]
    .filter((punch) => selectedCodes.has(punch.employeeCode) && punch.date >= input.period.start && punch.date <= input.period.end)
    .sort((a, b) => a.employeeCode.localeCompare(b.employeeCode) || a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
    .map((punch) => {
      const edit = input.punchEdits.get(punch.id);
      return [
        punch.department, punch.employeeCode, punch.employeeName, displayDate(punch.date),
        punch.manualRole ? 'Asignada manualmente' : 'CSV original',
        punch.manualRole === 'ENTRY' ? 'Ingreso' : punch.manualRole === 'EXIT' ? 'Salida' : '',
        punch.manualRole ? '' : punch.time, edit?.excluded ? '' : edit?.time ?? punch.time,
        edit?.excluded ? 'Excluida' : edit?.time ? 'Hora corregida' : punch.manualRole ? 'Asignada' : 'Original',
        punch.manualRole ? '' : punch.sourceRowNumber, punch.deviceName || punch.deviceId, punch.rawDepartment
      ];
    });
  const punchSheet = makeSheet(
    XLSX, 'Auditoría de marcaciones', input, punchHeaders, punchRows,
    [22, 13, 32, 14, 24, 16, 17, 17, 18, 12, 36, 24], [],
    (rowIndex) => punchRows[rowIndex][8] === 'Excluida' ? 'FFF0D2' : punchRows[rowIndex][8] === 'Asignada' ? 'E7F5EB' : null
  );
  XLSX.utils.book_append_sheet(workbook, punchSheet, 'Marcaciones');
  return workbook;
}

export function attendanceExportFileName(input: AttendanceExportInput): string {
  const mode = { week: 'semana', 'half-month': 'quincena', month: 'mes' }[input.mode];
  return `asistencia_${mode}_${input.period.start}_${input.period.end}.xlsx`;
}
