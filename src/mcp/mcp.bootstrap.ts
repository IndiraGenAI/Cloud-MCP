import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { Request, Response } from 'express';
import type { McpService } from './mcp.service';

type TransportMap = Record<string, StreamableHTTPServerTransport>;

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
    res.status(401).json({ error: 'Unauthorized' });
  };

  const mcpPostHandler = async (req: Request, res: Response) => {
    const sessionId = req.headers['mcp-session-id'] as string | undefined;

    try {
      let transport: StreamableHTTPServerTransport;

      if (sessionId && transports[sessionId]) {
        transport = transports[sessionId];
      } else if (!sessionId && isInitializeRequest(req.body)) {
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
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
      } else if (sessionId) {
        res.status(404).json({
          jsonrpc: '2.0',
          error: { code: -32001, message: 'Session not found' },
          id: null,
        });
        return;
      } else {
        res.status(400).json({
          jsonrpc: '2.0',
          error: { code: -32000, message: 'Bad Request: Session ID required' },
          id: null,
        });
        return;
      }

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

  const mcpGetHandler = async (req: Request, res: Response) => {
    const sessionId = req.headers['mcp-session-id'] as string | undefined;
    if (!sessionId || !transports[sessionId]) {
      res.status(sessionId ? 404 : 400).send(sessionId ? 'Session not found' : 'Missing session ID');
      return;
    }
    await transports[sessionId].handleRequest(req, res);
  };

  const mcpDeleteHandler = async (req: Request, res: Response) => {
    const sessionId = req.headers['mcp-session-id'] as string | undefined;
    if (!sessionId || !transports[sessionId]) {
      res.status(sessionId ? 404 : 400).send(sessionId ? 'Session not found' : 'Missing session ID');
      return;
    }
    await transports[sessionId].handleRequest(req, res);
  };

  expressApp.post('/mcp', requireAuth, mcpPostHandler);
  expressApp.get('/mcp', requireAuth, mcpGetHandler);
  expressApp.delete('/mcp', requireAuth, mcpDeleteHandler);
}
