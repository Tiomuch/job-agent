import type { Store } from "./daily.js";
import { COL, SHEETS, TRACK_WIDTH, normalizeRow, rowId, type TrackRow } from "./trackRows.js";
import { appendRows, clearRange, readColumn, readRange, writeRange, type SheetsClient } from "./sheets.js";
import { findOpenRows, type InactiveStore } from "./inactive.js";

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

export function createInactiveStore(sheets: SheetsClient, spreadsheetId: string): InactiveStore {
  const statusColumn = String.fromCharCode("A".charCodeAt(0) + COL.status);
  return {
    async readOpenMain() {
      const values = await readRange(sheets, spreadsheetId, `${SHEETS.main}!A1:${lastColumn}`);
      return findOpenRows(values.map((r) => r.map((c) => String(c ?? ""))));
    },
    async markInactive(ids) {
      // Read the ids again: you may have sorted the sheet while the pages were being checked.
      const current = await readRange(sheets, spreadsheetId, `${SHEETS.main}!A2:A`);
      const wanted = new Set(ids);
      for (const [i, row] of current.entries()) {
        if (wanted.has(String(row[0] ?? ""))) {
          await writeRange(sheets, spreadsheetId, `${SHEETS.main}!${statusColumn}${i + 2}`, [["inactive"]]);
        }
      }
    },
  };
}
