import { z } from "zod";

const schema = z.object({
  SHEET_ID: z.string().min(10, "SHEET_ID looks too short"),
  GOOGLE_APPLICATION_CREDENTIALS: z.string().min(1),
  DOU_FEED_URL: z
    .string()
    .url()
    .default("https://jobs.dou.ua/vacancies/feeds/?descr=1&category=AI%2FML"),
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
