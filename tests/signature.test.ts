import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDocument,
  createFrames,
  createInkPaths,
  fitBounds,
  getTiming,
  outlineToPath,
  parseDocument,
  prefixAt,
  strokePath,
} from '../src/lib/signature.ts';
import type { Point, SignatureDocument, Stroke } from '../src/lib/signature.ts';
import { animationValues, exportSvg } from '../src/lib/svg-export.ts';
import { signatureReducer } from '../src/hooks/use-signature.ts';

function fixture(): SignatureDocument {
  const document = createDocument();
  document.strokes = [
    {
      id: 'one',
      device: 'pen',
      points: [
        [100, 100, 0.2, 0],
        [130, 80, 0.7, 100],
        [160, 110, 0.8, 200],
        [190, 100, 0.3, 300],
      ],
    },
    {
      id: 'two',
      device: 'mouse',
      points: [
        [210, 110, 0.5, 600],
        [230, 100, 0.5, 700],
        [250, 90, 0.5, 800],
      ],
    },
  ];
  return document;
}

test('the documented outline renderer emits complete Q and T commands', () => {
  const d = outlineToPath([
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ]);
  assert.match(d, /^M0,0Q10,0 10,5T5,10 Z$/);
  assert.equal(outlineToPath([]), '');
});

test('single points produce visible ink', () => {
  const document = createDocument();
  const stroke: Stroke = { id: 'dot', device: 'mouse', points: [[40, 50, 0.5, 0]] };
  assert.ok(strokePath(stroke, document.ink).length > 20);
});

test('stylus pressure changes rendered geometry, including zero pressure', () => {
  const document = fixture();
  const stroke = document.strokes[0];
  const light = strokePath(
    stroke,
    document.ink,
    stroke.points.map(p => [p[0], p[1], 0, p[3]]),
  );
  const heavy = strokePath(
    stroke,
    document.ink,
    stroke.points.map(p => [p[0], p[1], 1, p[3]]),
  );
  assert.notEqual(light, heavy);
});

test('crop includes negative coordinates and only the requested padding', () => {
  const bounds = { x: -12.1234, y: -8.113, width: 100.123, height: 50.456 };
  const tight = fitBounds(bounds, 0);
  const padded = fitBounds(bounds, 5);
  assert.ok(tight.x <= bounds.x && tight.y <= bounds.y);
  assert.ok(tight.x + tight.width >= bounds.x + bounds.width);
  assert.ok(tight.y + tight.height >= bounds.y + bounds.height);
  assert.ok(Math.abs(padded.width - tight.width - 10) < 0.001);
  assert.ok(Math.abs(padded.height - tight.height - 10) < 0.001);
});

test('empty geometry and degenerate bounds remain finite', () => {
  assert.deepEqual(createInkPaths(createDocument()), []);
  const box = fitBounds({ x: 0, y: 0, width: 0, height: 0 }, 0);
  assert.equal(box.width, 0.01);
  assert.equal(box.height, 0.01);
});

test('prefix sampling interpolates location and pressure without future points', () => {
  const points: Point[] = [
    [0, 0, 0, 0],
    [10, 20, 1, 100],
    [30, 20, 0.5, 200],
  ];
  assert.deepEqual(prefixAt(points, 50), [
    [0, 0, 0, 0],
    [5, 10, 0.5, 50],
  ]);
  assert.deepEqual(prefixAt(points, 200), points);
});

test('timing normalizes a nonzero first timestamp and preserves pen-lift gaps', () => {
  const document = fixture();
  document.strokes.forEach(stroke => stroke.points.forEach(point => (point[3] += 400)));
  const timing = getTiming(document);
  assert.equal(timing.first, 400);
  assert.equal(timing.sourceDuration, 800);
  const frames = createFrames(document);
  assert.equal(frames[0][0].time, 0);
  assert.equal(frames[1][0].time, 2625);
  assert.equal(frames[1].at(-1)!.time, 3500);
  assert.equal(timing.cycle, 4500);
});

test('recorded timing retains the actual duration', () => {
  const document = fixture();
  document.playback.timing = 'recorded';
  assert.equal(getTiming(document).duration, 800);
  assert.equal(createFrames(document)[1][0].time, 600);
});

test('animation finishes with exactly the same paths as static export', () => {
  const document = fixture();
  const paths = createInkPaths(document);
  const frames = createFrames(document);
  frames.forEach((stroke, index) => assert.equal(stroke.at(-1)!.d, paths[index].d));
});

test('zero-duration dots and zero loop pause have valid increasing key times', () => {
  const document = createDocument();
  document.strokes = [
    {
      id: 'dot',
      device: 'touch',
      points: [
        [20, 20, 0.5, 0],
        [20, 20, 0.5, 0],
      ],
    },
  ];
  document.playback.pause = 0;
  const timing = getTiming(document);
  const animation = animationValues(createFrames(document)[0], timing.cycle);
  const keys = animation.keyTimes.split(';').map(Number);
  assert.equal(keys[0], 0);
  assert.equal(keys.at(-1), 1);
  assert.equal(keys.length, animation.values.split(';').length);
  assert.ok(keys.every((key, i) => i === 0 || key > keys[i - 1]));
});

