import { synthesizeElevenLabsVoice } from "@/lib/adapters/elevenlabs";

export type ProviderId = "mock" | "fal" | "replicate" | "elevenlabs";

export function getProviderId(): ProviderId {
  const raw = process.env.SYNTHCUT_PROVIDER?.trim().toLowerCase();
  if (raw === "fal" || raw === "replicate" || raw === "elevenlabs" || raw === "mock") {
    return raw;
  }
  return process.env.ELEVENLABS_API_KEY?.trim() ? "elevenlabs" : "mock";
}

export function getMediaAdapters(provider: ProviderId = getProviderId()) {
  return {
    images: {
      async cleanProductImage(input: { imageUrl: string; promptHint: string }) {
        return {
          provider: "mock",
          costUsd: 0,
          data: {
            cleanedImageUrl: input.imageUrl,
            promptHint: input.promptHint,
          },
        };
      },
    },
    hooks: {
      async generateHookClip(input: {
        imageUrl?: string | null;
        prompt: string;
        durationSec: number;
        aspectRatio: "9:16" | "1:1" | "16:9";
      }) {
        return {
          provider: "mock",
          costUsd: 0,
          data: {
            clipUrl: null,
            sourceImageUrl: input.imageUrl ?? null,
            prompt: input.prompt,
            durationSec: input.durationSec,
            aspectRatio: input.aspectRatio,
          },
        };
      },
    },
    voices: {
      async synthesizeVoice(input: { script: string; language: "en" | "lg" | "sw" }) {
        if (provider === "elevenlabs" || process.env.ELEVENLABS_API_KEY?.trim()) {
          return synthesizeElevenLabsVoice(input);
        }
        return {
          provider: "mock",
          costUsd: 0,
          data: {
            audioUrl: null,
            chars: input.script.length,
            voiceId: "mock-voice",
          },
        };
      },
    },
  };
}
