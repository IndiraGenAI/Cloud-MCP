# Shortcut MCP Server

Remote [Model Context Protocol](https://modelcontextprotocol.io/) server for [Shortcut](https://shortcut.com), built with **NestJS** and deployable on **[Railway](https://railway.com)**. Connect it from **Claude** (or Cursor) using a Remote MCP server URL.

## Tools

| Tool | Description |
|------|-------------|
| `shortcut_create_story` | Create a story/ticket (auto-syncs to Google Sheets when configured) |
| `shortcut_get_story` | Read a story by ID |
| `shortcut_update_story` | Update name, description, or workflow state (auto-syncs to sheet) |
| `shortcut_delete_story` | Delete in Shortcut and mark sheet row status as `Deleted` |
| `shortcut_search_stories` | Search stories with Shortcut query syntax |
| `shortcut_list_workflow_states` | List workflow state IDs for status updates |
| `shortcut_export_story_to_sheet` | Export one story (title, description, status) to Google Sheets |
| `google_sheets_append_story` | Append/update a row manually by story ID |
| `google_sheets_sync_done_stories` | Sync all stories in done-type states to the sheet |
| `shortcut_capabilities` | Discover generic API access rules, allowlist, and recent audit log |
| `shortcut_api_request` | Call any allowed Shortcut REST v3 endpoint (self-extending) |

## Generic Shortcut API (`shortcut_api_request`)

Use **`shortcut_capabilities`** first to see the path allowlist, confirmation rules, and examples.

### Path allowlist

Only paths starting with these prefixes are allowed (override via `SHORTCUT_API_PATH_ALLOWLIST` env, comma-separated):

`/stories`, `/epics`, `/iterations`, `/labels`, `/workflows`, `/groups`, `/search`

### Confirmation (destructive operations)

| Operation | Rule |
|-----------|------|
| **DELETE** | Requires `confirm: true` or returns `confirmation_required` (no API call) |
| **PUT** with `archived: true` | Same confirmation requirement |

Example — preview delete (no execution):

```json
{ "method": "DELETE", "path": "/stories/52" }
```

Response includes `confirmation_required: true` and a description. Re-run with `confirm: true` to execute.

### Story sheet sync

Successful **POST/PUT/DELETE** on `/stories` auto-syncs to Google Sheets (same as typed tools). Responses include `sheetSync` when applicable.

### Audit log

Every generic API attempt is logged (method, path, status, timestamp). Recent entries are returned by `shortcut_capabilities`.

### Promote to a typed tool

If you use the same call often, generate a scaffold snippet:

```bash
npx ts-node scripts/scaffold-tool.ts scripts/example-tool.spec.json
```

Paste the output into `mcp.service.ts` and adjust as needed.

## Prerequisites

1. [Shortcut API token](https://app.shortcut.com/settings/account/api-tokens) with read/write access
2. [Railway](https://railway.com) account (GitHub login)
3. Claude or Cursor with **Remote MCP** support
4. **Google Sheets** (optional): Cloud project, Sheets API, service account — for export/sync tools

## Google Sheets setup

1. [Google Cloud Console](https://console.cloud.google.com) → create project → enable **Google Sheets API**.
2. **IAM** → **Service accounts** → create key (JSON). Copy the full JSON.
3. Create a spreadsheet; share it with the service account email (`...@....iam.gserviceaccount.com`) as **Editor**.
4. Copy the spreadsheet ID from the URL: `https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit`
5. Set on Railway (or `.env`):

   | Variable | Value |
   |----------|--------|
   | `GOOGLE_SHEETS_SPREADSHEET_ID` | Spreadsheet ID |
   | `GOOGLE_SHEETS_TAB_NAME` | Tab name (default: `Done Stories`) |
   | `GOOGLE_SERVICE_ACCOUNT_JSON` | Entire JSON file as one line |

Sheet columns: **Story ID**, **Title**, **Description**, **Status**, **URL**, **Synced At**.

### Claude prompts (on-demand)

- “Export story 32 to Google Sheets”
- “Sync all done Shortcut stories to my spreadsheet”
- “Move story 45 to Production and add it to the sheet”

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
3. Railway reads `railway.toml` — build: `npm ci --include=dev && npm run build` (SWC compile, no full `tsc` emit), start: `npm start`.
4. Open the service → **Variables** and add:

   | Variable | Required |
   |----------|----------|
   | `SHORTCUT_API_TOKEN` | Yes |
   | `MCP_AUTH_TOKEN` | Recommended |
   | `SHORTCUT_DEFAULT_GROUP_ID` | Optional (`69d37a58-0ef6-42a1-90f4-b29202007c42`) |
   | `SHORTCUT_DEFAULT_WORKFLOW_STATE_ID` | Optional (`500000006`) |
   | `GOOGLE_SHEETS_SPREADSHEET_ID` | For Sheets tools |
   | `GOOGLE_SERVICE_ACCOUNT_JSON` | For Sheets tools |
   | `GOOGLE_SHEETS_TAB_NAME` | Optional (`Done Stories`) |
   | `SHORTCUT_DONE_STATE_IDS` | Optional (default: all `done`-type states) |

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
| `GOOGLE_SHEETS_SPREADSHEET_ID` | For Sheets | Target spreadsheet |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | For Sheets | Service account key JSON |
| `GOOGLE_SHEETS_TAB_NAME` | No | Worksheet tab name |
| `SHORTCUT_DONE_STATE_IDS` | No | Limit sync to specific state IDs |
| `SHORTCUT_API_PATH_ALLOWLIST` | No | Override prefixes for `shortcut_api_request` |

## Security

- **Never commit** API tokens (`.env` is gitignored).
- Rotate tokens if they were ever exposed in chat or logs.
- Always set `MCP_AUTH_TOKEN` on public deployments.

## Workspace

- Shortcut: [indiraivfgenai](https://app.shortcut.com/indiraivfgenai/stories/space/10)
