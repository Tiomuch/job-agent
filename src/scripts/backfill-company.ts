import { loadEnv, loadLlmEnv } from "../env.js";
import { runCompanyAgent } from "../agent/companyAgent.js";
import { createSheetsClient, readRange, writeRange } from "../sheets.js";
import { COL, SHEETS, normalizeRow, rowId } from "../trackRows.js";

const { SHEET_ID } = loadEnv();
const llm = loadLlmEnv();
const sheets = createSheetsClient();
const column = String.fromCharCode("A".charCodeAt(0) + COL.llm);
let failuresInRow = 0;

for (const sheet of [SHEETS.new, SHEETS.main]) {
    const rows = (await readRange(sheets, SHEET_ID, `${sheet}!A2:${column}`)).map(normalizeRow);
    const todo = rows.filter((r) => {
        const text = String(r[COL.llm]);
        return /^(maybe|strong):/.test(text) && !text.includes("Small company") && !r[COL.status];
    });
    console.log(`${sheet}: ${todo.length} to check`);

    for (const [n, row] of todo.entries()) {
        if (failuresInRow >= 3) break;
        try {
            const company = await runCompanyAgent(
                { url: String(row[COL.url]), description: String(row[COL.description]) },
                llm,
            );
            failuresInRow = 0;
            console.log(`  ${n + 1}/${todo.length} ${row[COL.company]}: ${company.size}`);
            if (!company.small) continue;

            const text = `${String(row[COL.llm]).replace(/^strong:/, "maybe:")} | Small company: ${company.size}`;
            const ids = await readRange(sheets, SHEET_ID, `${sheet}!A2:A`);
            const i = ids.findIndex((x) => String(x[0] ?? "").trim() === rowId(row));
            if (i >= 0) await writeRange(sheets, SHEET_ID, `${sheet}!${column}${i + 2}`, [[text]]);
        } catch (err) {
            failuresInRow++;
            console.warn(`  FAILED ${rowId(row)}: ${err instanceof Error ? err.message : err}`);
        }
    }
}