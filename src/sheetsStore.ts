import type { Store } from "./daily.js";
import { SHEETS, TRACK_WIDTH, normalizeRow, rowId, type TrackRow } from "./trackRows.js";
import { appendRows, clearRange, readColumn, readRange, writeRange, type SheetsClient } from "./sheets.js";

const lastColumn = String.fromCharCode("A".charCodeAt(0) + TRACK_WIDTH - 1); // up to 26 columns

export function createSheetsStore(sheets: SheetsClient, spreadsheetId: string): Store {
  const newRange = `${SHEETS.new}!A2:${lastColumn}`;
  return {
    async readNew() {
      const rows = await readRange(sheets, spreadsheetId, newRange);
      return rows.map(normalizeRow).filter((r) => rowId(r) !== "");
    },
    async readIds(sheet) {
      return new Set(await readColumn(sheets, spreadsheetId, `${SHEETS[sheet === "Main" ? "main" : "rejected"]}!A2:A`));
    },
    async appendMain(rows: TrackRow[]) {
      await appendRows(sheets, spreadsheetId, SHEETS.main, rows);
    },
    async appendRejected(rows) {
      await appendRows(sheets, spreadsheetId, SHEETS.rejected, rows);
    },
    async replaceNew(rows: TrackRow[]) {
      await clearRange(sheets, spreadsheetId, newRange);
      await writeRange(sheets, spreadsheetId, `${SHEETS.new}!A2`, rows);
    },
  };
}
