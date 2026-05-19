export interface StorySheetRow {
  storyId: number;
  title: string;
  description: string;
  status: string;
  url: string;
  syncedAt: string;
}

export interface SheetsAppendResult {
  spreadsheetId: string;
  sheetName: string;
  rowNumber: number;
  updated: boolean;
  storyId: number;
}

export interface SheetsSyncResult {
  spreadsheetId: string;
  sheetName: string;
  synced: number;
  skipped: number;
  errors: string[];
}

export type SheetSyncOk = {
  ok: true;
  result: SheetsAppendResult;
};

export type SheetSyncError = {
  ok: false;
  error: string;
};

export type SheetSyncResult = SheetSyncOk | SheetSyncError;
