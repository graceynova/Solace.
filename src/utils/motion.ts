export function getStaggerDelay(index: number, stepMs = 45, maxDelayMs = 240): number {
  const safeIndex = Math.max(0, index);
  return Math.min(safeIndex * stepMs, maxDelayMs);
}