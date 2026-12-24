export interface Usage {
  promptTokens: number;
  cachedTokens: number;
  /** Everything billed as output, including hidden reasoning tokens. */
  outputTokens: number;
  /** The cost the API itself reports for the call, in USD (xAI: cost_in_usd_ticks). The source of truth when present. */
  billedUsd?: number;
}

/**
 * USD per 1M tokens (docs.x.ai, Dec 2026). Only a fallback: the API reports the real cost of every call.
 * Careful: model pages in search results can be stale. grok-4-1-fast-reasoning was retired on 15 May 2026;
 * xAI redirects it to grok-4.3 and bills it at grok-4.3 prices, not at its old $0.20 / $0.50.
 */
export const PRICES: Record<string, { input: number; cachedInput: number; output: number }> = {
  "grok-4.3": { input: 1.25, cachedInput: 0.2, output: 2.5 },
  "grok-4-1-fast-reasoning": { input: 1.25, cachedInput: 0.2, output: 2.5 },
  "grok-4.5": { input: 2, cachedInput: 0.3, output: 6 },
};

export const emptyUsage = (): Usage => ({ promptTokens: 0, cachedTokens: 0, outputTokens: 0 });

export function addUsage(a: Usage, b: Usage): Usage {
  const billed =
    a.billedUsd === undefined && b.billedUsd === undefined ? undefined : (a.billedUsd ?? 0) + (b.billedUsd ?? 0);
  return {
    promptTokens: a.promptTokens + b.promptTokens,
    cachedTokens: a.cachedTokens + b.cachedTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    billedUsd: billed,
  };
}

/** Returns null for a model without a known price, so a missing price is never shown as "$0". */
export function estimateCostUsd(model: string, u: Usage): number | null {
  const p = PRICES[model];
  if (!p) return null;
  const uncached = Math.max(0, u.promptTokens - u.cachedTokens);
  return (uncached * p.input + u.cachedTokens * p.cachedInput + u.outputTokens * p.output) / 1_000_000;
}
