import { RecordStatus, UserRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";

export async function institutionRoutes(app: FastifyInstance): Promise<void> {
  // GET /institution/dashboard — Tenant-scoped dashboard statistics
  app.get("/institution/dashboard", { preHandler: [requireAuth] }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const { institutionId } = request.auth;

    const [totalStudents, totalFaculty, activeClasses, examsHeld] = await Promise.all([
      prisma.studentProfile.count({
        where: { institutionId, status: RecordStatus.ACTIVE },
      }),
      prisma.institutionMembership.count({
        where: {
          institutionId,
          role: UserRole.FACULTY,
          status: RecordStatus.ACTIVE,
        },
      }),
      prisma.classSection.count({
        where: { institutionId, status: RecordStatus.ACTIVE },
      }),
      prisma.examination.count({
        where: { institutionId },
      }),
    ]);

    return reply.code(200).send({
      totalStudents,
      totalFaculty,
      activeClasses,
      examsHeld,
    });
  });
}
