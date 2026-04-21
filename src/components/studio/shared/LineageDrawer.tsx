/**
 * LineageDrawer — browse variation history of a piece.
 *
 * Generate-tab drawer that shows a piece's lineage: walk up via
 * `sourceId` (the item's parent) to the root, then walk down to
 * show all descendants. Click any to switch. Typical use:
 *
 *    root
 *      ├─ variant 1
 *      ├─ variant 2 ←── currently selected
 *      │    └─ variant 2.1
 *      └─ variant 3
 *
 * The drawer auto-hides when the currently selected piece has no
 * ancestors or descendants.
 *
 * Accepts a lightweight Item shape (not full StudioPiece) so the
 * mount site can adapt filmRows or Prisma records equally well.
 */

"use client";

import { useMemo } from "react";
import { GitBranch, ArrowRight, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { StudioSectionLabel } from "@/components/studio-ui";

export type LineageItem = {
  id: string;
  title: string;
  sourceId: string | null;
};

type Props = {
  items: LineageItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNewVariation?: (sourceId: string) => void;
};

type TreeNode = {
  item: LineageItem;
  children: TreeNode[];
  depth: number;
};

function buildLineageTree(
  items: LineageItem[],
  focusId: string
): TreeNode | null {
  const byId = new Map(items.map((x) => [x.id, x]));
  const focus = byId.get(focusId);
  if (!focus) return null;

  let root: LineageItem = focus;
  const visited = new Set<string>();
  while (root.sourceId && !visited.has(root.id)) {
    visited.add(root.id);
    const parent = byId.get(root.sourceId);
    if (!parent) break;
    root = parent;
  }

  const childrenOf = new Map<string, LineageItem[]>();
  for (const x of items) {
    if (x.sourceId) {
      const list = childrenOf.get(x.sourceId) ?? [];
      list.push(x);
      childrenOf.set(x.sourceId, list);
    }
  }

  function build(item: LineageItem, depth: number): TreeNode {
    const kids = childrenOf.get(item.id) ?? [];
    return {
      item,
      depth,
      children: kids.map((k) => build(k, depth + 1)),
    };
  }

  return build(root, 0);
}

function flattenTree(node: TreeNode): TreeNode[] {
  const out: TreeNode[] = [node];
  for (const child of node.children) {
    out.push(...flattenTree(child));
  }
  return out;
}

export function LineageDrawer({
  items,
  selectedId,
  onSelect,
  onNewVariation,
}: Props) {
  const tree = useMemo(() => {
    if (!selectedId) return null;
    return buildLineageTree(items, selectedId);
  }, [items, selectedId]);

  const flat = useMemo(() => (tree ? flattenTree(tree) : []), [tree]);

  const hasLineage =
    flat.length > 1 || items.some((x) => x.sourceId === selectedId);

  if (!selectedId || !hasLineage || flat.length === 0) {
    return null;
  }

  return (
    <div className="border-border flex flex-col gap-2 border-t px-3 py-3">
      <StudioSectionLabel
        title="All generated variants of the currently-selected piece. Each time you regenerate a piece, the old version is kept here so you can switch back."
        meta={`${flat.length} piece${flat.length === 1 ? "" : "s"}`}
      >
        Variations
      </StudioSectionLabel>

      <p className="font-body text-muted-foreground text-[10px] italic leading-tight">
        Related versions of this piece. Click any to switch.
      </p>

      <div className="flex flex-col gap-0.5">
        {flat.map((node) => {
          const isSelected = node.item.id === selectedId;
          const indent = node.depth * 10;
          return (
            <button
              key={node.item.id}
              onClick={() => onSelect(node.item.id)}
              className={cn(
                "font-body group flex items-center gap-1.5 border px-1.5 py-1 text-left text-[10px] transition-colors",
                isSelected
                  ? "border-accent bg-accent/10 text-foreground"
                  : "border-transparent hover:border-border hover:bg-muted/50 text-muted-foreground hover:text-foreground"
              )}
              style={{ paddingLeft: 6 + indent }}
              aria-current={isSelected ? "true" : undefined}
            >
              {node.depth > 0 && (
                <ArrowRight className="text-muted-foreground/40 h-2.5 w-2.5 shrink-0" />
              )}
              <GitBranch
                className={cn(
                  "h-2.5 w-2.5 shrink-0",
                  isSelected ? "text-accent" : "text-muted-foreground/60"
                )}
              />
              <span className="flex-1 truncate">{node.item.title}</span>
              {isSelected && (
                <span className="font-ui text-accent text-[9px] uppercase tracking-wider">
                  current
                </span>
              )}
            </button>
          );
        })}
      </div>

      {onNewVariation && selectedId && (
        <button
          type="button"
          onClick={() => onNewVariation(selectedId)}
          className="border-border hover:border-accent hover:bg-accent/5 font-ui mt-1 flex items-center justify-center gap-1.5 border px-2 py-1.5 text-[10px] uppercase tracking-[0.08em] transition-colors"
        >
          <Sparkles className="h-3 w-3" />
          New variation
        </button>
      )}
    </div>
  );
}
