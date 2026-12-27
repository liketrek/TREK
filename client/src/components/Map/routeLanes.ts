export type LatLng = [number, number];

/**
 * A stretch of a line and the lane it is drawn in: 0 on the way itself, 1 and up
 * beside it, a negative lane on the left of the direction of travel.
 */
export interface LaneSection {
  coords: LatLng[];
  lane: number;
}

/** How far apart two passes may run and still be drawn over each other on the map. */
const SHARED_M = 25;
/** The same where one of the two is a short walk: the next street over is not its own any more. */
const SHORT_SHARED_M = 12;
/** The same for one line meeting itself: the bends of a switchback run closer than two roads do. */
const SELF_SHARED_M = 8;
/** Two samples of one line this close along it are the same pass, not a second one, and neighbours always are. */
const SAME_PASS_M = 120;
const SAMPLE_M = 15;
/** Short walks are sampled closer, down to this, so that the few metres they share are seen at all. */
const CLOSEST_SAMPLE_M = 5;
const MAX_SAMPLES = 20_000;
/** A lane change shorter than this is left out: a line that hops at every junction is no easier to read. */
const SHORTEST_CHANGE_M = 150;
/** On a line too short for that, the same for this share of it: two walks of 100 m still have to read as two. */
const SHORTEST_CHANGE_SHARE = 0.15;
const PARALLEL = 0.85;
/** Passes this far apart run on carriageways of their own, which tell the side people drive on. */
const OWN_CARRIAGEWAY_M = 4;
const MAX_LANE = 4;

interface Sample {
  line: number;
  /** Metres from the start of its line. */
  at: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

interface Pass {
  sample: Sample;
  opposite: boolean;
  /** Metres to the right of the direction of travel, negative on the left. */
  across: number;
}

interface Measured {
  points: { x: number; y: number }[];
  /** Metres from the start, per vertex. */
  at: number[];
}

const METRES_PER_DEGREE = 111_320;

const metresBetween = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

function measure(line: readonly LatLng[], origin: LatLng): Measured {
  const shrink = Math.cos((origin[0] * Math.PI) / 180);
  const points = line.map(([lat, lng]) => ({
    x: (lng - origin[1]) * METRES_PER_DEGREE * shrink,
    y: (lat - origin[0]) * METRES_PER_DEGREE,
  }));
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + metresBetween(points[i - 1], points[i]));
  return { points, at };
}

function sampleLine({ points, at }: Measured, line: number, step: number): Sample[] {
  const samples: Sample[] = [];
  let next = step / 2;
  for (let i = 1; i < points.length; i++) {
    const length = at[i] - at[i - 1];
    if (length === 0) continue;
    const dx = (points[i].x - points[i - 1].x) / length;
    const dy = (points[i].y - points[i - 1].y) / length;
    for (; next < at[i]; next += step) {
      const along = next - at[i - 1];
      samples.push({ line, at: next, x: points[i - 1].x + dx * along, y: points[i - 1].y + dy * along, dx, dy });
    }
  }
  return samples;
}

/** Every sample's other passes over the same way, by a grid of cells as wide as the reach. */
function passFinder(samples: readonly Sample[], step: number, lengths: readonly number[]): (sample: Sample) => Pass[] {
  const isShort = lengths.map((length) => length * SHORTEST_CHANGE_SHARE < SHORTEST_CHANGE_M);
  const reach = (a: number, b: number) => {
    if (a === b) return SELF_SHARED_M;
    return isShort[a] || isShort[b] ? SHORT_SHARED_M : SHARED_M;
  };
  const size = Math.max(SHARED_M, step);
  const samePass = Math.max(SAME_PASS_M, 2 * step);
  const cells = new Map<string, Sample[]>();
  const cellOf = (v: number) => Math.floor(v / size);
  for (const sample of samples) {
    const key = `${cellOf(sample.x)}:${cellOf(sample.y)}`;
    const cell = cells.get(key);
    if (cell) cell.push(sample);
    else cells.set(key, [sample]);
  }
  return (sample) => {
    const passes: Pass[] = [];
    for (let cx = cellOf(sample.x) - 1; cx <= cellOf(sample.x) + 1; cx++) {
      for (let cy = cellOf(sample.y) - 1; cy <= cellOf(sample.y) + 1; cy++) {
        for (const other of cells.get(`${cx}:${cy}`) ?? []) {
          const self = other.line === sample.line;
          if (self && Math.abs(other.at - sample.at) < samePass) continue;
          const ox = other.x - sample.x;
          const oy = other.y - sample.y;
          // Across the way, not to the sample itself, which may lie half a step further along.
          const across = ox * sample.dy - oy * sample.dx;
          const along = Math.abs(ox * sample.dx + oy * sample.dy);
          if (along > step || Math.abs(across) > reach(sample.line, other.line)) continue;
          const parallel = sample.dx * other.dx + sample.dy * other.dy;
          if (Math.abs(parallel) >= PARALLEL) passes.push({ sample: other, opposite: parallel < 0, across });
        }
      }
    }
    return passes;
  };
}

