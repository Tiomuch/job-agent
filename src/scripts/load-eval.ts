import { loadEnv } from "../env.js";
import { collectVacancies } from "../dou/collect.js";
import { createSheetsClient, ensureHeader, readColumn, appendRows } from "../sheets.js";
import { EVAL_HEADER, toEvalRow } from "../evalRows.js";
import { filterVacancy } from "../filter.js";
import type { Vacancy } from "../types.js";

const SHEET = "Eval";
/**
 * To save labeling time, vacancies that the rules reject outright are NOT added to the sheet,
 * except every Nth one (chosen deterministically by id). That audit sample keeps the
 * "false reject" check honest without making you label obvious junk. Use --all to add everything.
 */
const AUDIT_EVERY = 5;

const loadAll = process.argv.includes("--all");
const env = loadEnv();

const all = await collectVacancies();

const sheets = createSheetsClient();
await ensureHeader(sheets, env.SHEET_ID, SHEET, EVAL_HEADER);
const existing = new Set(await readColumn(sheets, env.SHEET_ID, `${SHEET}!A2:A`));
const fresh = all.filter((v) => !existing.has(v.id));

const isAudit = (v: Vacancy) => Number(v.id) % AUDIT_EVERY === 0;
const toAdd = loadAll ? fresh : fresh.filter((v) => !filterVacancy(v).rejected || isAudit(v));

await appendRows(sheets, env.SHEET_ID, SHEET, toAdd.map(toEvalRow));
console.log(
  `\nTotal unique: ${all.length}. Already in sheet: ${all.length - fresh.length}. ` +
    `Skipped by rules: ${fresh.length - toAdd.length}. Added to "${SHEET}": ${toAdd.length}`,
);
