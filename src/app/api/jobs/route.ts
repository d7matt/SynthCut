import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const ALLOWED_RATIOS = new Set(["9:16", "1:1", "16:9"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const brandId = searchParams.get("brandId");

    const supabase = createSupabaseAdminClient();
    let query = supabase
      .from("jobs")
      .select("id, brand_id, status, aspect_ratio, brief, retries, estimated_cost_usd, actual_cost_usd, created_at")
      .order("created_at", { ascending: false })
      .limit(25);

    if (brandId) {
      if (!UUID_RE.test(brandId)) {
        return NextResponse.json({ error: "Invalid brandId" }, { status: 400 });
      }
      query = query.eq("brand_id", brandId);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ jobs: data ?? [] });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load jobs";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      brandId?: string;
      aspectRatio?: string;
      hookPrompt?: string;
      script?: string;
      language?: string;
      productImageUrl?: string;
      brief?: Record<string, unknown>;
    };

    if (!body.brandId || !UUID_RE.test(body.brandId)) {
      return NextResponse.json({ error: "Valid brandId UUID is required" }, { status: 400 });
    }

    const aspectRatio =
      body.aspectRatio && ALLOWED_RATIOS.has(body.aspectRatio) ? body.aspectRatio : "9:16";
    const rawBrief =
      body.brief && typeof body.brief === "object" && !Array.isArray(body.brief)
        ? body.brief
        : {};
    const brief: Record<string, unknown> = { ...rawBrief };
    if (typeof body.hookPrompt === "string" && brief.hookPrompt === undefined) {
      brief.hookPrompt = body.hookPrompt;
    }
    if (typeof body.script === "string" && brief.script === undefined) {
      brief.script = body.script;
    }
    if (typeof body.language === "string" && brief.language === undefined) {
      brief.language = body.language;
    }
    if (typeof body.productImageUrl === "string" && brief.productImageUrl === undefined) {
      brief.productImageUrl = body.productImageUrl;
    }

    const supabase = createSupabaseAdminClient();

    const { data: job, error: jobError } = await supabase
      .from("jobs")
      .insert({
        brand_id: body.brandId,
        status: "queued",
        aspect_ratio: aspectRatio,
        brief,
      })
      .select("id, brand_id, status, aspect_ratio, brief, created_at")
      .single();

    if (jobError || !job) {
      return NextResponse.json(
        { error: jobError?.message ?? "Failed to create job" },
        { status: 500 }
      );
    }

    const { error: eventError } = await supabase.from("job_events").insert({
      job_id: job.id,
      stage: "queued",
      provider: "mock",
      cost_usd: 0,
      meta: { source: "api/jobs" },
    });

    if (eventError) {
      return NextResponse.json({ job, warning: eventError.message }, { status: 201 });
    }

    return NextResponse.json({ job }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid request body";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
