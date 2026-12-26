import { readFileSync } from "node:fs";
import { loadEnv, loadLlmEnv } from "../env.js";
import { assessVacancy } from "../llm/assess.js";
import { createSheetsClient, readRange, writeRange } from "../sheets.js";
import { COL, SHEETS, llmText, normalizeRow, rowId, type TrackRow } from "../trackRows.js";
import type { Vacancy } from "../types.js";

/** Rebuilds what the prompt needs from a sheet row. */
function toVacancy(row: TrackRow): Vacancy {
    const text = (col: number) => String(row[col] ?? "");
    const places = text(COL.locations).split(", ").filter(Boolean);
    return {
        id: rowId(row),
        url: text(COL.url),
        title: text(COL.title),
        company: text(COL.company) || null,
        salaryText: text(COL.salary) === "unknown" ? null : text(COL.salary) || null,
        salaryMin: null,
        salaryMax: null,
        remote: text(COL.remote) === "yes",
        abroad: places.includes("за кордоном"),
        locations: places.filter((p) => p !== "за кордоном"),
        publishedAt: text(COL.published) || null,
        description: text(COL.description),
    };
}

const { SHEET_ID } = loadEnv();
const llm = loadLlmEnv();
const profile = readFileSync("profile.md", "utf-8");
const sheets = createSheetsClient();
const column = String.fromCharCode("A".charCodeAt(0) + COL.llm);

let done = 0;
let failuresInRow = 0;

for (const sheet of [SHEETS.new, SHEETS.main]) {
    const rows = (await readRange(sheets, SHEET_ID, `${sheet}!A2:${column}`)).map(normalizeRow);
    const todo = rows.filter((r) => rowId(r) && !r[COL.llm] && !r[COL.status] && r[COL.description]);
    console.log(`${sheet}: ${todo.length} to assess`);

    for (const row of todo) {
        if (failuresInRow >= 3) break;
        try {
            const r = await assessVacancy(toVacancy(row), profile, {
                apiKey: llm.LLM_API_KEY,
                baseUrl: llm.LLM_BASE_URL,
                model: llm.LLM_MODEL,
                reasoningEffort: llm.LLM_REASONING_EFFORT,
            });
            // Find the row again: the sheet may have been sorted in the meantime.
            const ids = await readRange(sheets, SHEET_ID, `${sheet}!A2:A`);
            const i = ids.findIndex((x) => String(x[0] ?? "").trim() === rowId(row));
            if (i >= 0) await writeRange(sheets, SHEET_ID, `${sheet}!${column}${i + 2}`, [[llmText(r.label, r.assessment)]]);
            failuresInRow = 0;
            if (++done % 10 === 0) console.log(`  ${done} done`);
        } catch (err) {
            failuresInRow++;
            console.warn(`  FAILED ${rowId(row)}: ${err instanceof Error ? err.message : err}`);
        }
    }
}

console.log(`Assessed ${done} vacancies.`);