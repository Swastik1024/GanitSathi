import { RecordStatus } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { env } from "../config/env.js";
import { writeAuditLog } from "../lib/audit.js";
import { verifyDummyPassword, verifyPassword } from "../lib/password.js";
import { prisma } from "../lib/prisma.js";
import {
  clearSessionCookie,
  createSession,
  revokeSessionByToken,
  setSessionCookie,
} from "../lib/session.js";
import { requireAuth } from "../middleware/auth.js";

export const loginBodySchema = z.object({
  email: z.string().trim().email("Valid email is required").max(255),
  password: z.string().min(1, "Password is required").max(256),
  // Optional selector ONLY used to pick among the authenticated user's active memberships.
  institutionId: z.string().uuid().optional(),
});

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // POST /auth/login — Staff-only authentication with Argon2id + HttpOnly session cookie
  app.post(
    "/auth/login",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 minute",
        },
      },
    },
    async (request, reply) => {
      const parsed = loginBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "Invalid request payload",
          details: parsed.error.flatten().fieldErrors,
        });
      }

      const email = parsed.data.email.toLowerCase();
      const { password, institutionId: requestedInstitutionId } = parsed.data;

      const user = await prisma.user.findUnique({
        where: { email },
        include: {
          memberships: {
            where: {
              status: RecordStatus.ACTIVE,
              institution: { status: RecordStatus.ACTIVE },
            },
            include: {
              institution: {
                select: {
                  id: true,
                  institutionName: true,
                  institutionCode: true,
                  status: true,
                },
              },
            },
          },
        },
      });

      if (!user) {
        await verifyDummyPassword(password);
        return reply.code(401).send({ error: "Invalid email or password" });
      }

      const passwordValid = await verifyPassword(user.passwordHash, password);
      if (!passwordValid) {
        return reply.code(401).send({ error: "Invalid email or password" });
      }

      if (user.status !== RecordStatus.ACTIVE) {
        return reply.code(403).send({ error: "Account is not active" });
      }

      if (user.memberships.length === 0) {
        return reply.code(403).send({ error: "No active institution membership found" });
      }

      let selectedMembership = user.memberships[0];
      if (requestedInstitutionId) {
        selectedMembership = user.memberships.find(
          (m) => m.institutionId === requestedInstitutionId,
        );
        if (!selectedMembership) {
          return reply.code(403).send({ error: "Not an active member of the requested institution" });
        }
      } else if (user.memberships.length > 1) {
        return reply.code(409).send({
          error: "Multiple active institutions found; please select an institutionId",
          institutions: user.memberships.map((m) => ({
            id: m.institution.id,
            institutionName: m.institution.institutionName,
            institutionCode: m.institution.institutionCode,
          })),
        });
      }

      if (!selectedMembership) {
        return reply.code(403).send({ error: "No active institution membership found" });
      }

      const { token, sessionId, expiresAt } = await createSession({
        userId: user.id,
        institutionId: selectedMembership.institutionId,
      });

      setSessionCookie(reply, token, expiresAt);

      await writeAuditLog({
        institutionId: selectedMembership.institutionId,
        userId: user.id,
        action: "AUTH_LOGIN",
        entityType: "Session",
        entityId: sessionId,
        details: {
          role: selectedMembership.role,
          ip: request.ip,
        },
      });

      return reply.code(200).send({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
        },
        institution: {
          id: selectedMembership.institution.id,
          institutionName: selectedMembership.institution.institutionName,
          institutionCode: selectedMembership.institution.institutionCode,
        },
        role: selectedMembership.role,
      });
    },
  );

  // POST /auth/logout — Revokes the server-side session and clears the HttpOnly cookie
  app.post("/auth/logout", async (request, reply) => {
    const rawToken = request.cookies?.[env.SESSION_COOKIE_NAME];

    if (rawToken && typeof rawToken === "string") {
      const revoked = await revokeSessionByToken(rawToken);
      if (revoked) {
        await writeAuditLog({
          institutionId: revoked.institutionId,
          userId: revoked.userId,
          action: "AUTH_LOGOUT",
          entityType: "Session",
          entityId: revoked.id,
          details: { ip: request.ip },
        });
      }
    }

    clearSessionCookie(reply);
    return reply.code(200).send({ ok: true });
  });

  // GET /auth/me — Returns the server-verified staff profile, active institution, and role
  app.get("/auth/me", { preHandler: [requireAuth] }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    return reply.code(200).send({
      user: request.auth.user,
      institution: request.auth.institution,
      role: request.auth.role,
    });
  });
}
