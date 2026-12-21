import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface SynthesizeVoiceInput {
  script: string;
  language: "en" | "lg" | "sw";
}

export interface AdapterResult<T> {
  provider: string;
  costUsd: number;
  data: T;
}

const DEFAULT_VOICE_ID = "21m00Tcm4TlvDq8ikWAM";
const AUDIO_BUCKET = "synthcut-audio";

export async function synthesizeElevenLabsVoice(
  input: SynthesizeVoiceInput
): Promise<AdapterResult<{ audioUrl: string | null; chars: number; voiceId: string }>> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  const voiceId = process.env.ELEVENLABS_VOICE_ID?.trim() || DEFAULT_VOICE_ID;
  const chars = input.script.length;

  if (!apiKey) {
    return {
      provider: "mock",
      costUsd: 0,
      data: { audioUrl: null, chars, voiceId },
    };
  }

  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text: input.script,
        model_id: process.env.ELEVENLABS_MODEL_ID?.trim() || "eleven_multilingual_v2",
      }),
    }
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    throw new Error(`ElevenLabs TTS failed (${response.status}): ${detail}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  const supabase = createSupabaseAdminClient();
  const path = `voiceovers/${Date.now()}-${input.language}-${crypto.randomUUID()}.mp3`;

  const { error: uploadError } = await supabase.storage
    .from(AUDIO_BUCKET)
    .upload(path, new Uint8Array(arrayBuffer), {
      contentType: "audio/mpeg",
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Failed to upload voiceover to Supabase Storage: ${uploadError.message}`);
  }

  const { data: publicUrlData } = supabase.storage.from(AUDIO_BUCKET).getPublicUrl(path);
  // Rough per-1k-char estimate for tracking in job_events; adjust to your plan rate.
  const estimatedCostUsd = Number(((chars / 1000) * 0.24).toFixed(4));

  return {
    provider: "elevenlabs",
    costUsd: estimatedCostUsd,
    data: {
      audioUrl: publicUrlData?.publicUrl ?? null,
      chars,
      voiceId,
    },
  };
}
