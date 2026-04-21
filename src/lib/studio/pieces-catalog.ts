/**
 * Pieces catalog — filesystem-backed store of generated furniture.
 *
 * Writes `data/pieces/piece_<id>.json`. Each file is one CatalogPiece
 * record. Shape matches Prisma `FurnitureStudioPiece` so integration
 * swap (writeFile → prisma.furnitureStudioPiece.create) is trivial.
 *
 * NOT thread-safe. Single-user local testing only. Race conditions
 * between concurrent Generate runs are possible but unlikely at human
 * pace. Integration replaces this with Prisma + the user's DB.
 */

import "server-only";

import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { CatalogPiece } from "@/lib/studio/studio-types";

const PIECES_DIR = join(process.cwd(), "data", "pieces");

async function ensureDir(): Promise<void> {
  await mkdir(PIECES_DIR, { recursive: true });
}

function pieceIdToPath(id: string): string {
  // Guard against path traversal. Only accept our id format.
  if (!/^piece_[a-zA-Z0-9_]+$/.test(id)) {
    throw new Error(`Invalid piece id: ${id}`);
  }
  return join(PIECES_DIR, `${id}.json`);
}

// ======================================================================
// Writes
// ======================================================================

export async function createPiece(input: {
  title: string;
  prompt: string;
  quality: CatalogPiece["quality"];
  providerImageUrl?: string | null;
  providerGlbUrl?: string | null;
  sourcePieceId?: string | null;
  source: CatalogPiece["source"];
  roomContext?: string | null;
}): Promise<CatalogPiece> {
  await ensureDir();

  const id = `piece_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();

  const piece: CatalogPiece = {
    id,
    title: input.title,
    prompt: input.prompt,
    quality: input.quality,
    status: input.providerGlbUrl ? "completed" : "generating",
    providerImageUrl: input.providerImageUrl ?? null,
    providerGlbUrl: input.providerGlbUrl ?? null,
    sourcePieceId: input.sourcePieceId ?? null,
    source: input.source,
    roomContext: input.roomContext ?? null,
    createdAt: now,
  };

  await writeFile(pieceIdToPath(id), JSON.stringify(piece, null, 2), "utf-8");
  return piece;
}

export async function updatePiece(
  id: string,
  patch: Partial<
    Pick<
      CatalogPiece,
      | "title"
      | "providerImageUrl"
      | "providerGlbUrl"
      | "status"
      | "roomContext"
    >
  >
): Promise<CatalogPiece> {
  const existing = await getPiece(id);
  if (!existing) throw new Error(`Piece not found: ${id}`);

  const updated: CatalogPiece = {
    ...existing,
    ...patch,
  };
  await writeFile(
    pieceIdToPath(id),
    JSON.stringify(updated, null, 2),
    "utf-8"
  );
  return updated;
}

export async function deletePiece(id: string): Promise<void> {
  try {
    await unlink(pieceIdToPath(id));
  } catch (err) {
    // Not found is fine; log anything else
    if (
      !(err instanceof Error && "code" in err && err.code === "ENOENT")
    ) {
      throw err;
    }
  }
}

// ======================================================================
// Reads
// ======================================================================

export async function getPiece(id: string): Promise<CatalogPiece | null> {
  try {
    const raw = await readFile(pieceIdToPath(id), "utf-8");
    return JSON.parse(raw) as CatalogPiece;
  } catch (err) {
    if (err instanceof Error && "code" in err && err.code === "ENOENT") {
      return null;
    }
    throw err;
  }
}

export async function listPieces(opts?: {
  limit?: number;
  source?: CatalogPiece["source"];
}): Promise<CatalogPiece[]> {
  await ensureDir();
  const files = await readdir(PIECES_DIR);
  const jsonFiles = files.filter((f) => f.endsWith(".json"));

  const pieces = await Promise.all(
    jsonFiles.map(async (f) => {
      try {
        const raw = await readFile(join(PIECES_DIR, f), "utf-8");
        return JSON.parse(raw) as CatalogPiece;
      } catch {
        return null;
      }
    })
  );

  let result = pieces.filter((p): p is CatalogPiece => p !== null);

  if (opts?.source) {
    result = result.filter((p) => p.source === opts.source);
  }

  // Newest first
  result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (opts?.limit) {
    result = result.slice(0, opts.limit);
  }

  return result;
}
