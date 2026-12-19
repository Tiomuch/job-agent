import { describe, it, expect } from "vitest";
import { parseTitle, parseSalary, parseDouFeed } from "../src/dou/parse.js";

describe("parseTitle", () => {
  it("parses salary range, city and remote", () => {
    const t = parseTitle("AI Driven Software Developer в PAI3, $1500–3500, віддалено");
    expect(t).toMatchObject({
      title: "AI Driven Software Developer",
      company: "PAI3",
      salaryMin: 1500,
      salaryMax: 3500,
      remote: true,
    });
  });

  it("decodes &nbsp; and handles 'до' salary", () => {
    const t = parseTitle("Senior TS Developer (AI agents) в CTO Los Angeles, до&nbsp;$5500, віддалено");
    expect(t.salaryText).toBe("до $5500");
    expect(t.salaryMin).toBeNull();
    expect(t.salaryMax).toBe(5500);
    expect(t.remote).toBe(true);
  });

  it("handles 'від' salary and a city without remote flag", () => {
    const t = parseTitle("Data Scientist в Org, від $950, Київ");
    expect(t.salaryMin).toBe(950);
    expect(t.remote).toBe(false);
    expect(t.locations).toEqual(["Київ"]);
  });

  it("handles abroad + remote", () => {
    const t = parseTitle("AI Specialist в Honeytech, Київ, за кордоном, віддалено");
    expect(t.abroad).toBe(true);
    expect(t.remote).toBe(true);
    expect(t.locations).toEqual(["Київ"]);
  });

  it("decodes &amp; inside the job title", () => {
    expect(parseTitle("Manager of ML&amp;AI в Acme, віддалено").title).toBe("Manager of ML&AI");
  });

  it("does not crash on a title without company", () => {
    const t = parseTitle("Just a title");
    expect(t.company).toBeNull();
    expect(t.title).toBe("Just a title");
  });

  it("uses the last ' в ' so titles containing 'в' still work", () => {
    const t = parseTitle("Спеціаліст в команду AI в Acme, віддалено");
    expect(t.title).toBe("Спеціаліст в команду AI");
    expect(t.company).toBe("Acme");
  });
});

describe("parseSalary", () => {
  it("single number means min = max", () => {
    expect(parseSalary("$700")).toEqual({ min: 700, max: 700 });
  });
  it("supports thousands separated by space", () => {
    expect(parseSalary("$2 500–3 000")).toEqual({ min: 2500, max: 3000 });
  });
});

const item = (id: number, title: string, desc: string) => `
  <item>
    <title>${title}</title>
    <link>https://jobs.dou.ua/companies/acme/vacancies/${id}/?utm_source=jobsrss</link>
    <description>${desc}</description>
    <pubDate>Thu, 17 Dec 2026 16:48:01 +0200</pubDate>
    <guid>https://jobs.dou.ua/companies/acme/vacancies/${id}/?${id}999</guid>
  </item>`;

const feed = (items: string) =>
  `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>DOU</title>${items}</channel></rss>`;

describe("parseDouFeed", () => {
  const desc =
    "&lt;p&gt;Build &lt;b&gt;agents&lt;/b&gt; with tool use &amp;amp; MCP&lt;/p&gt;&lt;h3&gt;Requirements&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;TypeScript&lt;/li&gt;&lt;/ul&gt;&lt;p&gt;&lt;a href=&quot;https://jobs.dou.ua/x&quot;&gt;Відгукнутись на вакансію&lt;/a&gt;&lt;/p&gt;";

  it("extracts id, clean url, plain text description", () => {
    const [v] = parseDouFeed(feed(item(383182, "AI Engineer в Acme, $2000–3000, віддалено", desc)));
    expect(v?.id).toBe("383182");
    expect(v?.url).toBe("https://jobs.dou.ua/companies/acme/vacancies/383182/");
    expect(v?.description).toContain("Build agents with tool use & MCP");
    expect(v?.description).toContain("Requirements");
    expect(v?.description).not.toContain("<");
    expect(v?.description).not.toContain("Відгукнутись");
    expect(v?.publishedAt).toBe("2026-12-17T14:48:01.000Z");
  });

  it("handles the double-escaped title format of the real feed", () => {
    const [v] = parseDouFeed(
      feed(item(5, "Lead of ML&amp;amp;AI в Acme, до&amp;nbsp;$5500, віддалено", "x")),
    );
    expect(v?.title).toBe("Lead of ML&AI");
    expect(v?.salaryText).toBe("до $5500");
    expect(v?.salaryMax).toBe(5500);
    expect(v?.remote).toBe(true);
  });

  it("works with a single item (not an array)", () => {
    expect(parseDouFeed(feed(item(1, "A в B, віддалено", "x")))).toHaveLength(1);
  });

  it("works with several items and an empty feed", () => {
    expect(parseDouFeed(feed(item(1, "A в B", "x") + item(2, "C в D", "y")))).toHaveLength(2);
    expect(parseDouFeed(feed(""))).toEqual([]);
  });

  it("skips items without a vacancy id in the link", () => {
    const bad = `<item><title>x</title><link>https://jobs.dou.ua/</link><description>x</description></item>`;
    expect(parseDouFeed(feed(bad))).toEqual([]);
  });
});
