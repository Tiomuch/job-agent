import { fetchDouFeed } from "./fetch.js";
import { parseDouFeed } from "./parse.js";
import { FEEDS, buildFeedUrl } from "./feeds.js";
import type { Vacancy } from "../types.js";

const PAUSE_MS = 1500;

/** Reads every configured feed and merges the results by vacancy id. */
export async function collectVacancies(): Promise<Vacancy[]> {
  const byId = new Map<string, Vacancy>();
  for (const [i, feed] of FEEDS.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, PAUSE_MS)); // be polite to the server
    try {
      const vacancies = parseDouFeed(await fetchDouFeed(buildFeedUrl(feed)));
      const before = byId.size;
      vacancies.forEach((v) => byId.set(v.id, v));
      console.log(`${feed.name.padEnd(22)} ${String(vacancies.length).padStart(3)} in feed, ${byId.size - before} not seen before`);
    } catch (err) {
      // one broken feed must not stop the others
      console.warn(`${feed.name}: FAILED (${err instanceof Error ? err.message : err})`);
    }
  }
  return [...byId.values()];
}
