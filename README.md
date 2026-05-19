# Shortcut MCP Server

Remote [Model Context Protocol](https://modelcontextprotocol.io/) server for [Shortcut](https://shortcut.com), built with **NestJS** and deployable on **[Railway](https://railway.com)**. Connect it from **Claude** (or Cursor) using a Remote MCP server URL.

## Tools

| Tool | Description |
|------|-------------|
| `shortcut_create_story` | Create a story/ticket |
| `shortcut_get_story` | Read a story by ID |
| `shortcut_update_story` | Update name, description, or workflow state (status) |
| `shortcut_search_stories` | Search stories with Shortcut query syntax |
| `shortcut_list_workflow_states` | List workflow state IDs for status updates |

## Prerequisites

1. [Shortcut API token](https://app.shortcut.com/settings/account/api-tokens) with read/write access
2. [Railway](https://railway.com) account (GitHub login)
3. Claude or Cursor with **Remote MCP** support

## Local development

```bash
cp .env.example .env
# Edit .env — set SHORTCUT_API_TOKEN (and optionally MCP_AUTH_TOKEN)

npm install
npm run build
npm start
```

Server runs at `http://localhost:3000`. MCP endpoint: `http://localhost:3000/mcp`.

## Deploy to Railway

1. Open **[Deploy from GitHub](https://railway.com/new/github)** and sign in.
2. Select repository **`IndiraGenAI/Cloud-MCP`** (branch `main`).
3. Railway reads `railway.toml` — build: `npm ci && npm run build`, start: `npm start`.
4. Open the service → **Variables** and add:

   | Variable | Required |
   |----------|----------|
   | `SHORTCUT_API_TOKEN` | Yes |
   | `MCP_AUTH_TOKEN` | Recommended |
   | `SHORTCUT_DEFAULT_GROUP_ID` | Optional (`69d37a58-0ef6-42a1-90f4-b29202007c42`) |
   | `SHORTCUT_DEFAULT_WORKFLOW_STATE_ID` | Optional (`500000006`) |

5. **Settings** → **Networking** → **Generate Domain** (e.g. `cloud-mcp-production.up.railway.app`).
6. Verify: `https://YOUR-DOMAIN/health` → `{"status":"ok",...}`

Repo: [github.com/IndiraGenAI/Cloud-MCP](https://github.com/IndiraGenAI/Cloud-MCP)

## Connect in Claude

1. Claude → **Settings** → **Integrations** / **MCP** → **Add remote MCP server**
2. **URL:** `https://YOUR-DOMAIN/mcp`
3. If you set `MCP_AUTH_TOKEN`, add header: `Authorization: Bearer YOUR_MCP_AUTH_TOKEN`
4. Save and confirm tools appear (`shortcut_create_story`, etc.).

## Connect in Cursor

```json
{
  "mcpServers": {
    "shortcut-remote": {
      "url": "https://YOUR-DOMAIN/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_MCP_AUTH_TOKEN"
      }
    }
  }
}
```

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `SHORTCUT_API_TOKEN` | Yes | Shortcut API token |
| `MCP_AUTH_TOKEN` | Recommended | Bearer token to protect `/mcp` |
| `SHORTCUT_DEFAULT_GROUP_ID` | No | Team UUID for new stories |
| `SHORTCUT_DEFAULT_WORKFLOW_STATE_ID` | No | Initial state ID (Backlog `500000006`) |
| `PORT` | No | Set automatically by Railway |

## Security

- **Never commit** API tokens (`.env` is gitignored).
- Rotate tokens if they were ever exposed in chat or logs.
- Always set `MCP_AUTH_TOKEN` on public deployments.

## Workspace

- Shortcut: [indiraivfgenai](https://app.shortcut.com/indiraivfgenai/stories/space/10)
