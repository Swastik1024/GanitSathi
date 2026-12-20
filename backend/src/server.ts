import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { env } from "./config/env.js";
import { MAX_SCAN_UPLOAD_BYTES } from "./lib/storage.js";
import { auditLogRoutes } from "./routes/auditLogs.js";
import { authRoutes } from "./routes/auth.js";
import { classSectionRoutes } from "./routes/classSections.js";
import { examRoutes } from "./routes/exams.js";
import { healthRoutes } from "./routes/health.js";
import { institutionRoutes } from "./routes/institution.js";
import { lessonRoutes } from "./routes/lessons.js";
import { omrScanRoutes } from "./routes/omrScans.js";
import { resultRoutes } from "./routes/results.js";
import { studentRoutes } from "./routes/students.js";

export async function buildServer(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: env.NODE_ENV !== "test",
    trustProxy: env.NODE_ENV === "production",
  });

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    hsts: env.NODE_ENV === "production" ? { maxAge: 31536000, includeSubDomains: true } : false,
    frameguard: { action: "deny" },
  });

  await app.register(cors, {
    origin: env.CORS_ORIGIN,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  });

  await app.register(cookie);

  await app.register(multipart, {
    limits: {
      fileSize: MAX_SCAN_UPLOAD_BYTES,
      files: 1,
    },
  });

  await app.register(rateLimit, {
    global: false,
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: "Validation failed",
        details: error.flatten().fieldErrors,
      });
    }

    const statusCode =
      typeof (error as { statusCode?: unknown }).statusCode === "number"
        ? (error as { statusCode: number }).statusCode
        : 500;

    if (statusCode === 429) {
      return reply.code(429).send({
        error: "Too many requests; please try again shortly",
      });
    }

    if (statusCode >= 500) {
      app.log.error(error);
      return reply.code(500).send({ error: "Internal server error" });
    }

    const message = error instanceof Error ? error.message : "Request failed";
    return reply.code(statusCode).send({ error: message });
  });

  await app.register(healthRoutes);
  await app.register(authRoutes);
  await app.register(institutionRoutes);
  await app.register(classSectionRoutes);
  await app.register(studentRoutes);
  await app.register(examRoutes);
  await app.register(omrScanRoutes);
  await app.register(resultRoutes);
  await app.register(auditLogRoutes);
  await app.register(lessonRoutes);

  return app;
}