test('animated SVG carries native playback, independent IDs, crop, and reduced motion', () => {
  const document = fixture();
  const paths = createInkPaths(document);
  const frames = createFrames(document);
  const bounds = { x: 95, y: 75, width: 160, height: 40 };
  const animated = exportSvg(document, paths, bounds, frames, 'test-one');
  assert.match(animated, /viewBox="95 75 160 40"/);
  assert.match(animated, /width="160" height="40"/);
  assert.match(animated, /attributeName="d" calcMode="discrete"/);
  assert.match(animated, /repeatCount="indefinite"/);
  assert.match(animated, /prefers-reduced-motion:reduce/);
  assert.match(animated, /clipPathUnits="userSpaceOnUse"/);
  assert.doesNotMatch(animated, /<script|https?:\/\/(?!www.w3.org)/);
  const staticSvg = exportSvg(document, paths, bounds, null, 'test-two');
  assert.doesNotMatch(staticSvg, /<animate|<clipPath/);
  assert.match(staticSvg, /id="test-two"/);
});

test('non-looping export freezes at the completed signature', () => {
  const document = fixture();
  document.playback.loop = false;
  const svg = exportSvg(
    document,
    createInkPaths(document),
    { x: 0, y: 0, width: 200, height: 40 },
    createFrames(document),
    'once',
  );
  assert.match(svg, /repeatCount="1" fill="freeze"/);
});

test('a saved project round-trips with all points and settings', () => {
  const document = fixture();
  document.padding = 14;
  assert.deepEqual(parseDocument(JSON.stringify(document)), document);
});

test('invalid project data is rejected before it reaches SVG generation', () => {
  const invalid = [
    { ...fixture(), version: 2 },
    { ...fixture(), padding: -1 },
    { ...fixture(), ink: { ...fixture().ink, color: '"/><script/>' } },
    { ...fixture(), playback: { ...fixture().playback, timing: ['custom'] } },
    { ...fixture(), strokes: [{ ...fixture().strokes[0], device: ['pen'] }] },
    { ...fixture(), strokes: [fixture().strokes[0], fixture().strokes[0]] },
    {
      ...fixture(),
      strokes: [
        {
          id: 'invalid',
          device: 'mouse',
          points: [
            [0, 0, 0.5, 20],
            [10, 10, 0.5, 10],
          ],
        },
      ],
    },
    { ...fixture(), strokes: [{ id: 'invalid', device: 'mouse', points: [[0, 0, 2, 0]] }] },
  ];
  invalid.forEach(document => assert.throws(() => parseDocument(JSON.stringify(document))));
  assert.throws(() => parseDocument('{broken'));
  assert.throws(() => parseDocument(' '.repeat(3_000_001)));
});

test('import limits bound points, stroke count, and timeline duration', () => {
  assert.throws(() =>
    parseDocument(
      JSON.stringify({
        ...fixture(),
        strokes: Array.from({ length: 201 }, (_, i) => ({
          id: `s${i}`,
          device: 'mouse',
          points: [[0, 0, 0.5, i]],
        })),
      }),
    ),
  );
  assert.throws(() =>
    parseDocument(
      JSON.stringify({
        ...fixture(),
        strokes: [
          {
            id: 'big',
            device: 'mouse',
            points: Array.from({ length: 20001 }, () => [0, 0, 0.5, 0]),
          },
        ],
      }),
    ),
  );
  assert.throws(() =>
    parseDocument(
      JSON.stringify({
        ...fixture(),
        strokes: [{ id: 'late', device: 'pen', points: [[0, 0, 0.5, 600001]] }],
      }),
    ),
  );
});

test('undo, redo, and new strokes retain valid history', () => {
  const document = fixture();
  const initial = { document, redo: [] as Stroke[], inputEpoch: 0 };
  const undone = signatureReducer(initial, { type: 'undo' });
  assert.equal(undone.document.strokes.length, 1);
  assert.equal(undone.redo.length, 1);
  const redone = signatureReducer(undone, { type: 'redo' });
  assert.deepEqual(redone.document, document);
  const branched = signatureReducer(undone, {
    type: 'stroke',
    stroke: { id: 'new', device: 'mouse', points: [[200, 50, 0.5, 900]] },
  });
  assert.equal(branched.redo.length, 0);
  const cleared = signatureReducer(branched, { type: 'clear' });
  assert.equal(cleared.document.strokes.length, 0);
  assert.deepEqual(cleared.document.ink, document.ink);
});

test('editable imports discard unknown properties', () => {
  const parsed = parseDocument(
    JSON.stringify({ ...fixture(), script: 'unexpected', ink: { ...fixture().ink, style: 'bad' } }),
  );
  assert.equal('script' in parsed, false);
  assert.equal('style' in parsed.ink, false);
});

test('dense signatures keep original data and adapt animation size', () => {
  const document = createDocument();
  document.strokes = [
    {
      id: 'dense',
      device: 'pen',
      points: Array.from(
        { length: 5000 },
        (_, i) =>
          [100 + i / 40, 150 + 40 * Math.sin(i / 15), 0.4 + 0.2 * Math.sin(i / 50), i] as Point,
      ),
    },
  ];
  const original = JSON.stringify(document);
  const frames = createFrames(document);
  const paths = createInkPaths(document);
  const svg = exportSvg(
    document,
    paths,
    { x: 90, y: 100, width: 140, height: 100 },
    frames,
    'dense',
  );
  assert.ok(svg.length < 2_000_000);
  assert.equal(frames[0].at(-1)!.d, paths[0].d);
  assert.equal(JSON.stringify(document), original);
});
