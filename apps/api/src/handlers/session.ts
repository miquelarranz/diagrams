import type { User } from "@diagrams/shared";
import type { Context } from "hono";
import { setCookie } from "hono/cookie";
import type { AuthService } from "../services/auth";
import { SESSION_COOKIE } from "./require-auth";

export function startSession(c: Context, auth: AuthService, user: User, secure: boolean) {
  setCookie(c, SESSION_COOKIE, auth.createSession(user), {
    httpOnly: true,
    secure,
    sameSite: "Lax",
    path: "/",
    maxAge: auth.sessionTtlSeconds,
  });
}
