import { describe, it, expect } from "vitest";
import { filterVacancy, extractYears, scheduleOutsideWorkday } from "../src/filter.js";
import type { Vacancy } from "../src/types.js";

const mk = (over: Partial<Vacancy> = {}): Vacancy => ({
  id: "1",
  url: "https://jobs.dou.ua/companies/x/vacancies/1/",
  title: "AI Agent Developer",
  company: "Acme",
  salaryText: "$2500–3500",
  salaryMin: 2500,
  salaryMax: 3500,
  remote: true,
  abroad: false,
  locations: [],
  publishedAt: null,
  description: "Build AI agents in TypeScript with tool use and MCP.",
  ...over,
});

describe("extractYears", () => {
  it("detects AI years vs general years", () => {
    expect(extractYears("5+ years of experience in machine learning")).toMatchObject({ general: 0, ai: 5 });
    expect(extractYears("3+ years of commercial experience in backend development")).toMatchObject({ general: 3, ai: 0 });
  });
  it("uses the lower bound of a range", () => {
    expect(extractYears("5-7 years of experience in software engineering").general).toBe(5);
  });
  it("ignores years that are not an experience requirement", () => {
    expect(extractYears("We have been on the market for 10 years")).toMatchObject({ general: 0, ai: 0 });
  });
  it("does not let AI words on another line change the category", () => {
    expect(extractYears("5+ years of experience in backend\nWe build AI agents")).toMatchObject({ general: 5, ai: 0 });
  });
  it("understands Ukrainian", () => {
    expect(extractYears("Досвід роботи від 6 років").general).toBe(6);
  });
});

describe("filterVacancy: hard rejects", () => {
  it("keeps a good vacancy and scores it high", () => {
    const r = filterVacancy(mk());
    expect(r.rejected).toBe(false);
    expect(r.score).toBeGreaterThanOrEqual(10);
  });
  it("rejects unpaid work", () => {
    expect(filterVacancy(mk({ description: "Робота без оплати, лише опціони" })).rejected).toBe(true);
  });
  it("rejects crypto payment", () => {
    expect(filterVacancy(mk({ description: "Payment in USDT" })).rejected).toBe(true);
  });
  it("rejects military service", () => {
    expect(filterVacancy(mk({ description: "Військова служба за контрактом, грошове забезпечення" })).rejected).toBe(true);
  });
  it("rejects excluded roles by title, but not by description", () => {
    expect(filterVacancy(mk({ title: "Data Scientist" })).rejected).toBe(true);
    expect(filterVacancy(mk({ description: "Collaborate with data scientists. Build AI agents." })).rejected).toBe(false);
  });
  it("does not reject marketing automation engineers", () => {
    expect(filterVacancy(mk({ title: "Marketing Automation Engineer" })).rejected).toBe(false);
  });
  it("penalizes (does not hide) 5+ years of AI/ML, and ignores 5 years of general experience", () => {
    const ai = filterVacancy(mk({ description: "5+ years of experience in ML" }));
    expect(ai.rejected).toBe(false);
    expect(ai.reasons.join()).toContain("requires 5+ years in AI/ML");
    const general = filterVacancy(mk({ description: "5+ years of experience in backend development" }));
    expect(general.reasons.join()).not.toContain("years");
  });
  it("rejects salary ceiling below $2000 but not an unknown salary", () => {
    expect(filterVacancy(mk({ salaryMin: 1000, salaryMax: 1500 })).rejected).toBe(true);
    expect(filterVacancy(mk({ salaryText: null, salaryMin: null, salaryMax: null })).rejected).toBe(false);
  });
  it("keeps a range that reaches $2000 (e.g. $1500–2500)", () => {
    expect(filterVacancy(mk({ salaryMin: 1500, salaryMax: 2500 })).rejected).toBe(false);
  });
  it("does not reject a senior title when requirements fit", () => {
    expect(filterVacancy(mk({ title: "Senior AI Engineer", description: "3+ years of experience. AI agents." })).rejected).toBe(false);
  });
});

describe("filterVacancy: work format", () => {
  it("rejects job abroad without remote", () => {
    expect(filterVacancy(mk({ remote: false, abroad: true })).rejected).toBe(true);
  });
  it("rejects an explicit office requirement when not remote", () => {
    expect(filterVacancy(mk({ remote: false, locations: ["Львів"], description: "Hybrid work format, office in Lviv" })).rejected).toBe(true);
  });
  it("does not lower the score when the format is unknown", () => {
    const unknown = filterVacancy(mk({ remote: false, locations: ["Львів"] }));
    const remote = filterVacancy(mk());
    expect(unknown.rejected).toBe(false);
    expect(unknown.score).toBe(remote.score);
  });
  it("ignores 'hybrid search' style phrases", () => {
    expect(filterVacancy(mk({ remote: false, description: "Implement hybrid search with RAG" })).rejected).toBe(false);
  });
});

