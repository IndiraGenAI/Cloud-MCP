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

    return this.request<ShortcutStory>('POST', '/stories', body);
  }

  async getStory(storyId: number): Promise<ShortcutStory> {
    return this.request<ShortcutStory>('GET', `/stories/${storyId}`);
  }

  async updateStory(
    storyId: number,
    input: UpdateStoryInput,
  ): Promise<ShortcutStory> {
    return this.request<ShortcutStory>('PUT', `/stories/${storyId}`, input);
  }

  async searchStories(query: string, pageSize = 25): Promise<ShortcutSearchResult> {
    const params = new URLSearchParams({
      query,
      page_size: String(pageSize),
    });
    return this.request<ShortcutSearchResult>(
      'GET',
      `/search/stories?${params.toString()}`,
    );
  }

  async listWorkflows(): Promise<Workflow[]> {
    return this.request<Workflow[]>('GET', '/workflows');
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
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

    return payload as T;
  }
}
