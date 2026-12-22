export interface PixelPoint {
  x: number;
  y: number;
}

export interface LineArrow extends PixelPoint {
  /** Degrees clockwise from pointing right on the screen. */
  angle: number;
}

/** Points closer than this say nothing about a line's direction at the zoom it is drawn at. */
const MIN_STEP_PX = 2;
/** How far a corner may reach out, as a multiple of the offset, before it is cut. */
const MITER_LIMIT = 2;

const lengthOf = (a: PixelPoint, b: PixelPoint) => Math.hypot(b.x - a.x, b.y - a.y);

function thinned(line: readonly PixelPoint[]): PixelPoint[] {
  const kept = [line[0]];
  for (const point of line.slice(1, -1)) if (lengthOf(kept[kept.length - 1], point) >= MIN_STEP_PX) kept.push(point);
  const last = line[line.length - 1];
  if (kept.length > 1 && lengthOf(kept[kept.length - 1], last) < MIN_STEP_PX) kept.pop();
  kept.push(last);
  return kept;
}

/**
 * A line moved sideways on the screen (y down), to the right of its direction for a
 * positive offset: what a GL map's line-offset does, for the one that has none.
 */
export function offsetLine(line: readonly PixelPoint[], offset: number): PixelPoint[] {
  if (offset === 0 || line.length < 2) return [...line];
  const points = thinned(line);
  const normals = points.slice(1).map((point, i) => {
    const length = lengthOf(points[i], point) || 1;
    return { x: -(point.y - points[i].y) / length, y: (point.x - points[i].x) / length };
  });
  return points.map((point, i) => {
    const before = normals[Math.max(i - 1, 0)];
    const after = normals[Math.min(i, normals.length - 1)];
    const x = before.x + after.x;
    const y = before.y + after.y;
    const length = Math.hypot(x, y);
    if (length < 0.01) return { x: point.x + after.x * offset, y: point.y + after.y * offset };
    const reach = Math.min(2 / length, MITER_LIMIT) * offset;
    return { x: point.x + (x / length) * reach, y: point.y + (y / length) * reach };
  });
}

/** Arrows along a line, one every `spacing` pixels from half a step in, where `visible` wants them. */
export function arrowsAlong(
  line: readonly PixelPoint[],
  spacing: number,
  visible: (point: PixelPoint) => boolean
): LineArrow[] {
  const arrows: LineArrow[] = [];
  let next = spacing / 2;
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    const [from, to] = [line[i - 1], line[i]];
    const length = lengthOf(from, to);
    for (; next < walked + length; next += spacing) {
      const share = (next - walked) / length;
      const point = { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
      if (visible(point)) arrows.push({ ...point, angle: (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI });
    }
    walked += length;
  }
  return arrows;
}
