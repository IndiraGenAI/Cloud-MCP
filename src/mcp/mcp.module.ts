import { Module } from '@nestjs/common';
import { SheetsModule } from '../sheets/sheets.module';
import { ShortcutModule } from '../shortcut/shortcut.module';
import { McpService } from './mcp.service';

@Module({
  imports: [ShortcutModule, SheetsModule],
  providers: [McpService],
  exports: [McpService],
})
export class McpModule {}
