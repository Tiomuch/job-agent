import { describe, it, expect } from "vitest";
import { EVAL_HEADER, toEvalRow, rowToLabeled } from "../src/evalRows.js";
import type { Vacancy } from "../src/types.js";

const v: Vacancy = {
  id: "383182",
  url: "https://jobs.dou.ua/companies/acme/vacancies/383182/",
  title: "AI Engineer",
  company: "Acme",
  salaryText: "$1500–2500",
  salaryMin: 1500,
  salaryMax: 2500,
  remote: true,
  abroad: true,
  locations: ["Київ"],
  publishedAt: "2026-12-17T14:48:01.000Z",
  description: "Build agents",
};

describe("rowToLabeled", () => {
  it("roundtrips a labeled row", () => {
    const row = toEvalRow(v);
    row[EVAL_HEADER.indexOf("my_score")] = "2";
    row[EVAL_HEADER.indexOf("my_reason")] = "great";
    const out = rowToLabeled(EVAL_HEADER, row);
    expect(out?.myScore).toBe(2);
    expect(out?.myReason).toBe("great");
    expect(out?.vacancy).toMatchObject({
      id: "383182", salaryMin: 1500, salaryMax: 2500, remote: true, abroad: true, locations: ["Київ"], company: "Acme",
    });
  });
  it("skips unlabeled and invalid rows", () => {
    expect(rowToLabeled(EVAL_HEADER, toEvalRow(v))).toBeNull();
    const bad = toEvalRow(v);
    bad[EVAL_HEADER.indexOf("my_score")] = "3";
    expect(rowToLabeled(EVAL_HEADER, bad)).toBeNull();
  });
  it("treats unknown salary as null", () => {
    const row = toEvalRow({ ...v, salaryText: null, salaryMin: null, salaryMax: null });
    row[EVAL_HEADER.indexOf("my_score")] = "1";
    expect(rowToLabeled(EVAL_HEADER, row)?.vacancy.salaryText).toBeNull();
  });
});
