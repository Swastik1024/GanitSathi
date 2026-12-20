export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ?? "http://localhost:4000";

export type UserRole = "SUPER_ADMIN" | "INSTITUTION_ADMIN" | "FACULTY";

export interface AuthSessionResponse {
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
  role: UserRole;
}

export interface DashboardStatsResponse {
  totalStudents: number;
  totalFaculty: number;
  activeClasses: number;
  examsHeld: number;
}

export interface ClassSectionItem {
  id: string;
  standardNumber: number;
  division: string;
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED";
  academicYear: {
    id: string;
    label: string;
    isActive: boolean;
  };
  studentCount: number;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    // Always send/receive HttpOnly session cookies — never store tokens in localStorage.
    credentials: "include",
    cache: "no-store",
  });

  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const data = isJson ? ((await response.json()) as Record<string, unknown>) : null;

  if (!response.ok) {
    const message =
      data && typeof data.error === "string"
        ? data.error
        : `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}
