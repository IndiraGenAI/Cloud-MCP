// @ts-nocheck — avoids TS2589 from MCP SDK + Zod registerTool types
import { Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { SheetSyncService } from '../sheets/sheet-sync.service';
import type { SheetSyncResult } from '../sheets/sheets.types';
import { SheetsService } from '../sheets/sheets.service';
import { ShortcutApiService } from '../shortcut/shortcut-api.service';
import type { ShortcutApiExecuted } from '../shortcut/shortcut-api.types';
import { ShortcutAuditService } from '../shortcut/shortcut-audit.service';
import { ShortcutService } from '../shortcut/shortcut.service';
import type { ShortcutStory, StoryType, UpdateStoryInput } from '../shortcut/shortcut.types';

@Injectable()
export class McpService {
  constructor(
    private readonly shortcut: ShortcutService,
    private readonly sheets: SheetsService,
    private readonly sheetSync: SheetSyncService,
    private readonly shortcutApi: ShortcutApiService,
    private readonly shortcutAudit: ShortcutAuditService,
  ) {}

  createServer(): McpServer {
    const server = new McpServer(
      { name: 'shortcut-mcp-server', version: '1.3.0' },
      {
        instructions:
          'Shortcut + Google Sheets for indiraivfgenai. Story IDs are numeric (e.g. 32 for sc-32). ' +
          'Use shortcut_capabilities to discover the generic shortcut_api_request tool (allowlist + confirmation rules). ' +
          'Use shortcut_list_workflow_states for status IDs. ' +
          'Sheets tools need GOOGLE_SHEETS_SPREADSHEET_ID and GOOGLE_SERVICE_ACCOUNT_JSON. ' +
          'create/update/delete story tools auto-sync to the CloudMCP sheet when configured. ' +
          'Use shortcut_export_story_to_sheet for manual one-off export, or google_sheets_sync_done_stories to sync all done-type states.',
      },
    );

    server.registerTool(
      'shortcut_capabilities',
      {
        description:
          'Describe generic Shortcut API access: path allowlist, confirmation rules, and usage examples.',
        inputSchema: {},
      },
      async (): Promise<CallToolResult> => {
        try {
          return this.jsonResult({
            ...this.shortcutApi.getCapabilities(),
            recentAudit: this.shortcutAudit.getRecent(20),
          });
        } catch (error) {
          return this.errorResult(error);
        }
      },
    );

    server.registerTool(
      'shortcut_api_request',
      {
        description:
          'Call any allowed Shortcut REST v3 endpoint. Destructive calls require confirm: true. Story writes auto-sync to Google Sheets.',
        inputSchema: {
          method: z
            .enum(['GET', 'POST', 'PUT', 'DELETE'])
            .describe('HTTP method'),
          path: z
            .string()
            .describe('API path starting with / (e.g. /stories/52, /epics)'),
          body: z
            .record(z.unknown())
            .optional()
            .describe('JSON request body for POST/PUT'),
          confirm: z
            .boolean()
            .optional()
            .describe(
              'Must be true for DELETE or PUT with archived=true (default false)',
            ),
        },
      },
      async (args): Promise<CallToolResult> => {
        try {
          const result = await this.shortcutApi.execute({
            method: args.method,
            path: args.path,
            body: args.body,
            confirm: args.confirm,
          });

          if ('executed' in result && result.executed) {
            const sheetSync = await this.applyApiSheetSync(result);
            return this.jsonResult({
              ...result,
              ...(sheetSync !== undefined ? { sheetSync } : {}),
            });
          }

          return this.jsonResult(result);
        } catch (error) {
          return this.errorResult(error);
        }
      },
    );

    server.registerTool(
      'shortcut_create_story',
      {
        description: 'Create a new story/ticket in Shortcut',
        inputSchema: {
          name: z.string().describe('Story title'),
          description: z.string().describe('Story body (optional)'),
          story_type: z.string().describe('feature, bug, or chore'),
          workflow_state_id: z.number().describe('Workflow state ID'),
          group_id: z.string().describe('Team UUID'),
        },
      },
      async (args): Promise<CallToolResult> => {
        try {
          const story = await this.shortcut.createStory({
            name: args.name,
            description: args.description || undefined,
            story_type: (args.story_type || undefined) as StoryType | undefined,
            workflow_state_id: args.workflow_state_id || undefined,
            group_id: args.group_id || undefined,
          });
          const sheetSync = await this.sheetSync.upsertStoryRow(story);
          return this.jsonResult({ ...story, sheetSync });
        } catch (error) {
          return this.errorResult(error);
        }
      },
    );

    server.registerTool(
      'shortcut_get_story',
      {
        description: 'Read a Shortcut story by numeric public ID',
        inputSchema: {
          story_id: z.number().describe('Numeric story ID'),
        },
      },
      async (args): Promise<CallToolResult> => {
        try {
          const story = await this.shortcut.getStory(args.story_id);
          return this.jsonResult(story);
        } catch (error) {
          return this.errorResult(error);
        }
      },
    );

    server.registerTool(
      'shortcut_update_story',
      {
        description:
          'Update story fields or workflow state (status). Only pass fields you want to change.',
        inputSchema: {
          story_id: z.number().describe('Numeric story ID'),
          name: z.string().optional().describe('New title'),
          description: z.string().optional().describe('New body'),
          workflow_state_id: z
            .number()
            .optional()
            .describe('New workflow state ID (status)'),
          archived: z
            .union([z.string(), z.boolean()])
            .optional()
            .describe(
              'Archive: string "true"/"false" or boolean — omit for status-only updates',
            ),
        },
      },
      async (args): Promise<CallToolResult> => {
        try {
          const payload: UpdateStoryInput = {};

          if (typeof args.name === 'string' && args.name.trim() !== '') {
            payload.name = args.name;
          }
          if (
            typeof args.description === 'string' &&
            args.description.trim() !== ''
          ) {
            payload.description = args.description;
          }
          if (
            typeof args.workflow_state_id === 'number' &&
            args.workflow_state_id > 0
          ) {
            payload.workflow_state_id = args.workflow_state_id;
          }
          if (typeof args.archived === 'boolean') {
            payload.archived = args.archived;
          } else if (
            typeof args.archived === 'string' &&
            args.archived.trim() !== ''
          ) {
            payload.archived = args.archived.toLowerCase() === 'true';
          }

          const story = await this.shortcut.updateStory(
            args.story_id,
            payload,
          );
          const sheetSync = await this.sheetSync.upsertStoryRow(story);
          return this.jsonResult({ ...story, sheetSync });
        } catch (error) {
          return this.errorResult(error);
        }
      },
    );

    server.registerTool(
      'shortcut_delete_story',
      {
        description:
          'Delete a Shortcut story and mark its Google Sheet row as Deleted (status column).',
        inputSchema: {
          story_id: z.number().describe('Numeric story ID to delete'),
        },
      },
      async (args): Promise<CallToolResult> => {
        try {
          let snapshot: ShortcutStory | undefined;
          try {
            snapshot = await this.shortcut.getStory(args.story_id);
          } catch {
            // Story may already be gone; still attempt Shortcut delete + sheet mark.
          }

          await this.shortcut.deleteStory(args.story_id);

          const sheetSync = await this.sheetSync.markStoryDeleted(
            args.story_id,
            snapshot,
          );

          return this.jsonResult({
            deleted: true,
            story_id: args.story_id,
            sheetSync,
          });
        } catch (error) {
          return this.errorResult(error);
        }
      },
    );

    server.registerTool(
      'shortcut_search_stories',
      {
        description: 'Search Shortcut stories using Shortcut query syntax',
        inputSchema: {
          query: z.string().describe('Search query'),
          page_size: z.number().describe('Results per page (default 25)'),
        },
      },
      async (args): Promise<CallToolResult> => {
        try {
          const result = await this.shortcut.searchStories(
            args.query,
            args.page_size || 25,
          );
          return this.jsonResult(result);
        } catch (error) {
          return this.errorResult(error);
        }
      },
    );

    server.registerTool(
      'shortcut_list_workflow_states',
      {
        description:
          'List workflow states with IDs for use in shortcut_update_story',
        inputSchema: {},
      },
      async (): Promise<CallToolResult> => {
        try {
          const workflows = await this.shortcut.listWorkflows();
          const states = workflows.flatMap((w) =>
            w.states.map((s) => ({
              workflow_id: w.id,
              workflow_name: w.name,
              state_id: s.id,
              state_name: s.name,
              state_type: s.type,
            })),
          );
          return this.jsonResult({ workflows, states });
        } catch (error) {
          return this.errorResult(error);
        }
      },
    );

    server.registerTool(
      'shortcut_export_story_to_sheet',
      {
        description:
          'Export one Shortcut story to Google Sheets (title, description, status). Updates row if story ID already exists.',
        inputSchema: {
          story_id: z.number().describe('Numeric Shortcut story ID'),
        },
      },
      async (args): Promise<CallToolResult> => {
        try {
          if (!this.sheets.isConfigured()) {
            return this.errorResult(
              new Error(
                'Google Sheets not configured. Set GOOGLE_SHEETS_SPREADSHEET_ID and GOOGLE_SERVICE_ACCOUNT_JSON.',
              ),
            );
          }

          const story = await this.shortcut.getStory(args.story_id);
          const sheetSync = await this.sheetSync.upsertStoryRow(story);
          if (!sheetSync.ok) {
            return this.errorResult(new Error(sheetSync.error));
          }
          return this.jsonResult({ story, sheets: sheetSync.result });
        } catch (error) {
          return this.errorResult(error);
        }
      },
    );

    server.registerTool(
      'google_sheets_append_story',
      {
        description:
          'Append or update a row in Google Sheets with title, description, and status (manual values).',
        inputSchema: {
          story_id: z.number().describe('Story ID for the row key'),
          title: z.string().describe('Title column'),
          description: z.string().describe('Description column'),
          status: z.string().describe('Status column'),
          url: z.string().describe('Story URL (optional)'),
        },
      },
      async (args): Promise<CallToolResult> => {
        try {
          if (!this.sheets.isConfigured()) {
            return this.errorResult(
              new Error(
                'Google Sheets not configured. Set GOOGLE_SHEETS_SPREADSHEET_ID and GOOGLE_SERVICE_ACCOUNT_JSON.',
              ),
            );
          }

          const result = await this.sheets.appendOrUpdateStoryRow({
            storyId: args.story_id,
            title: args.title,
            description: args.description || '',
            status: args.status,
            url: args.url || '',
            syncedAt: new Date().toISOString(),
          });
          return this.jsonResult(result);
        } catch (error) {
          return this.errorResult(error);
        }
      },
    );

    server.registerTool(
      'google_sheets_sync_done_stories',
      {
        description:
          'Find all Shortcut stories in done-type workflow states and sync them to Google Sheets (title, description, status).',
        inputSchema: {
          page_size: z.number().describe('Max stories per state search (default 50)'),
        },
      },
      async (args): Promise<CallToolResult> => {
        try {
          if (!this.sheets.isConfigured()) {
            return this.errorResult(
              new Error(
                'Google Sheets not configured. Set GOOGLE_SHEETS_SPREADSHEET_ID and GOOGLE_SERVICE_ACCOUNT_JSON.',
              ),
            );
          }

          const stories = await this.shortcut.fetchStoriesInDoneStates(
            args.page_size || 50,
          );
          const result = await this.sheets.syncStories(stories, (story) =>
            this.shortcut.resolveWorkflowStateName(story.workflow_state_id),
          );

          return this.jsonResult({
            ...result,
            storiesFound: stories.length,
          });
        } catch (error) {
          return this.errorResult(error);
        }
      },
    );

    return server;
  }

  private async applyApiSheetSync(
    result: ShortcutApiExecuted,
  ): Promise<SheetSyncResult | undefined> {
    if (!result.storySideEffect) {
      return undefined;
    }
    if (result.storySideEffect.action === 'upsert') {
      return this.sheetSync.upsertStoryRow(result.storySideEffect.story);
    }
    return this.sheetSync.markStoryDeleted(result.storySideEffect.storyId);
  }

  private jsonResult(data: unknown): CallToolResult {
    return {
      content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    };
  }

  private errorResult(error: unknown): CallToolResult {
    const message =
      error instanceof Error ? error.message : String(error);
    return {
      content: [{ type: 'text', text: message }],
      isError: true,
    };
  }
}