describe("filterVacancy: scoring", () => {
  it("agents score higher than plain automation", () => {
    const agent = filterVacancy(mk({ title: "AI Engineer", description: "AI agents with MCP" }));
    const plain = filterVacancy(mk({ title: "Automation Engineer", description: "Zapier workflows" }));
    expect(agent.score).toBeGreaterThan(plain.score);
  });
  it("soft negatives lower the score without rejecting", () => {
    const base = filterVacancy(mk());
    const soft = filterVacancy(mk({ description: "Build AI agents in TypeScript with tool use and MCP. We need you to wear many hats." }));
    expect(soft.rejected).toBe(false);
    expect(soft.score).toBeLessThan(base.score);
  });
  it("matches whole words only (rag is not storage)", () => {
    const r = filterVacancy(mk({ title: "Backend Dev", description: "File storage and package management" }));
    expect(r.reasons.join()).not.toContain("rag");
  });
});

describe("filterVacancy: rules found by real labeling", () => {
  it("does not treat 'unpaid leave' in the benefits as unpaid work", () => {
    expect(filterVacancy(mk({ description: "Benefits: paid vacation, unpaid leave when needed. Build AI agents." })).rejected).toBe(false);
  });
  it("still rejects an unpaid position", () => {
    expect(filterVacancy(mk({ description: "This is an unpaid position, compensation in options." })).rejected).toBe(true);
    expect(filterVacancy(mk({ description: "Ця позиція безоплатна, оплата — опціони" })).rejected).toBe(true);
  });
  it("ignores a company claiming 20+ years of experience", () => {
    expect(extractYears("Our company has 20+ years of experience in delivering software")).toMatchObject({ general: 0, ai: 0 });
    const r = filterVacancy(mk({ description: "We have 20+ years of experience. Build AI agents with MCP." }));
    expect(r.rejected).toBe(false);
  });
  it("still catches a candidate requirement phrased with 'we'", () => {
    expect(extractYears("We are looking for 6+ years of experience in software development").general).toBe(6);
  });
  it("penalizes required Python when TypeScript/Node is not mentioned", () => {
    const base = filterVacancy(mk({ description: "Build AI agents with tool use." }));
    const py = filterVacancy(mk({ description: "Build AI agents with tool use.\nStrong Python skills required." }));
    expect(py.rejected).toBe(false);
    expect(py.score).toBe(base.score - 5);
  });
  it("does not penalize Python when TypeScript is also accepted", () => {
    const r = filterVacancy(mk({ description: "Build AI agents.\nStrong Python or TypeScript skills." }));
    expect(r.reasons.join()).not.toContain("Python required");
  });
  it("does not penalize Python as a nice-to-have", () => {
    const r = filterVacancy(mk({ title: "AI Engineer", description: "Build AI agents.\nPython backend experience is a plus." }));
    expect(r.reasons.join()).not.toContain("Python required");
  });
  it("penalizes computer vision, C1 English and military employers", () => {
    expect(filterVacancy(mk({ description: "AI agents. Experience with computer vision." })).reasons.join()).toContain("computer vision");
    expect(filterVacancy(mk({ description: "AI agents. English level C1." })).reasons.join()).toContain("C1+");
    expect(filterVacancy(mk({ company: "Hiring Miltech (NDA)" })).reasons.join()).toContain("military");
  });
  it("does not treat deferment benefits for conscripts as a military employer", () => {
    const r = filterVacancy(mk({ description: "AI agents. Бронювання для військовозобов'язаних." }));
    expect(r.reasons.join()).not.toContain("military");
  });
  it("rejects solutions architects and user acquisition roles by title", () => {
    expect(filterVacancy(mk({ title: "Senior Solutions Architect (Azure Data and AI)" })).rejected).toBe(true);
    expect(filterVacancy(mk({ title: "User Acquisition Lead (AI RnD)" })).rejected).toBe(true);
  });
});

