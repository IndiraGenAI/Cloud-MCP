import type { ShortcutStory } from './shortcut.types';

export type ShortcutHttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface ShortcutApiRequestInput {
  method: ShortcutHttpMethod;
  path: string;
  body?: Record<string, unknown>;
  confirm?: boolean;
}

export interface ShortcutApiCapabilities {
  apiBase: string;
  pathAllowlist: string[];
  methodsRequiringConfirmation: ShortcutHttpMethod[];
  putRequiresConfirmationWhen: string;
  example: {
    tool: string;
    read: ShortcutApiRequestInput;
    destructive: ShortcutApiRequestInput;
  };
}

export interface ShortcutApiAuditEntry {
  timestamp: string;
  method: ShortcutHttpMethod;
  path: string;
  status: number | 'blocked' | 'confirmation_required';
}

export interface ShortcutApiConfirmationRequired {
  confirmation_required: true;
  method: ShortcutHttpMethod;
  path: string;
  description: string;
}

export interface ShortcutApiPathBlocked {
  blocked: true;
  method: ShortcutHttpMethod;
  path: string;
  error: string;
  allowedPrefixes: string[];
}

export type ShortcutApiStorySideEffect =
  | { action: 'upsert'; story: ShortcutStory }
  | { action: 'mark_deleted'; storyId: number };

export interface ShortcutApiExecuted {
  executed: true;
  status: number;
  data: unknown;
  storySideEffect?: ShortcutApiStorySideEffect;
}

export type ShortcutApiResult =
  | ShortcutApiConfirmationRequired
  | ShortcutApiPathBlocked
  | ShortcutApiExecuted;
