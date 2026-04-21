/**
 * GET /api/jobs/[id]
 *
 * Poll the status of a background hero-generation job.
 *
 * Returns one of:
 *   { state: "waiting" }
 *   { state: "active", progress: number }
 *   { state: "completed", result: HeroJobResult }
 *   { state: "failed", reason: string }
 *   { state: "unknown" }
 *
 * Client should poll every ~3 seconds until state transitions to a
 * terminal value (completed | failed | unknown).
 */

import { NextRequest, NextResponse } from "next/server";
import { getQueue } from "@/lib/queue/job-queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const jobId = params.id;
  if (!jobId) {
    return NextResponse.json({ error: "Missing job ID" }, { status: 400 });
  }

  const queue = getQueue();
  const status = await queue.getStatus(jobId);
  return NextResponse.json(status);
}
