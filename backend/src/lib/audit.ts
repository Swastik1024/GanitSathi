import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";

export async function writeAuditLog(params: {
  institutionId: string;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  reason?: string;
  details?: Prisma.InputJsonValue;
}): Promise<void> {
  await prisma.auditLog.create({
    data: {
      institutionId: params.institutionId,
      userId: params.userId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      reason: params.reason,
      details: params.details,
    },
  });
}
