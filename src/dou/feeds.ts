export interface FeedSpec {
  name: string;
  category?: string;
  search?: string;
}

/**
 * Official DOU RSS feeds. A feed returns roughly the 25 newest matching vacancies.
 * A search feed reaches further back in time than the plain category feed, because matching
 * vacancies are rarer, so several single-word searches are a cheap way to backfill history.
 * Single words work better than multi-word queries (those filter too aggressively).
 */
export const FEEDS: FeedSpec[] = [
  { name: "AI/ML (all)", category: "AI/ML" },
  { name: "AI/ML + agent", category: "AI/ML", search: "agent" },
  { name: "AI/ML + llm", category: "AI/ML", search: "llm" },
  { name: "AI/ML + mcp", category: "AI/ML", search: "mcp" },
  { name: "AI/ML + automation", category: "AI/ML", search: "automation" },
  { name: "AI/ML + typescript", category: "AI/ML", search: "typescript" },
  // Without a category: AI roles are sometimes filed under Node.js, Front End, Full Stack, Other.
  { name: "any + n8n", search: "n8n" },
  { name: "any + langchain", search: "langchain" },
  { name: "any + agentic", search: "agentic" },
];

export function buildFeedUrl(spec: FeedSpec): string {
  const url = new URL("https://jobs.dou.ua/vacancies/feeds/");
  url.searchParams.set("descr", "1"); // include the full description
  if (spec.category) url.searchParams.set("category", spec.category);
  if (spec.search) url.searchParams.set("search", spec.search);
  return url.toString();
}
