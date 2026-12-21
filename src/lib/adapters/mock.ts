import type { MediaAdapters } from "./types";

export const mockAdapters: MediaAdapters = {
  images: {
    async cleanProductImage({ imageUrl }) {
      return {
        provider: "mock",
        costUsd: 0,
        data: { cleanedImageUrl: imageUrl },
      };
    },
  },
  hooks: {
    async generateHookClip({ imageUrl, durationSec }) {
      void durationSec;
      return {
        provider: "mock",
        costUsd: 0,
        data: {
          videoUrl: imageUrl ?? "https://example.com/mock-hook.mp4",
        },
      };
    },
  },
  voices: {
    async synthesizeVoice({ script }) {
      const estimatedSec = Math.max(5, Math.min(30, Math.ceil(script.split(/\s+/).length / 2.5)));
      return {
        provider: "mock",
        costUsd: 0,
        data: {
          audioUrl: "https://example.com/mock-voice.mp3",
          durationSec: estimatedSec,
        },
      };
    },
  },
};
