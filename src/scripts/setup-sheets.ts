import { loadEnv } from "../env.js";
import { createSheetsClient, ensureHeader } from "../sheets.js";
import {
  APPLIED_OPTIONS, COL, REJECTED_HEADER, SHEETS, STATUS_OPTIONS, TRACK_HEADER,
} from "../trackRows.js";

/** One-time (and safe to repeat) setup of the New / Main / Rejected sheets. */
const env = loadEnv();
const sheets = createSheetsClient();
const id = env.SHEET_ID;

const titles = async () => {
  const res = await sheets.spreadsheets.get({ spreadsheetId: id });
  return new Map((res.data.sheets ?? []).map((s) => [s.properties?.title ?? "", s.properties?.sheetId ?? 0]));
};

let ids = await titles();
if (!ids.has(SHEETS.rejected)) {
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: id,
    requestBody: { requests: [{ addSheet: { properties: { title: SHEETS.rejected } } }] },
  });
  ids = await titles();
}

await ensureHeader(sheets, id, SHEETS.new, [...TRACK_HEADER]);
await ensureHeader(sheets, id, SHEETS.main, [...TRACK_HEADER]);
await ensureHeader(sheets, id, SHEETS.rejected, REJECTED_HEADER);

const dropdown = (sheetId: number, column: number, options: string[]) => ({
  setDataValidation: {
    // no endRowIndex: the dropdown covers the whole column, also rows added later
    range: { sheetId, startRowIndex: 1, startColumnIndex: column, endColumnIndex: column + 1 },
    rule: {
      condition: { type: "ONE_OF_LIST", values: options.map((userEnteredValue) => ({ userEnteredValue })) },
      showCustomUi: true,
      strict: false,
    },
  },
});

const requests = [];
for (const name of [SHEETS.new, SHEETS.main, SHEETS.rejected]) {
  const sheetId = ids.get(name);
  if (sheetId === undefined) throw new Error(`Sheet "${name}" not found`);
  requests.push({
    updateSheetProperties: {
      properties: { sheetId, gridProperties: { frozenRowCount: 1 } },
      fields: "gridProperties.frozenRowCount",
    },
  });
  if (name !== SHEETS.rejected) {
    requests.push(dropdown(sheetId, COL.applied, APPLIED_OPTIONS));
    requests.push(dropdown(sheetId, COL.status, STATUS_OPTIONS));
  }
}
await sheets.spreadsheets.batchUpdate({ spreadsheetId: id, requestBody: { requests } });
console.log("Sheets are ready: New, Main, Rejected (headers, frozen header row, dropdowns for applied/status).");
