export type ProviderId = "mock" | "fal" | "replicate" | "elevenlabs";

export interface AdapterResult<T> {
  provider: ProviderId;
  costUsd: number;
  data: T;
}

export interface ImageCleanupAdapter {
  cleanProductImage(input: {
    imageUrl: string;
    promptHint: string;
  }): Promise<AdapterResult<{ cleanedImageUrl: string }>>;
}

export interface HookVideoAdapter {
  generateHookClip(input: {
    imageUrl?: string;
    prompt: string;
    durationSec: 5 | 8 | 10;
    aspectRatio: "9:16" | "1:1" | "16:9";
  }): Promise<AdapterResult<{ videoUrl: string }>>;
}

export interface VoiceAdapter {
  synthesizeVoice(input: {
    script: string;
    language: "en" | "lg" | "sw";
    voiceId?: string;
  }): Promise<AdapterResult<{ audioUrl: string; durationSec: number }>>;
}

export interface MediaAdapters {
  images: ImageCleanupAdapter;
  hooks: HookVideoAdapter;
  voices: VoiceAdapter;
}
