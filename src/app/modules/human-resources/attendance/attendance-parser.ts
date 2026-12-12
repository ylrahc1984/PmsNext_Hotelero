import { Injectable } from '@angular/core';
import { parseDeviceTimestamp } from './attendance-date';
import { AttendanceIssue, AttendanceParsedFile, AttendancePunch, AttendanceRawRecord } from './attendance.models';

export const ATTENDANCE_IMPORT_LIMITS = { maxFileSizeBytes: 10 * 1024 * 1024, maxRecords: 100000 } as const;
export const BIOSTAR_FACE_EVENT = '1:N authentication succeeded (Face)';
const HEADERS = ['Fecha', 'Puertas', 'ID Dispositivo', 'Dispositivos', 'Grupo Usuario', 'Usuarios', 'Evento'] as const;

export class AttendanceImportError extends Error {}

export function presentationDepartment(raw: string): string {
  const normalized = raw.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
  if (!normalized) return 'Sin departamento';
  const labels: Record<string, string> = { salon: 'Salón', recepcion: 'Recepción', 'all users': 'All Users' };
  return labels[normalized] || normalized.replace(/(^|\s)\p{L}/gu, (part) => part.toLocaleUpperCase('es'));
}

interface CsvRow {
  cells: string[];
  rowNumber: number;
}

/** RFC-style quoted CSV fields, including escaped quotes and embedded line breaks. */
function readCsv(text: string): CsvRow[] {
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;
  let rowNumber = 1;
  let rowStart = 1;

  const finishRow = (): void => {
    cells.push(field);
    if (cells.some((cell) => cell.trim())) rows.push({ cells, rowNumber: rowStart });
    cells = [];
    field = '';
    closedQuote = false;
    rowStart = rowNumber + 1;
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        closedQuote = true;
      } else {
        field += char;
        if (char === '\n') rowNumber++;
      }
      continue;
    }
    if (char === '"') {
      if (field || closedQuote) throw new AttendanceImportError(`CSV inválido cerca de la fila ${rowStart}.`);
      quoted = true;
    } else if (char === ',') {
      cells.push(field);
      field = '';
      closedQuote = false;
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      finishRow();
      rowNumber++;
    } else {
      if (closedQuote && char !== ' ' && char !== '\t') throw new AttendanceImportError(`CSV inválido cerca de la fila ${rowStart}.`);
      if (!closedQuote) field += char;
    }
  }
  if (quoted) throw new AttendanceImportError(`Comillas sin cerrar cerca de la fila ${rowStart}.`);
  if (cells.length || field) finishRow();
  return rows;
}

@Injectable({ providedIn: 'root' })
export class AttendanceFileParserService {
  async parseFile(file: File): Promise<AttendanceParsedFile> {
    if (!file.name.toLocaleLowerCase().endsWith('.csv')) throw new AttendanceImportError('Seleccione un archivo .csv.');
    if (!file.size) throw new AttendanceImportError('El archivo está vacío.');
    if (file.size > ATTENDANCE_IMPORT_LIMITS.maxFileSizeBytes) throw new AttendanceImportError('El archivo supera el límite de 10 MB.');
    let content: string;
    try {
      content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    } catch {
      throw new AttendanceImportError('El archivo debe estar codificado en UTF-8.');
    }
    return this.parseText(content);
  }

