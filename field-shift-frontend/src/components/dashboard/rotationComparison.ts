import type { CropReplay, HistoricalSample } from "../../types/api";

const DAY_MS = 86_400_000;
const MIN_PAIRS = 5;

function inclusiveDays(start: string, end: string) {
  return (Date.parse(end) - Date.parse(start)) / DAY_MS + 1;
}

function similarDuration(a: number, b: number) {
  const shorter = Math.min(a, b);
  return shorter > 0 && Math.abs(a - b) <= Math.min(7, shorter * 0.1);
}

function year(date: string) {
  return Number(date.slice(0, 4));
}

function windowsByAnchor(crop: CropReplay, plannedBase: number, anchors: ReadonlySet<number>) {
  const plannedStart = year(crop.planting.start);
  return new Map(crop.historical_samples.flatMap((sample): [number, HistoricalSample][] => {
    // Both scenarios use the backend's same year shift, even if their planned start years differ.
    const anchor = year(sample.start) - plannedStart + plannedBase;
    return anchors.has(anchor) ? [[anchor, sample]] : [];
  }));
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const midpoint = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[midpoint] : (sorted[midpoint - 1] + sorted[midpoint]) / 2;
}

export type PairedComparison =
  | { status: "different-duration" }
  | { status: "insufficient"; pairs: number; minimum: number }
  | { status: "ok"; pairs: number; dryDaysDelta: number; coldA: number; coldB: number };

export function compareStartingCycles(
  a: CropReplay,
  b: CropReplay,
  candidateYears: readonly number[],
): PairedComparison {
  if (!similarDuration(inclusiveDays(a.planting.start, a.planting.end),
                       inclusiveDays(b.planting.start, b.planting.end))) {
    return { status: "different-duration" };
  }

  const plannedBase = Math.min(year(a.planting.start), year(b.planting.start));
  const anchors = new Set(candidateYears);
  const windowsA = windowsByAnchor(a, plannedBase, anchors);
  const windowsB = windowsByAnchor(b, plannedBase, anchors);
  const paired: [HistoricalSample, HistoricalSample][] = [];
  for (const [anchor, first] of windowsA) {
    const second = windowsB.get(anchor);
    if (second && similarDuration(inclusiveDays(first.start, first.end),
                                  inclusiveDays(second.start, second.end))) {
      paired.push([first, second]);
    }
  }
  if (paired.length < MIN_PAIRS) {
    return { status: "insufficient", pairs: paired.length, minimum: MIN_PAIRS };
  }
  return {
    status: "ok",
    pairs: paired.length,
    dryDaysDelta: median(paired.map(([first, second]) =>
      first.longest_dry_streak_days - second.longest_dry_streak_days)),
    coldA: paired.filter(([first]) => first.cold_days > 0).length,
    coldB: paired.filter(([, second]) => second.cold_days > 0).length,
  };
}
