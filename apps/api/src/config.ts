import { z } from "zod";

const configSchema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(3000),
  PLANTUML_URL: z.string().url().default("http://localhost:8080"),
});

export type Config = z.infer<typeof configSchema>;

/** Reads and validates the environment. Throws one readable error listing every problem. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => {
      const key = i.path.join(".");
      return env[key] === undefined ? `${key}: required but not set` : `${key}: ${i.message}`;
    });
    throw new Error(
      `Invalid configuration: ${problems.join("; ")}. Copy .env.example to .env and fill it in.`,
    );
  }
  return parsed.data;
}
