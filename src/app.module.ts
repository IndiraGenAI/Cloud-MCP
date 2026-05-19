import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HealthController } from './health/health.controller';
import { McpModule } from './mcp/mcp.module';
import { ShortcutModule } from './shortcut/shortcut.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ShortcutModule,
    McpModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
