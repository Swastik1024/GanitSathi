import { UserRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const auditQuerySchema = z.object({
  entity: z.string().trim().min(1).max(64).optional(),
  entityId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

function resolveEntityTypes(entity: string | undefined): string[] | undefined {
  if (!entity) return undefined;
  const normalized = entity.toLowerCase();
  if (normalized === "exam" || normalized === "examination") {
    return ["Examination", "OmrScan"];
  }
  if (normalized === "omr" || normalized === "scan" || normalized === "omrscan") {
    return ["OmrScan"];
  }
  if (normalized === "auth" || normalized === "session") {
    return ["Session"];
  }
  return [entity];
}

export async function auditLogRoutes(app: FastifyInstance): Promise<void> {
  // GET /audit-logs?entity=exam — Strictly scoped to caller's verified institutionId
  app.get(
    "/audit-logs",
    { preHandler: [requireAuth, requireRole(UserRole.INSTITUTION_ADMIN, UserRole.FACULTY)] },
    async (request, reply) => {
      if (!request.auth) {
        return reply.code(401).send({ error: "Authentication required" });
      }

      const parsedQuery = auditQuerySchema.safeParse(request.query ?? {});
      if (!parsedQuery.success) {
        return reply.code(400).send({
          error: "Invalid query parameters",
          details: parsedQuery.error.flatten().fieldErrors,
        });
      }

      const entityTypes = resolveEntityTypes(parsedQuery.data.entity);

      // NEVER trust any institutionId query/header — always scope strictly to session institutionId
      const logs = await prisma.auditLog.findMany({
        where: {
          institutionId: request.auth.institutionId,
          ...(entityTypes ? { entityType: { in: entityTypes } } : {}),
          ...(parsedQuery.data.entityId ? { entityId: parsedQuery.data.entityId } : {}),
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: parsedQuery.data.limit,
      });

      return reply.code(200).send({
        auditLogs: logs.map((log) => ({
          id: log.id,
          action: log.action,
          entityType: log.entityType,
          entityId: log.entityId,
          reason: log.reason,
          details: log.details,
          actor: log.user,
          createdAt: log.createdAt,
        })),
      });
    },
  );
}
