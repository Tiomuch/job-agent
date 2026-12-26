import { filterVacancy } from "./filter.js";
import { planRotation } from "./rotation.js";
import type { Assessment, Label } from "./llm/schema.js";
import { COL, llmText, rowId, toRejectedRow, toTrackRow, type Cell, type TrackRow } from "./trackRows.js";
import type { Vacancy } from "./types.js";

/** Everything the daily job needs from storage, so it can be tested without Google Sheets. */
export interface Store {
  readNew(): Promise<TrackRow[]>;
  readIds(sheet: "Main" | "Rejected"): Promise<Set<string>>;
  appendMain(rows: TrackRow[]): Promise<void>;
  appendRejected(rows: Cell[][]): Promise<void>;
  replaceNew(rows: TrackRow[]): Promise<void>;
}

export interface DailySummary {
  fetched: number;
  alreadySeen: number;
  newAccepted: number;
  newRejected: number;
  archivedToMain: number;
  newSheetSize: number;
}

type Assess = (v: Vacancy) => Promise<{ label: Label; assessment: Assessment }>;

export async function runDaily(input: { vacancies: Vacancy[]; store: Store; today: string; assess?: Assess }): Promise<DailySummary> {
  const { vacancies, store, today, assess } = input;
  const [newRows, mainIds, rejectedIds] = await Promise.all([
    store.readNew(),
    store.readIds("Main"),
    store.readIds("Rejected"),
  ]);

  // A vacancy is "seen" if it is anywhere: today's list, the archive, or the rejected log.
  const seen = new Set<string>([...newRows.map(rowId), ...mainIds, ...rejectedIds]);
  const fresh = vacancies.filter((v) => !seen.has(v.id));

  const accepted: TrackRow[] = [];
  const rejected: Cell[][] = [];
  let failuresInRow = 0;
  for (const v of fresh) {
    const result = filterVacancy(v);
    if (result.rejected) {
      rejected.push(toRejectedRow(v, result, today));
      continue;
    }
    const row = toTrackRow(v, result, today);
    if (assess && failuresInRow < 3) {
      try {
        const r = await assess(v);
        row[COL.llm] = llmText(r.label, r.assessment);
        failuresInRow = 0;
      } catch (err) {
        failuresInRow++; // the vacancy is still added, just without a verdict
        console.warn(`LLM failed for ${v.id}: ${err instanceof Error ? err.message : err}`);
      }
    }
    accepted.push(row);
  }

  const plan = planRotation({ newRows, mainIds, accepted, today });

  // Order matters for crash safety: copy first, rewrite New last. A repeated run after a crash
  // finds the rows already in Main/Rejected and does not duplicate them.
  await store.appendMain(plan.archive);
  await store.appendRejected(rejected);
  await store.replaceNew(plan.nextNew);

  return {
    fetched: vacancies.length,
    alreadySeen: vacancies.length - fresh.length,
    newAccepted: accepted.length,
    newRejected: rejected.length,
    archivedToMain: plan.archive.length,
    newSheetSize: plan.nextNew.length,
  };
}