/** The lane of one pass: the first of each direction next to the middle, a later one further out. */
function laneOf(sample: Sample, passes: readonly Pass[]): number {
  if (passes.length === 0) return 0;
  const before = new Set<string>();
  for (const { sample: other, opposite } of passes) {
    if (opposite) continue;
    if (other.line < sample.line) before.add(String(other.line));
    else if (other.line === sample.line && other.at < sample.at) before.add('self');
  }
  return Math.min(1 + before.size, MAX_LANE);
}

/** The lanes along a line as runs, with the short ones folded into the run before them. */
function laneRuns(lanes: readonly number[], step: number, shortest: number): { lane: number; until: number }[] {
  const runs: { lane: number; length: number }[] = [];
  for (const lane of lanes) {
    const last = runs[runs.length - 1];
    if (last?.lane === lane) last.length++;
    else runs.push({ lane, length: 1 });
  }
  const kept: { lane: number; length: number }[] = [];
  for (const run of runs) {
    const last = kept[kept.length - 1];
    if (last && (run.length * step < shortest || last.lane === run.lane)) last.length += run.length;
    else kept.push({ ...run });
  }
  let until = 0;
  return kept.map(({ lane, length }) => ({ lane, until: (until += length * step) }));
}

const shortestChange = (length: number) => Math.min(SHORTEST_CHANGE_M, length * SHORTEST_CHANGE_SHARE);

/**
 * Whether a line shares enough of its way to be drawn beside it: a long stretch in all, or
 * enough of the shorter one of it and one other line, so both of the two come to the same answer.
 */
function sharesItsWay(line: number, passes: readonly (readonly Pass[])[], step: number, lengths: readonly number[]) {
  const withLine = new Map<number, number>();
  for (const found of passes)
    for (const other of new Set(found.map((pass) => pass.sample.line)))
      withLine.set(other, (withLine.get(other) ?? 0) + step);
  if (passes.filter((found) => found.length > 0).length * step >= SHORTEST_CHANGE_M) return true;
  return [...withLine].some(([other, metres]) => metres >= shortestChange(Math.min(lengths[line], lengths[other])));
}

/** The line cut where its lane changes; the cut points belong to both sides. */
function cut(line: readonly LatLng[], at: readonly number[], runs: { lane: number; until: number }[]): LaneSection[] {
  const sections: LaneSection[] = [];
  let coords: LatLng[] = [line[0]];
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    while (run < runs.length - 1 && runs[run].until < at[i]) {
      const share = (runs[run].until - at[i - 1]) / (at[i] - at[i - 1]);
      const [fromLat, fromLng] = line[i - 1];
      const point: LatLng = [fromLat + (line[i][0] - fromLat) * share, fromLng + (line[i][1] - fromLng) * share];
      sections.push({ coords: [...coords, point], lane: runs[run].lane });
      coords = [point];
      run++;
    }
    coords.push(line[i]);
  }
  sections.push({ coords, lane: runs[run]?.lane ?? 0 });
  return sections;
}

/**
 * The lines of a day side by side where they use the same way, so the way there and
 * the way back read as two. Each keeps to its own side of the direction it runs in; a
 * line that shares any of its way keeps that side throughout, so it does not hop on and
 * off the road. The side is the one people drive on, read off roads with a carriageway
 * for each direction, and the right where there is none.
 */
