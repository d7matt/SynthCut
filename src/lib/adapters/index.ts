import { mockAdapters } from "./mock";
import type { MediaAdapters, ProviderId } from "./types";

export function getProviderId(): ProviderId {
  const raw = (process.env.SYNTHCUT_PROVIDER ?? "mock").toLowerCase().trim();
  if (raw === "mock" || raw === "fal" || raw === "replicate" || raw === "elevenlabs") {
    return raw;
  }
  return "mock";
}

export function getMediaAdapters(provider: ProviderId = getProviderId()): MediaAdapters {
  switch (provider) {
    case "fal":
    case "replicate":
    case "elevenlabs":
    case "mock":
    default:
      return mockAdapters;
  }
}
