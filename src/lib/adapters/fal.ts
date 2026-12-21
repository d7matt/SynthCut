import type { AdapterResult } from "@/lib/adapters/elevenlabs";

export interface GenerateHookClipInput {
  imageUrl?: string | null;
  prompt: string;
  durationSec: number;
  aspectRatio: "9:16" | "1:1" | "16:9";
}

export interface CleanProductImageInput {
  imageUrl: string;
  promptHint: string;
}

const DEFAULT_FAL_HOOK_ENDPOINT = "https://fal.run/fal-ai/veo3.1/fast/image-to-video";
const DEFAULT_FAL_IMAGE_ENDPOINT = "https://fal.run/fal-ai/birefnet";

export async function generateFalHookClip(
  input: GenerateHookClipInput
): Promise<AdapterResult<{ clipUrl: string | null; sourceImageUrl: string | null; model: string }>> {
  const apiKey = process.env.FAL_KEY?.trim();
  const endpoint = process.env.FAL_HOOK_ENDPOINT?.trim() || DEFAULT_FAL_HOOK_ENDPOINT;

  if (!apiKey) {
    return {
      provider: "mock",
      costUsd: 0,
      data: {
        clipUrl: null,
        sourceImageUrl: input.imageUrl ?? null,
        model: "mock-hook",
      },
    };
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Key ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt: input.prompt,
      image_url: input.imageUrl ?? undefined,
      aspect_ratio: input.aspectRatio,
      duration: input.durationSec,
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    throw new Error(`fal.ai hook generation failed (${response.status}): ${detail}`);
  }

  const payload = (await response.json()) as {
    video?: { url?: string };
    output?: { url?: string };
    url?: string;
  };
  const clipUrl = payload.video?.url ?? payload.output?.url ?? payload.url ?? null;

  // Conservative placeholder estimate per clip; adjust to your endpoint's published rate.
  const estimatedCostUsd = Number((input.durationSec * 0.05).toFixed(4));

  return {
    provider: "fal",
    costUsd: estimatedCostUsd,
    data: {
      clipUrl,
      sourceImageUrl: input.imageUrl ?? null,
      model: endpoint,
    },
  };
}

export async function cleanFalProductImage(
  input: CleanProductImageInput
): Promise<AdapterResult<{ cleanedImageUrl: string; promptHint: string; model: string }>> {
  const apiKey = process.env.FAL_KEY?.trim();
  const endpoint = process.env.FAL_IMAGE_ENDPOINT?.trim() || DEFAULT_FAL_IMAGE_ENDPOINT;

  if (!apiKey) {
    return {
      provider: "mock",
      costUsd: 0,
      data: {
        cleanedImageUrl: input.imageUrl,
        promptHint: input.promptHint,
        model: "mock-image",
      },
    };
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Key ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      image_url: input.imageUrl,
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    throw new Error(`fal.ai image cleanup failed (${response.status}): ${detail}`);
  }

  const payload = (await response.json()) as {
    image?: { url?: string };
    output?: { url?: string };
    url?: string;
  };
  const cleanedImageUrl =
    payload.image?.url ?? payload.output?.url ?? payload.url ?? input.imageUrl;

  // Conservative placeholder estimate per cutout; adjust to your endpoint's published rate.
  const estimatedCostUsd = 0.01;

  return {
    provider: "fal",
    costUsd: estimatedCostUsd,
    data: {
      cleanedImageUrl,
      promptHint: input.promptHint,
      model: endpoint,
    },
  };
}
