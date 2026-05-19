/**
 * Promote a frequent shortcut_api_request pattern into a typed MCP tool snippet.
 *
 * Usage:
 *   npx ts-node scripts/scaffold-tool.ts path/to/spec.json
 *
 * Spec JSON:
 * {
 *   "name": "shortcut_list_epics",
 *   "description": "List all epics",
 *   "params": { "page_size": "number" },
 *   "method": "GET",
 *   "path": "/epics"
 * }
 */
import { readFileSync } from 'node:fs';

interface ToolSpec {
  name: string;
  description: string;
  params: Record<string, string>;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
}

const specPath = process.argv[2];
if (!specPath) {
  console.error('Usage: npx ts-node scripts/scaffold-tool.ts <spec.json>');
  process.exit(1);
}

const spec = JSON.parse(readFileSync(specPath, 'utf8')) as ToolSpec;

const zodFields = Object.entries(spec.params)
  .map(([key, type]) => {
    const zType = type === 'number' ? 'z.number()' : 'z.string()';
    return `          ${key}: ${zType}.describe('${key}'),`;
  })
  .join('\n');

const hasParams = Object.keys(spec.params).length > 0;
const inputSchema = hasParams ? `{\n${zodFields}\n        }` : '{}';

const output = `// Paste into src/mcp/mcp.service.ts createServer() — then wire imports as needed.
server.registerTool(
  '${spec.name}',
  {
    description: '${spec.description.replace(/'/g, "\\'")}',
    inputSchema: ${inputSchema},
  },
  async (args): Promise<CallToolResult> => {
    try {
      const result = await this.shortcutApi.execute({
        method: '${spec.method}',
        path: '${spec.path}',
        ${spec.method === 'GET' || spec.method === 'DELETE' ? '' : 'body: args as Record<string, unknown>,'}
      });
      if ('executed' in result && result.executed) {
        const sheetSync = await this.applyApiSheetSync(result);
        return this.jsonResult({ ...result, ...(sheetSync !== undefined ? { sheetSync } : {}) });
      }
      return this.jsonResult(result);
    } catch (error) {
      return this.errorResult(error);
    }
  },
);
`;

console.log(output);
