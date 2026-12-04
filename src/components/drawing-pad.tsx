import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { CANVAS, MAX_POINTS, MAX_STROKES, isLightInk, strokePath } from '../lib/signature.ts';
import type { InkPath, InkSettings, Point, Stroke } from '../lib/signature.ts';

type Props = {
  paths: InkPath[];
  ink: InkSettings;
  onStroke: (stroke: Stroke) => void;
  onError: (message: string) => void;
  measureRef: (element: SVGGElement | null) => void;
};

export function DrawingPad({ paths, ink, onStroke, onError, measureRef }: Props) {
  const [current, setCurrent] = useState<Stroke | null>(null);
  const active = useRef<{ pointer: number; stroke: Stroke; start: number; offset: number } | null>(
    null,
  );
  const lastEnd = useRef<number | null>(null);
  const totalPoints = paths.reduce((sum, path) => sum + path.stroke.points.length, 0);

  function point(event: PointerEvent<SVGSVGElement>, start: number, offset: number): Point | null {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return null;
    const location = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return [
      location.x,
      location.y,
      event.pointerType === 'pen' ? event.pressure : 0.5,
      offset + Math.max(0, event.timeStamp - start),
    ];
  }

  function down(event: PointerEvent<SVGSVGElement>) {
    if (active.current || !event.isPrimary || event.button !== 0) return;
    if (paths.length >= MAX_STROKES || totalPoints >= MAX_POINTS) {
      onError(
        'This signature has reached its drawing limit. Save it or clear the pad to start again.',
      );
      return;
    }
    const now = performance.now();
    const previousTime = paths.at(-1)?.stroke.points.at(-1)?.[3] ?? 0;
    const offset = previousTime + (lastEnd.current === null ? 0 : now - lastEnd.current);
    if (offset >= 599_000) {
      onError('This recording is full. Save it or clear the pad to start again.');
      return;
    }
    const first = point(event, event.timeStamp, offset);
    if (!first) return;
    const device =
      event.pointerType === 'pen' ? 'pen' : event.pointerType === 'touch' ? 'touch' : 'mouse';
    const stroke: Stroke = { id: crypto.randomUUID(), device, points: [first] };
    event.currentTarget.setPointerCapture(event.pointerId);
    active.current = { pointer: event.pointerId, stroke, start: event.timeStamp, offset };
    setCurrent(stroke);
  }

  function append(event: PointerEvent<SVGSVGElement>, force = false) {
    const drawing = active.current;
    if (!drawing || drawing.pointer !== event.pointerId) return;
    if (totalPoints + drawing.stroke.points.length >= MAX_POINTS) return;
    const next = point(event, drawing.start, drawing.offset);
    if (!next || next[3] > 600_000) return;
    const previous = drawing.stroke.points.at(-1)!;
    const pressureChanged = drawing.stroke.device === 'pen' && next[2] !== previous[2];
    if (
      !force &&
      !pressureChanged &&
      Math.hypot(next[0] - previous[0], next[1] - previous[1]) < 0.15
    )
      return;
    drawing.stroke = { ...drawing.stroke, points: [...drawing.stroke.points, next] };
    setCurrent(drawing.stroke);
  }

  function finish(event: PointerEvent<SVGSVGElement>, includeEndpoint: boolean) {
    if (!active.current || active.current.pointer !== event.pointerId) return;
    if (includeEndpoint) append(event, true);
    const stroke = active.current.stroke;
    active.current = null;
    lastEnd.current = performance.now();
    setCurrent(null);
    onStroke(stroke);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }

  return (
    <div className={`drawing-surface${isLightInk(ink.color) ? ' light-ink' : ''}`}>
      <div
        className={`pad-placeholder${paths.length || current ? ' has-ink' : ''}`}
        aria-hidden='true'
      >
        <span>Make your mark.</span>
        <p>Draw your signature with a mouse, touch, or pen.</p>
      </div>
      <svg
        className='drawing-pad'
        viewBox={`0 0 ${CANVAS.width} ${CANVAS.height}`}
        role='img'
        aria-label='Signature drawing pad. Draw with a mouse, touch, or stylus.'
        onPointerDown={down}
        onPointerMove={append}
        onPointerUp={event => finish(event, true)}
        onPointerCancel={event => finish(event, false)}
        onLostPointerCapture={event => finish(event, false)}
      >
        <g ref={measureRef} fill={ink.color}>
          {paths.map(path => (
            <path key={path.stroke.id} d={path.d} />
          ))}
        </g>
        {current && <path d={strokePath(current, ink, current.points, false)} fill={ink.color} />}
      </svg>
      <div className='writing-guide' aria-hidden='true'>
        <span>sign here</span>
      </div>
    </div>
  );
}
