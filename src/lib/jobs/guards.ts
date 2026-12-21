import crypto from "node:crypto";
import { NextResponse } from "next/server";

export type JobStatus = "queued" | "needs_review" | "done" | "failed";

const ALLOWED_TRANSITIONS: Record<JobStatus, ReadonlySet<JobStatus>> = {
  queued: new Set(["needs_review", "done", "failed"]),
  needs_review: new Set(["done", "queued", "failed"]),
  failed: new Set(["queued", "needs_review"]),
  done: new Set(["queued"]),
};

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Enforces an operator bearer token (or a verified session/role check callback).
 * Returns a NextResponse on failure, or null when authorized.
 */
export async function requireMutationAuth(
  request: Request,
  verifySession?: (request: Request) => Promise<boolean>
): Promise<NextResponse | null> {
  const expectedToken = process.env.SYNTHCUT_ADMIN_TOKEN;
  const authHeader = request.headers.get("authorization") ?? "";
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());

  if (bearerMatch && expectedToken && timingSafeEqualStr(bearerMatch[1], expectedToken)) {
    return null;
  }

  if (verifySession && (await verifySession(request))) {
    return null;
  }

  if (!expectedToken && !verifySession) {
    return NextResponse.json({ error: "Mutation auth is not configured" }, { status: 503 });
  }

  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export function canTransitionStatus(current: JobStatus, next: JobStatus): boolean {
  return ALLOWED_TRANSITIONS[current]?.has(next) ?? false;
}

export function evaluateRetryGuard(job: {
  status: JobStatus;
  nextStatus: JobStatus;
  retries: number | null;
  max_retries: number | null;
}): { ok: true; nextRetries: number } | { ok: false; status: number; error: string } {
  if (!canTransitionStatus(job.status, job.nextStatus)) {
    return {
      ok: false,
      status: 409,
      error: `Invalid transition from ${job.status} to ${job.nextStatus}`,
    };
  }

  const currentRetries = job.retries ?? 0;
  const maxRetries = job.max_retries ?? 3;

  if (job.nextStatus === "queued" && job.status !== "queued") {
    if (currentRetries >= maxRetries) {
      return {
        ok: false,
        status: 409,
        error: `Retry limit reached (${currentRetries}/${maxRetries})`,
      };
    }
    return { ok: true, nextRetries: currentRetries + 1 };
  }

  return { ok: true, nextRetries: currentRetries };
}
