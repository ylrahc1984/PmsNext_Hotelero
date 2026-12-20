import { Injectable } from '@angular/core';
import { AttendanceParsedFile, AttendancePunch, AttendanceStatus } from './attendance.models';
import { AttendancePeriodMode } from './attendance-period';

export interface AttendanceDraftSource {
  parsed: AttendanceParsedFile;
  fileName: string;
  fileSize: number;
}

export interface AttendanceDraftConfirmation {
  employeeCode: string;
  date: string;
  kind: 'SPLIT_SHIFT' | 'LONG_INTERVAL';
  basis: string;
  seconds: number;
}

export interface AttendanceDraftState {
  version: 1;
  punchEdits: [string, { excluded: boolean; time?: string }][];
  manualPunches: AttendancePunch[];
  nextManualPunchId: number;
  confirmations: AttendanceDraftConfirmation[];
  mode: AttendancePeriodMode;
  reference: string;
  departmentFilter: string;
  employeeFilter: string;
  statusFilter: AttendanceStatus | '';
  collapsedDepartments: string[];
  summaryOpen: boolean;
  selectedDayKey: string | null;
}

interface StoredRecord<T> {
  scope: string;
  value: T;
}

@Injectable({ providedIn: 'root' })
export class AttendanceDraftStore {
  private databasePromise: Promise<IDBDatabase> | null = null;

  private database(): Promise<IDBDatabase> {
    if (!this.databasePromise) {
      this.databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('pmsnext-attendance-drafts', 1);
        request.onupgradeneeded = () => {
          const database = request.result;
          if (!database.objectStoreNames.contains('sources')) database.createObjectStore('sources', { keyPath: 'scope' });
          if (!database.objectStoreNames.contains('states')) database.createObjectStore('states', { keyPath: 'scope' });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      }).catch((error) => {
        this.databasePromise = null;
        throw error;
      });
    }
    return this.databasePromise;
  }

  async load(scope: string): Promise<{ source: AttendanceDraftSource; state: AttendanceDraftState } | null> {
    const database = await this.database();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(['sources', 'states'], 'readonly');
      const sourceRequest = transaction.objectStore('sources').get(scope);
      const stateRequest = transaction.objectStore('states').get(scope);
      transaction.oncomplete = () => {
        const source = (sourceRequest.result as StoredRecord<AttendanceDraftSource> | undefined)?.value;
        const state = (stateRequest.result as StoredRecord<AttendanceDraftState> | undefined)?.value;
        resolve(source && state?.version === 1 ? { source, state } : null);
      };
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  async replace(scope: string, source: AttendanceDraftSource, state: AttendanceDraftState): Promise<void> {
    const database = await this.database();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(['sources', 'states'], 'readwrite');
      transaction.objectStore('sources').put({ scope, value: source } satisfies StoredRecord<AttendanceDraftSource>);
      transaction.objectStore('states').put({ scope, value: state } satisfies StoredRecord<AttendanceDraftState>);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  async saveState(scope: string, state: AttendanceDraftState): Promise<void> {
    const database = await this.database();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('states', 'readwrite');
      transaction.objectStore('states').put({ scope, value: state } satisfies StoredRecord<AttendanceDraftState>);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  async clear(scope: string): Promise<void> {
    const database = await this.database();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(['sources', 'states'], 'readwrite');
      transaction.objectStore('sources').delete(scope);
      transaction.objectStore('states').delete(scope);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }
}
