import type { JobStatus } from "@/lib/jobs/guards";

export interface AdminJobMutationResult {
  id: string;
  brand_id: string;
  status: JobStatus;
  aspect_ratio: string;
  retries: number;
  actual_cost_usd: number | null;
  updated_at: string;
}

export interface DeleteJobResult {
  deleted: true;
  id: string;
}

export class AdminApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
  }
}

async function parseAdminResponse<T>(response: Response): Promise<T> {
  const raw = await response.text();
  let payload: Record<string, unknown> | null = null;

  if (raw) {
    try {
      payload = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const message =
      typeof payload?.error === "string" && payload.error.trim().length > 0
        ? payload.error
        : response.statusText || `Request failed (${response.status})`;
    throw new AdminApiError(response.status, message);
  }

  return (payload ?? {}) as T;
}

export async function updateJobStatus(
  jobId: string,
  status: JobStatus
): Promise<AdminJobMutationResult> {
  const response = await fetch(`/api/admin/jobs/${encodeURIComponent(jobId)}`, {
    method: "PATCH",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });

  const data = await parseAdminResponse<{ job: AdminJobMutationResult }>(response);
  return data.job;
}

export async function deleteJob(jobId: string): Promise<DeleteJobResult> {
  const response = await fetch(`/api/admin/jobs/${encodeURIComponent(jobId)}`, {
    method: "DELETE",
    credentials: "same-origin",
    cache: "no-store",
  });

  return parseAdminResponse<DeleteJobResult>(response);
}
