import { readFileSync } from "node:fs";
import { filterVacancy } from "../filter.js";
import type { LabeledVacancy, Label } from "../types.js";

/**
 * The first DEV_COUNT labeled vacancies are the DEV set: the rules were tuned on them,
 * so their numbers are optimistic. Everything after them is the TEST set: the rules had
 * not seen those vacancies. Look at the test numbers, and if you then tune the rules
 * on test failures, the test set becomes a dev set and you need fresh data for a new test.
 */
const DEV_COUNT = 25;
const showAll = process.argv.includes("--all");
const NOISE_LIMIT = 15;

const data: LabeledVacancy[] = JSON.parse(readFileSync("evals/dataset.json", "utf-8"));
const rows = data.map((d) => ({ ...d, result: filterVacancy(d.vacancy) }));
type Row = (typeof rows)[number];

const line = (r: Row) =>
  `  [${r.result.score}] ${r.vacancy.company ?? "?"} | ${r.vacancy.title}\n      you: ${r.myReason || "-"}\n      rules: ${r.result.reasons.join("; ") || "-"}`;

function report(title: string, set: Row[]): number {
  console.log("\n" + "#".repeat(70) + `\n# ${title}: ${set.length} vacancies\n` + "#".repeat(70));
  if (set.length === 0) return 0;

  const labels: Label[] = [2, 1, 0];
  console.table(
    labels.map((l) => {
      const group = set.filter((r) => r.myScore === l);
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
    }),
  );

  const kept = set.filter((r) => !r.result.rejected);
  const good = kept.filter((r) => r.myScore === 2);
  const bad = kept.filter((r) => r.myScore === 0);
  if (good.length && bad.length) {
    let wins = 0;
    for (const g of good) for (const b of bad) wins += g.result.score > b.result.score ? 1 : g.result.score === b.result.score ? 0.5 : 0;
    console.log(`Ranking: a "2" is scored above a "0" in ${((wins / (good.length * bad.length)) * 100).toFixed(0)}% of pairs (kept vacancies only)`);
  }

  // What would an automatic score cutoff cost? Useful for deciding how many vacancies reach the LLM.
  console.log("\nIf vacancies below a score were dropped before the LLM step (kept vacancies only):");
  console.table(
    [-4, -2, 0, 2, 4, 6].map((t) => ({
      "drop score <": t,
      "lost 2s": kept.filter((r) => r.myScore === 2 && r.result.score < t).length,
      "lost 1s": kept.filter((r) => r.myScore === 1 && r.result.score < t).length,
      "removed 0s": kept.filter((r) => r.myScore === 0 && r.result.score < t).length,
    })),
  );

  const falseRejects = set.filter((r) => r.myScore >= 1 && r.result.rejected);
  console.log(`FALSE REJECTS (you liked it, rules dropped it): ${falseRejects.length}`);
  falseRejects.forEach((r) => console.log(`  (you gave ${r.myScore})\n${line(r)}`));

  const noise = kept.filter((r) => r.myScore === 0).sort((a, b) => b.result.score - a.result.score);
  console.log(`\nNOISE (you gave 0, rules kept it), highest score first: ${noise.length}`);
  noise.slice(0, showAll ? undefined : NOISE_LIMIT).forEach((r) => console.log(line(r)));
  if (!showAll && noise.length > NOISE_LIMIT) console.log(`  ... and ${noise.length - NOISE_LIMIT} more (use --all)`);

  const twos = set.filter((r) => r.myScore === 2).sort((a, b) => b.result.score - a.result.score);
  console.log(`\nYOUR 2s, ranked by rules: ${twos.length}`);
  twos.forEach((r) => console.log(`${r.result.rejected ? "  (REJECTED)" : ""}${line(r)}`));

  return falseRejects.length;
}

const falseRejectsDev = report("DEV set (rules were tuned on these)", rows.slice(0, DEV_COUNT));
const falseRejectsTest = report("TEST set (rules have NOT seen these)", rows.slice(DEV_COUNT));

console.log(
  "\nNote: vacancies that the rules rejected were mostly not added to the sheet (only every 5th one, as an audit sample),\n" +
    "so the number of rejected 0s in the TEST set is smaller than in reality. False rejects and ranking stay meaningful.",
);

if (falseRejectsDev + falseRejectsTest > 0) process.exitCode = 1;
