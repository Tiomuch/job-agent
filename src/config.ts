/**
 * All filtering/scoring rules live here as data, so they can be tuned
 * without touching logic. Terms are matched as whole words, case-insensitive.
 */
export interface ScoringGroup {
  weight: number;
  /** "title" = only match in the vacancy title; "all" = title + description */
  scope: "title" | "all";
  terms: string[];
  /**
   * Many companies put AI boilerplate into every vacancy ("we use agentic workflows"),
   * so a match in the description of a non-AI role (DBA, accountant, QA) says little.
   * If set, the group gets `weightWithoutAiTitle` (default 0) unless the TITLE mentions AI.
   */
  requiresAiTitle?: boolean;
  weightWithoutAiTitle?: number;
}

export interface PenaltyRule {
  name: string;
  weight: number;
  patterns: string[];
  unlessPatterns?: string[];
  ignoreLines?: string[];
}

export const config = {
  minSalaryUsd: 2000,

  /**
   * Acceptable Kyiv working day: start 9-10 / end 18-19 (one hour of slack).
   * An explicit schedule that starts at or after `startsAtOrAfter`
   * or ends at or after `endsAtOrAfter` is penalized.
   */
  workday: { startsAtOrAfter: 12, endsAtOrAfter: 20, penalty: -6 },

  /** Reject if the posting demands this many years or more of general experience. */
  rejectGeneralYears: 6,
  /** Reject if it demands this many years or more of AI/ML/LLM experience. */
  rejectAiYears: 5,
  /** Score for a years requirement with unclear wording (no word "experience" on the line). */
  unclearYearsPenalty: -8,

  /** Words that make a title an "AI role" for the groups with requiresAiTitle. */
  aiTitleTerms: ["ai", "agent", "agents", "agentic", "llm", "ml", "genai", "gpt", "automation"],

  scoring: {
    roleTitles: {
      weight: 3,
      scope: "title",
      terms: [
        "ai automation", "ai agent", "ai agents", "agent developer", "ai engineer",
        "llm engineer", "automation engineer", "workflow automation", "agentic",
        "ai developer", "ai software engineer",
      ],
    },
    agentSignals: {
      weight: 4, // agents matter more than pure automation (salary)
      scope: "all",
      requiresAiTitle: true,
      weightWithoutAiTitle: 1,
      terms: [
        "ai agents", "ai agent", "agentic", "autonomous agents", "tool use",
        "function calling", "mcp", "langgraph", "multi-agent", "orchestration",
        "agent framework",
      ],
    },
    stack: {
      weight: 2,
      scope: "all",
      terms: ["typescript", "node.js", "nodejs", "react native", "n8n", "langchain", "rag"],
    },
    llmApis: {
      weight: 2,
      scope: "all",
      requiresAiTitle: true, // "we use Claude Code" in a benefits list is not a skill requirement
      weightWithoutAiTitle: 0,
      terms: ["openai", "claude", "anthropic", "vercel ai sdk"],
    },
    bonus: {
      weight: 2,
      scope: "all",
      terms: ["local llm", "ollama", "self-hosted", "llama"],
    },
    level: {
      weight: 1,
      scope: "all",
      terms: ["junior", "middle", "mid-level", "entry-level"],
    },
  } satisfies Record<string, ScoringGroup>,

  /** Each distinct match lowers the score; total is capped. */
  softPenalties: {
    weight: -2,
    cap: -6,
    terms: [
      "wear many hats", "wear multiple hats", "full ownership", "end-to-end ownership",
      "no playbook", "fast-paced", "fast paced", "dynamic environment",
    ],
  },

  /**
   * Context penalties found by labeling real vacancies. Each pattern is checked line by line.
   * `unlessPatterns`: skip the penalty if any of them appears anywhere in the vacancy.
   * `ignoreLines`: skip lines that soften the requirement ("nice to have").
   */
  penalties: [
    {
      name: "Python required, no TypeScript/Node",
      weight: -5,
      patterns: [
        "(strong|expert|solid|proficient|advanced|deep|hands-on|production|commercial|proven)[^.\\n]{0,30}python",
        "python[^.\\n]{0,30}(backend|developer|engineer)",
        "\\d+\\s*\\+?\\s*(years?|років|роки)[^.\\n]{0,50}python",
        "python[^.\\n]{0,50}\\d+\\s*\\+?\\s*(years?|років|роки)",
        "досвід[^.\\n]{0,40}python",
        "(сильн|глибок|впевнен|відмінн|професійн|комерційн)\\p{L}*[^.\\n]{0,40}python",
      ],
      unlessPatterns: ["typescript", "node\\.?js"],
      ignoreLines: ["nice to have", "a plus", "bonus", "плюсом", "перевагою", "буде перевагою"],
    },
    {
      name: "computer vision",
      weight: -4,
      patterns: ["computer vision", "комп['’]ютерн\\p{L}*\\s+зор"],
    },
    {
      name: "military/defense employer",
      weight: -3,
      patterns: [
        "miltech",
        "мілтех",
        "military\\s+(company|sector|industry|contractor|project|technolog)",
        "defen[cs]e\\s+(industry|sector|company|contractor)",
        "оборонн\\p{L}*\\s+(сектор|галуз|компан|промисл)\\p{L}*",
        "військов\\p{L}*\\s+(компан|сектор|замовник|проєкт|технологі)\\p{L}*",
      ],
    },
    {
      name: "US time zone / evening calls",
      weight: -6,
      patterns: [
        "(pacific|eastern|central)\\s+(standard\\s+)?time",
        "\\b(pst|pdt|est|edt|cst|cdt)\\s*(time|hours|timezone|time zone|[-–+]\\s*\\d)",
        "\\b(us|u\\.s\\.|usa|american|north american)\\s+(time\\s*zone|timezone|working hours|business hours|hours)",
        "(overlap|align|work)[^.\\n]{0,50}\\b(us|pst|est|pacific|eastern|american)\\b[^.\\n]{0,20}(hours|time|timezone|time zone|zone)",
        "(часов\\p{L}*\\s+пояс\\p{L}*|годин\\p{L}*)[^.\\n]{0,30}(сша|америк)",
        "(сша|американськ\\p{L}*)[^.\\n]{0,30}(часов|годин)",
        "вечірн\\p{L}*\\s+(дзвінк\\p{L}*|дзвін\\p{L}*|зустріч\\p{L}*|мітинг\\p{L}*|колл\\p{L}*)",
        "пізн\\p{L}*\\s+(дзвінк\\p{L}*|зустріч\\p{L}*)",
        "(evening|late[- ]evening)\\s+(calls?|meetings?|syncs?|hours)",
      ],
    },
    {
      name: "English C1+ required",
      weight: -3,
      patterns: [
        "\\bC[12]\\b",
        "(advanced|fluent|proficient|native)\\s+english",
        "english\\s*(level)?\\s*[:\\-–]?\\s*(c1|c2|advanced|fluent)\\b",
      ],
    },
  ] as PenaltyRule[],

  hardReject: {
    /** Payment in crypto etc. */
    paymentTerms: ["usdt", "paid in crypto", "payment in crypto", "оплата в крипт", "виплата в крипт"],
    /**
     * Unpaid work / equity only. Context-aware on purpose: a bare "unpaid" also
     * appears in benefits ("unpaid leave"), which is not a deal-breaker.
     */
    unpaidRegexes: [
      "unpaid\\s+(position|role|work|job|internship)",
      "(position|role|work|job)\\s+(is|are)\\s+unpaid",
      "робот\\p{L}*\\s+без\\s+оплати",
      "без\\s+оплати\\s+(робот|прац|стаж)\\p{L}*",
      "безоплатн\\p{L}*\\s+(робот|позиці|вакансі|стажуван)\\p{L}*",
      "(позиці|робот|вакансі)\\p{L}*\\s+(є\\s+)?безоплатн\\p{L}*",
      "volunteer\\s+(position|role|basis|work)",
      "волонтерськ\\p{L}*\\s+(позиці|робот|основі)\\p{L}*",
    ],
    /** Military service contracts. */
    militaryRegexes: ["військов\\p{L}* служб\\p{L}*", "грошове забезпечення"],
    /** Non-engineering or research roles, matched in the TITLE only. */
    titleTerms: [
      "sales", "seo", "smm", "marketer", "marketing manager", "marketing specialist",
      "recruiter", "copywriter", "business development", "product manager", "product owner",
      "data scientist", "computer vision", "research scientist", "researcher", "phd",
      "solutions architect", "solution architect", "user acquisition",
    ],
    /** Clear office/hybrid requirement; only applied when the title has no "віддалено". */
    officeRegexes: [
      "(hybrid|гібридн\\p{L}*)\\s+(work|format|режим|графік|модел\\p{L}*|формат\\p{L}*)",
      "office[- ]based",
      "on-?site",
      "в офісі",
      "офісн\\p{L}* формат",
    ],
  },
};
