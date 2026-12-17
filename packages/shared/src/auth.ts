import { z } from "zod";

export const loginSchema = z.object({
  username: z.string().min(1).max(100),
  password: z.string().min(1).max(1000),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const roleSchema = z.enum(["owner", "member"]);
export type Role = z.infer<typeof roleSchema>;

export const userSchema = z.object({ id: z.string(), username: z.string(), role: roleSchema });
export type User = z.infer<typeof userSchema>;

export const authModeSchema = z.enum(["required", "none"]);
export type AuthMode = z.infer<typeof authModeSchema>;

export const apiErrorSchema = z.object({ error: z.string(), message: z.string() });
export type ApiError = z.infer<typeof apiErrorSchema>;

export const acceptInviteSchema = z.object({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(8).max(1000),
});
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

export const inviteStatusSchema = z.enum(["pending", "used", "revoked", "expired"]);
export type InviteStatus = z.infer<typeof inviteStatusSchema>;

/** An invite as the owner sees it. The token is only returned once, on creation. */
export const inviteSchema = z.object({
  id: z.string(),
  status: inviteStatusSchema,
  createdAt: z.string(),
  expiresAt: z.string(),
});
export type Invite = z.infer<typeof inviteSchema>;

export const createdInviteSchema = inviteSchema.extend({ token: z.string() });
export type CreatedInvite = z.infer<typeof createdInviteSchema>;
