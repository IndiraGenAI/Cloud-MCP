import { Module } from '@nestjs/common';
import { ShortcutApiService } from './shortcut-api.service';
import { ShortcutAuditService } from './shortcut-audit.service';
import { ShortcutService } from './shortcut.service';

@Module({
  providers: [ShortcutService, ShortcutApiService, ShortcutAuditService],
  exports: [ShortcutService, ShortcutApiService, ShortcutAuditService],
})
export class ShortcutModule {}
