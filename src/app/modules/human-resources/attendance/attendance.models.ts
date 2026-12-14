export type AttendanceStatus = 'INTERPRETABLE' | 'INCOMPLETE' | 'REVIEW_REQUIRED' | 'NO_RECORD';
export type AttendanceIssueCode =
  | 'SINGLE_PUNCH'
  | 'ODD_PUNCH_COUNT'
  | 'MULTIPLE_PUNCHES'
  | 'POSSIBLE_DUPLICATE'
  | 'EXACT_DUPLICATE'
  | 'SHORT_INTERVAL'
  | 'LONG_INTERVAL'
  | 'POSSIBLE_OVERNIGHT_SHIFT'
  | 'DEPARTMENT_CONFLICT'
  | 'EMPLOYEE_NAME_CONFLICT'
  | 'MISSING_DEPARTMENT'
  | 'INVALID_TIMESTAMP'
  | 'INVALID_EMPLOYEE'
  | 'DEVICE_TIME_CHANGED'
  | 'INVALID_ROW';

export interface AttendanceIssue {
  code: AttendanceIssueCode;
  severity: 'INFO' | 'WARNING' | 'ERROR';
  message: string;
  rowNumber?: number;
  relatedPunchIds?: string[];
}

export interface AttendanceRawRecord {
  rowNumber: number;
  rawTimestamp: string;
  door: string;
  deviceId: string;
  deviceName: string;
  rawDepartment: string;
  rawUser: string;
  eventType: string;
}

export interface AttendancePunch {
  id: string;
  sourceRowNumber: number;
  employeeCode: string;
  employeeName: string;
  department: string;
  rawDepartment: string;
  timestamp: string;
  date: string;
  time: string;
  deviceId: string;
  deviceName: string;
  eventType: string;
  manualRole?: 'ENTRY' | 'EXIT';
}

export interface AttendanceEmployee {
  code: string;
  name: string;
  department: string;
  observedDepartments: string[];
  hasDepartmentConflict: boolean;
  hasNameConflict: boolean;
}

export interface AttendanceDay {
  employeeCode: string;
  employeeName: string;
  department: string;
  date: string;
  punches: AttendancePunch[];
  punchCount: number;
  firstPunch: string | null;
  lastPunch: string | null;
  elapsedSeconds: number | null;
  estimatedWorkedSeconds: number | null;
  confirmedWorkedSeconds: number | null;
  confirmedLongInterval: boolean;
  status: AttendanceStatus;
  issues: AttendanceIssue[];
  relatedPunches: AttendancePunch[];
}

export interface AttendanceImportSummary {
  fileName: string;
  fileSize: number;
  startDate: string | null;
  endDate: string | null;
  totalRecords: number;
  validPunches: number;
  ignoredEvents: number;
  invalidRecords: number;
  employeeCount: number;
  departmentCount: number;
  recordedDays: number;
  interpretableDays: number;
  incompleteDays: number;
  reviewRequiredDays: number;
  oddPunchCountDays: number;
  possibleDuplicatePunches: number;
  exactDuplicateRecords: number;
  deviceTimeChangedEvents: number;
  departmentConflictEmployees: number;
}

export interface AttendanceImportResult {
  summary: AttendanceImportSummary;
  rawRecords: AttendanceRawRecord[];
  punches: AttendancePunch[];
  employees: AttendanceEmployee[];
  days: AttendanceDay[];
  issues: AttendanceIssue[];
}

export interface AttendanceParsedFile {
  rawRecords: AttendanceRawRecord[];
  punches: AttendancePunch[];
  issues: AttendanceIssue[];
  totalRecords: number;
  ignoredEvents: number;
  invalidRecords: number;
  exactDuplicateRecords: number;
  deviceTimeChangedEvents: number;
}
