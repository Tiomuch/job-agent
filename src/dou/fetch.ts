const USER_AGENT = "job-agent/0.1 (personal job search tool)";

export async function fetchDouFeed(url: string, attempts = 3): Promise<string> {
  let lastError: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/xml" },
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) return await res.text();
      // 4xx will not fix itself, do not hammer the server
      if (res.status < 500) throw new Error(`DOU feed returned HTTP ${res.status}`);
      lastError = new Error(`DOU feed returned HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
      if (err instanceof Error && err.message.includes("HTTP 4")) throw err;
    }
    if (i < attempts) await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
  }
  throw lastError instanceof Error ? lastError : new Error("DOU feed request failed");
}
