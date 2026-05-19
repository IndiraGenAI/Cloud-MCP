import { Module } from '@nestjs/common';
import { ShortcutModule } from '../shortcut/shortcut.module';
import { McpService } from './mcp.service';

@Module({
  imports: [ShortcutModule],
  providers: [McpService],
  exports: [McpService],
})
export class McpModule {}
