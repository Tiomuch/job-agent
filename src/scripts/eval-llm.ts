import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadLlmEnv } from "../env.js";
import type { ReasoningEffort } from "../llm/client.js";
import { assessVacancy } from "../llm/assess.js";
import { PROMPT_VERSION, buildMessages } from "../llm/prompt.js";
import { addUsage, emptyUsage, estimateCostUsd, type Usage } from "../llm/cost.js";
import { computeMetrics, isHoldout, type Metrics, type Pair } from "../llm/metrics.js";
import type { Assessment, Label } from "../llm/schema.js";
import type { LabeledVacancy } from "../types.js";
import { createHash } from "node:crypto";

/**
 * Runs the LLM over your labeled vacancies and compares it with your labels.
 *   npm run eval:llm -- --dry                 estimate the cost, call nothing
 *   npm run eval:llm -- --limit 5             only 5 NEW vacancies (results are cached)
 *   npm run eval:llm -- --model <id>          override LLM_MODEL
 *   npm run eval:llm -- --effort none         reasoning effort: none | low | medium | high (cheaper = less thinking)
 *   npm run eval:llm -- --max-cost 0.5        stop starting new calls once this many USD are spent (default 0.5)
 *   npm run eval:llm -- --show-holdout        also print per-item errors for the hold-out set (do this rarely)
 */
const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(name);
const value = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

const env = loadLlmEnv();
const model = value("--model") ?? env.LLM_MODEL;
const effortArg = value("--effort") ?? env.LLM_REASONING_EFFORT;
if (effortArg !== undefined && !["none", "low", "medium", "high"].includes(effortArg)) {
  throw new Error(`--effort must be none, low, medium or high (got "${effortArg}")`);
}
const effort = effortArg as ReasoningEffort | undefined;
const limit = Number(value("--limit") ?? Infinity);
const maxCost = Number(value("--max-cost") ?? 0.5);
const concurrency = Number(value("--concurrency") ?? 3);

if (!existsSync("profile.md")) throw new Error("profile.md not found in the project root");
const profile = readFileSync("profile.md", "utf-8");
const data: LabeledVacancy[] = JSON.parse(readFileSync("evals/dataset.json", "utf-8"));

interface Cached {
  assessment: Assessment;
  label: Label;
  usage: Usage;
  servedModel?: string;
  ms: number;
}
const systemPrompt = buildMessages(profile, data[0]!.vacancy)[0].content;
const promptHash = createHash("sha256").update(systemPrompt).digest("hex").slice(0, 8);
const cacheFile = `evals/runs/${model.replace(/[^\w.-]/g, "_")}${effort ? `__effort-${effort}` : ""}__${PROMPT_VERSION}-${promptHash}.json`;
const cache: Record<string, Cached> = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf-8")) : {};
const save = () => writeFileSync(cacheFile, JSON.stringify(cache, null, 2), "utf-8");

/** Prefer the cost the API itself reports for each call; fall back to our token-based estimate. */
const costOf = (u: Usage) => u.billedUsd ?? estimateCostUsd(model, u);
const estimateOf = (u: Usage) =>
  estimateCostUsd(model, { promptTokens: u.promptTokens, cachedTokens: u.cachedTokens, outputTokens: u.outputTokens });
const money = (c: number | null) => (c === null ? "unknown (no price for this model)" : `$${c.toFixed(3)}`);

const todo = data.filter((d) => !cache[d.vacancy.id]).slice(0, limit);
console.log(`model: ${model}${effort ? ` (reasoning effort: ${effort})` : ""}, prompt ${PROMPT_VERSION}. In cache: ${data.length - data.filter((d) => !cache[d.vacancy.id]).length}, to run now: ${todo.length}`);

if (flag("--dry")) {
  const sample = buildMessages(profile, data[0]!.vacancy);
  const systemChars = sample[0].content.length;
  const avgUserChars = data.reduce((s, d) => s + buildMessages("", d.vacancy)[1].content.length, 0) / data.length;
  const inputTokens = Math.round((systemChars + avgUserChars) / 3.5); // rough: ~3.5 characters per token
  const est = costOf({ promptTokens: inputTokens * todo.length, cachedTokens: 0, outputTokens: 0 });
  console.log(`\nSystem prompt: ${systemChars} chars. Average vacancy message: ${Math.round(avgUserChars)} chars.`);
  console.log(`Roughly ${inputTokens} input tokens per call. Input cost for ${todo.length} calls: ~${money(est)}`);
  console.log("Output and hidden reasoning tokens come on top and are not predictable. Start with --limit 5.");
  process.exit(0);
}

const servedModels = new Set<string>();
let spent = emptyUsage();
let stopped = false;
let failed = 0;
let done = 0;

async function pool<T>(items: T[], size: number, worker: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) await worker(items[next++]!);
    }),
  );
}

