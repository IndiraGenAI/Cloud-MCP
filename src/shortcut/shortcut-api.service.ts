import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ShortcutAuditService } from './shortcut-audit.service';
import type {
  ShortcutApiCapabilities,
  ShortcutApiConfirmationRequired,
  ShortcutApiExecuted,
  ShortcutApiRequestInput,
  ShortcutApiResult,
  ShortcutApiStorySideEffect,
  ShortcutHttpMethod,
} from './shortcut-api.types';
import { ShortcutService } from './shortcut.service';
import type { ShortcutStory } from './shortcut.types';

const DEFAULT_ALLOWLIST = [
  '/stories',
  '/epics',
  '/iterations',
  '/labels',
  '/workflows',
  '/groups',
  '/search',
];

const STORY_PATH = /^\/stories(?:\/(\d+))?\/?$/;

@Injectable()
export class ShortcutApiService {
  private readonly pathAllowlist: string[];

  constructor(
    private readonly config: ConfigService,
    private readonly shortcut: ShortcutService,
    private readonly audit: ShortcutAuditService,
  ) {
    this.pathAllowlist = this.parseAllowlist(
      this.config.get<string>('SHORTCUT_API_PATH_ALLOWLIST', ''),
    );
  }

  getCapabilities(): ShortcutApiCapabilities {
    return {
      apiBase: 'https://api.app.shortcut.com/api/v3',
      pathAllowlist: this.pathAllowlist,
      methodsRequiringConfirmation: ['DELETE'],
      putRequiresConfirmationWhen:
        'body.archived is true (boolean or string "true")',
      example: {
        tool: 'shortcut_api_request',
        read: {
          method: 'GET',
          path: '/stories/52',
        },
        destructive: {
          method: 'DELETE',
          path: '/stories/52',
          confirm: true,
        },
      },
    };
  }

  async execute(input: ShortcutApiRequestInput): Promise<ShortcutApiResult> {
    const method = input.method;
    const path = this.normalizePath(input.path);
    const body = input.body;
    const confirm = input.confirm === true;

    if (!this.isPathAllowed(path)) {
      this.audit.append(method, path, 'blocked');
      return {
        blocked: true,
        method,
        path,
        error: `Path not allowed. Must start with one of: ${this.pathAllowlist.join(', ')}`,
        allowedPrefixes: this.pathAllowlist,
      };
    }

    if (this.requiresConfirmation(method, body) && !confirm) {
      this.audit.append(method, path, 'confirmation_required');
      return this.buildConfirmationRequired(method, path, body);
    }

    try {
      const { status, data } = await this.shortcut.rawRequest(
        method,
        path,
        body,
      );
      this.audit.append(method, path, status);

      let storySideEffect = this.resolveStorySideEffect(
        method,
        path,
        status,
        data,
      );

      if (
        !storySideEffect &&
        method === 'PUT' &&
        status >= 200 &&
        status < 300
      ) {
        const storyId = this.extractStoryId(path);
        if (storyId) {
          try {
            const story = await this.shortcut.getStory(storyId);
            storySideEffect = { action: 'upsert', story };
          } catch {
            // Sheet sync skipped if story cannot be re-fetched.
          }
        }
      }

      const executed: ShortcutApiExecuted = {
        executed: true,
        status,
        data: status === 204 ? { ok: true, status: 204 } : data,
        ...(storySideEffect ? { storySideEffect } : {}),
      };
      return executed;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      const statusMatch = message.match(/\((\d{3})\)/);
      const status = statusMatch ? Number(statusMatch[1]) : 0;
      this.audit.append(method, path, status > 0 ? status : 500);
      throw error;
    }
  }

  private parseAllowlist(raw: string): string[] {
    const fromEnv = raw
      .split(',')
      .map((p) => p.trim())
      .filter((p) => p.startsWith('/'));
    return fromEnv.length > 0 ? fromEnv : DEFAULT_ALLOWLIST;
  }

  private normalizePath(path: string): string {
    const trimmed = path.trim();
    if (!trimmed.startsWith('/')) {
      return `/${trimmed}`;
    }
    if (trimmed.includes('..')) {
      throw new Error('Path must not contain ".." segments');
    }
    return trimmed;
  }

  private isPathAllowed(path: string): boolean {
    const pathOnly = path.split('?')[0] ?? path;
    return this.pathAllowlist.some(
      (prefix) =>
        pathOnly === prefix || pathOnly.startsWith(`${prefix}/`),
    );
  }

  private requiresConfirmation(
    method: ShortcutHttpMethod,
    body?: Record<string, unknown>,
  ): boolean {
    if (method === 'DELETE') {
      return true;
    }
    if (method === 'PUT' && this.putArchivesStory(body)) {
      return true;
    }
    return false;
  }

  private putArchivesStory(body?: Record<string, unknown>): boolean {
    if (!body || !('archived' in body)) {
      return false;
    }
    const archived = body.archived;
    if (archived === true) {
      return true;
    }
    return typeof archived === 'string' && archived.toLowerCase() === 'true';
  }

  private buildConfirmationRequired(
    method: ShortcutHttpMethod,
    path: string,
    body?: Record<string, unknown>,
  ): ShortcutApiConfirmationRequired {
    let description: string;
    if (method === 'DELETE') {
      const storyId = this.extractStoryId(path);
      description = storyId
        ? `DELETE ${path} will permanently delete Shortcut story ${storyId}. Re-run with confirm: true to execute.`
        : `DELETE ${path} is a destructive operation. Re-run with confirm: true to execute.`;
    } else {
      description =
        `PUT ${path} with archived=true will archive the resource. ` +
        `Body: ${JSON.stringify(body ?? {})}. Re-run with confirm: true to execute.`;
    }
    return {
      confirmation_required: true,
      method,
      path,
      description,
    };
  }

  private resolveStorySideEffect(
    method: ShortcutHttpMethod,
    path: string,
    status: number,
    data: unknown,
  ): ShortcutApiStorySideEffect | undefined {
    if (status < 200 || status >= 300) {
      return undefined;
    }

    const storyId = this.extractStoryId(path);
    if (!storyId && method !== 'POST') {
      return undefined;
    }

    if (method === 'DELETE' && storyId) {
      return { action: 'mark_deleted', storyId };
    }

    if (method === 'POST' && path.split('?')[0] === '/stories') {
      const story = this.asStory(data);
      return story ? { action: 'upsert', story } : undefined;
    }

    if (method === 'PUT' && storyId) {
      const story = this.asStory(data);
      return story ? { action: 'upsert', story } : undefined;
    }

    return undefined;
  }

  private extractStoryId(path: string): number | undefined {
    const pathOnly = path.split('?')[0] ?? path;
    const match = STORY_PATH.exec(pathOnly);
    if (!match?.[1]) {
      return undefined;
    }
    const id = Number(match[1]);
    return Number.isFinite(id) && id > 0 ? id : undefined;
  }

  private asStory(data: unknown): ShortcutStory | undefined {
    if (
      typeof data === 'object' &&
      data !== null &&
      'id' in data &&
      typeof (data as ShortcutStory).id === 'number'
    ) {
      return data as ShortcutStory;
    }
    return undefined;
  }
}
