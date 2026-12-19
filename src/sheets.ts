import { google, type sheets_v4 } from "googleapis";

export type SheetsClient = sheets_v4.Sheets;

/** Credentials come from GOOGLE_APPLICATION_CREDENTIALS (or keyless auth in CI). */
export function createSheetsClient(): SheetsClient {
  const auth = new google.auth.GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  return google.sheets({ version: "v4", auth });
}

export async function readColumn(
  sheets: SheetsClient,
  spreadsheetId: string,
  range: string,
): Promise<string[]> {
  const res = await sheets.spreadsheets.values.get({ spreadsheetId, range });
  return (res.data.values ?? []).map((row) => String(row[0] ?? "")).filter(Boolean);
}

export async function appendRows(
  sheets: SheetsClient,
  spreadsheetId: string,
  sheetName: string,
  rows: string[][],
): Promise<void> {
  if (rows.length === 0) return;
  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${sheetName}!A1`,
    valueInputOption: "RAW",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: rows },
  });
}

/** Writes the header row only if the sheet is empty. */
export async function ensureHeader(
  sheets: SheetsClient,
  spreadsheetId: string,
  sheetName: string,
  header: string[],
): Promise<void> {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${sheetName}!A1:A1`,
  });
  if ((res.data.values?.length ?? 0) > 0) return;
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${sheetName}!A1`,
    valueInputOption: "RAW",
    requestBody: { values: [header] },
  });
}
