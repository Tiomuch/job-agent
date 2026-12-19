import { XMLParser } from "fast-xml-parser";
import { convert } from "html-to-text";
import { decodeHTML } from "entities";
import type { Vacancy } from "../types.js";

export interface ParsedTitle {
  title: string;
  company: string | null;
  salaryText: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  remote: boolean;
  abroad: boolean;
  locations: string[];
}

/**
 * DOU titles look like:
 *   "AI Engineer в Company, $1500–2500, Київ, віддалено"
 *   "Senior Dev в Company, до $5500, віддалено"
 * The feed double-escapes HTML entities (&amp;nbsp;), so we decode them first.
 */
export function parseTitle(raw: string): ParsedTitle {
  const text = decodeHTML(raw).replace(/\u00a0/g, " ").trim();
  const result: ParsedTitle = {
    title: text,
    company: null,
    salaryText: null,
    salaryMin: null,
    salaryMax: null,
    remote: false,
    abroad: false,
    locations: [],
  };

  const idx = text.lastIndexOf(" в ");
  if (idx === -1) return result;

  result.title = text.slice(0, idx).trim();
  const parts = text
    .slice(idx + 3)
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

  result.company = parts.shift() ?? null;

  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === "віддалено") result.remote = true;
    else if (lower === "за кордоном") result.abroad = true;
    else if (/[$€]|грн/i.test(part)) {
      result.salaryText = part;
      if (part.includes("$")) {
        const { min, max } = parseSalary(part);
        result.salaryMin = min;
        result.salaryMax = max;
      }
    } else result.locations.push(part);
  }
  return result;
}

export function parseSalary(s: string): { min: number | null; max: number | null } {
  const nums = [...s.matchAll(/\d[\d ]*/g)].map((m) => Number(m[0].replace(/\s/g, "")));
  const first = nums[0];
  if (first === undefined) return { min: null, max: null };
  const lower = s.toLowerCase();
  if (lower.includes("до")) return { min: null, max: first };
  if (lower.includes("від")) return { min: first, max: null };
  const second = nums[1];
  if (second !== undefined) return { min: first, max: second };
  return { min: first, max: first };
}

function htmlToPlainText(html: string): string {
  const text = convert(html, {
    wordwrap: false,
    selectors: [
      { selector: "a", options: { ignoreHref: true } },
      { selector: "img", format: "skip" },
      ...["h1", "h2", "h3", "h4", "h5", "h6"].map((selector) => ({
        selector,
        options: { uppercase: false },
      })),
    ],
  });
  return text.replace(/\n*Відгукнутись на вакансію\s*$/i, "").trim();
}

function toArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

const parser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false, // keep everything as strings
});

export function parseDouFeed(xml: string): Vacancy[] {
  const doc = parser.parse(xml);
  const items = toArray<Record<string, unknown>>(doc?.rss?.channel?.item);
  const vacancies: Vacancy[] = [];

  for (const item of items) {
    const link = String(item["link"] ?? "");
    const id = link.match(/\/vacancies\/(\d+)/)?.[1];
    if (!id) continue; // cannot deduplicate without a stable ID

    let url = link;
    try {
      const u = new URL(link);
      u.search = "";
      url = u.toString();
    } catch {
      /* keep raw link */
    }

    const t = parseTitle(String(item["title"] ?? ""));
    const published = new Date(String(item["pubDate"] ?? ""));

    vacancies.push({
      id,
      url,
      title: t.title,
      company: t.company,
      salaryText: t.salaryText,
      salaryMin: t.salaryMin,
      salaryMax: t.salaryMax,
      remote: t.remote,
      abroad: t.abroad,
      locations: t.locations,
      publishedAt: Number.isNaN(published.getTime()) ? null : published.toISOString(),
      description: htmlToPlainText(String(item["description"] ?? "")),
    });
  }
  return vacancies;
}
