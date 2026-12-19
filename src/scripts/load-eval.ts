import { loadEnv } from "../env.js";
import { fetchDouFeed } from "../dou/fetch.js";
import { parseDouFeed } from "../dou/parse.js";
import { createSheetsClient, ensureHeader, readColumn, appendRows } from "../sheets.js";
import { EVAL_HEADER, toEvalRow } from "../evalRows.js";

const SHEET = "Eval";

const env = loadEnv();
const xml = await fetchDouFeed(env.DOU_FEED_URL);
const vacancies = parseDouFeed(xml);
console.log(`Feed: ${vacancies.length} vacancies`);

const sheets = createSheetsClient();
await ensureHeader(sheets, env.SHEET_ID, SHEET, EVAL_HEADER);

// Idempotent: running twice never creates duplicates.
const existing = new Set(await readColumn(sheets, env.SHEET_ID, `${SHEET}!A2:A`));
const fresh = vacancies.filter((v) => !existing.has(v.id));

await appendRows(sheets, env.SHEET_ID, SHEET, fresh.map(toEvalRow));
console.log(`Added ${fresh.length} new, skipped ${vacancies.length - fresh.length} already in "${SHEET}"`);
