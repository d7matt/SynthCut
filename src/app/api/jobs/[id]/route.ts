import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  evaluateRetryGuard,
  requireMutationAuth,
  type JobStatus,
} from "@/lib/jobs/guards";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_STATUSES = new Set<JobStatus>(["queued", "needs_review", "done", "failed"]);

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid job id" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("jobs")
      .select("id, brand_id, status, aspect_ratio, brief, retries, max_retries, estimated_cost_usd, actual_cost_usd, error_message, created_at, updated_at")
      .eq("id", id)
      .single();

    if (error || !data) {
      return NextResponse.json({ error: error?.message ?? "Job not found" }, { status: 404 });
    }

    return NextResponse.json({ job: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load job";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authError = await requireMutationAuth(request);
  if (authError) return authError;

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid job id" }, { status: 400 });
  }

  try {
    const body = (await request.json()) as { status?: string };
    if (!body.status || !ALLOWED_STATUSES.has(body.status as JobStatus)) {
      return NextResponse.json({ error: "Invalid status transition" }, { status: 400 });
    }

    const nextStatus = body.status as JobStatus;
    const supabase = createSupabaseAdminClient();

    const { data: current, error: loadError } = await supabase
      .from("jobs")
      .select("id, status, retries, max_retries")
      .eq("id", id)
      .maybeSingle();

    if (loadError) {
      return NextResponse.json({ error: loadError.message }, { status: 500 });
    }

    if (!current) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    const guard = evaluateRetryGuard({
      status: current.status as JobStatus,
      nextStatus,
      retries: current.retries,
      max_retries: current.max_retries,
    });

    if (!guard.ok) {
      return NextResponse.json({ error: guard.error }, { status: guard.status });
    }

    const isRetry = nextStatus === "queued" && current.status !== "queued";

    const { data: job, error } = await supabase
      .from("jobs")
      .update({
        status: nextStatus,
        retries: guard.nextRetries,
        ...(isRetry ? { error_message: null } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("id, brand_id, status, aspect_ratio, retries, actual_cost_usd, updated_at")
      .single();

    if (error || !job) {
      return NextResponse.json({ error: error?.message ?? "Job not found" }, { status: 404 });
    }

    await supabase.from("job_events").insert({
      job_id: job.id,
      stage: `status_${nextStatus}`,
      provider: "console",
      cost_usd: 0,
      meta: {
        source: "api/jobs/[id]",
        previous_status: current.status,
        retries: job.retries,
      },
    });

    return NextResponse.json({ job });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid request body";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authError = await requireMutationAuth(request);
  if (authError) return authError;

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Invalid job id" }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();

    const { data: existing, error: lookupError } = await supabase
      .from("jobs")
      .select("id")
      .eq("id", id)
      .maybeSingle();

    if (lookupError) {
      return NextResponse.json({ error: lookupError.message }, { status: 500 });
    }

    if (!existing) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    const { error: eventsError } = await supabase
      .from("job_events")
      .delete()
      .eq("job_id", id);

    if (eventsError) {
      return NextResponse.json({ error: eventsError.message }, { status: 500 });
    }

    const { data: deletedJob, error: deleteError } = await supabase
      .from("jobs")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (deleteError) {
      return NextResponse.json({ error: deleteError.message }, { status: 500 });
    }

    if (!deletedJob) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id: deletedJob.id }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete job";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
