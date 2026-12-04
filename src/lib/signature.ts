import { getStroke } from 'perfect-freehand';
import simplify from 'simplify-js';

export type Point = [x: number, y: number, pressure: number, timeMs: number];
export type Stroke = { id: string; device: 'mouse' | 'touch' | 'pen'; points: Point[] };
export type InkSettings = { color: string; size: number; smoothing: number };
export type PlaybackSettings = {
  timing: 'custom' | 'recorded';
  duration: number;
  pause: number;
  loop: boolean;
};
export type SignatureDocument = {
  version: 1;
  strokes: Stroke[];
  ink: InkSettings;
  playback: PlaybackSettings;
  padding: number;
};
export type Bounds = { x: number; y: number; width: number; height: number };
export type InkPath = { stroke: Stroke; d: string };
export type Frame = { time: number; d: string };

export const CANVAS = { width: 800, height: 400 };
export const MAX_POINTS = 20_000;
export const MAX_STROKES = 200;
export const DEFAULT_INK: InkSettings = { color: '#222522', size: 5, smoothing: 0.5 };
export const DEFAULT_PLAYBACK: PlaybackSettings = {
  timing: 'custom',
  duration: 3500,
  pause: 1000,
  loop: true,
};

export function isLightInk(color: string): boolean {
  const red = parseInt(color.slice(1, 3), 16);
  const green = parseInt(color.slice(3, 5), 16);
  const blue = parseInt(color.slice(5, 7), 16);
  return (red * 0.2126 + green * 0.7152 + blue * 0.0722) / 255 > 0.78;
}

export function createDocument(): SignatureDocument {
  return {
    version: 1,
    strokes: [],
    ink: { ...DEFAULT_INK },
    playback: { ...DEFAULT_PLAYBACK },
    padding: 0,
  };
}

const average = (a: number, b: number) => (a + b) / 2;
export const number = (value: number) => String(Number(value.toFixed(2)));

// Based on perfect-freehand's documented SVG renderer. Q/T pairs must be complete.
export function outlineToPath(points: number[][]): string {
  if (points.length < 4) return '';
  // Remove redundant outline vertices, never the recorded pressure/timing data.
  // The tolerance is less than a tenth of one intrinsic SVG pixel.
  const simplified = simplify(
    points.map(([x, y]) => ({ x, y })),
    0.075,
    true,
  );
  if (simplified.length >= 4) points = simplified.map(({ x, y }) => [x, y]);
  const [a, b, c] = points;
  let d = `M${number(a[0])},${number(a[1])}Q${number(b[0])},${number(b[1])} ${number(average(b[0], c[0]))},${number(average(b[1], c[1]))}T`;
  for (let i = 2; i < points.length - 1; i++) {
    const [p, next] = [points[i], points[i + 1]];
    d += `${number(average(p[0], next[0]))},${number(average(p[1], next[1]))} `;
  }
  return `${d}Z`;
}

export function strokePath(
  stroke: Stroke,
  ink: InkSettings,
  points = stroke.points,
  last = true,
): string {
  return outlineToPath(
    getStroke(points, {
      size: ink.size,
      smoothing: ink.smoothing,
      streamline: 0.5,
      thinning: 0.5,
      simulatePressure: stroke.device !== 'pen',
      last,
    }),
  );
}

export function createInkPaths(document: Pick<SignatureDocument, 'strokes' | 'ink'>): InkPath[] {
  return document.strokes.map(stroke => ({ stroke, d: strokePath(stroke, document.ink) }));
}

export function fitBounds(bounds: Bounds, padding: number): Bounds {
  // Round outwards so serialization never clips the outermost fraction of ink.
  const x = Math.floor((bounds.x - padding) * 100) / 100;
  const y = Math.floor((bounds.y - padding) * 100) / 100;
  const right = Math.ceil((bounds.x + bounds.width + padding) * 100) / 100;
  const bottom = Math.ceil((bounds.y + bounds.height + padding) * 100) / 100;
  return { x, y, width: Math.max(0.01, right - x), height: Math.max(0.01, bottom - y) };
}

export function getTiming(document: Pick<SignatureDocument, 'strokes' | 'playback'>) {
  const first = document.strokes[0]?.points[0]?.[3] ?? 0;
  const last = document.strokes.at(-1)?.points.at(-1)?.[3] ?? first;
  const sourceDuration = Math.max(1, last - first);
  const duration =
    document.playback.timing === 'recorded'
      ? Math.max(100, last - first)
      : document.playback.duration;
  return { first, sourceDuration, duration, cycle: duration + document.playback.pause };
}

export function prefixAt(points: Point[], time: number): Point[] {
  const nextIndex = points.findIndex(point => point[3] > time);
  if (nextIndex === -1) return points;
  if (nextIndex === 0) return [points[0]];
  const prefix = points.slice(0, nextIndex);
  const previous = points[nextIndex - 1];
  const next = points[nextIndex];
  const fraction = (time - previous[3]) / (next[3] - previous[3]);
  if (fraction > 0) {
    prefix.push([
      previous[0] + (next[0] - previous[0]) * fraction,
      previous[1] + (next[1] - previous[1]) * fraction,
      previous[2] + (next[2] - previous[2]) * fraction,
      time,
    ]);
  }
  return prefix;
}

