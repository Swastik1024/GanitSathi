import crypto from "node:crypto";
import type { FastifyReply } from "fastify";
import { env } from "../config/env.js";
import { prisma } from "./prisma.js";

const SESSION_TOKEN_BYTES = 32;

export function generateSessionToken(): string {
  return crypto.randomBytes(SESSION_TOKEN_BYTES).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

export async function createSession(params: {
  userId: string;
  institutionId: string;
}): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000);

  const session = await prisma.session.create({
    data: {
      tokenHash,
      userId: params.userId,
      institutionId: params.institutionId,
      expiresAt,
    },
    select: {
      id: true,
      expiresAt: true,
    },
  });

  return { token, sessionId: session.id, expiresAt: session.expiresAt };
}

export async function revokeSessionByToken(rawToken: string): Promise<{
  id: string;
  userId: string;
  institutionId: string;
} | null> {
  const tokenHash = hashSessionToken(rawToken);
  const existing = await prisma.session.findUnique({
    where: { tokenHash },
    select: { id: true, userId: true, institutionId: true, revokedAt: true },
  });

  if (!existing) {
    return null;
  }

  if (!existing.revokedAt) {
    await prisma.session.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });
  }

  return {
    id: existing.id,
    userId: existing.userId,
    institutionId: existing.institutionId,
  };
}

export function setSessionCookie(reply: FastifyReply, token: string, expiresAt: Date): void {
  reply.setCookie(env.SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    maxAge: env.SESSION_TTL_HOURS * 60 * 60,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(env.SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: "/",
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  });
}
