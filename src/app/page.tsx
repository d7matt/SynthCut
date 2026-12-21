"use client";

import { useCallback, useEffect, useState } from "react";

interface Brand {
  id: string;
  name: string;
  default_language: string;
}

interface JobRow {
  id: string;
  brand_id: string;
  status: string;
  aspect_ratio: string;
  actual_cost_usd: number;
  created_at: string;
  brief?: {
    language?: string;
    hookPrompt?: string;
    productImageUrl?: string;
    script?: string;
  };
}

interface JobEventRow {
  id: number;
  stage: string;
  provider: string | null;
  cost_usd: number;
  meta: Record<string, unknown>;
  created_at: string;
}

function getSafeHttpUrl(meta: Record<string, unknown>, key: string): string | null {
  const raw = meta[key];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function getMetaString(meta: Record<string, unknown>, key: string): string | null {
  const raw = meta[key];
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

async function fetchConsoleData() {
  const [bRes, jRes] = await Promise.all([fetch("/api/brands"), fetch("/api/jobs")]);
  const brands = bRes.ok
    ? (((await bRes.json()) as { brands?: Brand[] }).brands ?? [])
    : [];
  const jobs = jRes.ok
    ? (((await jRes.json()) as { jobs?: JobRow[] }).jobs ?? [])
    : [];
  return { brands, jobs };
}

export default function SynthCutConsole() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [brandId, setBrandId] = useState("42c00392-4dab-4c8a-aa1f-f7283158d788");
  const [newBrandName, setNewBrandName] = useState("");
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "1:1" | "16:9">("9:16");
  const [language, setLanguage] = useState<"en" | "lg" | "sw">("en");
  const [hookPrompt, setHookPrompt] = useState("Quick 3-second street-style reveal");
  const [productImageUrl, setProductImageUrl] = useState("");
  const [script, setScript] = useState(
    "Fresh stock just landed in Kampala. Tap to order before it sells out."
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [events, setEvents] = useState<JobEventRow[]>([]);

  const refresh = useCallback(async () => {
    const data = await fetchConsoleData();
    setBrands(data.brands);
    setJobs(data.jobs);
  }, []);

  useEffect(() => {
    let active = true;
    fetchConsoleData()
      .then((data) => {
        if (!active) return;
        setBrands(data.brands);
        setJobs(data.jobs);
        if (data.brands.length > 0) {
          setBrandId((prev) =>
            data.brands.some((b) => b.id === prev) ? prev : data.brands[0].id
          );
        }
      })
      .catch(() => {
        // Keep current UI state on initial load error
      });
    return () => {
      active = false;
    };
  }, []);

  async function loadEvents(jobId: string) {
    setSelectedJobId(jobId);
    const res = await fetch(`/api/jobs/${jobId}/events`);
    if (res.ok) {
      const json = (await res.json()) as { events?: JobEventRow[] };
      setEvents(json.events ?? []);
    } else {
      setEvents([]);
    }
  }

  async function handleCreateBrand() {
    const trimmed = newBrandName.trim();
    if (!trimmed) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/brands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, defaultLanguage: language }),
      });
      const json = (await res.json()) as { brand?: Brand; error?: string };
      if (!res.ok || !json.brand) {
        throw new Error(json.error ?? "Failed to create brand");
      }
      setNewBrandName("");
      setBrandId(json.brand.id);
      setMessage(`Created brand "${json.brand.name}"`);
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to create brand");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateAndRun(runImmediately: boolean) {
    setBusy(true);
    setMessage(null);
    try {
      const trimmedImageUrl = productImageUrl.trim();
      const createRes = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brandId,
          aspectRatio,
          brief: {
            language,
            hookPrompt,
            script,
            ...(trimmedImageUrl ? { productImageUrl: trimmedImageUrl } : {}),
          },
        }),
      });
      const createJson = (await createRes.json()) as { job?: { id: string }; error?: string };
      if (!createRes.ok || !createJson.job) {
        throw new Error(createJson.error ?? "Failed to queue job");
      }

      if (runImmediately) {
        const runRes = await fetch(`/api/jobs/${createJson.job.id}/run`, { method: "POST" });
        const runJson = (await runRes.json()) as { error?: string };
        if (!runRes.ok) {
          throw new Error(runJson.error ?? "Failed to run job");
        }
        setMessage(`Completed job ${createJson.job.id} -> needs_review`);
      } else {
        setMessage(`Queued job ${createJson.job.id}`);
      }

      await refresh();
      await loadEvents(createJson.job.id);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Operation failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleRunExisting(jobId: string) {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}/run`, { method: "POST" });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Run failed");
      setMessage(`Ran job ${jobId}`);
      await refresh();
      await loadEvents(jobId);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Run failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusUpdate(jobId: string, status: "done" | "queued") {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Status update failed");
      setMessage(`Updated job ${jobId} -> ${status}`);
      await refresh();
      if (selectedJobId === jobId) {
        await loadEvents(jobId);
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Status update failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl space-y-8 p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">SynthCut Job Console</h1>
        <p className="text-sm text-zinc-500">
          Hybrid-sandwich AI video pipeline (ElevenLabs env-gated; mock fallback active at $0).
        </p>
      </header>

      <section className="flex flex-wrap items-end gap-3 rounded-xl border border-zinc-200 p-4">
        <label className="grid flex-1 gap-1 text-sm">
          <span className="font-medium">New Brand</span>
          <input
            className="rounded border px-3 py-2"
            placeholder="e.g. Nakasero Roasters"
            value={newBrandName}
            onChange={(e) => setNewBrandName(e.target.value)}
          />
        </label>
        <button
          disabled={busy || !newBrandName.trim()}
          onClick={() => void handleCreateBrand()}
          className="rounded border px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          Add Brand
        </button>
      </section>

      <section className="grid gap-4 rounded-xl border border-zinc-200 p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Brand</span>
            <select
              className="rounded border px-3 py-2"
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
            >
              {brands.length === 0 && <option value={brandId}>{brandId}</option>}
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>

          <label className="grid gap-1 text-sm">
            <span className="font-medium">Aspect Ratio</span>
            <select
              className="rounded border px-3 py-2"
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as "9:16" | "1:1" | "16:9")}
            >
              <option value="9:16">9:16 (Reels / TikTok)</option>
              <option value="1:1">1:1 (Square)</option>
              <option value="16:9">16:9 (Landscape)</option>
            </select>
          </label>

          <label className="grid gap-1 text-sm">
            <span className="font-medium">Voice Language</span>
            <select
              className="rounded border px-3 py-2"
              value={language}
              onChange={(e) => setLanguage(e.target.value as "en" | "lg" | "sw")}
            >
              <option value="en">English</option>
              <option value="lg">Luganda</option>
              <option value="sw">Swahili</option>
            </select>
          </label>
        </div>

        <label className="grid gap-1 text-sm">
          <span className="font-medium">Hook Prompt</span>
          <input
            className="rounded border px-3 py-2"
            value={hookPrompt}
            onChange={(e) => setHookPrompt(e.target.value)}
          />
        </label>

        <label className="grid gap-1 text-sm">
          <span className="font-medium">Product Image URL (optional)</span>
          <input
            type="url"
            className="rounded border px-3 py-2"
            placeholder="https://.../product.png"
            value={productImageUrl}
            onChange={(e) => setProductImageUrl(e.target.value)}
          />
        </label>

        <label className="grid gap-1 text-sm">
          <span className="font-medium">Voiceover Script</span>
          <textarea
            rows={3}
            className="rounded border px-3 py-2"
            value={script}
            onChange={(e) => setScript(e.target.value)}
          />
        </label>

        <div className="flex flex-wrap gap-3">
          <button
            disabled={busy}
            onClick={() => void handleCreateAndRun(false)}
            className="rounded border px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            Queue Job
          </button>
          <button
            disabled={busy}
            onClick={() => void handleCreateAndRun(true)}
            className="rounded bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Queue &amp; Run Pipeline
          </button>
          <button
            disabled={busy}
            onClick={() => void refresh()}
            className="ml-auto rounded border px-3 py-2 text-sm text-zinc-600"
          >
            Refresh
          </button>
        </div>

        {message && <p className="text-sm text-emerald-700">{message}</p>}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Recent Jobs</h2>
        <div className="divide-y rounded-xl border border-zinc-200">
          {jobs.map((job) => (
            <div key={job.id} className="flex items-center justify-between gap-4 p-4 text-sm">
              <div className="space-y-0.5">
                <div className="font-mono text-xs text-zinc-500">{job.id}</div>
                <div className="font-medium">
                  {job.status} · {job.aspect_ratio} · ${Number(job.actual_cost_usd ?? 0).toFixed(4)}
                </div>
                {job.brief?.script && (
                  <div className="text-zinc-600">{job.brief.script}</div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  disabled={busy}
                  onClick={() => void loadEvents(job.id)}
                  className="rounded border px-3 py-1.5 text-xs font-medium"
                >
                  Events
                </button>
                {job.status === "queued" && (
                  <button
                    disabled={busy}
                    onClick={() => void handleRunExisting(job.id)}
                    className="rounded border px-3 py-1.5 text-xs font-medium"
                  >
                    Run
                  </button>
                )}
                {job.status === "needs_review" && (
                  <button
                    disabled={busy}
                    onClick={() => void handleStatusUpdate(job.id, "done")}
                    className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                  >
                    Approve
                  </button>
                )}
                {(job.status === "needs_review" || job.status === "failed") && (
                  <button
                    disabled={busy}
                    onClick={() => void handleStatusUpdate(job.id, "queued")}
                    className="rounded border px-3 py-1.5 text-xs font-medium"
                  >
                    Re-queue
                  </button>
                )}
              </div>
            </div>
          ))}
          {jobs.length === 0 && (
            <div className="p-4 text-sm text-zinc-500">No jobs yet.</div>
          )}
        </div>
      </section>

      {selectedJobId && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-medium">
              Job Events <span className="font-mono text-xs text-zinc-500">{selectedJobId}</span>
            </h2>
            <button
              onClick={() => setSelectedJobId(null)}
              className="text-xs text-zinc-500 underline"
            >
              Close
            </button>
          </div>
          <div className="divide-y rounded-xl border border-zinc-200">
            {events.map((ev) => {
              const meta = ev.meta ?? {};
              const audioUrl = getSafeHttpUrl(meta, "audioUrl");
              const clipUrl = getSafeHttpUrl(meta, "clipUrl");
              const cleanedImageUrl = getSafeHttpUrl(meta, "cleanedImageUrl");
              const runId = getMetaString(meta, "runId");

              return (
                <div key={ev.id} className="space-y-2 p-3 text-xs">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{ev.stage}</span>
                      <span className="text-zinc-500">({ev.provider ?? "mock"})</span>
                      {runId && (
                        <span className="font-mono text-[11px] text-zinc-400">
                          run:{runId.slice(0, 8)}
                        </span>
                      )}
                    </div>
                    <div className="font-mono">${Number(ev.cost_usd ?? 0).toFixed(4)}</div>
                  </div>

                  {audioUrl && (
                    <audio controls preload="none" src={audioUrl} className="h-8 w-full max-w-md" />
                  )}

                  {clipUrl && (
                    <div className="space-y-1.5">
                      <video
                        controls
                        preload="metadata"
                        src={clipUrl}
                        className="max-h-56 rounded border border-zinc-200 bg-black"
                      />
                      <a
                        href={clipUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block text-zinc-600 underline"
                      >
                        Open clip in new tab
                      </a>
                    </div>
                  )}

                  {cleanedImageUrl && (
                    <a
                      href={cleanedImageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-zinc-600 underline"
                    >
                      View cleaned product image
                    </a>
                  )}
                </div>
              );
            })}
            {events.length === 0 && (
              <div className="p-3 text-xs text-zinc-500">No events recorded yet.</div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
