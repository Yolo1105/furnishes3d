"use client";

import { useMemo } from "react";
import { useStore } from "./use-store";
import type { FurnitureItem } from "./types";
import { getItemPrice } from "@/lib/catalog/pricing";

export interface DerivedStore {
  activeFurniture: FurnitureItem[];
  removedFurniture: FurnitureItem[];
  visibleCount: number;
  totalValue: number;
}

export function useStoreDerived(): DerivedStore {
  const furniture = useStore((s) => s.furniture);

  return useMemo(() => {
    const activeFurniture = furniture.filter((f) => !f.isHidden);
    const removedFurniture = furniture.filter((f) => f.isHidden);
    const visibleCount = activeFurniture.filter((f) => f.visible).length;
    const totalValue = activeFurniture.reduce(
      (sum, f) => sum + (f.visible ? getItemPrice(f) : 0), 0,
    );
    return { activeFurniture, removedFurniture, visibleCount, totalValue };
  }, [furniture]);
}
