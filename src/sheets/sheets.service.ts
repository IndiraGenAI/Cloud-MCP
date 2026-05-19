import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { google, sheets_v4 } from 'googleapis';
import type { ShortcutStory } from '../shortcut/shortcut.types';
import type { SheetsAppendResult, SheetsSyncResult, StorySheetRow } from './sheets.types';

const HEADER_ROW = [
  'Story ID',
  'Title',
  'Description',
  'Status',
  'URL',
  'Synced At',
];

const MAX_DESCRIPTION_LENGTH = 49000;

@Injectable()
export class SheetsService {
  private readonly logger = new Logger(SheetsService.name);
  private readonly spreadsheetId: string;
  private readonly sheetName: string;
  private readonly sheets: sheets_v4.Sheets | null;

  constructor(private readonly config: ConfigService) {
    this.spreadsheetId = this.config.get<string>('GOOGLE_SHEETS_SPREADSHEET_ID', '');
    this.sheetName = this.config.get<string>('GOOGLE_SHEETS_TAB_NAME', 'Done Stories');
    this.sheets = this.createClient();
  }

  isConfigured(): boolean {
    return Boolean(this.spreadsheetId && this.sheets);
  }

  async appendOrUpdateStoryRow(
    row: StorySheetRow,
  ): Promise<SheetsAppendResult> {
    const client = this.ensureClient();
    await this.ensureHeaderRow(client);

    const existingRow = await this.findRowByStoryId(client, row.storyId);
    const values = [this.rowToValues(row)];

    if (existingRow !== null) {
      const range = `${this.sheetName}!A${existingRow}:F${existingRow}`;
      await client.spreadsheets.values.update({
        spreadsheetId: this.spreadsheetId,
        range,
        valueInputOption: 'USER_ENTERED',
        requestBody: { values },
      });
      return {
        spreadsheetId: this.spreadsheetId,
        sheetName: this.sheetName,
        rowNumber: existingRow,
        updated: true,
        storyId: row.storyId,
      };
    }

    const append = await client.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: `${this.sheetName}!A:F`,
      valueInputOption: 'USER_ENTERED',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values },
    });

    const updatedRange = append.data.updates?.updatedRange ?? '';
    const match = updatedRange.match(/!A(\d+):/);
    const rowNumber = match ? Number(match[1]) : 0;

    return {
      spreadsheetId: this.spreadsheetId,
      sheetName: this.sheetName,
      rowNumber,
      updated: false,
      storyId: row.storyId,
    };
  }

  async syncStories(
    stories: ShortcutStory[],
    resolveStatus: (story: ShortcutStory) => string | Promise<string>,
  ): Promise<SheetsSyncResult> {
    const result: SheetsSyncResult = {
      spreadsheetId: this.spreadsheetId,
      sheetName: this.sheetName,
      synced: 0,
      skipped: 0,
      errors: [],
    };

    if (!this.isConfigured()) {
      throw new Error(
        'Google Sheets is not configured. Set GOOGLE_SHEETS_SPREADSHEET_ID and GOOGLE_SERVICE_ACCOUNT_JSON.',
      );
    }

    const seen = new Set<number>();

    for (const story of stories) {
      if (seen.has(story.id)) {
        result.skipped += 1;
        continue;
      }
      seen.add(story.id);

      try {
        const status = await Promise.resolve(resolveStatus(story));
        await this.appendOrUpdateStoryRow({
          storyId: story.id,
          title: story.name,
          description: this.truncate(story.description ?? ''),
          status,
          url: story.app_url,
          syncedAt: new Date().toISOString(),
        });
        result.synced += 1;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);
        this.logger.error(`Failed to sync story ${story.id}: ${message}`);
        result.errors.push(`sc-${story.id}: ${message}`);
      }
    }

    return result;
  }

  storyToRow(story: ShortcutStory, status: string): StorySheetRow {
    return {
      storyId: story.id,
      title: story.name,
      description: this.truncate(story.description ?? ''),
      status,
      url: story.app_url,
      syncedAt: new Date().toISOString(),
    };
  }

  private createClient(): sheets_v4.Sheets | null {
    const raw = this.config.get<string>('GOOGLE_SERVICE_ACCOUNT_JSON');
    if (!raw || !this.spreadsheetId) {
      if (!raw) {
        this.logger.warn(
          'GOOGLE_SERVICE_ACCOUNT_JSON not set — Google Sheets tools disabled',
        );
      }
      return null;
    }

    try {
      const credentials = JSON.parse(raw) as Record<string, unknown>;
      const auth = new google.auth.GoogleAuth({
        credentials,
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
      });
      return google.sheets({ version: 'v4', auth });
    } catch (error) {
      this.logger.error('Invalid GOOGLE_SERVICE_ACCOUNT_JSON', error);
      return null;
    }
  }

  private ensureClient(): sheets_v4.Sheets {
    if (!this.sheets || !this.spreadsheetId) {
      throw new Error(
        'Google Sheets is not configured. Set GOOGLE_SHEETS_SPREADSHEET_ID and GOOGLE_SERVICE_ACCOUNT_JSON on Railway.',
      );
    }
    return this.sheets;
  }

  private async ensureHeaderRow(client: sheets_v4.Sheets): Promise<void> {
    const range = `${this.sheetName}!A1:F1`;
    const existing = await client.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range,
    });

    const firstRow = existing.data.values?.[0];
    if (firstRow?.[0] === HEADER_ROW[0]) {
      return;
    }

    await client.spreadsheets.values.update({
      spreadsheetId: this.spreadsheetId,
      range,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [HEADER_ROW] },
    });
  }

  private async findRowByStoryId(
    client: sheets_v4.Sheets,
    storyId: number,
  ): Promise<number | null> {
    const column = await client.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: `${this.sheetName}!A:A`,
    });

    const rows = column.data.values ?? [];
    const target = String(storyId);

    for (let i = 1; i < rows.length; i += 1) {
      if (rows[i]?.[0] === target) {
        return i + 1;
      }
    }

    return null;
  }

  private rowToValues(row: StorySheetRow): string[] {
    return [
      String(row.storyId),
      row.title,
      row.description,
      row.status,
      row.url,
      row.syncedAt,
    ];
  }

  private truncate(text: string): string {
    if (text.length <= MAX_DESCRIPTION_LENGTH) {
      return text;
    }
    return `${text.slice(0, MAX_DESCRIPTION_LENGTH)}…`;
  }
}
