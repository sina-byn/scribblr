import { fitBounds, getTiming, number } from './signature.ts';
import type { Bounds, Frame, InkPath, SignatureDocument } from './signature.ts';

const NS = 'http://www.w3.org/2000/svg';

export function animationValues(frames: Frame[], cycle: number) {
  const values: Frame[] = [{ time: 0, d: 'M0,0' }];
  for (const frame of frames) {
    const time = Number(Math.min(1, Math.max(0, frame.time / cycle)).toFixed(7));
    const next = { time, d: frame.d || 'M0,0' };
    if (values.at(-1)!.time === time) values[values.length - 1] = next;
    else values.push(next);
  }
  if (values.at(-1)!.time !== 1) values.push({ time: 1, d: values.at(-1)!.d });
  return {
    keyTimes: values.map(frame => frame.time).join(';'),
    values: values.map(frame => frame.d).join(';'),
  };
}

export function exportSvg(
  document: SignatureDocument,
  paths: InkPath[],
  bounds: Bounds,
  frames: Frame[][] | null,
  prefix: string,
) {
  if (!/^[a-zA-Z][\w-]*$/.test(prefix)) throw new Error('Invalid SVG identifier.');
  if (!/^#[\da-f]{6}$/i.test(document.ink.color)) throw new Error('Invalid ink color.');
  const box = fitBounds(bounds, document.padding);
  const viewBox = [box.x, box.y, box.width, box.height].map(number).join(' ');
  const staticInk = paths.map(path => `<path d="${path.d}"/>`).join('');
  let content = staticInk;
  if (frames) {
    const timing = getTiming(document);
    const definitions = paths
      .map(
        (path, i) =>
          `<clipPath id="${prefix}-clip-${i}" clipPathUnits="userSpaceOnUse"><path d="${path.d}"/></clipPath>`,
      )
      .join('');
    const animated = paths
      .map((path, i) => {
        const animation = animationValues(frames[i], timing.cycle);
        return `<g clip-path="url(#${prefix}-clip-${i})"><path d="${path.d}"><animate attributeName="d" calcMode="discrete" dur="${number(timing.cycle)}ms" repeatCount="${document.playback.loop ? 'indefinite' : '1'}" fill="freeze" keyTimes="${animation.keyTimes}" values="${animation.values}"/></path></g>`;
      })
      .join('');
    content = `<defs>${definitions}</defs><style>#${prefix} .still{display:none}@media(prefers-reduced-motion:reduce){#${prefix} .moving{display:none}#${prefix} .still{display:inline}}</style><g class="moving">${animated}</g><g class="still">${staticInk}</g>`;
  }
  return `<svg xmlns="${NS}" id="${prefix}" width="${number(box.width)}" height="${number(box.height)}" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet" fill="${document.ink.color}" role="img" aria-labelledby="${prefix}-title"><title id="${prefix}-title">Handwritten signature</title>${content}</svg>`;
}

export function download(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Keep the object URL alive until the browser has accepted the download.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
