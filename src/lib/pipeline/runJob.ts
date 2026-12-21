import { getMediaAdapters, getProviderId } from "@/lib/adapters";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

interface JobBrief {
  script?: string;
  language?: "en" | "lg" | "sw";
  productImageUrl?: string;
  hookPrompt?: string;
}

export async function runJob(jobId: string) {
  const supabase = createSupabaseAdminClient();
  const jobProvider = getProviderId();
  const adapters = getMediaAdapters(jobProvider);
  const runId = crypto.randomUUID();

  const { data: job, error: loadError } = await supabase
    .from("jobs")
    .select("id, brand_id, status, aspect_ratio, brief, retries, max_retries")
    .eq("id", jobId)
    .single();

  if (loadError || !job) {
    throw new Error(loadError?.message ?? `Job ${jobId} not found`);
  }

  const brief = (job.brief ?? {}) as JobBrief;
  const language: "en" | "lg" | "sw" =
    brief.language === "lg" || brief.language === "sw" ? brief.language : "en";
  const aspectRatio: "9:16" | "1:1" | "16:9" =
    job.aspect_ratio === "1:1" || job.aspect_ratio === "16:9" ? job.aspect_ratio : "9:16";

  let totalCostUsd = 0;

  const setStatus = async (status: string, errorMessage: string | null = null) => {
    await supabase
      .from("jobs")
      .update({
        status,
        error_message: errorMessage,
        updated_at: new Date().toISOString(),
      })
      .eq("id", job.id);
  };

  const logEvent = async (
    stage: string,
    costUsd: number,
    meta: Record<string, unknown>,
    stageProvider: string = jobProvider
  ) => {
    totalCostUsd += costUsd;
    await supabase.from("job_events").insert({
      job_id: job.id,
      stage,
      provider: stageProvider,
      cost_usd: costUsd,
      meta: { ...meta, runId },
    });
  };

  try {
    await setStatus("planning");
    await logEvent("planning", 0, { language, aspectRatio }, "pipeline");

    await setStatus("generating");

    const imageResult = brief.productImageUrl
      ? await adapters.images.cleanProductImage({
          imageUrl: brief.productImageUrl,
          promptHint: "Clean studio product cutout for mobile ad",
        })
      : { provider: "skipped", costUsd: 0, data: { cleanedImageUrl: null } };
    await logEvent("image_cleanup", imageResult.costUsd, imageResult.data, imageResult.provider);

    const hookInput = {
      imageUrl: imageResult.data.cleanedImageUrl ?? brief.productImageUrl,
      prompt: brief.hookPrompt ?? "High-energy 3-second opening hook for Ugandan creators",
      durationSec: 5,
      aspectRatio,
    };

    let hookResult: {
      provider: string;
      costUsd: number;
      data: Record<string, unknown>;
    };

    if (process.env.SKIP_FAL_HOOK === "true") {
      hookResult = {
        provider: "skipped",
        costUsd: 0,
        data: {
          clipUrl: null,
          sourceImageUrl: hookInput.imageUrl ?? null,
          model: "disabled-zero-budget",
          reason: "SKIP_FAL_HOOK=true",
        },
      };
    } else {
      try {
        const res = await adapters.hooks.generateHookClip(hookInput);
        hookResult = {
          provider: res.provider,
          costUsd: res.costUsd,
          data: res.data as Record<string, unknown>,
        };
      } catch (hookErr) {
        const msg = hookErr instanceof Error ? hookErr.message : String(hookErr);
        const isBillingLock =
          msg.includes("(403)") ||
          msg.toLowerCase().includes("exhausted balance") ||
          msg.toLowerCase().includes("user is locked");

        if (!isBillingLock) {
          throw hookErr;
        }

        hookResult = {
          provider: "skipped",
          costUsd: 0,
          data: {
            clipUrl: null,
            sourceImageUrl: hookInput.imageUrl ?? null,
            model: "fal-billing-locked",
            fallback: true,
            reason: msg,
          },
        };
      }
    }

    await logEvent("hook_video", hookResult.costUsd, hookResult.data, hookResult.provider);

    const voiceResult = await adapters.voices.synthesizeVoice({
      script: brief.script ?? "Check out this new drop today.",
      language,
    });
    await logEvent("voice_synthesis", voiceResult.costUsd, voiceResult.data, voiceResult.provider);

    await setStatus("assembling");
    await logEvent(
      "assembling",
      0,
      { sandwich: ["hook_video", "user_rough_video_or_photo", "voice_synthesis"] },
      "pipeline"
    );

    await supabase
      .from("jobs")
      .update({
        status: "needs_review",
        actual_cost_usd: Number(totalCostUsd.toFixed(4)),
        updated_at: new Date().toISOString(),
      })
      .eq("id", job.id);

    return { jobId: job.id, status: "needs_review", actualCostUsd: totalCostUsd };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Pipeline execution failed";
    const nextRetries = (job.retries ?? 0) + 1;
    const exhausted = nextRetries > (job.max_retries ?? 2);

    await supabase
      .from("jobs")
      .update({
        status: exhausted ? "failed" : "queued",
        retries: nextRetries,
        error_message: message,
        updated_at: new Date().toISOString(),
      })
      .eq("id", job.id);

    await logEvent("failed", 0, { message, retries: nextRetries, exhausted }, "pipeline");
    throw err;
  }
}
