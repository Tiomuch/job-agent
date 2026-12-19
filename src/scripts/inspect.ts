import { readFileSync } from "node:fs";
import { filterVacancy, extractYears } from "../filter.js";
import type { LabeledVacancy } from "../types.js";

/**
 * Debug helper: explains why the rules decided what they decided.
 * Usage: npm run eval:inspect -- <id | part of company or title>
 */
const query = (process.argv[2] ?? "").toLowerCase();
if (!query) {
  console.log("Usage: npm run eval:inspect -- <id | part of company or title>");
  process.exit(1);
}

const data: LabeledVacancy[] = JSON.parse(readFileSync("evals/dataset.json", "utf-8"));
const found = data.filter(
  ({ vacancy: v }) =>
    v.id === query || `${v.company ?? ""} ${v.title}`.toLowerCase().includes(query),
);
if (found.length === 0) console.log("Nothing found.");

const INTERESTING =
  /(\d+\s*\+?\s*(years?|yrs?|рок|рік|років))|unpaid|безоплат|volunteer|волонтер|python|\bc1\b|\bc2\b|english|military|військов|computer vision|time ?zone|\bpst\b|pacific|eastern|overlap|working hours|годин|часов|сша/i;

for (const item of found) {
  const v = item.vacancy;
  const r = filterVacancy(v);
  console.log("\n" + "=".repeat(70));
  console.log(`${v.company} | ${v.title}   (id ${v.id}, your label: ${item.myScore})`);
  console.log(`decision: ${r.rejected ? "REJECTED" : "kept"}, score ${r.score}`);
  r.reasons.forEach((x) => console.log("  - " + x));
  console.log("years found:", extractYears(v.description));
  console.log("\nlines that mention years / python / unpaid / English / time zones:");
  v.description
    .split("\n")
    .filter((l) => INTERESTING.test(l))
    .forEach((l) => console.log("  > " + l.trim().slice(0, 220)));
}
