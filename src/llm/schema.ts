import { z } from "zod";

/** What the model must return for every vacancy. Kept small on purpose: output tokens cost money. */
export const AssessmentSchema = z.object({
  verdict: z.enum(["strong", "maybe", "no"]),
  summary: z.string(), // one sentence: what the role actually is
  deal_breakers: z.array(z.string()), // only with explicit evidence in the text
  strengths: z.array(z.string()),
  concerns: z.array(z.string()),
  unknowns: z.array(z.string()), // facts the vacancy does not state (never a reason to reject)
});

export type Assessment = z.infer<typeof AssessmentSchema>;
export type Label = 0 | 1 | 2;

export const VERDICT_TO_LABEL: Record<Assessment["verdict"], Label> = { no: 0, maybe: 1, strong: 2 };
