import { Prisma, RecordStatus, UserRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { writeAuditLog } from "../lib/audit.js";
import { prisma } from "../lib/prisma.js";
import { assertTenantScope, requireAuth, requireRole } from "../middleware/auth.js";

// Keep rollNumber and omrCode strictly as strings (VARCHAR) to preserve leading zeroes like "001" / "015"
export const createStudentSchema = z.object({
  studentName: z.string().trim().min(1, "Student name is required").max(150),
  internalStudentCode: z.string().trim().min(1).max(64).optional(),
  classSectionId: z.string().uuid("Valid classSectionId UUID is required"),
  rollNumber: z
    .string()
    .trim()
    .regex(/^\d{1,20}$/, "rollNumber must be 1–20 numeric digits (stored as text to preserve leading zeroes)"),
  omrCode: z
    .string()
    .trim()
    .regex(/^\d{1,20}$/, "omrCode must be 1–20 numeric digits (stored as text to preserve leading zeroes)")
    .optional(),
});

export async function studentRoutes(app: FastifyInstance): Promise<void> {
  // POST /students — Creates StudentProfile + StudentEnrollment atomically within verified institutionId
  app.post(
    "/students",
    { preHandler: [requireAuth, requireRole(UserRole.INSTITUTION_ADMIN, UserRole.SUPER_ADMIN)] },
    async (request, reply) => {
      if (!request.auth) {
        return reply.code(401).send({ error: "Authentication required" });
      }

      const parsed = createStudentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "Invalid request payload",
          details: parsed.error.flatten().fieldErrors,
        });
      }

      const { institutionId, userId } = request.auth;
      const { studentName, internalStudentCode, classSectionId, rollNumber } = parsed.data;
      const omrCode = parsed.data.omrCode ?? rollNumber;

      const section = await prisma.classSection.findUnique({
        where: { id: classSectionId },
        select: {
          id: true,
          institutionId: true,
          academicYearId: true,
          standardNumber: true,
          division: true,
        },
      });

      if (!section) {
        return reply.code(404).send({ error: "Class section not found" });
      }

      if (!assertTenantScope(request.auth, section.institutionId, reply)) {
        return;
      }

      try {
        const result = await prisma.$transaction(async (tx) => {
          const student = await tx.studentProfile.create({
            data: {
              institutionId,
              studentName,
              internalStudentCode,
              status: RecordStatus.ACTIVE,
            },
          });

          const enrollment = await tx.studentEnrollment.create({
            data: {
              studentId: student.id,
              classSectionId: section.id,
              academicYearId: section.academicYearId,
              institutionId,
              rollNumber,
              omrCode,
              status: RecordStatus.ACTIVE,
            },
          });

          return { student, enrollment };
        });

        await writeAuditLog({
          institutionId,
          userId,
          action: "STUDENT_ENROLLED",
          entityType: "StudentEnrollment",
          entityId: result.enrollment.id,
          details: {
            studentId: result.student.id,
            classSectionId: section.id,
            rollNumber: result.enrollment.rollNumber,
            omrCode: result.enrollment.omrCode,
          },
        });

        return reply.code(201).send({
          student: {
            id: result.student.id,
            studentName: result.student.studentName,
            internalStudentCode: result.student.internalStudentCode,
            status: result.student.status,
          },
          enrollment: {
            id: result.enrollment.id,
            classSectionId: result.enrollment.classSectionId,
            academicYearId: result.enrollment.academicYearId,
            rollNumber: result.enrollment.rollNumber,
            omrCode: result.enrollment.omrCode,
            status: result.enrollment.status,
          },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          return reply.code(409).send({
            error: `Roll number "${rollNumber}" is already assigned in Std ${section.standardNumber} - ${section.division}`,
          });
        }
        throw error;
      }
    },
  );
}
