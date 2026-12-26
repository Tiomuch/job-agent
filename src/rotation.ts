import { COL, rowId, type TrackRow } from "./trackRows.js";

export interface RotationPlan {
  /** Rows from earlier days that move from New to Main (manual columns travel with them). */
  archive: TrackRow[];
  /** What the New sheet should contain afterwards, best score first. */
  nextNew: TrackRow[];
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

const llmRank = (row: TrackRow) => {
  const text = String(row[COL.llm] ?? "");
  return text.startsWith("strong") ? 2 : text.startsWith("no:") ? 0 : 1; // not assessed = like maybe
};

export function byScoreDesc(a: TrackRow, b: TrackRow): number {
  return (
    llmRank(b) - llmRank(a) ||
    num(b[COL.score]) - num(a[COL.score]) ||
    String(b[COL.published] ?? "").localeCompare(String(a[COL.published] ?? "")) ||
    rowId(a).localeCompare(rowId(b))
  );
}

/**
 * Pure function: decides what moves where. Rules:
 * - rows added BEFORE today leave New for Main (the next-day rotation);
 * - rows added today stay, so running the job twice on one day changes nothing;
 * - a row already in Main is never archived twice (makes a crashed run safe to repeat).
 */
export function planRotation(input: {
  newRows: TrackRow[];
  mainIds: Set<string>;
  accepted: TrackRow[];
  today: string;
}): RotationPlan {
  const archive: TrackRow[] = [];
  const keep: TrackRow[] = [];

  for (const row of input.newRows) {
    if (!rowId(row)) continue;
    if (String(row[COL.added] ?? "") < input.today) {
      if (!input.mainIds.has(rowId(row))) archive.push(row);
    } else {
      keep.push(row);
    }
  }
  return { archive, nextNew: [...keep, ...input.accepted].sort(byScoreDesc) };
}
