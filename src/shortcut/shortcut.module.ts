import { Module } from '@nestjs/common';
import { ShortcutService } from './shortcut.service';

@Module({
  providers: [ShortcutService],
  exports: [ShortcutService],
})
export class ShortcutModule {}
