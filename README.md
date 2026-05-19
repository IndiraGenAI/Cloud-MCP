# Shortcut MCP Server

Remote [Model Context Protocol](https://modelcontextprotocol.io/) server for [Shortcut](https://shortcut.com), built with **NestJS** and deployable on **Render**. Connect it from **Claude** (or Cursor) using a Remote MCP server URL.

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
2. [Render](https://render.com) account (or run locally)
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

## Deploy to Render

### Option A — Blueprint (`render.yaml`)

1. Push this repo to GitHub.
2. In Render: **New → Blueprint** and connect the repo.
3. Set environment variables in the Render dashboard:
   - `SHORTCUT_API_TOKEN` — your Shortcut API token
   - `MCP_AUTH_TOKEN` — a strong random secret (recommended)
4. Deploy. Note your service URL, e.g. `https://shortcut-mcp-server.onrender.com`.

### Option B — Manual Web Service

1. **New → Web Service** → connect repo.
2. **Build command:** `npm install && npm run build`
3. **Start command:** `npm start`
4. **Health check path:** `/health`
5. Add the same env vars as above.

## Connect in Claude

1. Open Claude settings → **Integrations** / **MCP** (Remote MCP).
2. Add a remote MCP server:
   - **URL:** `https://YOUR-SERVICE.onrender.com/mcp`
   - If you set `MCP_AUTH_TOKEN`, add header: `Authorization: Bearer YOUR_MCP_AUTH_TOKEN`
3. Save and verify tools appear (`shortcut_create_story`, etc.).

## Connect in Cursor

Add to `.cursor/mcp.json` (project) or user MCP config:

```json
{
  "mcpServers": {
    "shortcut-remote": {
      "url": "https://YOUR-SERVICE.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_MCP_AUTH_TOKEN"
      }
    }
  }
}
```

Omit `headers` if `MCP_AUTH_TOKEN` is not set (not recommended for public Render URLs).

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `SHORTCUT_API_TOKEN` | Yes | Shortcut API token |
| `MCP_AUTH_TOKEN` | Recommended | Bearer token to protect `/mcp` |
| `SHORTCUT_DEFAULT_GROUP_ID` | No | Team UUID for new stories (default: Ticketing) |
| `SHORTCUT_DEFAULT_WORKFLOW_STATE_ID` | No | Initial state ID (default: Backlog `500000006`) |
| `PORT` | No | Set by Render automatically |

## Security

- **Never commit** API tokens. Use Render secret env vars only.
- If a token was shared in chat or logs, **rotate it** in Shortcut settings.
- Always set `MCP_AUTH_TOKEN` on public deployments.

## Workspace

- Shortcut: [indiraivfgenai](https://app.shortcut.com/indiraivfgenai/stories/space/10)
- Tracking story: [sc-32](https://app.shortcut.com/indiraivfgenai/story/32)
