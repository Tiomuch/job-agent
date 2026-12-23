import { config, type ScoringGroup } from "./config.js";
import type { Vacancy } from "./types.js";

export interface FilterResult {
  rejected: boolean;
  /** Always computed, even for rejected vacancies (useful for debugging). */
  score: number;
  /** Human-readable explanation of every rule that fired. */
  reasons: string[];
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const termRegex = (term: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(term)}(?![\\p{L}\\p{N}])`, "iu");

function matchedTerms(text: string, terms: readonly string[]): string[] {
  return terms.filter((t) => termRegex(t).test(text));
}

const anyRegex = (text: string, patterns: readonly string[]): string | null => {
  for (const p of patterns) {
    const m = text.match(new RegExp(p, "iu"));
    if (m) return m[0];
  }
  return null;
};

const AI_CONTEXT = ["ml", "machine learning", "ai", "llm", "llms", "nlp", "deep learning", "genai", "generative ai"];
// Words that show the number describes the COMPANY ("we have 10 years", "our team has 8 years").
const COMPANY_BEFORE =
  /(company|firm|our team|our engineers|our experts|on the market|has been|have been|we\s+have|we['’]ve|founded|established|наша команда|наші (інженери|експерти)|на ринку|компані\p{L}*)/iu;
// ... and words after it ("10+ років на ринку", "8 years on the market").
const COMPANY_AFTER = /^\s*\+?\s*(of\s+)?(on the market|in the market|in business|of history|на ринку|історії|успішної роботи)/iu;
const YEARS_RE =
  /(?:(\d{1,2})\s*[-–]\s*)?(\d{1,2})\s*\+?\s*(?:years?|yrs?|років|роки|рік)(?![\p{L}])/giu;

/**
 * Finds experience requirements like "5+ years of experience in ML".
 * For ranges ("5-7 years") the lower bound counts: it is the real minimum.
 */
export interface YearsFound {
  /** Highest number found, any wording. */
  general: number;
  ai: number;
  /** Same, but only where the SAME line says "experience"/"досвід": a clear requirement. */
  confidentGeneral: number;
  confidentAi: number;
}

export function extractYears(text: string): YearsFound {
  const found: YearsFound = { general: 0, ai: 0, confidentGeneral: 0, confidentAi: 0 };
  const matches = [...text.matchAll(YEARS_RE)];

  matches.forEach((m, i) => {
    const idx = m.index ?? 0;
    const years = Number(m[1] ?? m[2]);
    if (years > 15) return; // nobody asks a candidate for 20 years: that is the company talking about itself

    const lineStart = text.lastIndexOf("\n", idx) + 1;
    const nl = text.indexOf("\n", idx);
    const lineEnd = nl === -1 ? text.length : nl;
    const end = idx + m[0].length;
    if (COMPANY_BEFORE.test(text.slice(Math.max(lineStart, idx - 80), idx))) return;
    if (COMPANY_AFTER.test(text.slice(end, Math.min(lineEnd, end + 40)))) return;

    // The AI context must be on the same line (bullet) as the number and must not belong to
    // the NEXT number: "10+ years in engineering, including 5+ years in ML" is 10 general + 5 AI.
    const next = matches[i + 1]?.index;
    const afterEnd = Math.min(lineEnd, end + 60, next ?? Infinity);
    const aiWindow = text.slice(Math.max(lineStart, idx - 40), afterEnd);
    const confident = /experience|досвід/i.test(text.slice(lineStart, lineEnd));

    if (matchedTerms(aiWindow, AI_CONTEXT).length > 0) {
      found.ai = Math.max(found.ai, years);
      if (confident) found.confidentAi = Math.max(found.confidentAi, years);
    } else {
      found.general = Math.max(found.general, years);
      if (confident) found.confidentGeneral = Math.max(found.confidentGeneral, years);
    }
  });
  return found;
}

const SCHEDULE_LINE =
  /(schedule|working hours|work hours|core hours|графік|робочі години|робочий день|робочий час|години роботи)/i;
const TIME_RANGE =
  /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*[-–—]\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?:\s*(EEST|EET|Kyiv|Kiev|CEST|CET|GMT|UTC|PST|PDT|EST|EDT|ET|PT)\b)?/i;

function to24h(hour: number, meridiem: string | undefined): number {
  const m = meridiem?.toLowerCase();
  if (m === "pm" && hour < 12) return hour + 12;
  if (m === "am" && hour === 12) return 0;
  return hour;
}

/**
 * Finds an explicit working schedule such as "Schedule: 14 PM — 23 PM EEST (Kyiv time)" and
 * returns a description if it falls outside the acceptable Kyiv working day.
 * Only lines that talk about a schedule are examined, so "5-7 years" is never read as hours.
 * Ranges given in a non-Kyiv time zone are skipped (the US-time rule covers the US ones).
 */
export function scheduleOutsideWorkday(text: string): string | null {
  for (const line of text.split("\n")) {
    if (!SCHEDULE_LINE.test(line)) continue;
    const m = line.match(TIME_RANGE);
    if (!m) continue;
    const zone = m[7]?.toUpperCase();
    if (zone && !["EET", "EEST", "KYIV", "KIEV"].includes(zone)) continue;

    const start = to24h(Number(m[1]), m[3]);
    const end = to24h(Number(m[4]), m[6]);
    if (start > 24 || end > 24) continue; // not hours
    if (start >= config.workday.startsAtOrAfter || end >= config.workday.endsAtOrAfter) {
      return `${start}:00–${end}:00`;
    }
  }
  return null;
}

export function filterVacancy(v: Vacancy): FilterResult {
  const reasons: string[] = [];
  const full = `${v.title}\n${v.description}`;
  let rejected = false;
  const reject = (why: string) => {
    rejected = true;
    reasons.push(`REJECT: ${why}`);
  };

  // ---- hard rejects ----
  const hr = config.hardReject;
  const pay = matchedTerms(full, hr.paymentTerms);
  if (pay.length) reject(`non-standard payment (${pay[0]})`);

  const unpaid = anyRegex(full, hr.unpaidRegexes);
  if (unpaid) reject(`unpaid work (${unpaid})`);

  const military = anyRegex(full, hr.militaryRegexes);
  if (military) reject(`military service (${military})`);

  const badTitle = matchedTerms(v.title, hr.titleTerms);
  if (badTitle.length) reject(`excluded role in title (${badTitle[0]})`);

  // Years are the most error-prone rule (company age, marketing text), so only a clear
  // "N+ years of experience" line rejects. Unclear wording only sinks the vacancy in the list.
  const years = extractYears(v.description); // description only: a title is not a requirement
  let unclearYears: string | null = null;
  if (years.confidentAi >= config.rejectAiYears) reject(`requires ${years.confidentAi}+ years of AI/ML experience`);
  else if (years.ai >= config.rejectAiYears) unclearYears = `${years.ai}+ years in AI/ML`;
  if (years.confidentGeneral >= config.rejectGeneralYears) reject(`requires ${years.confidentGeneral}+ years of experience`);
  else if (years.general >= config.rejectGeneralYears && !unclearYears) unclearYears = `${years.general}+ years`;

  if (v.salaryMax !== null && v.salaryMax < config.minSalaryUsd) {
    reject(`salary up to $${v.salaryMax} is below $${config.minSalaryUsd}`);
  }

  let score = 0;
  if (unclearYears) {
    score += config.unclearYearsPenalty;
    reasons.push(`${config.unclearYearsPenalty} may require ${unclearYears} (unclear wording, check the text)`);
  }

  if (!v.remote) {
    const office = anyRegex(v.description, hr.officeRegexes);
    if (v.abroad) reject("job abroad and not remote");
    else if (office) reject(`office/hybrid requirement (${office})`);
    else {
      reasons.push("0 work format unknown (no 'віддалено' in title)"); // informational: unknown is not a minus
    }
  }

  // ---- scoring ----
  if (v.salaryMax !== null && v.salaryMax >= 3000) {
    score += 2;
    reasons.push("+2 salary up to $3000 or more");
  } else if (v.salaryMax !== null && v.salaryMax >= config.minSalaryUsd) {
    score += 1;
    reasons.push("+1 salary reaches $2000");
  } else if (v.salaryMin !== null && v.salaryMin < config.minSalaryUsd && v.salaryMax === null) {
    score -= 1;
    reasons.push("-1 only a lower salary bound under $2000 is given");
  }

  const hasAiTitle = matchedTerms(v.title, config.aiTitleTerms).length > 0;
  for (const [name, group] of Object.entries(config.scoring) as [string, ScoringGroup][]) {
    const text = group.scope === "title" ? v.title : full;
    const hits = matchedTerms(text, group.terms);
    if (hits.length === 0) continue;

    const gated = group.requiresAiTitle === true && !hasAiTitle;
    const weight = gated ? (group.weightWithoutAiTitle ?? 0) : group.weight;
    if (weight !== 0) {
      score += weight; // a group counts once, so long texts do not inflate the score
      reasons.push(`+${weight} ${name} (${hits.slice(0, 3).join(", ")})${gated ? " [reduced: no AI in title]" : ""}`);
    } else {
      reasons.push(`+0 ${name} (${hits.slice(0, 3).join(", ")}) [ignored: no AI in title]`);
    }
  }

  const withCompany = `${v.company ?? ""}\n${full}`;
  for (const rule of config.penalties) {
    if (rule.unlessPatterns && anyRegex(full, rule.unlessPatterns)) continue;
    const hit = withCompany.split("\n").find(
      (line) => !(rule.ignoreLines && anyRegex(line, rule.ignoreLines)) && anyRegex(line, rule.patterns),
    );
    if (hit) {
      score += rule.weight;
      reasons.push(`${rule.weight} ${rule.name} ("${hit.trim().slice(0, 70)}")`);
    }
  }

  const schedule = scheduleOutsideWorkday(v.description);
  if (schedule) {
    score += config.workday.penalty;
    reasons.push(`${config.workday.penalty} schedule ${schedule} is outside the Kyiv working day`);
  }

  const soft = matchedTerms(full, config.softPenalties.terms);
  if (soft.length) {
    const penalty = Math.max(config.softPenalties.cap, soft.length * config.softPenalties.weight);
    score += penalty;
    reasons.push(`${penalty} soft negatives (${soft.slice(0, 3).join(", ")})`);
  }

  return { rejected, score, reasons };
}
