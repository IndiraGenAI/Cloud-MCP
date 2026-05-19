// @ts-nocheck — avoids TS2589 from MCP SDK + Zod registerTool types
import { Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { ShortcutService } from '../shortcut/shortcut.service';
import type { StoryType } from '../shortcut/shortcut.types';

@Injectable()
export class McpService {
  constructor(private readonly shortcut: ShortcutService) {}

  createServer(): McpServer {
    const server = new McpServer(
      { name: 'shortcut-mcp-server', version: '1.0.0' },
      {
        instructions:
          'Shortcut tools for indiraivfgenai. Use shortcut_list_workflow_states before updating status. Story IDs are numeric (e.g. 32 for sc-32).',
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
          return this.jsonResult(story);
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
        description: 'Update story fields or workflow state (status)',
        inputSchema: {
          story_id: z.number().describe('Numeric story ID'),
          name: z.string().describe('New title'),
          description: z.string().describe('New body'),
          workflow_state_id: z.number().describe('New workflow state ID'),
          archived: z.boolean().describe('Archive the story'),
        },
      },
      async (args): Promise<CallToolResult> => {
        try {
          const story = await this.shortcut.updateStory(args.story_id, {
            name: args.name || undefined,
            description: args.description || undefined,
            workflow_state_id: args.workflow_state_id || undefined,
            archived: args.archived,
          });
          return this.jsonResult(story);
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

    return server;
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
