import { Module } from '@nestjs/common';
import { ShortcutModule } from '../shortcut/shortcut.module';
import { SheetSyncService } from './sheet-sync.service';
import { SheetsService } from './sheets.service';

@Module({
  imports: [ShortcutModule],
  providers: [SheetsService, SheetSyncService],
  exports: [SheetsService, SheetSyncService],
})
export class SheetsModule {}
