export interface Usage {
  promptTokens: number;
  cachedTokens: number;
  /** Everything billed as output, including hidden reasoning tokens. */
  outputTokens: number;
}

/** USD per 1M tokens, taken from docs.x.ai in Dec 2026. Update when prices change. */
export const PRICES: Record<string, { input: number; cachedInput: number; output: number }> = {
  "grok-4.3": { input: 1.25, cachedInput: 0.2, output: 2.5 },
  "grok-4-1-fast-reasoning": { input: 0.2, cachedInput: 0.05, output: 0.5 },
  "grok-4.5": { input: 2, cachedInput: 0.5, output: 6 },
  "grok-4.6": { input: 2, cachedInput: 0.5, output: 6 },
};

export const emptyUsage = (): Usage => ({ promptTokens: 0, cachedTokens: 0, outputTokens: 0 });

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    promptTokens: a.promptTokens + b.promptTokens,
    cachedTokens: a.cachedTokens + b.cachedTokens,
    outputTokens: a.outputTokens + b.outputTokens,
  };
}

/** Returns null for a model without a known price, so a missing price is never shown as "$0". */
export function estimateCostUsd(model: string, u: Usage): number | null {
  const p = PRICES[model];
  if (!p) return null;
  const uncached = Math.max(0, u.promptTokens - u.cachedTokens);
  return (uncached * p.input + u.cachedTokens * p.cachedInput + u.outputTokens * p.output) / 1_000_000;
}
