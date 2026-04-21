/**
 * GET /api/rooms/[id] — load a previously saved room.
 *
 * Mirrors a fetch against `ProjectStudioRoomSave` when we swap to
 * Prisma. Returns the same record shape as the POST stored.
 */

import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATA_DIR = join(process.cwd(), "data", "rooms");

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
): Promise<NextResponse> {
  const id = params.id;
  // Basic sanitization: only our generated IDs match /^room_[a-z0-9_]+$/
  if (!/^room_[a-zA-Z0-9_]+$/.test(id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  try {
    const raw = await readFile(join(DATA_DIR, `${id}.json`), "utf-8");
    return NextResponse.json(JSON.parse(raw));
  } catch (err) {
    const code =
      err instanceof Error && "code" in err && err.code === "ENOENT"
        ? 404
        : 500;
    return NextResponse.json(
      { error: code === 404 ? "Room not found" : `Failed: ${String(err)}` },
      { status: code }
    );
  }
}
