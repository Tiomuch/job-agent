import type { Label } from "./schema.js";

export interface Pair {
  human: Label;
  model: Label;
}

export interface Metrics {
  n: number;
  exact: number; // share of identical labels
  /** human liked it (1 or 2), model said 0: a vacancy you would have wanted is hidden. The costly error. */
  missedGood: number;
  /** human 2, model 0: the worst version of the above. */
  missedStrong: number;
  /** human 0, model 2: wastes your time, but you only lose minutes. */
  falseStrong: number;
  /** confusion[human][model] */
  confusion: number[][];
}

export function computeMetrics(pairs: Pair[]): Metrics {
  const confusion = [0, 1, 2].map(() => [0, 0, 0]);
  let exactCount = 0;
  let missedGood = 0;
  let missedStrong = 0;
  let falseStrong = 0;
  for (const { human, model } of pairs) {
    confusion[human]![model]! += 1;
    if (human === model) exactCount++;
    if (human >= 1 && model === 0) missedGood++;
    if (human === 2 && model === 0) missedStrong++;
    if (human === 0 && model === 2) falseStrong++;
  }
  return {
    n: pairs.length,
    exact: pairs.length ? exactCount / pairs.length : 0,
    missedGood,
    missedStrong,
    falseStrong,
    confusion,
  };
}

/**
 * A fixed, id-based hold-out: about one third of the vacancies. Per-item errors are not shown for these,
 * so the prompt cannot be tuned against them by accident.
 */
export const isHoldout = (id: string): boolean => Number(id) % 3 === 0;