describe("rules fixed after the second eval run", () => {
  it("splits '10+ years in X, including 5+ years in ML' into general and AI years", () => {
    expect(extractYears("10+ years in software engineering, including 5+ years in ML, Data or AI platforms")).toMatchObject({
      general: 10,
      ai: 5,
    });
  });
  it("a years line without the word 'experience' sinks the vacancy but does not hide it", () => {
    const base = filterVacancy(mk());
    const r = filterVacancy(mk({ description: "Build AI agents in TypeScript with tool use and MCP.\n* 10+ years in software engineering, including 5+ years in ML platforms" }));
    expect(r.rejected).toBe(false);
    expect(r.score).toBe(base.score - 8);
    expect(r.reasons.join()).toContain("unclear wording");
  });
  it("does not penalize 'Upper Intermediate English and Fluent Ukrainian'", () => {
    const r = filterVacancy(mk({ description: "* Upper Intermediate English and Fluent Ukrainian proficiency" }));
    expect(r.reasons.join()).not.toContain("C1+");
  });
  it("still penalizes C1 / advanced English", () => {
    expect(filterVacancy(mk({ description: "English level: C1" })).reasons.join()).toContain("C1+");
    expect(filterVacancy(mk({ description: "Advanced English is required" })).reasons.join()).toContain("C1+");
    expect(filterVacancy(mk({ description: "English - Advanced" })).reasons.join()).toContain("C1+");
  });
  it("penalizes US time zone requirements", () => {
    for (const d of [
      "Working hours aligned with US time zone",
      "Must overlap with PST hours",
      "Core hours: 9-5 Pacific Time",
      "Необхідний перетин з годинами США",
    ]) {
      expect(filterVacancy(mk({ description: d })).reasons.join()).toContain("US time zone");
    }
  });
  it("does not mistake 'Est. 2010' or 'estimate' for a time zone", () => {
    const r = filterVacancy(mk({ description: "Est. 2010. You will estimate tasks." }));
    expect(r.reasons.join()).not.toContain("US time zone");
  });
});

describe("rules checked against real DOU phrases", () => {
  it("catches 'regular overlap with US Eastern working hours' (Nucleus Labs)", () => {
    const r = filterVacancy(mk({ description: "The engagement is full-time and remote, with regular overlap with US Eastern working hours." }));
    expect(r.reasons.join()).toContain("US time zone");
  });
  it("catches 'Fluent English (C1 or higher)' (Graphio)", () => {
    expect(filterVacancy(mk({ description: "Fluent English (C1 or higher), written and spoken." })).reasons.join()).toContain("C1+");
  });
  it("does not penalize 'B2+' English or 'Slack and calls with a US client'", () => {
    const r = filterVacancy(mk({ description: "* Англійська B2+ — Slack і дзвінки з клієнтом зі США" }));
    expect(r.reasons.join()).not.toContain("C1+");
    expect(r.reasons.join()).not.toContain("US time zone");
  });
  it("catches Ukrainian 'Сильні навички Python' (Vira Games)", () => {
    expect(filterVacancy(mk({ description: "Сильні навички Python для розробки агентів." })).reasons.join()).toContain("Python required");
  });
  it("accepts 'Python or TypeScript' (INFUSE: Strong Python and SQL. Comfortable in TypeScript/Node.js)", () => {
    const r = filterVacancy(mk({ description: "Strong Python and SQL. Comfortable in TypeScript/Node.js." }));
    expect(r.reasons.join()).not.toContain("Python required");
  });
  it("handles '5+ years building and shipping ML systems' (Gamingtec) and penalizes '7+ years' (A-listware)", () => {
    const unclear = filterVacancy(mk({ description: "5+ years building and shipping ML systems or intelligent product features in production;" }));
    expect(unclear.rejected).toBe(false); // no "experience" on the line: left for review, not hidden
    expect(unclear.reasons.join()).toContain("unclear wording");
    const clear = filterVacancy(mk({ description: "7+ years of software development experience" }));
    expect(clear.rejected).toBe(false); // a caveat, not a reason to hide
    expect(clear.reasons.join()).toContain("requires 7+ years");
  });
});

describe("evening calls (CTO Los Angeles)", () => {
  it("penalizes 'readiness for evening calls in Kyiv time (client in California)'", () => {
    const r = filterVacancy(mk({ description: "Готовність до вечірніх дзвінків за київським часом (клієнт у Каліфорнії)" }));
    expect(r.reasons.join()).toContain("US time zone");
  });
  it("penalizes English evening/late calls", () => {
    expect(filterVacancy(mk({ description: "Be available for evening calls with the client." })).reasons.join()).toContain("US time zone");
  });
  it("does not penalize unrelated 'evening' mentions", () => {
    const r = filterVacancy(mk({ description: "Вечірні курси англійської за рахунок компанії. Team dinner in the evening." }));
    expect(r.reasons.join()).not.toContain("US time zone");
  });
});

