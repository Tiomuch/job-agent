import { mkdirSync, writeFileSync } from "node:fs";
import { loadEnv } from "../env.js";
import { createSheetsClient } from "../sheets.js";
import { rowToLabeled } from "../evalRows.js";
import type { LabeledVacancy } from "../types.js";

const env = loadEnv();
const sheets = createSheetsClient();

const res = await sheets.spreadsheets.values.get({
  spreadsheetId: env.SHEET_ID,
  range: "Eval!A1:K",
});
const [header, ...rows] = res.data.values ?? [];
if (!header) throw new Error('Sheet "Eval" is empty. Run `npm run eval:load` first.');

const labeled: LabeledVacancy[] = [];
let skipped = 0;
for (const row of rows) {
  const item = rowToLabeled(header.map(String), row.map(String));
  if (item) labeled.push(item);
  else skipped++;
}

mkdirSync("evals", { recursive: true });
writeFileSync("evals/dataset.json", JSON.stringify(labeled, null, 2), "utf-8");

const counts = [0, 1, 2].map((l) => `${l}: ${labeled.filter((x) => x.myScore === l).length}`);
console.log(`Exported ${labeled.length} labeled vacancies to evals/dataset.json (${counts.join(", ")})`);
if (skipped) console.log(`Skipped ${skipped} rows without a valid my_score (0, 1 or 2)`);
