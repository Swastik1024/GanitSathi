import { RecordStatus, UserRole } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { writeAuditLog } from "../lib/audit.js";
import { prisma } from "../lib/prisma.js";
import { assertTenantScope, requireAuth, requireRole } from "../middleware/auth.js";

export const createClassSectionSchema = z.object({
  standardNumber: z.number().int().min(1).max(10),
  division: z
    .string()
    .trim()
    .min(1, "Division is required")
    .max(5)
    .regex(/^[A-Za-z0-9]+$/, "Division must be alphanumeric"),
  academicYearId: z.string().uuid().optional(),
});

const classSectionIdParamsSchema = z.object({
  id: z.string().uuid("Invalid class section ID"),
});

export async function classSectionRoutes(app: FastifyInstance): Promise<void> {
  // GET /class-sections — Scoped strictly to verified institutionId
  app.get("/class-sections", { preHandler: [requireAuth] }, async (request, reply) => {
    if (!request.auth) {
      return reply.code(401).send({ error: "Authentication required" });
    }

    const sections = await prisma.classSection.findMany({
      where: {
        institutionId: request.auth.institutionId,
      },
      include: {
        academicYear: {
          select: {
            id: true,
            label: true,
            isActive: true,
          },
        },
        _count: {
          select: {
            enrollments: {
              where: { status: RecordStatus.ACTIVE },
            },
          },
        },
      },
      orderBy: [{ standardNumber: "asc" }, { division: "asc" }],
    });

    return reply.code(200).send({
      classSections: sections.map((section) => ({
        id: section.id,
        standardNumber: section.standardNumber,
        division: section.division,
        status: section.status,
        academicYear: section.academicYear,
        studentCount: section._count.enrollments,
      })),
    });
  });

  // POST /class-sections — INSTITUTION_ADMIN only, strictly scoped to verified institutionId
  app.post(
    "/class-sections",
    { preHandler: [requireAuth, requireRole(UserRole.INSTITUTION_ADMIN)] },
    async (request, reply) => {
      if (!request.auth) {
        return reply.code(401).send({ error: "Authentication required" });
      }

      const parsed = createClassSectionSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "Invalid request payload",
          details: parsed.error.flatten().fieldErrors,
        });
      }

      const { institutionId, userId } = request.auth;
      const division = parsed.data.division.toUpperCase();

      let targetAcademicYearId = parsed.data.academicYearId;
      if (targetAcademicYearId) {
        const year = await prisma.academicYear.findUnique({
          where: { id: targetAcademicYearId },
          select: { id: true, institutionId: true },
        });
        if (!year) {
          return reply.code(404).send({ error: "Academic year not found" });
        }
        if (!assertTenantScope(request.auth, year.institutionId, reply)) {
          return;
        }
      } else {
        const activeYear = await prisma.academicYear.findFirst({
          where: { institutionId, isActive: true },
          select: { id: true },
        });
        if (!activeYear) {
          return reply.code(400).send({ error: "No active academic year found for this institution" });
        }
        targetAcademicYearId = activeYear.id;
      }

      const duplicate = await prisma.classSection.findFirst({
        where: {
          institutionId,
          academicYearId: targetAcademicYearId,
          standardNumber: parsed.data.standardNumber,
          division,
        },
        select: { id: true },
      });
      if (duplicate) {
        return reply.code(409).send({
          error: `Class Std ${parsed.data.standardNumber} - ${division} already exists for this academic year`,
        });
      }

      const created = await prisma.classSection.create({
        data: {
          institutionId,
          academicYearId: targetAcademicYearId,
          standardNumber: parsed.data.standardNumber,
          division,
          status: RecordStatus.ACTIVE,
        },
        include: {
          academicYear: {
            select: { id: true, label: true, isActive: true },
          },
        },
      });

      await writeAuditLog({
        institutionId,
        userId,
        action: "CLASS_SECTION_CREATED",
        entityType: "ClassSection",
        entityId: created.id,
        details: {
          standardNumber: created.standardNumber,
          division: created.division,
          academicYearId: created.academicYearId,
        },
      });

      return reply.code(201).send({
        classSection: {
          id: created.id,
          standardNumber: created.standardNumber,
          division: created.division,
          status: created.status,
          academicYear: created.academicYear,
          studentCount: 0,
        },
      });
    },
  );

  // GET /class-sections/:id/students — Verifies class belongs to caller's institutionId (403 on cross-tenant)
  app.get(
    "/class-sections/:id/students",
    { preHandler: [requireAuth] },
    async (request, reply) => {
      if (!request.auth) {
        return reply.code(401).send({ error: "Authentication required" });
      }

      const parsedParams = classSectionIdParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.code(400).send({
          error: "Invalid class section ID",
          details: parsedParams.error.flatten().fieldErrors,
        });
      }

      const section = await prisma.classSection.findUnique({
        where: { id: parsedParams.data.id },
        select: {
          id: true,
          institutionId: true,
          standardNumber: true,
          division: true,
          academicYearId: true,
        },
      });

      if (!section) {
        return reply.code(404).send({ error: "Class section not found" });
      }

      if (!assertTenantScope(request.auth, section.institutionId, reply)) {
        return;
      }

      const enrollments = await prisma.studentEnrollment.findMany({
        where: {
          classSectionId: section.id,
          institutionId: request.auth.institutionId,
        },
        include: {
          student: {
            select: {
              id: true,
              studentName: true,
              internalStudentCode: true,
              status: true,
            },
          },
        },
        orderBy: { rollNumber: "asc" },
      });

      return reply.code(200).send({
        classSection: {
          id: section.id,
          standardNumber: section.standardNumber,
          division: section.division,
        },
        students: enrollments.map((enrollment) => ({
          enrollmentId: enrollment.id,
          studentId: enrollment.student.id,
          studentName: enrollment.student.studentName,
          internalStudentCode: enrollment.student.internalStudentCode,
          rollNumber: enrollment.rollNumber, // VARCHAR string preserving leading zeroes
          omrCode: enrollment.omrCode, // VARCHAR string preserving leading zeroes
          status: enrollment.status,
        })),
      });
    },
  );
}
