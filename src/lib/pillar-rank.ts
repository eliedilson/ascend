/** Named stages of a pillar score (0 to 100). The score itself is earned only through verified challenges. */
export const PILLAR_RANKS = [
  { at: 0, name: "Starting out" },
  { at: 10, name: "Foundation" },
  { at: 25, name: "Momentum" },
  { at: 50, name: "Strength" },
  { at: 75, name: "Depth" },
  { at: 100, name: "Mastery" },
] as const;

export function pillarRank(score: number): { name: string; index: number; next: { at: number; name: string } | null; progress: number } {
  let index = 0;
  PILLAR_RANKS.forEach((r, i) => {
    if (score >= r.at) index = i;
  });
  const current = PILLAR_RANKS[index];
  const next = PILLAR_RANKS[index + 1] ?? null;
  const progress = next ? Math.min(1, Math.max(0, (score - current.at) / (next.at - current.at))) : 1;
  return { name: current.name, index, next, progress };
}