export function createFrames(
  document: Pick<SignatureDocument, 'strokes' | 'ink' | 'playback'>,
): Frame[][] {
  const timing = getTiming(document);
  const activeTime = document.strokes.reduce(
    (sum, stroke) => sum + Math.max(1, stroke.points.at(-1)![3] - stroke.points[0][3]),
    0,
  );
  // Bound work and file size. Each stroke is independent, so completed ink is never duplicated.
  const budget = Math.min(180, Math.max(24, Math.ceil((timing.duration / 1000) * 30)));
  return document.strokes.map(stroke => {
    const start = stroke.points[0][3];
    const end = stroke.points.at(-1)![3];
    const finalPath = strokePath(stroke, document.ink);
    const fraction = Math.max(1, end - start) / activeTime;
    // Allocate at most ~1.5 MB of full-path frames, plus the finished geometry.
    // Lower the sample rate for unusually detailed ink rather than freezing the editor.
    const sizeBudget = Math.max(
      1,
      Math.floor((1_500_000 * fraction) / Math.max(1, finalPath.length)),
    );
    const steps = Math.min(
      180,
      sizeBudget,
      Math.max(1, Math.round((budget * Math.max(1, end - start)) / activeTime)),
    );
    const frames: Frame[] = [];
    for (let i = 0; i <= steps; i++) {
      const time = start + ((end - start) * i) / steps;
      const frame = {
        time: ((time - timing.first) / timing.sourceDuration) * timing.duration,
        d:
          i === steps
            ? finalPath
            : strokePath(stroke, document.ink, prefixAt(stroke.points, time), false),
      };
      if (frames.at(-1)?.time === frame.time) frames[frames.length - 1] = frame;
      else frames.push(frame);
    }
    return frames;
  });
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function parseDocument(json: string): SignatureDocument {
  if (json.length > 3_000_000) throw new Error('This project is too large (3 MB maximum).');
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error('Choose a valid Scribblr JSON project.');
  }
  if (!record(value) || value.version !== 1)
    throw new Error('This project version is not supported.');
  const { strokes, ink, playback, padding } = value;
  if (!Array.isArray(strokes) || strokes.length > MAX_STROKES)
    throw new Error('A project can contain up to 200 strokes.');
  if (
    !record(ink) ||
    typeof ink.color !== 'string' ||
    !/^#[\da-f]{6}$/i.test(ink.color) ||
    !inRange(ink.size, 1, 24) ||
    !inRange(ink.smoothing, 0, 1)
  ) {
    throw new Error('The project has invalid ink settings.');
  }
  if (
    !record(playback) ||
    (playback.timing !== 'custom' && playback.timing !== 'recorded') ||
    !inRange(playback.duration, 500, 15_000) ||
    !inRange(playback.pause, 0, 10_000) ||
    typeof playback.loop !== 'boolean' ||
    !inRange(padding, 0, 64)
  ) {
    throw new Error('The project has invalid playback or padding settings.');
  }
  let count = 0;
  let previousTime = -Infinity;
  const ids = new Set<string>();
  const cleanStrokes: Stroke[] = strokes.map(stroke => {
    if (
      !record(stroke) ||
      typeof stroke.id !== 'string' ||
      !/^[\w-]{1,80}$/.test(stroke.id) ||
      ids.has(stroke.id) ||
      (stroke.device !== 'mouse' && stroke.device !== 'pen' && stroke.device !== 'touch') ||
      !Array.isArray(stroke.points) ||
      !stroke.points.length
    ) {
      throw new Error('The project contains an invalid stroke.');
    }
    ids.add(stroke.id);
    count += stroke.points.length;
    if (count > MAX_POINTS) throw new Error('A project can contain up to 20,000 points.');
    const points: Point[] = stroke.points.map(point => {
      if (
        !Array.isArray(point) ||
        point.length !== 4 ||
        !inRange(point[0], -100_000, 100_000) ||
        !inRange(point[1], -100_000, 100_000) ||
        !inRange(point[2], 0, 1) ||
        !inRange(point[3], 0, 600_000) ||
        point[3] < previousTime
      ) {
        throw new Error('The project contains invalid coordinates, pressure, or timing.');
      }
      previousTime = point[3];
      return [point[0], point[1], point[2], point[3]];
    });
    return { id: stroke.id, device: stroke.device as Stroke['device'], points };
  });
  // Reconstruct the schema; never pass unknown imported properties to renderers.
  return {
    version: 1,
    strokes: cleanStrokes,
    ink: { color: ink.color, size: ink.size, smoothing: ink.smoothing },
    playback: {
      timing: playback.timing as PlaybackSettings['timing'],
      duration: playback.duration,
      pause: playback.pause,
      loop: playback.loop,
    },
    padding,
  };
}
