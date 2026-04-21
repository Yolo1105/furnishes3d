/**
 * Background job queue for long-running hero generations.
 *
 * The problem this solves:
 *   Hero (Hunyuan3D) generation takes 30-120 seconds. If the user
 *   closes the tab, the in-flight fetch is cancelled and the fal.ai
 *   call completes but the result is discarded — wasted money.
 *
 * The solution:
 *   Move hero generation into a background queue. The HTTP response
 *   returns immediately with a job ID. The client polls (or subscribes
 *   via SSE) for completion. The work survives browser disconnects.
 *
 * Implementation:
 *   BullMQ (Redis-backed queue). Only activates if REDIS_URL is set —
 *   otherwise jobs run inline (same behavior as before).
 *
 * Trade-offs:
 *   - Requires Redis (not a hard dep; falls back)
 *   - Adds ~50ms latency to the happy path (queue insertion)
 *   - Decouples generation lifecycle from client lifecycle
 *
 * When to use inline vs queued:
 *   - Preview generation (TripoSR, <1s):  inline, user is watching
 *   - Hero generation (Hunyuan3D, ~45s):  queued, user may leave
 *   - Style anchor (Flux, ~3s):           inline
 *   - Batch processing:                    queued
 */

import "server-only";

// ======================================================================
// Types
// ======================================================================

export type HeroJobInput = {
  piece_id: string;
  image_url: string;
  seed?: number;
  max_faces?: number;
};

export type HeroJobResult = {
  piece_id: string;
  glb_url: string;
  provider: string;
  duration_ms: number;
};

export type JobStatus =
  | { state: "waiting"; position?: number }
  | { state: "active"; progress: number }
  | { state: "completed"; result: HeroJobResult }
  | { state: "failed"; reason: string }
  | { state: "unknown" };

// ======================================================================
// Queue abstraction — works with or without BullMQ
// ======================================================================

export interface JobQueue {
  addHeroJob(input: HeroJobInput): Promise<string>;
  getStatus(jobId: string): Promise<JobStatus>;
  available(): boolean;
}

// ======================================================================
// Inline queue — no Redis, jobs run immediately
// ======================================================================

class InlineQueue implements JobQueue {
  private results = new Map<string, HeroJobResult | Error>();
  private active = new Set<string>();

  available(): boolean {
    return true;
  }

  async addHeroJob(input: HeroJobInput): Promise<string> {
    const jobId = `inline-${input.piece_id}-${Date.now()}`;
    this.active.add(jobId);

    // Fire and forget — job runs in background of current process
    this.runJob(jobId, input).catch((err) => {
      console.error(`[queue/inline] job ${jobId} failed:`, err);
    });

    return jobId;
  }

  private async runJob(jobId: string, input: HeroJobInput): Promise<void> {
    try {
      const { getDefaultHeroProvider } = await import("../providers");
      const provider = getDefaultHeroProvider();
      const result = await provider.generate({
        image_url: input.image_url,
        tier: "balanced",
        max_faces: input.max_faces ?? 15000,
        seed: input.seed,
      });
      this.results.set(jobId, {
        piece_id: input.piece_id,
        glb_url: result.glb_url,
        provider: result.provider,
        duration_ms: result.duration_ms,
      });
    } catch (err) {
      this.results.set(jobId, err instanceof Error ? err : new Error(String(err)));
    } finally {
      this.active.delete(jobId);
    }
  }

  async getStatus(jobId: string): Promise<JobStatus> {
    if (this.active.has(jobId)) {
      return { state: "active", progress: 50 };
    }
    const stored = this.results.get(jobId);
    if (stored instanceof Error) {
      return { state: "failed", reason: stored.message };
    }
    if (stored) {
      return { state: "completed", result: stored };
    }
    return { state: "unknown" };
  }
}

// ======================================================================
// BullMQ queue — Redis-backed, survives restarts
// ======================================================================

class BullMQQueue implements JobQueue {
  private queueRef: unknown = null;
  private workerRef: unknown = null;
  private fallback = new InlineQueue();
  private initPromise: Promise<void> | null = null;

  available(): boolean {
    return !!process.env.REDIS_URL;
  }

  private async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      try {
        // @ts-expect-error -- bullmq is an optional peer dependency
        const bullmq = await import("bullmq").catch(() => null);
        if (!bullmq) {
          console.warn("[queue/bullmq] package not installed, using inline fallback");
          return;
        }

        const connection = {
          url: process.env.REDIS_URL,
        };

        this.queueRef = new bullmq.Queue("hero-generation", { connection });

        // Worker runs in the same process. In production you'd run it
        // as a separate worker process, but for a single-region Vercel/
        // Railway deploy, colocated works.
        this.workerRef = new bullmq.Worker(
          "hero-generation",
          async (job: { data: HeroJobInput }) => {
            const { getDefaultHeroProvider } = await import("../providers");
            const provider = getDefaultHeroProvider();
            const result = await provider.generate({
              image_url: job.data.image_url,
              tier: "balanced",
              max_faces: job.data.max_faces ?? 15000,
              seed: job.data.seed,
            });
            return {
              piece_id: job.data.piece_id,
              glb_url: result.glb_url,
              provider: result.provider,
              duration_ms: result.duration_ms,
            };
          },
          { connection, concurrency: 3 }
        );
      } catch (err) {
        console.warn("[queue/bullmq] init failed:", err);
      }
    })();
    return this.initPromise;
  }

  async addHeroJob(input: HeroJobInput): Promise<string> {
    await this.init();
    if (!this.queueRef) return this.fallback.addHeroJob(input);
    const q = this.queueRef as { add: (name: string, data: HeroJobInput) => Promise<{ id: string }> };
    const job = await q.add("hero", input);
    return job.id;
  }

  async getStatus(jobId: string): Promise<JobStatus> {
    await this.init();
    if (!this.queueRef) return this.fallback.getStatus(jobId);
    try {
      const q = this.queueRef as {
        getJob: (id: string) => Promise<{
          getState: () => Promise<string>;
          returnvalue: HeroJobResult;
          failedReason?: string;
          progress: number | unknown;
        } | null>;
      };
      const job = await q.getJob(jobId);
      if (!job) return { state: "unknown" };
      const state = await job.getState();
      switch (state) {
        case "waiting":
        case "delayed":
          return { state: "waiting" };
        case "active":
          return {
            state: "active",
            progress: typeof job.progress === "number" ? job.progress : 50,
          };
        case "completed":
          return { state: "completed", result: job.returnvalue };
        case "failed":
          return { state: "failed", reason: job.failedReason ?? "unknown" };
        default:
          return { state: "unknown" };
      }
    } catch (err) {
      console.warn("[queue/bullmq] getStatus failed:", err);
      return { state: "unknown" };
    }
  }
}

// ======================================================================
// Global queue instance
// ======================================================================

let _queue: JobQueue | null = null;

export function getQueue(): JobQueue {
  if (_queue) return _queue;
  _queue = process.env.REDIS_URL ? new BullMQQueue() : new InlineQueue();
  console.log(
    `[queue] using ${_queue instanceof BullMQQueue ? "BullMQ" : "inline"}`
  );
  return _queue;
}
