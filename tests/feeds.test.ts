import { describe, it, expect } from "vitest";
import { buildFeedUrl, FEEDS } from "../src/dou/feeds.js";

describe("buildFeedUrl", () => {
  it("builds the category feed with descriptions", () => {
    expect(buildFeedUrl({ name: "x", category: "AI/ML" })).toBe(
      "https://jobs.dou.ua/vacancies/feeds/?descr=1&category=AI%2FML",
    );
  });
  it("adds a search term", () => {
    expect(buildFeedUrl({ name: "x", category: "AI/ML", search: "agent" })).toBe(
      "https://jobs.dou.ua/vacancies/feeds/?descr=1&category=AI%2FML&search=agent",
    );
  });
  it("works without a category", () => {
    expect(buildFeedUrl({ name: "x", search: "n8n" })).toContain("search=n8n");
    expect(buildFeedUrl({ name: "x", search: "n8n" })).not.toContain("category");
  });
  it("uses single-word searches only (multi-word queries filter too aggressively)", () => {
    for (const f of FEEDS) expect(f.search ?? "").not.toMatch(/\s/);
  });
});