export function laneSections(lines: readonly LatLng[][]): LaneSection[][] {
  const origin = lines.find((line) => line.length > 0)?.[0];
  if (!origin) return lines.map(() => []);
  const measured = lines.map((line) => measure(line, origin));
  const lengths = measured.map(({ at }) => at[at.length - 1]);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const shortest = Math.min(...lengths.filter((length) => length > 0));
  const closest = Math.min(SAMPLE_M, Math.max(CLOSEST_SAMPLE_M, shortest / 10));
  const step = Math.max(closest, total / MAX_SAMPLES);
  const sampled = measured.map((line, index) => sampleLine(line, index, step));
  const passesOf = passFinder(sampled.flat(), step, lengths);
  let sides = 0;
  const passes = sampled.map((samples) => samples.map(passesOf));
  const lanes = sampled.map((samples, index) =>
    samples.map((sample, i) => {
      const found = passes[index][i];
      for (const { opposite, across } of found)
        if (opposite && Math.abs(across) > OWN_CARRIAGEWAY_M) sides += across < 0 ? 1 : -1;
      return laneOf(sample, found);
    })
  );
  const side = sides < 0 ? -1 : 1;
  return lines.map((line, index) => {
    if (line.length < 2) return [];
    if (!sharesItsWay(index, passes[index], step, lengths)) return [{ coords: line, lane: 0 }];
    const runs = laneRuns(
      lanes[index].map((lane) => Math.max(lane, 1)),
      step,
      shortestChange(lengths[index])
    );
    return cut(line, measured[index].at, runs).map((section) => ({ ...section, lane: section.lane * side }));
  });
}

/** How far a lane lies beside the way, in pixels, positive to the right. */
export function laneOffset(lane: number, gap: number): number {
  return lane === 0 ? 0 : Math.sign(lane) * (Math.abs(lane) - 0.5) * gap;
}

export type LineShape = 'out-and-back' | 'loop' | 'one-way';

/** How close its two ends lie for a line to count as coming back. */
const CLOSED_M = 60;
/** From this share of the way walked twice, it is the same way back rather than a loop. */
const RETRACED_SHARE = 0.6;

/** Whether a line comes back to its start, on the same way or another, and where it turns round. */
export function lineShape(line: readonly LatLng[]): { shape: LineShape; turn: LatLng | null } {
  const oneWay = { shape: 'one-way' as const, turn: null };
  if (line.length < 3) return oneWay;
  const { points, at } = measure(line, line[0]);
  const total = at[at.length - 1];
  if (total < 4 * CLOSED_M || metresBetween(points[0], points[points.length - 1]) > CLOSED_M) return oneWay;
  const step = Math.max(Math.min(SAMPLE_M, total / 60), total / MAX_SAMPLES);
  const samples = sampleLine({ points, at }, 0, step);
  const passesOf = passFinder(samples, step, [total]);
  const pairs = samples.flatMap((sample) => {
    const back = passesOf(sample).filter((pass) => pass.opposite);
    if (back.length === 0) return [];
    // Of several passes the one that mirrors this one: as far from the end as this is from the start.
    const mirror = total - sample.at;
    const other = back.reduce(
      (best, pass) => (Math.abs(pass.sample.at - mirror) < Math.abs(best.sample.at - mirror) ? pass : best),
      back[0]
    ).sample;
    return [{ apart: Math.abs(other.at - sample.at), middle: (other.at + sample.at) / 2 }];
  });
  if (pairs.length / samples.length < RETRACED_SHARE) return { shape: 'loop', turn: null };
  // The passes next to the turn tell it best: a detour on one of the two ways shifts only those before it.
  const nearest = pairs.sort((a, b) => a.apart - b.apart).slice(0, Math.max(1, Math.ceil(pairs.length / 4)));
  const middle = nearest.map((pair) => pair.middle).sort((a, b) => a - b)[Math.floor(nearest.length / 2)];
  const vertex = at.reduce(
    (best, metres, i) => (Math.abs(metres - middle) < Math.abs(at[best] - middle) ? i : best),
    0
  );
  return { shape: 'out-and-back', turn: line[vertex] };
}
