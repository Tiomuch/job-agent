import { readFileSync } from "node:fs";
import { filterVacancy, extractYears } from "../filter.js";
import type { LabeledVacancy } from "../types.js";

/**
 * Debug helper: explains why the rules decided what they decided.
 * Usage: npm run eval:inspect -- <id | part of company or title> [--full]
 * The line sieve below is only a convenience and can miss things: use --full to print the whole text.
 */
const full = process.argv.includes("--full");
const query = (process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "").toLowerCase();
if (!query) {
  console.log("Usage: npm run eval:inspect -- <id | part of company or title> [--full]");
  process.exit(1);
}

const data: LabeledVacancy[] = JSON.parse(readFileSync("evals/dataset.json", "utf-8"));
const found = data.filter(
  ({ vacancy: v }) =>
    v.id === query || `${v.company ?? ""} ${v.title}`.toLowerCase().includes(query),
);
if (found.length === 0) console.log("Nothing found.");

const INTERESTING =
  /(\d+\s*\+?\s*(years?|yrs?|рок|рік|років))|unpaid|безоплат|volunteer|волонтер|python|\bc1\b|\bc2\b|english|англійськ|military|військов|computer vision|time ?zone|\bpst\b|pacific|eastern|overlap|working hours|schedule|графік|годин|часов|час[уі]\b|вечір|пізн|дзвін|зустріч|calls?\b|meetings?\b|evening|каліфорн|california|сша|\bus\b|клієнт/i;

for (const item of found) {
  const v = item.vacancy;
  const r = filterVacancy(v);
  console.log("\n" + "=".repeat(70));
  console.log(`${v.company} | ${v.title}   (id ${v.id}, your label: ${item.myScore})`);
  console.log(`decision: ${r.rejected ? "REJECTED" : "kept"}, score ${r.score}`);
  r.reasons.forEach((x) => console.log("  - " + x));
  console.log("years found:", extractYears(v.description));
  console.log(full ? "\nFULL TEXT:" : "\nlines that mention years / python / English / schedule / calls / US (use --full for everything):");
  v.description
    .split("\n")
    .filter((l) => full || INTERESTING.test(l))
    .forEach((l) => console.log("  > " + (full ? l.trim() : l.trim().slice(0, 220))));
}