describe("work schedule (INFUSE)", () => {
  it("flags 'Schedule: 14 PM — 23 PM EEST (Kyiv time)'", () => {
    expect(scheduleOutsideWorkday("Schedule: 14 PM — 23 PM EEST (Kyiv time).")).toBe("14:00–23:00");
    const r = filterVacancy(mk({ description: "Build AI agents.\nSchedule: 14 PM — 23 PM EEST (Kyiv time)." }));
    expect(r.reasons.join()).toContain("outside the Kyiv working day");
  });
  it("flags a late start or late end in other formats", () => {
    expect(scheduleOutsideWorkday("Графік роботи: 12:00-21:00")).not.toBeNull();
    expect(scheduleOutsideWorkday("Working hours: 2pm - 11pm")).not.toBeNull();
    expect(scheduleOutsideWorkday("Schedule: 11:00-20:00 Kyiv time")).not.toBeNull();
  });
  it("accepts a normal Kyiv working day", () => {
    expect(scheduleOutsideWorkday("Schedule: 9:00–18:00 Kyiv time")).toBeNull();
    expect(scheduleOutsideWorkday("Графік: 10-19")).toBeNull();
    expect(scheduleOutsideWorkday("Working hours: 9am - 6pm")).toBeNull();
    expect(scheduleOutsideWorkday("Working hours 10:00–19:00 EET")).toBeNull();
  });
  it("skips ranges given in another time zone", () => {
    expect(scheduleOutsideWorkday("Working hours: 14:00-23:00 CET")).toBeNull();
  });
  it("does not read years or ranges on non-schedule lines as hours", () => {
    expect(scheduleOutsideWorkday("5-7 years of experience, salary 20-25")).toBeNull();
    expect(scheduleOutsideWorkday("Flexible working hours, 24 days of paid annual leave")).toBeNull();
  });
});

describe("AI boilerplate in non-AI roles", () => {
  const boiler = "We use agentic workflows, MCP and Claude in our daily work.";
  it("gives agent signals full weight when the title is an AI role", () => {
    const r = filterVacancy(mk({ title: "AI Engineer", description: boiler }));
    expect(r.reasons.join()).toContain("+4 agentSignals");
  });
  it("reduces agent signals for a non-AI title (finance controller, DBA)", () => {
    const r = filterVacancy(mk({ title: "Finance Controller", description: boiler }));
    expect(r.reasons.join()).toContain("+1 agentSignals");
    expect(r.reasons.join()).toContain("[reduced: no AI in title]");
  });
  it("ignores LLM vendor names for a non-AI title", () => {
    const r = filterVacancy(mk({ title: "Senior DBA Developer", description: "We use Claude and OpenAI for code review." }));
    expect(r.reasons.join()).toContain("+0 llmApis");
    const ai = filterVacancy(mk({ title: "AI Engineer", description: "Experience with Claude and OpenAI APIs." }));
    expect(ai.reasons.join()).toContain("+2 llmApis");
  });
  it("recognizes AI in titles like 'AI-First Mobile Engineer' and 'AI & Automation'", () => {
    expect(filterVacancy(mk({ title: "AI-First Mobile Engineer", description: boiler })).reasons.join()).toContain("+4 agentSignals");
    expect(filterVacancy(mk({ title: "QA Engineer (AI & Automation)", description: boiler })).reasons.join()).toContain("+4 agentSignals");
  });
  it("rewards the candidate's own strongest skill, React Native", () => {
    const r = filterVacancy(mk({ title: "AI-First Mobile Engineer", description: "Experience with React Native." }));
    expect(r.reasons.join()).toContain("react native");
  });
});

describe("years that describe the company, not the candidate", () => {
  it("ignores '10+ років на ринку' and '8 years on the market' (the words come AFTER the number)", () => {
    expect(extractYears("Ми — 10+ років на ринку розробки")).toMatchObject({ general: 0, ai: 0 });
    expect(extractYears("The company is 8 years on the market")).toMatchObject({ general: 0, ai: 0 });
  });
  it("ignores 'our team has 12 years of experience in AI'", () => {
    expect(extractYears("Our team has 12 years of experience in AI delivery")).toMatchObject({ ai: 0, general: 0 });
  });
  it("does not hide a vacancy because of a company-age claim", () => {
    const r = filterVacancy(mk({ description: "Build AI agents.\nWe are 12 years on the market with 300 engineers." }));
    expect(r.rejected).toBe(false);
    expect(r.reasons.join()).not.toContain("years");
  });
  it("a clear requirement line is penalized but the vacancy stays visible", () => {
    const base = filterVacancy(mk());
    const r = filterVacancy(mk({ description: "Build AI agents in TypeScript with tool use and MCP.\n* 8+ years of commercial experience in backend" }));
    expect(r.rejected).toBe(false);
    expect(r.score).toBe(base.score - 8);
  });
});