const started = Date.now();
await pool(todo, concurrency, async (d) => {
  const so_far = costOf(spent);
  if (so_far !== null && so_far >= maxCost) {
    stopped = true;
    return;
  }
  try {
    const r = await assessVacancy(d.vacancy, profile, {
      apiKey: env.LLM_API_KEY,
      baseUrl: env.LLM_BASE_URL,
      model,
      reasoningEffort: effort,
    });
    cache[d.vacancy.id] = { assessment: r.assessment, label: r.label, usage: r.usage, servedModel: r.servedModel, ms: r.ms };
    if (r.servedModel) servedModels.add(r.servedModel);
    spent = addUsage(spent, r.usage);
    save();
    done++;
    if (done % 10 === 0) console.log(`  ${done}/${todo.length} done, spent ${money(costOf(spent))}`);
  } catch (err) {
    failed++;
    console.warn(`  FAILED ${d.vacancy.id} (${d.vacancy.company}): ${err instanceof Error ? err.message : err}`);
  }
});

if (todo.length) {
  console.log(`\nThis run: ${done} ok, ${failed} failed, ${stopped ? "STOPPED at the cost limit, " : ""}${((Date.now() - started) / 1000).toFixed(0)} s, spent ${money(costOf(spent))}`);
  console.log(`Tokens: input ${spent.promptTokens} (cached ${spent.cachedTokens}), output ${spent.outputTokens}`);
  if (servedModels.size) {
    console.log(`Model reported by the API: ${[...servedModels].join(", ")}`);
    if (![...servedModels].some((m) => m.startsWith(model))) {
      console.log(`!! You asked for "${model}" but the API served something else. Check the model name: it may be retired or aliased, and billed at another price.`);
    }
  }
  if (spent.billedUsd !== undefined) {
    console.log(`Cost reported by the API: ${money(spent.billedUsd)}. Our token-based estimate: ${money(estimateOf(spent))}`);
  } else {
    console.log("The API did not report the cost of these calls, so the number above is only an estimate.");
  }
}

// ---------- report ----------
const rows = data.filter((d) => cache[d.vacancy.id]).map((d) => ({ d, c: cache[d.vacancy.id]! }));
const pairsOf = (set: typeof rows): Pair[] => set.map((r) => ({ human: r.d.myScore, model: r.c.label }));
const tuning = rows.filter((r) => !isHoldout(r.d.vacancy.id));
const holdout = rows.filter((r) => isHoldout(r.d.vacancy.id));

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
function print(title: string, m: Metrics) {
  console.log(`\n${"#".repeat(60)}\n# ${title}: ${m.n} vacancies\n${"#".repeat(60)}`);
  if (!m.n) return;
  console.log(`exact match with your labels: ${pct(m.exact)}`);
  console.log(`MISSED GOOD (you gave 1-2, model said no): ${m.missedGood}   of which you gave 2: ${m.missedStrong}`);
  console.log(`false "strong" (you gave 0, model said strong): ${m.falseStrong}`);
  console.table(
    m.confusion.map((r, h) => ({ "you \\ model": h, "no (0)": r[0], "maybe (1)": r[1], "strong (2)": r[2] })),
  );
}
print("ALL", computeMetrics(pairsOf(rows)));
print("TUNING set (you may study the errors)", computeMetrics(pairsOf(tuning)));
print("HOLD-OUT set (do not tune on it)", computeMetrics(pairsOf(holdout)));

const total = rows.reduce((u, r) => addUsage(u, r.c.usage), emptyUsage());
const totalCost = estimateOf(total);
const billedRows = rows.filter((r) => r.c.usage.billedUsd !== undefined);
if (rows.length) {
  console.log(`\nAll ${rows.length} cached results, token-based estimate: ${money(totalCost)}` + (totalCost !== null ? `, about $${(totalCost / rows.length).toFixed(4)} per vacancy` : ""));
  if (billedRows.length) {
    const billed = billedRows.reduce((s, r) => s + (r.c.usage.billedUsd ?? 0), 0);
    console.log(`Cost reported by the API for ${billedRows.length} of ${rows.length} results: $${billed.toFixed(3)} ($${(billed / billedRows.length).toFixed(4)} per vacancy)`);
  } else {
    console.log("(Results from earlier runs have no API-reported cost; new runs will.)");
  }
  const avgMs = rows.reduce((s, r) => s + r.c.ms, 0) / rows.length;
  console.log(`Average time per vacancy: ${(avgMs / 1000).toFixed(1)} s`);
}

function errors(set: typeof rows, title: string) {
  const wrong = set
    .filter((r) => r.d.myScore !== r.c.label)
    .sort((a, b) => Number(b.d.myScore >= 1 && b.c.label === 0) - Number(a.d.myScore >= 1 && a.c.label === 0));
  console.log(`\n${title}: ${wrong.length} disagreements (the costly ones first)`);
  for (const r of wrong) {
    const a = r.c.assessment;
    console.log(`  you ${r.d.myScore} / model ${r.c.label} | ${r.d.vacancy.company} | ${r.d.vacancy.title}`);
    console.log(`      you: ${r.d.myReason || "-"}`);
    console.log(`      model: ${a.summary}`);
    if (a.deal_breakers.length) console.log(`      deal-breakers: ${a.deal_breakers.join("; ")}`);
    if (a.concerns.length) console.log(`      concerns: ${a.concerns.join("; ")}`);
  }
}
errors(tuning, "TUNING set");
if (flag("--show-holdout")) errors(holdout, "HOLD-OUT set");
else console.log("\n(Hold-out errors are hidden on purpose. Use --show-holdout only for the final check.)");
