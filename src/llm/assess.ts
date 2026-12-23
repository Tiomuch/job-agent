import { chatJson } from "./client.js";
import { AssessmentSchema, VERDICT_TO_LABEL, type Assessment, type Label } from "./schema.js";
import { buildMessages } from "./prompt.js";
import type { Usage } from "./cost.js";
import type { Vacancy } from "../types.js";

export interface LlmConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export interface AssessResult {
  assessment: Assessment;
  label: Label;
  usage: Usage;
  attempts: number;
  ms: number;
}

/** The single function the rest of the project depends on: swap the provider by changing LlmConfig only. */
export async function assessVacancy(v: Vacancy, profile: string, cfg: LlmConfig): Promise<AssessResult> {
  const r = await chatJson({
    apiKey: cfg.apiKey,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    messages: buildMessages(profile, v),
    schema: AssessmentSchema,
    schemaName: "vacancy_assessment",
    fetchImpl: cfg.fetchImpl,
    sleep: cfg.sleep,
  });
  return {
    assessment: r.value,
    label: VERDICT_TO_LABEL[r.value.verdict],
    usage: r.usage,
    attempts: r.attempts,
    ms: r.ms,
  };
}
