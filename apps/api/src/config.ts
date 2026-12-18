import { authModeSchema } from "@diagrams/shared";
import { z } from "zod";
import type { Limits } from "./limits";

const configSchema = z
  .object({
    STORAGE: z.enum(["postgres", "filesystem"]).default("postgres"),
    DATABASE_URL: z.string().min(1).optional(),
    DATA_DIR: z.string().min(1).optional(),
    PORT: z.coerce.number().int().positive().default(3000),
    HOST: z.string().min(1).default("127.0.0.1"),
    /** Public URL of the API (OAuth issuer, MCP resource). Defaults to the local address. */
    BASE_URL: z.string().url().optional(),
    PLANTUML_URL: z.string().url().default("http://localhost:8080"),
    RENDER_MAX_SOURCE_BYTES: z.coerce.number().int().positive().default(65536),
    RENDER_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
    RENDER_CACHE_SIZE: z.coerce.number().int().positive().default(200),
    /** Renders per user per minute; 0 disables the limit. */
    RENDER_RATE_PER_MINUTE: z.coerce.number().int().nonnegative().default(30),
    LIMIT_MAX_DIAGRAMS: z.coerce.number().int().positive().default(500),
    LIMIT_MAX_REVISIONS_PER_DIAGRAM: z.coerce.number().int().positive().default(200),
    LIMIT_MAX_ACTIVE_SHARE_LINKS: z.coerce.number().int().positive().default(50),
    /** Folder with the built web app; when set the API serves it (the single-image setup). */
    WEB_DIR: z.string().min(1).optional(),
    /**
     * Set by the Docker image: inside a container the app must bind 0.0.0.0 for the published port
     * to reach it, and `docker run -p 127.0.0.1:...` keeps it on the host's localhost.
     */
    IN_CONTAINER: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    AUTH_MODE: authModeSchema.default("required"),
    SESSION_SECRET: z.string().min(32).optional(),
    SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
    INVITE_TTL_DAYS: z.coerce.number().int().positive().default(7),
    COOKIE_SECURE: z
      .enum(["true", "false"])
      .default("true")
      .transform((v) => v === "true"),
  })
  .refine((c) => c.STORAGE !== "postgres" || c.DATABASE_URL !== undefined, {
    path: ["DATABASE_URL"],
    message: "required but not set (STORAGE=postgres)",
  })
  .refine((c) => c.STORAGE !== "filesystem" || c.DATA_DIR !== undefined, {
    path: ["DATA_DIR"],
    message: "required but not set (STORAGE=filesystem: the folder that holds your diagrams)",
  })
  .refine((c) => c.STORAGE !== "filesystem" || c.AUTH_MODE === "none", {
    path: ["AUTH_MODE"],
    message: "STORAGE=filesystem is single-user local mode and needs AUTH_MODE=none",
  })
  .refine((c) => c.AUTH_MODE === "none" || c.SESSION_SECRET !== undefined, {
    path: ["SESSION_SECRET"],
    message: "required (at least 32 characters) when AUTH_MODE is required",
  });

export type Config = z.infer<typeof configSchema>;

/** The per-user caps. The source size cap is `RENDER_MAX_SOURCE_BYTES`. */
export function limitsFromConfig(c: Config): Limits {
  return {
    maxDiagrams: c.LIMIT_MAX_DIAGRAMS,
    maxSourceBytes: c.RENDER_MAX_SOURCE_BYTES,
    maxRevisionsPerDiagram: c.LIMIT_MAX_REVISIONS_PER_DIAGRAM,
    maxActiveShareLinks: c.LIMIT_MAX_ACTIVE_SHARE_LINKS,
  };
}

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

export const isLocalHost = (host: string) => LOCAL_HOSTS.has(host);

/** Reads and validates the environment. Throws one readable error listing every problem. */
export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => {
      const key = i.path.join(".");
      return env[key] === undefined && !i.message.startsWith("required")
        ? `${key}: required but not set`
        : `${key}: ${i.message}`;
    });
    throw new Error(
      `Invalid configuration: ${problems.join("; ")}. Copy .env.example to .env and fill it in.`,
    );
  }
  const containerLocal = parsed.data.IN_CONTAINER && parsed.data.STORAGE === "filesystem";
  if (parsed.data.AUTH_MODE === "none" && !isLocalHost(parsed.data.HOST) && !containerLocal) {
    throw new Error(
      `Invalid configuration: AUTH_MODE=none only works bound to a local address (HOST is ${parsed.data.HOST}). Use HOST=127.0.0.1 or AUTH_MODE=required.`,
    );
  }
  return parsed.data;
}
