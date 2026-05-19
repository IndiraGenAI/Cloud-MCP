import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  CreateStoryInput,
  ShortcutSearchResult,
  ShortcutStory,
  UpdateStoryInput,
  Workflow,
} from './shortcut.types';

const SHORTCUT_API_BASE = 'https://api.app.shortcut.com/api/v3';

@Injectable()
export class ShortcutService {
  private readonly logger = new Logger(ShortcutService.name);
  private readonly token: string;
  private readonly defaultGroupId: string;
  private readonly defaultWorkflowStateId: number;

  constructor(private readonly config: ConfigService) {
    this.token = this.config.getOrThrow<string>('SHORTCUT_API_TOKEN');
    this.defaultGroupId = this.config.get<string>(
      'SHORTCUT_DEFAULT_GROUP_ID',
      '69d37a58-0ef6-42a1-90f4-b29202007c42',
    );
    this.defaultWorkflowStateId = Number(
      this.config.get<string>('SHORTCUT_DEFAULT_WORKFLOW_STATE_ID', '500000006'),
    );
  }

  async createStory(input: CreateStoryInput): Promise<ShortcutStory> {
    const body = {
      name: input.name,
      description: input.description ?? '',
      story_type: input.story_type ?? 'feature',
      group_id: input.group_id ?? this.defaultGroupId,
      workflow_state_id:
        input.workflow_state_id ?? this.defaultWorkflowStateId,
    };

    const { data } = await this.rawRequest<ShortcutStory>(
      'POST',
      '/stories',
      body,
    );
    return data as ShortcutStory;
  }

  async getStory(storyId: number): Promise<ShortcutStory> {
    const { data } = await this.rawRequest<ShortcutStory>(
      'GET',
      `/stories/${storyId}`,
    );
    return data as ShortcutStory;
  }

  async updateStory(
    storyId: number,
    input: UpdateStoryInput,
  ): Promise<ShortcutStory> {
    const { data } = await this.rawRequest<ShortcutStory>(
      'PUT',
      `/stories/${storyId}`,
      input,
    );
    return data as ShortcutStory;
  }

  async deleteStory(storyId: number): Promise<void> {
    await this.rawRequest('DELETE', `/stories/${storyId}`);
  }

  async searchStories(query: string, pageSize = 25): Promise<ShortcutSearchResult> {
    const params = new URLSearchParams({
      query,
      page_size: String(pageSize),
    });
    const { data } = await this.rawRequest<ShortcutSearchResult>(
      'GET',
      `/search/stories?${params.toString()}`,
    );
    return data as ShortcutSearchResult;
  }

  async listWorkflows(): Promise<Workflow[]> {
    const { data } = await this.rawRequest<Workflow[]>('GET', '/workflows');
    return data as Workflow[];
  }

  async rawRequest<T = unknown>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; data: T | null }> {
    return this.request<T>(method, path, body);
  }

  async resolveWorkflowStateName(stateId: number): Promise<string> {
    const map = await this.getWorkflowStateMap();
    return map.get(stateId) ?? `State ${stateId}`;
  }

  async fetchStoriesInDoneStates(pageSize = 50): Promise<ShortcutStory[]> {
    const doneStateIds = this.getDoneStateIds();
    const workflows = await this.listWorkflows();
    const doneStates = workflows.flatMap((w) =>
      w.states.filter((s) =>
        doneStateIds.length > 0
          ? doneStateIds.includes(s.id)
          : s.type === 'done',
      ),
    );

    const stories: ShortcutStory[] = [];
    const seen = new Set<number>();

    for (const state of doneStates) {
      const result = await this.searchStories(
        `state:"${state.name}"`,
        pageSize,
      );
      for (const story of result.data) {
        if (!seen.has(story.id)) {
          seen.add(story.id);
          stories.push(story);
        }
      }
    }

    return stories;
  }

  private workflowStateMap: Map<number, string> | null = null;

  private async getWorkflowStateMap(): Promise<Map<number, string>> {
    if (this.workflowStateMap) {
      return this.workflowStateMap;
    }
    const workflows = await this.listWorkflows();
    const map = new Map<number, string>();
    for (const workflow of workflows) {
      for (const state of workflow.states) {
        map.set(state.id, state.name);
      }
    }
    this.workflowStateMap = map;
    return map;
  }

  private getDoneStateIds(): number[] {
    const raw = this.config.get<string>('SHORTCUT_DONE_STATE_IDS', '');
    if (!raw.trim()) {
      return [];
    }
    return raw
      .split(',')
      .map((id) => Number(id.trim()))
      .filter((id) => Number.isFinite(id) && id > 0);
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; data: T | null }> {
    const url = `${SHORTCUT_API_BASE}${path}`;
    const response = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Shortcut-Token': this.token,
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    const text = await response.text();
    let payload: unknown = text;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      // keep raw text
    }

    if (!response.ok) {
      this.logger.error(
        `Shortcut API ${method} ${path} failed: ${response.status}`,
        typeof payload === 'string' ? payload : JSON.stringify(payload),
      );
      const message =
        typeof payload === 'object' &&
        payload !== null &&
        'message' in payload &&
        typeof (payload as { message: unknown }).message === 'string'
          ? (payload as { message: string }).message
          : text || response.statusText;
      throw new Error(`Shortcut API error (${response.status}): ${message}`);
    }

    if (response.status === 204) {
      return { status: 204, data: null };
    }

    return { status: response.status, data: payload as T };
  }
}
