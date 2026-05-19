import { Injectable, Logger } from '@nestjs/common';
import { ShortcutService } from '../shortcut/shortcut.service';
import type { ShortcutStory } from '../shortcut/shortcut.types';
import { SheetsService } from './sheets.service';
import type { SheetSyncResult } from './sheets.types';

const DELETED_STATUS = 'Deleted';

@Injectable()
export class SheetSyncService {
  private readonly logger = new Logger(SheetSyncService.name);

  constructor(
    private readonly sheets: SheetsService,
    private readonly shortcut: ShortcutService,
  ) {}

  /**
   * Upsert a story row in Google Sheets keyed by story ID.
   * Non-fatal: returns { ok: false, error } instead of throwing.
   */
  async upsertStoryRow(story: ShortcutStory): Promise<SheetSyncResult> {
    if (!this.sheets.isConfigured()) {
      return {
        ok: false,
        error:
          'Google Sheets not configured. Set GOOGLE_SHEETS_SPREADSHEET_ID and GOOGLE_SERVICE_ACCOUNT_JSON.',
      };
    }

    try {
      const status = await this.shortcut.resolveWorkflowStateName(
        story.workflow_state_id,
      );
      const result = await this.sheets.appendOrUpdateStoryRow(
        this.sheets.storyToRow(story, status),
      );
      return { ok: true, result };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Sheet sync failed for story ${story.id}: ${message}`,
      );
      return { ok: false, error: message };
    }
  }

  /**
   * Mark a story row as deleted (status column) rather than removing the row.
   */
  async markStoryDeleted(
    storyId: number,
    snapshot?: Pick<ShortcutStory, 'name' | 'description' | 'app_url'>,
  ): Promise<SheetSyncResult> {
    if (!this.sheets.isConfigured()) {
      return {
        ok: false,
        error:
          'Google Sheets not configured. Set GOOGLE_SHEETS_SPREADSHEET_ID and GOOGLE_SERVICE_ACCOUNT_JSON.',
      };
    }

    try {
      const result = await this.sheets.appendOrUpdateStoryRow({
        storyId,
        title: snapshot?.name ?? `Story ${storyId}`,
        description: snapshot?.description ?? '',
        status: DELETED_STATUS,
        url: snapshot?.app_url ?? '',
        syncedAt: new Date().toISOString(),
      });
      return { ok: true, result };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Sheet delete mark failed for story ${storyId}: ${message}`,
      );
      return { ok: false, error: message };
    }
  }
}
