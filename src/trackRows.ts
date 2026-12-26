import type { Vacancy } from "./types.js";
import type { FilterResult } from "./filter.js";
import type { Assessment, Label } from "./llm/schema.js";

export type Cell = string | number;
export type TrackRow = Cell[];

export const SHEETS = { new: "New", main: "Main", rejected: "Rejected" } as const;

/**
 * Columns of the "New" and "Main" sheets. The 5 columns from `applied` to `notes`
 * are filled by hand; the script only ever copies them along with the row.
 */
export const TRACK_HEADER = [
  "id",
  "added",
  "score",
  "company",
  "title",
  "salary",
  "remote",
  "locations",
  "published",
  "url",
  "why",
  "applied",
  "applied_date",
  "status",
  "reject_reason",
  "notes",
  "description",
  "llm"
] as const;

export type TrackCol = (typeof TRACK_HEADER)[number];
export const COL = Object.fromEntries(TRACK_HEADER.map((n, i) => [n, i])) as Record<TrackCol, number>;
export const TRACK_WIDTH = TRACK_HEADER.length;

export const APPLIED_OPTIONS = ["yes", "no"];
export const STATUS_OPTIONS = ["applied", "interview", "offer", "rejected", "ghosted", "skip", "inactive"];

export const REJECTED_HEADER = ["id", "date", "company", "title", "url", "reasons"];

const MAX_DESCRIPTION = 12_000; // keeps the sheet light; the full text is only needed once
const MAX_WHY = 600;

export function toTrackRow(v: Vacancy, r: FilterResult, today: string): TrackRow {
  const row: TrackRow = TRACK_HEADER.map(() => "");
  row[COL.id] = v.id;
  row[COL.added] = today;
  row[COL.score] = r.score;
  row[COL.company] = v.company ?? "";
  row[COL.title] = v.title;
  row[COL.salary] = v.salaryText ?? "unknown";
  row[COL.remote] = v.remote ? "yes" : "unknown";
  row[COL.locations] = [...v.locations, ...(v.abroad ? ["за кордоном"] : [])].join(", ");
  row[COL.published] = v.publishedAt?.slice(0, 10) ?? "";
  row[COL.url] = v.url;
  row[COL.why] = r.reasons.join(" | ").slice(0, MAX_WHY);
  row[COL.description] = v.description.slice(0, MAX_DESCRIPTION);
  return row;
}

export function toRejectedRow(v: Vacancy, r: FilterResult, today: string): Cell[] {
  return [v.id, today, v.company ?? "", v.title, v.url, r.reasons.filter((x) => x.startsWith("REJECT")).join(" | ")];
}

/** The Sheets API drops trailing empty cells, so short rows are padded back to full width. */
export function normalizeRow(row: unknown[]): TrackRow {
  const out: TrackRow = TRACK_HEADER.map(() => "");
  row.slice(0, TRACK_WIDTH).forEach((cell, i) => {
    out[i] = typeof cell === "number" ? cell : String(cell ?? "");
  });
  return out;
}

export const rowId = (row: TrackRow): string => String(row[COL.id] ?? "").trim();

export function llmText(label: Label, a: Assessment): string {
  const verdict = ["no", "maybe", "strong"][label];
  const notes = [...a.deal_breakers, ...a.concerns].join("; ");
  return `${verdict}: ${a.summary}${notes ? ` (${notes})` : ""}`;
}