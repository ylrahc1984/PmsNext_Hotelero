import { Injectable } from '@angular/core';
import { CompraImportadaDraft } from './importacion.models';

@Injectable({ providedIn: 'root' })
export class CompraImportadaTransferService {
  private pending: { token: string; draft: CompraImportadaDraft } | null = null;
  private nextToken = 0;

  store(draft: CompraImportadaDraft): string {
    const token = `${Date.now()}-${++this.nextToken}`;
    this.pending = { token, draft };
    return token;
  }

  consume(token: string): CompraImportadaDraft | null {
    if (!token || this.pending?.token !== token) return null;
    const draft = this.pending.draft;
    this.clear();
    return draft;
  }

  clear(): void {
    this.pending = null;
  }
}
