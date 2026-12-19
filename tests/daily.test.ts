import { describe, it, expect } from "vitest";
import { runDaily, type Store } from "../src/daily.js";
import { planRotation } from "../src/rotation.js";
import { COL, rowId, type Cell, type TrackRow } from "../src/trackRows.js";
import { kyivDate } from "../src/date.js";
import type { Vacancy } from "../src/types.js";

const vac = (id: string, over: Partial<Vacancy> = {}): Vacancy => ({
  id,
  url: `https://jobs.dou.ua/companies/x/vacancies/${id}/`,
  title: "AI Agent Developer",
  company: `Co${id}`,
  salaryText: "$2500–3500",
  salaryMin: 2500,
  salaryMax: 3500,
  remote: true,
  abroad: false,
  locations: [],
  publishedAt: "2026-12-18T10:00:00.000Z",
  description: "Build AI agents in TypeScript with tool use and MCP.",
  ...over,
});

const good = vac("1");
const mid = vac("2", { title: "AI Engineer", description: "Some LLM work.", salaryText: null, salaryMin: null, salaryMax: null });
const bad = vac("3", { description: "This is an unpaid position." });
const newer = vac("4", { title: "AI Agents Engineer" });

class MemoryStore implements Store {
  newRows: TrackRow[] = [];
  mainRows: TrackRow[] = [];
  rejectedRows: Cell[][] = [];
  failNextReplace = false;

  async readNew() { return this.newRows.map((r) => [...r]); }
  async readIds(sheet: "Main" | "Rejected") {
    const rows = sheet === "Main" ? this.mainRows : this.rejectedRows;
    return new Set(rows.map((r) => String(r[0])));
  }
  async appendMain(rows: TrackRow[]) { this.mainRows.push(...rows); }
  async appendRejected(rows: Cell[][]) { this.rejectedRows.push(...rows); }
  async replaceNew(rows: TrackRow[]) {
    if (this.failNextReplace) { this.failNextReplace = false; throw new Error("sheet write failed"); }
    this.newRows = rows;
  }
}

const ids = (rows: Cell[][]) => rows.map((r) => String(r[0]));

describe("runDaily", () => {
  it("day 1: good vacancies go to New (best first), junk goes to Rejected", async () => {
    const store = new MemoryStore();
    const s = await runDaily({ vacancies: [mid, good, bad], store, today: "2026-12-19" });
    expect(ids(store.newRows)).toEqual(["1", "2"]); // score order, not input order
    expect(ids(store.rejectedRows)).toEqual(["3"]);
    expect(store.mainRows).toEqual([]);
    expect(s).toMatchObject({ newAccepted: 2, newRejected: 1, archivedToMain: 0 });
  });

  it("running twice on the same day changes nothing", async () => {
    const store = new MemoryStore();
    await runDaily({ vacancies: [good, mid, bad], store, today: "2026-12-19" });
    const before = JSON.stringify(store);
    const s = await runDaily({ vacancies: [good, mid, bad], store, today: "2026-12-19" });
    expect(JSON.stringify(store)).toBe(before);
    expect(s).toMatchObject({ newAccepted: 0, newRejected: 0, archivedToMain: 0, alreadySeen: 3 });
  });

  it("next day: yesterday's rows move to Main with your manual columns, New gets only the new ones", async () => {
    const store = new MemoryStore();
    await runDaily({ vacancies: [good, mid, bad], store, today: "2026-12-19" });

    // the user marks the first vacancy as applied
    const first = store.newRows.find((r) => rowId(r) === "1")!;
    first[COL.applied] = "yes";
    first[COL.status] = "applied";
    first[COL.notes] = "sent CV";

    const s = await runDaily({ vacancies: [good, mid, bad, newer], store, today: "2026-12-20" });

    expect(ids(store.mainRows).sort()).toEqual(["1", "2"]);
    const archived = store.mainRows.find((r) => rowId(r) === "1")!;
    expect(archived[COL.applied]).toBe("yes");
    expect(archived[COL.notes]).toBe("sent CV");
    expect(ids(store.newRows)).toEqual(["4"]);
    expect(store.rejectedRows).toHaveLength(1); // the junk vacancy is not re-added
    expect(s).toMatchObject({ archivedToMain: 2, newAccepted: 1, alreadySeen: 3 });
  });

  it("a crash between 'copy to Main' and 'rewrite New' does not create duplicates on retry", async () => {
    const store = new MemoryStore();
    await runDaily({ vacancies: [good, mid], store, today: "2026-12-19" });

    store.failNextReplace = true;
    await expect(runDaily({ vacancies: [good, mid, newer], store, today: "2026-12-20" })).rejects.toThrow();
    expect(store.mainRows).toHaveLength(2); // the copy had already happened

    await runDaily({ vacancies: [good, mid, newer], store, today: "2026-12-20" });
    expect(ids(store.mainRows).sort()).toEqual(["1", "2"]); // still no duplicates
    expect(ids(store.newRows)).toEqual(["4"]);
  });

  it("works on an empty feed without touching existing rows", async () => {
    const store = new MemoryStore();
    await runDaily({ vacancies: [good], store, today: "2026-12-19" });
    await runDaily({ vacancies: [], store, today: "2026-12-19" });
    expect(ids(store.newRows)).toEqual(["1"]);
  });
});

describe("planRotation", () => {
  it("does not archive a row that is already in Main", () => {
    const row: TrackRow = Array(17).fill("");
    row[COL.id] = "9";
    row[COL.added] = "2026-12-18";
    const plan = planRotation({ newRows: [row], mainIds: new Set(["9"]), accepted: [], today: "2026-12-19" });
    expect(plan.archive).toEqual([]);
    expect(plan.nextNew).toEqual([]);
  });
});

describe("kyivDate", () => {
  it("uses Kyiv time, not UTC", () => {
    expect(kyivDate(new Date("2026-12-19T22:30:00Z"))).toBe("2026-12-20"); // already after midnight in Kyiv
    expect(kyivDate(new Date("2026-12-19T10:00:00Z"))).toBe("2026-12-19");
  });
});
