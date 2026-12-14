import { Injectable } from '@angular/core';
import { addCivilDays, civilDaysBetween, parseDeviceTimestamp } from './attendance-date';
import {
  AttendanceDay,
  AttendanceEmployee,
  AttendanceImportResult,
  AttendanceIssue,
  AttendanceParsedFile,
  AttendancePunch
} from './attendance.models';

export const ATTENDANCE_ANALYSIS_CONFIG = {
  possibleDuplicateThresholdSeconds: 60,
  shortIntervalThresholdSeconds: 3600,
  longIntervalThresholdSeconds: 57600,
  overnightStartSeconds: 20 * 3600,
  overnightEndSeconds: 8 * 3600,
  overnightMaxGapSeconds: 16 * 3600
} as const;

const secondsOf = (punch: AttendancePunch): number => parseDeviceTimestamp(punch.timestamp)?.seconds ?? 0;
export const countedAttendanceSeconds = (day: AttendanceDay | null): number | null =>
  day ? day.confirmedWorkedSeconds ?? (day.confirmedLongInterval || day.status === 'INTERPRETABLE' ? day.elapsedSeconds : null) : null;
const issue = (code: AttendanceIssue['code'], message: string, relatedPunchIds?: string[]): AttendanceIssue => ({
  code,
  severity: 'WARNING',
  message,
  relatedPunchIds
});

