import { Injectable, Logger } from '@nestjs/common';
import type { ShortcutApiAuditEntry, ShortcutHttpMethod } from './shortcut-api.types';

const MAX_ENTRIES = 500;

@Injectable()
export class ShortcutAuditService {
  private readonly logger = new Logger(ShortcutAuditService.name);
  private readonly entries: ShortcutApiAuditEntry[] = [];

  append(
    method: ShortcutHttpMethod,
    path: string,
    status: ShortcutApiAuditEntry['status'],
  ): ShortcutApiAuditEntry {
    const entry: ShortcutApiAuditEntry = {
      timestamp: new Date().toISOString(),
      method,
      path,
      status,
    };
    this.entries.push(entry);
    if (this.entries.length > MAX_ENTRIES) {
      this.entries.shift();
    }
    this.logger.log(
      `Shortcut API audit: ${method} ${path} → ${String(status)}`,
    );
    return entry;
  }

  getRecent(limit = 50): ShortcutApiAuditEntry[] {
    return this.entries.slice(-limit);
  }
}
