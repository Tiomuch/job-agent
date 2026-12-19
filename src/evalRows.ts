import type { Vacancy, LabeledVacancy, Label } from "./types.js";
import { parseSalary } from "./dou/parse.js";

/** Column A must stay "id": the loader uses it for deduplication. */
export const EVAL_HEADER = [
  "id",
  "my_score", // you fill: 2 = strong fit, 1 = maybe, 0 = no
  "my_reason", // you fill: one short sentence
  "company",
  "title",
  "salary",
  "remote",
  "locations",
  "published",
  "url",
  "description",
];

// A single Google Sheets cell holds at most 50,000 characters.
const MAX_CELL = 45_000;

export function toEvalRow(v: Vacancy): string[] {
  return [
    v.id,
    "",
    "",
    v.company ?? "",
    v.title,
    v.salaryText ?? "unknown",
    v.remote ? "yes" : "unknown",
    [...v.locations, ...(v.abroad ? ["за кордоном"] : [])].join(", "),
    v.publishedAt?.slice(0, 10) ?? "",
    v.url,
    v.description.slice(0, MAX_CELL),
  ];
}

/** Inverse of toEvalRow: rebuilds a labeled vacancy from a sheet row. Returns null if unlabeled/invalid. */
export function rowToLabeled(header: string[], row: string[]): LabeledVacancy | null {
  const get = (name: string) => String(row[header.indexOf(name)] ?? "").trim();

  const score = get("my_score");
  if (score !== "0" && score !== "1" && score !== "2") return null;

  const salaryText = get("salary");
  const hasSalary = salaryText !== "" && salaryText !== "unknown";
  const { min, max } = hasSalary && salaryText.includes("$") ? parseSalary(salaryText) : { min: null, max: null };

  const locationParts = get("locations").split(",").map((p) => p.trim()).filter(Boolean);
  const abroad = locationParts.includes("за кордоном");

  return {
    myScore: Number(score) as Label,
    myReason: get("my_reason"),
    vacancy: {
      id: get("id"),
      url: get("url"),
      title: get("title"),
      company: get("company") || null,
      salaryText: hasSalary ? salaryText : null,
      salaryMin: min,
      salaryMax: max,
      remote: get("remote") === "yes",
      abroad,
      locations: locationParts.filter((p) => p !== "за кордоном"),
      publishedAt: get("published") || null,
      description: get("description"),
    },
  };
}
