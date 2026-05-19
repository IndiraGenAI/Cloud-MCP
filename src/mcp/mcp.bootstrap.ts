import type { INestApplication } from '@nestjs/common';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import type { McpService } from './mcp.service';

function setCorsHeaders(res: Response): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, mcp-session-id, Last-Event-ID',
  );
}

export function setupMcpHttp(app: INestApplication, mcpService: McpService): void {
  const expressApp = app.getHttpAdapter().getInstance();
  const authToken = process.env.MCP_AUTH_TOKEN;

  // Stateless transport — no in-memory session map (works better on Railway / Claude)
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  const server = mcpService.createServer();

  void server.connect(transport).catch((error) => {
    console.error('Failed to connect MCP transport:', error);
  });

  const requireAuth = (req: Request, res: Response, next: () => void) => {
    if (!authToken) {
      next();
      return;
    }
    const header = req.headers.authorization;
    if (header === `Bearer ${authToken}`) {
      next();
      return;
    }
    setCorsHeaders(res);
    res.status(401).json({ error: 'Unauthorized' });
  };

  const mcpHandler = async (req: Request, res: Response) => {
    setCorsHeaders(res);
    try {
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error('MCP request error:', error);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal server error' },
          id: null,
        });
      }
    }
  };

  expressApp.options('/mcp', (req: Request, res: Response) => {
    setCorsHeaders(res);
    res.status(204).end();
  });

  expressApp.post('/mcp', requireAuth, mcpHandler);
  expressApp.get('/mcp', requireAuth, mcpHandler);
  expressApp.delete('/mcp', requireAuth, mcpHandler);
}
