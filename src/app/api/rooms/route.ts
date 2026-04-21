/**
 * POST /api/rooms  — save an assembled room.
 * GET  /api/rooms  — list all saved rooms for the current user (local = "default").
 *
 * This is a STANDALONE implementation that writes to ./data/rooms/*.json
 * under the Next.js server's working directory. Designed to be swapped
 * out for your Prisma models (`ProjectStudioRoomSave` +
 * `ProjectStudioPlacement`) when we integrate into furnishes_prod.
 *
 * The save shape deliberately mirrors `buildSaveStudioRoomPayload`'s
 * output from furnishes_prod so the swap is mechanical — same fields,
 * same naming, different storage backend.
 *
 * Not secure. Not user-scoped. Not production-ready. It's a test
 * harness for the standalone zip so the save flow can be validated
 * end-to-end before we wire the real DB.
 */

import { NextRequest, NextResponse } from "next/server";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATA_DIR = join(process.cwd(), "data", "rooms");

async function ensureDir() {
  await mkdir(DATA_DIR, { recursive: true });
}

type SaveRoomRequest = {
  /** User label for this save, e.g. "Japanese bedroom v2". */
  title: string;

  /** Optional project ID — for integration with your Project model. */
  projectId?: string;

  /** The full scene to persist. Everything needed to reconstruct the room. */
  scene: {
    style: unknown;
    room: {
      width_m: number;
      depth_m: number;
      height_m: number;
      shape: string;
    };
    pieces: Array<{
      id: string;
      category: string;
      description: string;
      dimensions: { length: number; width: number; height: number };
      position: { x: number; y: number; z: number };
      rotation: { z_angle: number };
      glb_url?: string | null;
      preview_glb_url?: string | null;
    }>;
    reference_image_url?: string | null;
    layout_archetype?: string | null;
  };

  /** The original prompt that generated this room. */
  prompt?: string;

  /** Environment preset (matches furnishes_prod enum: morning | studio | ...) */
  environment?: string;
};

// ======================================================================
// POST — save a room
// ======================================================================

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: SaveRoomRequest;
  try {
    body = (await req.json()) as SaveRoomRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.title || body.title.trim().length < 1) {
    return NextResponse.json({ error: "Missing title" }, { status: 400 });
  }
  if (!body.scene || !body.scene.pieces) {
    return NextResponse.json(
      { error: "Missing scene.pieces" },
      { status: 400 }
    );
  }

  const id = `room_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();

  // Shape matches furnishes_prod's ProjectStudioRoomSave + ProjectStudioPlacement
  // so the swap to Prisma is one-to-one.
  const record = {
    id,
    createdAt: now,
    updatedAt: now,
    projectId: body.projectId ?? null,
    title: body.title.trim(),
    source: "room_director",

    // Room shape
    roomShapeId: body.scene.room.shape,
    widthM: body.scene.room.width_m,
    depthM: body.scene.room.depth_m,
    heightM: body.scene.room.height_m,
    environment: body.environment ?? "morning",

    // Style (full style bible for reconstruction)
    style: body.scene.style,

    // Generation provenance
    prompt: body.prompt ?? null,
    referenceImageUrl: body.scene.reference_image_url ?? null,
    layoutArchetype: body.scene.layout_archetype ?? null,

    // Placements — matches ProjectStudioPlacement exactly
    placements: body.scene.pieces.map((p, i) => ({
      orderIndex: i,
      pieceId: p.id,
      category: p.category,
      description: p.description,
      positionX: p.position.x,
      positionZ: p.position.y, // Note: your Prisma uses Z for our Y (floor plane)
      positionY: p.position.z, // and Y for our Z (vertical) — we're Z-up, yours isn't
      rotationY: p.rotation.z_angle,
      dimensionsM: p.dimensions,
      providerGlbUrl: p.glb_url ?? null,
      previewGlbUrl: p.preview_glb_url ?? null,
    })),
  };

  try {
    await ensureDir();
    await writeFile(
      join(DATA_DIR, `${id}.json`),
      JSON.stringify(record, null, 2),
      "utf-8"
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: `Failed to save: ${err instanceof Error ? err.message : String(err)}`,
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    id,
    title: record.title,
    createdAt: record.createdAt,
    placementCount: record.placements.length,
    // URL the frontend can navigate to / reload from
    resumeUrl: `/design?roomId=${id}`,
  });
}

// ======================================================================
// GET — list saved rooms
// ======================================================================

export async function GET(): Promise<NextResponse> {
  try {
    await ensureDir();
    const files = await readdir(DATA_DIR);
    const jsonFiles = files.filter((f) => f.endsWith(".json"));

    const summaries = await Promise.all(
      jsonFiles.map(async (f) => {
        try {
          const raw = await readFile(join(DATA_DIR, f), "utf-8");
          const record = JSON.parse(raw);
          return {
            id: record.id,
            title: record.title,
            createdAt: record.createdAt,
            widthM: record.widthM,
            depthM: record.depthM,
            placementCount: record.placements?.length ?? 0,
            prompt: record.prompt,
          };
        } catch {
          return null;
        }
      })
    );

    const valid = summaries
      .filter((s): s is NonNullable<typeof s> => s !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return NextResponse.json({ rooms: valid });
  } catch (err) {
    return NextResponse.json(
      {
        error: `Failed to list: ${err instanceof Error ? err.message : String(err)}`,
      },
      { status: 500 }
    );
  }
}
