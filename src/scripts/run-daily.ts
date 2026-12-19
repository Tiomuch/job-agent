import { loadEnv } from "../env.js";
import { collectVacancies } from "../dou/collect.js";
import { createSheetsClient } from "../sheets.js";
import { createSheetsStore } from "../sheetsStore.js";
import { runDaily } from "../daily.js";
import { kyivDate } from "../date.js";

const env = loadEnv();
const today = kyivDate();

const vacancies = await collectVacancies();
if (vacancies.length === 0) {
  // Every feed failed or came back empty. Stop BEFORE touching the sheets.
  throw new Error("No vacancies fetched from any feed; leaving the sheets untouched.");
}

const store = createSheetsStore(createSheetsClient(), env.SHEET_ID);
const s = await runDaily({ vacancies, store, today });

console.log(
  `\n${today}: fetched ${s.fetched}, already seen ${s.alreadySeen}, ` +
    `new for you ${s.newAccepted}, rejected by rules ${s.newRejected}, ` +
    `moved to Main ${s.archivedToMain}. "New" now has ${s.newSheetSize} vacancies.`,
);
