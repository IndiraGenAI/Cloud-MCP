import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { Request, Response } from 'express';
import type { McpService } from './mcp.service';

type TransportMap = Record<string, StreamableHTTPServerTransport>;

function setCorsHeaders(res: Response): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, mcp-session-id, MCP-Protocol-Version, Last-Event-ID',
  );
  res.setHeader('Access-Control-Expose-Headers', 'mcp-session-id');
}

export function setupMcpHttp(app: INestApplication, mcpService: McpService): void {
  const expressApp = app.getHttpAdapter().getInstance();
  const authToken = process.env.MCP_AUTH_TOKEN;
  const transports: TransportMap = {};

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

  const mcpPostHandler = async (req: Request, res: Response) => {
    setCorsHeaders(res);
    const sessionId = req.headers['mcp-session-id'] as string | undefined;

    try {
      if (sessionId && transports[sessionId]) {
        await transports[sessionId].handleRequest(req, res, req.body);
        return;
      }

      if (!sessionId && isInitializeRequest(req.body)) {
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          enableJsonResponse: true,
          onsessioninitialized: (id) => {
            transports[id] = transport;
          },
        });

        transport.onclose = () => {
          const sid = transport.sessionId;
          if (sid && transports[sid]) {
            delete transports[sid];
          }
        };

        const server = mcpService.createServer();
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
        return;
      }

      if (sessionId) {
        res.status(404).json({
          jsonrpc: '2.0',
          error: { code: -32001, message: 'Session not found' },
          id: null,
        });
        return;
      }

      res.status(400).json({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message: 'Send an initialize request (POST without mcp-session-id)',
        },
        id: null,
      });
    } catch (error) {
      console.error('MCP POST error:', error);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message:
              error instanceof Error ? error.message : 'Internal server error',
          },
          id: null,
        });
      }
    }
  };

  const mcpGetHandler = async (req: Request, res: Response) => {
    setCorsHeaders(res);
    const sessionId = req.headers['mcp-session-id'] as string | undefined;

    if (!sessionId || !transports[sessionId]) {
      res.status(400).json({
        error: sessionId ? 'Session not found' : 'Missing mcp-session-id header',
        hint: 'Connect via Claude using POST /mcp with an initialize payload first.',
      });
      return;
    }

    try {
      await transports[sessionId].handleRequest(req, res);
    } catch (error) {
      console.error('MCP GET error:', error);
      if (!res.headersSent) {
        res.status(500).send('Internal server error');
      }
    }
  };

  const mcpDeleteHandler = async (req: Request, res: Response) => {
    setCorsHeaders(res);
    const sessionId = req.headers['mcp-session-id'] as string | undefined;

    if (!sessionId || !transports[sessionId]) {
      res.status(400).json({
        error: sessionId ? 'Session not found' : 'Missing mcp-session-id header',
      });
      return;
    }

    try {
      await transports[sessionId].handleRequest(req, res);
    } catch (error) {
      console.error('MCP DELETE error:', error);
      if (!res.headersSent) {
        res.status(500).send('Internal server error');
      }
    }
  };

  expressApp.options('/mcp', (_req: Request, res: Response) => {
    setCorsHeaders(res);
    res.status(204).end();
  });

  expressApp.post('/mcp', requireAuth, mcpPostHandler);
  expressApp.get('/mcp', requireAuth, mcpGetHandler);
  expressApp.delete('/mcp', requireAuth, mcpDeleteHandler);
}
