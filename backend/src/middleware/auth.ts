import { RecordStatus, UserRole } from "@prisma/client";
import type { FastifyReply, FastifyRequest } from "fastify";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { clearSessionCookie, hashSessionToken } from "../lib/session.js";

export interface AuthContext {
  sessionId: string;
  userId: string;
  institutionId: string;
  role: UserRole;
  user: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
  };
  institution: {
    id: string;
    institutionName: string;
    institutionCode: string;
  };
}

declare module "fastify" {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}

const ALLOWED_STAFF_ROLES = new Set<UserRole>([
  UserRole.SUPER_ADMIN,
  UserRole.INSTITUTION_ADMIN,
  UserRole.FACULTY,
]);

/**
 * Verifies the opaque HttpOnly session cookie against PostgreSQL on every request.
 * Always derives user_id, institution_id, and role from the server-verified session
 * and active InstitutionMembership. Fails closed with 401/403.
 *
 * NEVER trusts institution_id or role from request body, query params, or headers.
 */
export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const rawToken = request.cookies?.[env.SESSION_COOKIE_NAME];
  if (!rawToken || typeof rawToken !== "string" || rawToken.length < 16) {
    return reply.code(401).send({ error: "Authentication required" });
  }

  const tokenHash = hashSessionToken(rawToken);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          status: true,
        },
      },
      institution: {
        select: {
          id: true,
          institutionName: true,
          institutionCode: true,
          status: true,
        },
      },
    },
  });

  if (!session || session.revokedAt !== null || session.expiresAt <= new Date()) {
    clearSessionCookie(reply);
    return reply.code(401).send({ error: "Invalid or expired session" });
  }

  if (session.user.status !== RecordStatus.ACTIVE) {
    clearSessionCookie(reply);
    return reply.code(401).send({ error: "Account is not active" });
  }

  if (session.institution.status !== RecordStatus.ACTIVE) {
    clearSessionCookie(reply);
    return reply.code(403).send({ error: "Institution is not active" });
  }

  const membership = await prisma.institutionMembership.findUnique({
    where: {
      institutionId_userId: {
        institutionId: session.institutionId,
        userId: session.userId,
      },
    },
    select: {
      role: true,
      status: true,
    },
  });

  if (!membership || membership.status !== RecordStatus.ACTIVE) {
    clearSessionCookie(reply);
    return reply.code(403).send({ error: "Active institution membership required" });
  }

  if (!ALLOWED_STAFF_ROLES.has(membership.role)) {
    clearSessionCookie(reply);
    return reply.code(403).send({ error: "Unauthorized role" });
  }

  request.auth = {
    sessionId: session.id,
    userId: session.user.id,
    institutionId: session.institution.id,
    role: membership.role,
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      phone: session.user.phone,
    },
    institution: {
      id: session.institution.id,
      institutionName: session.institution.institutionName,
      institutionCode: session.institution.institutionCode,
    },
  };
}

/**
 * RBAC guard factory. Must run after requireAuth.
 * Fails closed with 401 if unauthenticated or 403 if role is not permitted.
 */
export function requireRole(...allowedRoles: UserRole[]) {
  const allowed = new Set<UserRole>(allowedRoles);
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    if (!allowed.has(request.auth.role)) {
      return reply.code(403).send({ error: "Insufficient permissions" });
    }
  };
}

/**
 * Strict multi-tenant boundary check.
 * Fails closed with 403 when a resource belongs to a different institution.
 */
export function assertTenantScope(
  auth: AuthContext,
  resourceInstitutionId: string,
  reply: FastifyReply,
): boolean {
  if (auth.institutionId !== resourceInstitutionId) {
    reply.code(403).send({ error: "Cross-tenant access denied" });
    return false;
  }
  return true;
}
