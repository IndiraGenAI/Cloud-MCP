import { Controller, Get } from '@nestjs/common';

@Controller()
export class HealthController {
  @Get()
  root() {
    return {
      service: 'shortcut-mcp-server',
      status: 'ok',
      mcp: '/mcp',
      health: '/health',
      hint: 'Claude Remote MCP URL must end with /mcp',
    };
  }

  @Get('health')
  health() {
    return {
      status: 'ok',
      service: 'shortcut-mcp-server',
    };
  }
}