  parseText(content: string): AttendanceParsedFile {
    const rows = readCsv(content.replace(/^\uFEFF/, ''));
    if (!rows.length) throw new AttendanceImportError('El archivo está vacío.');
    const headers = rows[0].cells.map((value) => value.trim());
    const missing = HEADERS.filter((header) => !headers.includes(header));
    if (missing.length) throw new AttendanceImportError(`Faltan columnas requeridas: ${missing.join(', ')}.`);
    if (rows.length === 1) throw new AttendanceImportError('El CSV no contiene registros.');
    if (rows.length - 1 > ATTENDANCE_IMPORT_LIMITS.maxRecords)
      throw new AttendanceImportError('El archivo supera el límite de 100 000 registros.');

    const rawRecords: AttendanceRawRecord[] = [];
    const punches: AttendancePunch[] = [];
    const issues: AttendanceIssue[] = [];
    const exactRecords = new Set<string>();
    let ignoredEvents = 0;
    let invalidRecords = 0;
    let exactDuplicateRecords = 0;
    let deviceTimeChangedEvents = 0;
    const value = (row: CsvRow, name: (typeof HEADERS)[number]): string => row.cells[headers.indexOf(name)]?.trim() ?? '';

    for (const row of rows.slice(1)) {
      if (row.cells.length !== headers.length) {
        invalidRecords++;
        issues.push({
          code: 'INVALID_ROW',
          severity: 'WARNING',
          message: `La fila ${row.rowNumber} tiene ${row.cells.length} columnas; se esperaban ${headers.length}.`,
          rowNumber: row.rowNumber
        });
        continue;
      }
      const raw: AttendanceRawRecord = {
        rowNumber: row.rowNumber,
        rawTimestamp: value(row, 'Fecha'),
        door: value(row, 'Puertas'),
        deviceId: value(row, 'ID Dispositivo'),
        deviceName: value(row, 'Dispositivos'),
        rawDepartment: value(row, 'Grupo Usuario'),
        rawUser: value(row, 'Usuarios'),
        eventType: value(row, 'Evento')
      };
      rawRecords.push(raw);
      if (raw.eventType !== BIOSTAR_FACE_EVENT) {
        ignoredEvents++;
        if (raw.eventType === 'Device time changed') {
          deviceTimeChangedEvents++;
          issues.push({
            code: 'DEVICE_TIME_CHANGED',
            severity: 'INFO',
            message: `El dispositivo reportó un cambio de hora en la fila ${row.rowNumber}.`,
            rowNumber: row.rowNumber
          });
        }
        continue;
      }
      const timestamp = parseDeviceTimestamp(raw.rawTimestamp);
      if (!timestamp) {
        invalidRecords++;
        issues.push({
          code: 'INVALID_TIMESTAMP',
          severity: 'WARNING',
          message: `Fecha u hora inválida en la fila ${row.rowNumber}.`,
          rowNumber: row.rowNumber
        });
        continue;
      }
      const user = /^([^()]+)\((.*)\)$/.exec(raw.rawUser);
      const employeeCode = user?.[1]?.trim() ?? '';
      const employeeName = user?.[2]?.trim() ?? '';
      if (!employeeCode || !employeeName) {
        invalidRecords++;
        issues.push({
          code: 'INVALID_EMPLOYEE',
          severity: 'WARNING',
          message: `Colaborador no identificable en la fila ${row.rowNumber}.`,
          rowNumber: row.rowNumber
        });
        continue;
      }
      const exactKey = HEADERS.map((name) => value(row, name)).join('\u001f');
      if (exactRecords.has(exactKey)) {
        exactDuplicateRecords++;
        issues.push({
          code: 'EXACT_DUPLICATE',
          severity: 'WARNING',
          message: `La fila ${row.rowNumber} duplica exactamente un registro anterior.`,
          rowNumber: row.rowNumber
        });
        continue;
      }
      exactRecords.add(exactKey);
      if (!raw.rawDepartment)
        issues.push({
          code: 'MISSING_DEPARTMENT',
          severity: 'WARNING',
          message: `Departamento vacío en la fila ${row.rowNumber}.`,
          rowNumber: row.rowNumber
        });
      const punch: AttendancePunch = {
        id: `row-${row.rowNumber}`,
        sourceRowNumber: row.rowNumber,
        employeeCode,
        employeeName,
        department: presentationDepartment(raw.rawDepartment),
        rawDepartment: raw.rawDepartment,
        timestamp: timestamp.timestamp,
        date: timestamp.date,
        time: timestamp.time,
        deviceId: raw.deviceId,
        deviceName: raw.deviceName,
        eventType: raw.eventType
      };
      punches.push(punch);
    }
    if (!punches.length) throw new AttendanceImportError('El archivo no contiene marcaciones faciales válidas para analizar.');
    return {
      rawRecords,
      punches,
      issues,
      totalRecords: rows.length - 1,
      ignoredEvents,
      invalidRecords,
      exactDuplicateRecords,
      deviceTimeChangedEvents
    };
  }
}
