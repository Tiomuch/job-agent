import { collectVacancies } from "../dou/collect.js";
import { createSheetsClient } from "../sheets.js";
import { createSheetsStore } from "../sheetsStore.js";
import { runDaily } from "../daily.js";
import { kyivDate } from "../date.js";
import { existsSync, readFileSync, appendFileSync } from "node:fs";
import { loadEnv, loadLlmEnv } from "../env.js";
import { assessVacancy } from "../llm/assess.js";
import type { Vacancy } from "../types.js";
import { llmText } from "../trackRows.js";
import { runCompanyAgent } from "../agent/companyAgent.js";

const env = loadEnv();
const today = kyivDate();

const vacancies = await collectVacancies();
if (vacancies.length === 0) {
  // Every feed failed or came back empty. Stop BEFORE touching the sheets.
  throw new Error("No vacancies fetched from any feed; leaving the sheets untouched.");
}

const store = createSheetsStore(createSheetsClient(), env.SHEET_ID);

const profile = process.env.PROFILE_MD || (existsSync("profile.md") ? readFileSync("profile.md", "utf-8") : "");
const llm = process.env.LLM_API_KEY && profile ? loadLlmEnv() : undefined;
if (!llm) console.warn("LLM is off: no LLM_API_KEY or profile.");

const assess = llm
  ? async (v: Vacancy) => {
    const r = await assessVacancy(v, profile, {
      apiKey: llm.LLM_API_KEY,
      baseUrl: llm.LLM_BASE_URL,
      model: llm.LLM_MODEL,
      reasoningEffort: llm.LLM_REASONING_EFFORT,
    });
    if (r.label === 0) return r; // rejected anyway, save the requests

    try {
      const company = await runCompanyAgent(v, llm);
      if (company.small) {
        r.label = 1; // a caveat caps the verdict at "maybe"
        r.assessment.concerns.push(`Small company: ${company.size}`);
      }
    } catch (err) {
      console.warn(`Agent failed for ${v.id}: ${err instanceof Error ? err.message : err}`);
    }
    return r;
  }
  : undefined;

const report: string[] = [];
const assessAndReport =
  assess &&
  (async (v: Vacancy) => {
    try {
      const r = await assess(v);
      report.push(`- [${v.title}](${v.url}), ${v.company ?? "?"}: ${llmText(r.label, r.assessment)}`);
      return r;
    } catch (err) {
      report.push(`- [${v.title}](${v.url}): LLM failed`);
      throw err;
    }
  });

const s = await runDaily({ vacancies, store, today, assess: assessAndReport });

if (process.env.GITHUB_STEP_SUMMARY) {
  const text =
    `## ${today}\n\nFetched ${s.fetched}, new ${s.newAccepted}, rejected by rules ${s.newRejected}, moved to Main ${s.archivedToMain}.\n\n` +
    (report.join("\n") || "No new LLM assessments.") + "\n";
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
}

console.log(
  `\n${today}: fetched ${s.fetched}, already seen ${s.alreadySeen}, ` +
  `new for you ${s.newAccepted}, rejected by rules ${s.newRejected}, ` +
  `moved to Main ${s.archivedToMain}. "New" now has ${s.newSheetSize} vacancies.`,
);
