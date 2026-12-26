import { z } from "zod";

const schema = z.object({
  SHEET_ID: z.string().min(10, "SHEET_ID looks too short"),
  // Optional: without it Google falls back to "Application Default Credentials"
  // (gcloud impersonation on your laptop, Workload Identity Federation in GitHub Actions).
  GOOGLE_APPLICATION_CREDENTIALS: z.string().min(1).optional(),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment (check your .env):\n${problems}`);
  }
  return result.data;
}

const llmSchema = z.object({
  LLM_API_KEY: z.string().min(10, "LLM_API_KEY looks too short"),
  LLM_MODEL: z.string().min(1).default("grok-4.3"),
  /** Any OpenAI-compatible endpoint works; xAI is the default. */
  LLM_BASE_URL: z.string().url().default("https://api.x.ai/v1"),
  /** Optional: none | low | medium | high. Unset = the provider's default. */
  LLM_REASONING_EFFORT: z.enum(["none", "low", "medium", "high"]).optional(),
});

export type LlmEnv = z.infer<typeof llmSchema>;

export function loadLlmEnv(source: NodeJS.ProcessEnv = process.env): LlmEnv {
  const result = llmSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment for the LLM (check your .env):\n${problems}`);
  }
  return result.data;
}
