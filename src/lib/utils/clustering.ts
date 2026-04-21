export interface Point2D { x: number; z: number; }

export function kMeansXZ<T>(
  items: T[], k: number, getXZ: (item: T) => Point2D, maxIter = 10,
): T[][] {
  if (items.length === 0) return Array.from({ length: k }, () => []);
  if (k <= 0) return [];
  if (items.length <= k) return items.map((i) => [i]);

  // Deterministic initial seeds: evenly spaced from sorted items
  const sorted = [...items].sort((a, b) => {
    const pa = getXZ(a), pb = getXZ(b);
    return pa.x - pb.x || pa.z - pb.z;
  });
  const centroids: Point2D[] = [];
  for (let i = 0; i < k; i++) {
    const idx = Math.floor((i / k) * sorted.length);
    centroids.push({ ...getXZ(sorted[idx]) });
  }

  let clusters: T[][] = [];
  for (let iter = 0; iter < maxIter; iter++) {
    clusters = Array.from({ length: k }, () => []);
    // Assign
    for (const item of items) {
      const p = getXZ(item);
      let best = 0, bestDist = Infinity;
      for (let c = 0; c < k; c++) {
        const d = (p.x - centroids[c].x) ** 2 + (p.z - centroids[c].z) ** 2;
        if (d < bestDist) { bestDist = d; best = c; }
      }
      clusters[best].push(item);
    }
    // Update centroids
    let moved = false;
    for (let c = 0; c < k; c++) {
      if (clusters[c].length === 0) continue;
      let sx = 0, sz = 0;
      for (const item of clusters[c]) { const p = getXZ(item); sx += p.x; sz += p.z; }
      const nx = sx / clusters[c].length, nz = sz / clusters[c].length;
      if (Math.abs(nx - centroids[c].x) > 0.01 || Math.abs(nz - centroids[c].z) > 0.01) moved = true;
      centroids[c] = { x: nx, z: nz };
    }
    if (!moved) break;
  }
  return clusters;
}
