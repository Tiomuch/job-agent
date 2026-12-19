import { readFileSync } from "node:fs";
import { filterVacancy } from "../filter.js";
import type { LabeledVacancy, Label } from "../types.js";

const data: LabeledVacancy[] = JSON.parse(readFileSync("evals/dataset.json", "utf-8"));
const rows = data.map((d) => ({ ...d, result: filterVacancy(d.vacancy) }));

const labels: Label[] = [2, 1, 0];
const table = labels.map((l) => {
  const group = rows.filter((r) => r.myScore === l);
  const kept = group.filter((r) => !r.result.rejected);
  const scores = kept.map((r) => r.result.score);
  return {
    "my label": l,
    total: group.length,
    rejected: group.length - kept.length,
    kept: kept.length,
    "avg score (kept)": scores.length ? +(scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1) : "-",
    "min score (kept)": scores.length ? Math.min(...scores) : "-",
  };
});
console.log("\nRules vs your labels (goal: rejected = 0 for labels 1 and 2, as many as possible for 0)");
console.table(table);

// Pairwise ranking among kept vacancies: how often a "2" is ranked above a "0".
const kept = rows.filter((r) => !r.result.rejected);
const good = kept.filter((r) => r.myScore === 2);
const bad = kept.filter((r) => r.myScore === 0);
if (good.length && bad.length) {
  let wins = 0;
  for (const g of good) for (const b of bad) wins += g.result.score > b.result.score ? 1 : g.result.score === b.result.score ? 0.5 : 0;
  console.log(`Ranking: a "2" is scored above a "0" in ${((wins / (good.length * bad.length)) * 100).toFixed(0)}% of pairs (kept vacancies only)`);
}

const line = (r: (typeof rows)[number]) =>
  `  [${r.result.score}] ${r.vacancy.company ?? "?"} | ${r.vacancy.title}\n      you: ${r.myReason || "-"}\n      rules: ${r.result.reasons.join("; ") || "-"}`;

const falseRejects = rows.filter((r) => r.myScore >= 1 && r.result.rejected);
console.log(`\nFALSE REJECTS (you liked it, rules dropped it): ${falseRejects.length}`);
falseRejects.forEach((r) => console.log(`  (you gave ${r.myScore})\n${line(r)}`));

const noise = kept.filter((r) => r.myScore === 0).sort((a, b) => b.result.score - a.result.score);
console.log(`\nNOISE (you gave 0, rules kept it), highest score first: ${noise.length}`);
noise.forEach((r) => console.log(line(r)));

console.log("\nYOUR 2s, ranked by rules:");
rows
  .filter((r) => r.myScore === 2)
  .sort((a, b) => b.result.score - a.result.score)
  .forEach((r) => console.log(`${r.result.rejected ? "  (REJECTED)" : ""}${line(r)}`));

if (falseRejects.length > 0) process.exitCode = 1;
