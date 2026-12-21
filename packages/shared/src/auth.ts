import { z } from "zod";

export const loginSchema = z.object({
  username: z.string().min(1).max(100),
  password: z.string().min(1).max(1000),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const userSchema = z.object({ id: z.string(), username: z.string() });
export type User = z.infer<typeof userSchema>;

export const authModeSchema = z.enum(["required", "none"]);
export type AuthMode = z.infer<typeof authModeSchema>;

export const apiErrorSchema = z.object({ error: z.string(), message: z.string() });
export type ApiError = z.infer<typeof apiErrorSchema>;

export const TOKEN_NAME_MAX_LENGTH = 100;

/** A personal access token as listed. The secret is only ever shown once, on creation. */
export const accessTokenSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  createdAt: z.string(),
  revokedAt: z.string().nullable(),
  /** Last time the token authenticated a request; null if never. Accurate to about a minute. */
  lastUsedAt: z.string().nullable(),
});
export type AccessToken = z.infer<typeof accessTokenSchema>;

export const createAccessTokenInputSchema = z.object({
  name: z.string().trim().min(1, "name must not be empty").max(TOKEN_NAME_MAX_LENGTH),
});
export type CreateAccessTokenInput = z.infer<typeof createAccessTokenInputSchema>;

/** The creation response: the token record plus the secret, shown once. */
export const createdAccessTokenSchema = accessTokenSchema.extend({ token: z.string() });
export type CreatedAccessToken = z.infer<typeof createdAccessTokenSchema>;

/** A client (such as claude.ai) the user approved to use their diagrams over MCP. */
export const oauthGrantSchema = z.object({
  id: z.uuid(),
  clientName: z.string(),
  issuedAt: z.string(),
});
export type OAuthGrant = z.infer<typeof oauthGrantSchema>;