@Injectable({ providedIn: 'root' })
export class AttendanceAnalyzerService {
  analyze(parsed: AttendanceParsedFile, fileName: string, fileSize: number): AttendanceImportResult {
    const punches = [...parsed.punches].sort((a, b) => a.timestamp.localeCompare(b.timestamp) || a.sourceRowNumber - b.sourceRowNumber);
    const employeeMap = new Map<
      string,
      { names: Set<string>; departments: Set<string>; latest: AttendancePunch; latestValidDepartment: string | null }
    >();
    const dayMap = new Map<string, AttendancePunch[]>();
    const employeePunches = new Map<string, AttendancePunch[]>();
    const issues = [...parsed.issues];
    for (const punch of punches) {
      const employee = employeeMap.get(punch.employeeCode);
      if (employee) {
        employee.names.add(punch.employeeName);
        employee.departments.add(punch.department);
        employee.latest = punch;
        if (punch.rawDepartment) employee.latestValidDepartment = punch.department;
      } else {
        employeeMap.set(punch.employeeCode, {
          names: new Set([punch.employeeName]),
          departments: new Set([punch.department]),
          latest: punch,
          latestValidDepartment: punch.rawDepartment ? punch.department : null
        });
      }
      const key = `${punch.employeeCode}\u001f${punch.date}`;
      const employeeEvents = employeePunches.get(punch.employeeCode) ?? [];
      employeeEvents.push(punch);
      employeePunches.set(punch.employeeCode, employeeEvents);
      const dayPunches = dayMap.get(key) ?? [];
      dayPunches.push(punch);
      dayMap.set(key, dayPunches);
    }

    const employees: AttendanceEmployee[] = [...employeeMap.entries()]
      .map(([code, details]) => {
        const observedDepartments = [...details.departments].sort((a, b) => a.localeCompare(b, 'es'));
        const hasDepartmentConflict = observedDepartments.filter((department) => department !== 'Sin departamento').length > 1;
        const hasNameConflict = details.names.size > 1;
        if (hasDepartmentConflict) issues.push(issue('DEPARTMENT_CONFLICT', `El código ${code} aparece en varios departamentos.`));
        if (hasNameConflict) issues.push(issue('EMPLOYEE_NAME_CONFLICT', `El código ${code} aparece con nombres diferentes.`));
        return {
          code,
          name: details.latest.employeeName,
          department: details.latestValidDepartment ?? 'Sin departamento',
          observedDepartments,
          hasDepartmentConflict,
          hasNameConflict
        };
      })
      .sort((a, b) => a.department.localeCompare(b.department, 'es') || a.name.localeCompare(b.name, 'es') || a.code.localeCompare(b.code));
    const employeesByCode = new Map(employees.map((employee) => [employee.code, employee]));
    let possibleDuplicatePunches = 0;

    const days: AttendanceDay[] = [...dayMap.entries()]
      .map(([key, dayPunches]): AttendanceDay => {
        const [employeeCode, date] = key.split('\u001f');
        const employee = employeesByCode.get(employeeCode)!;
        const dayIssues: AttendanceIssue[] = [];
        const punchCount = dayPunches.length;
        const firstPunch = dayPunches[0]?.time ?? null;
        const lastPunch = punchCount > 1 ? dayPunches[punchCount - 1].time : null;
        const elapsedSeconds = punchCount > 1 ? secondsOf(dayPunches[punchCount - 1]) - secondsOf(dayPunches[0]) : null;
        const splitShiftCandidate = punchCount === 4 && dayPunches.every((punch, index) =>
          index === 0 || secondsOf(punch) - secondsOf(dayPunches[index - 1]) > ATTENDANCE_ANALYSIS_CONFIG.possibleDuplicateThresholdSeconds
        );
        const estimatedWorkedSeconds = splitShiftCandidate
          ? secondsOf(dayPunches[1]) - secondsOf(dayPunches[0]) + secondsOf(dayPunches[3]) - secondsOf(dayPunches[2])
          : null;
        if (punchCount === 1) dayIssues.push(issue('SINGLE_PUNCH', 'Solo existe una marcación; no se puede inferir la salida.'));
        if (punchCount > 2) dayIssues.push(issue('MULTIPLE_PUNCHES', `Se registraron ${punchCount} marcaciones; revise su significado.`));
        if (punchCount > 1 && punchCount % 2 === 1) dayIssues.push(issue('ODD_PUNCH_COUNT', 'La cantidad de marcaciones es impar.'));
        if (elapsedSeconds !== null && elapsedSeconds < ATTENDANCE_ANALYSIS_CONFIG.shortIntervalThresholdSeconds)
          dayIssues.push(issue('SHORT_INTERVAL', 'El tiempo entre primera y última marcación es inferior a una hora.'));
        if (elapsedSeconds !== null && elapsedSeconds > ATTENDANCE_ANALYSIS_CONFIG.longIntervalThresholdSeconds)
          dayIssues.push(issue('LONG_INTERVAL', 'El tiempo entre primera y última marcación supera dieciséis horas.'));
        for (let i = 1; i < dayPunches.length; i++) {
          const gap = secondsOf(dayPunches[i]) - secondsOf(dayPunches[i - 1]);
          if (gap >= 0 && gap <= ATTENDANCE_ANALYSIS_CONFIG.possibleDuplicateThresholdSeconds) {
            possibleDuplicatePunches++;
            dayIssues.push(
              issue('POSSIBLE_DUPLICATE', 'Dos marcaciones consecutivas están separadas por 60 segundos o menos.', [
                dayPunches[i - 1].id,
                dayPunches[i].id
              ])
            );
          }
        }
        if (employee.hasDepartmentConflict)
          dayIssues.push(issue('DEPARTMENT_CONFLICT', 'El colaborador aparece en varios departamentos durante la importación.'));
        if (employee.hasNameConflict)
          dayIssues.push(issue('EMPLOYEE_NAME_CONFLICT', 'El código del colaborador aparece con nombres diferentes.'));
        if (dayPunches.some((punch) => !punch.rawDepartment))
          dayIssues.push(issue('MISSING_DEPARTMENT', 'Una marcación no tiene departamento de origen.'));
        return {
          employeeCode,
          employeeName: employee.name,
          department: employee.department,
          date,
          punches: dayPunches,
          punchCount,
          firstPunch,
          lastPunch,
          elapsedSeconds,
          estimatedWorkedSeconds,
          confirmedWorkedSeconds: null,
          confirmedLongInterval: false,
          status: punchCount === 1 ? 'INCOMPLETE' : dayIssues.length ? 'REVIEW_REQUIRED' : 'INTERPRETABLE',
          issues: dayIssues,
          relatedPunches: []
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.employeeCode.localeCompare(b.employeeCode));

    const daysByKey = new Map(days.map((day) => [`${day.employeeCode}\u001f${day.date}`, day]));
    for (const employeeEvents of employeePunches.values()) {
      for (let i = 1; i < employeeEvents.length; i++) {
        const previous = employeeEvents[i - 1];
        const current = employeeEvents[i];
        if (previous.date === current.date || civilDaysBetween(previous.date, current.date) !== 1) continue;
        const gap = 86400 - secondsOf(previous) + secondsOf(current);
        if (gap > ATTENDANCE_ANALYSIS_CONFIG.possibleDuplicateThresholdSeconds) continue;
        possibleDuplicatePunches++;
        const warning = issue('POSSIBLE_DUPLICATE', 'Marcaciones consecutivas de días distintos están separadas por 60 segundos o menos.', [
          previous.id,
          current.id
        ]);
        for (const event of [previous, current]) {
          const day = daysByKey.get(`${event.employeeCode}\u001f${event.date}`)!;
          day.issues.push(warning);
          if (day.status === 'INTERPRETABLE') day.status = 'REVIEW_REQUIRED';
        }
      }
    }
    for (const day of days) {
      const next = daysByKey.get(`${day.employeeCode}\u001f${addCivilDays(day.date, 1)}`);
      if (!next) continue;
      if (day.punchCount % 2 === 0 || next.punchCount % 2 === 0) continue;
      const last = day.punches[day.punches.length - 1];
      const first = next.punches[0];
      const gap = 86400 - secondsOf(last) + secondsOf(first);
      if (
        secondsOf(last) >= ATTENDANCE_ANALYSIS_CONFIG.overnightStartSeconds &&
        secondsOf(first) <= ATTENDANCE_ANALYSIS_CONFIG.overnightEndSeconds &&
        gap <= ATTENDANCE_ANALYSIS_CONFIG.overnightMaxGapSeconds
      ) {
        const overnightIssue = issue(
          'POSSIBLE_OVERNIGHT_SHIFT',
          'Hay marcaciones nocturnas relacionadas en días consecutivos; se requiere revisión.',
          [last.id, first.id]
        );
        day.issues.push(overnightIssue);
        next.issues.push(overnightIssue);
        day.relatedPunches.push(first);
        next.relatedPunches.push(last);
        if (day.status === 'INTERPRETABLE') day.status = 'REVIEW_REQUIRED';
        if (next.status === 'INTERPRETABLE') next.status = 'REVIEW_REQUIRED';
      }
    }
    for (const day of days) issues.push(...day.issues);
    const dates = punches.map((punch) => punch.date);
    const startDate = dates[0] ?? null;
    const endDate = dates[dates.length - 1] ?? null;
    const summary = {
      fileName,
      fileSize,
      startDate,
      endDate,
      totalRecords: parsed.totalRecords,
      validPunches: punches.length,
      ignoredEvents: parsed.ignoredEvents,
      invalidRecords: parsed.invalidRecords,
      employeeCount: employees.length,
      departmentCount: new Set(punches.map((punch) => punch.department)).size,
      recordedDays: days.length,
      interpretableDays: days.filter((day) => day.status === 'INTERPRETABLE').length,
      incompleteDays: days.filter((day) => day.status === 'INCOMPLETE').length,
      reviewRequiredDays: days.filter((day) => day.status === 'REVIEW_REQUIRED').length,
      oddPunchCountDays: days.filter((day) => day.issues.some((entry) => entry.code === 'ODD_PUNCH_COUNT' || entry.code === 'SINGLE_PUNCH'))
        .length,
      possibleDuplicatePunches,
      exactDuplicateRecords: parsed.exactDuplicateRecords,
      deviceTimeChangedEvents: parsed.deviceTimeChangedEvents,
      departmentConflictEmployees: employees.filter((employee) => employee.hasDepartmentConflict).length
    };
    // The range is based on the accepted events, not the device's administrative events.
    if (startDate && endDate && civilDaysBetween(startDate, endDate) < 0) throw new Error('Rango de fechas inválido.');
    return { summary, rawRecords: parsed.rawRecords, punches, employees, days, issues };
  }
}
