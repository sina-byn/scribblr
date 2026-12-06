import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { DrawingPad } from './components/drawing-pad.tsx';
import { Icon } from './components/icon.tsx';
import { RangeField } from './components/range-field.tsx';
import { SignaturePreview } from './components/signature-preview.tsx';
import { ThemePicker } from './components/theme-picker.tsx';
import { useSignature } from './hooks/use-signature.ts';
import {
  createFrames,
  createInkPaths,
  fitBounds,
  getTiming,
  parseDocument,
} from './lib/signature.ts';
import type { Bounds, InkPath } from './lib/signature.ts';
import { download, exportSvg } from './lib/svg-export.ts';
import { SITE_DESCRIPTION } from './lib/site.ts';

const COLORS = [
  { color: '#222522', name: 'Graphite' },
  { color: '#305749', name: 'Forest' },
  { color: '#304b78', name: 'Midnight blue' },
  { color: '#9b4e3c', name: 'Terracotta' },
  { color: '#ffffff', name: 'White' },
];

export default function App() {
  const { document: signature, redo, inputEpoch, dispatch } = useSignature();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [copiedMarkup, setCopiedMarkup] = useState('');
  const [measurement, setMeasurement] = useState<{
    paths: InkPath[];
    bounds: Bounds | null;
  } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const paths = useMemo(
    () => createInkPaths({ strokes: signature.strokes, ink: signature.ink }),
    [signature.strokes, signature.ink],
  );
  const frames = useMemo(
    () =>
      createFrames({
        strokes: signature.strokes,
        ink: signature.ink,
        playback: signature.playback,
      }),
    [signature.strokes, signature.ink, signature.playback],
  );
  const bounds = measurement?.paths === paths ? measurement.bounds : null;
  const svgId = `scribblr-${useId().replaceAll(/[^\w-]/g, '-')}`;
  const animatedSvg = useMemo(
    () => (bounds ? exportSvg(signature, paths, bounds, frames, svgId) : ''),
    [signature, paths, bounds, frames, svgId],
  );
  const timing = getTiming(signature);
  const crop = bounds ? fitBounds(bounds, signature.padding) : null;
  const points = signature.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0);
  const fileSize = new TextEncoder().encode(animatedSvg).byteLength;
  const copied = !!animatedSvg && copiedMarkup === animatedSvg;

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), 6000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const measureRef = useCallback(
    (element: SVGGElement | null) => {
      if (!element) return;
      if (!paths.length) {
        setMeasurement({ paths, bounds: null });
        return;
      }
      const { x, y, width, height } = element.getBBox();
      setMeasurement({ paths, bounds: { x, y, width, height } });
    },
    [paths],
  );

  function feedback(message: string) {
    setError('');
    setNotice(message);
  }

  async function loadProject(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 3_000_000) throw new Error('This project is too large (3 MB maximum).');
      const loaded = parseDocument(await file.text());
      dispatch({ type: 'load', document: loaded });
      feedback(`Opened ${file.name}. Your signature is ready to edit.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open this project.');
    }
  }

  async function copySvg() {
    if (!bounds) return;
    try {
      await navigator.clipboard.writeText(
        exportSvg(signature, paths, bounds, frames, `scribblr-${crypto.randomUUID()}`),
      );
      setCopiedMarkup(animatedSvg);
      feedback('Animated SVG copied. Paste it into your website markup.');
    } catch {
      setError('Clipboard access is unavailable. Download the SVG instead.');
    }
  }

  function saveSvg(animated: boolean) {
    if (!bounds) return;
    const markup = exportSvg(
      signature,
      paths,
      bounds,
      animated ? frames : null,
      `scribblr-${crypto.randomUUID()}`,
    );
    download(
      markup,
      animated ? 'signature.svg' : 'signature-static.svg',
      'image/svg+xml;charset=utf-8',
    );
    feedback(`${animated ? 'Animated' : 'Static'} SVG downloaded, fitted to your ink.`);
  }

  return (
    <div className='app-shell'>
      <header className='site-header'>
        <a className='wordmark' href='./' aria-label='Scribblr home'>
          <svg viewBox='0 0 36 30' aria-hidden='true'>
            <path d='M3 23C10 10 17 1 19 4c3 4-16 24-9 22C17 24 23 3 26 6s-8 19-3 17l10-7' />
          </svg>
          scribblr
        </a>
        <div className='header-actions'>
          <span className='local-badge'>
            <span />
            Made in your browser
          </span>
          <ThemePicker />
          <button
            className='text-button'
            aria-label='Open project'
            onClick={() => fileInput.current?.click()}
          >
            <Icon name='upload' size={15} />
            <span className='open-project-label'>Open project</span>
          </button>
        </div>
        <input
          ref={fileInput}
          type='file'
          accept='.json,application/json'
          hidden
          aria-label='Open Scribblr JSON project'
          onChange={loadProject}
        />
      </header>

      <main>
        <div className='intro'>
          <div className='intro-label'>
            <span className='tiny-star'>✳</span>A LITTLE INK. A LOT OF YOU.
          </div>
          <h1>
            A signature with
            <br />
            <em>a life of its own.</em>
          </h1>
          <p>{SITE_DESCRIPTION}</p>
        </div>

        <div className='editor-layout'>
          <div className='workspace'>
            <section className='drawing-section' aria-labelledby='drawing-heading'>
              <div className='section-heading'>
                <div>
                  <span className='eyebrow'>01 / MAKE IT YOURS</span>
                  <h2 id='drawing-heading'>A blank page, your handwriting.</h2>
                </div>
                <span className='pill'>FREEHAND</span>
              </div>
              <DrawingPad
                key={inputEpoch}
                paths={paths}
                ink={signature.ink}
                measureRef={measureRef}
                onStroke={stroke => {
                  dispatch({ type: 'stroke', stroke });
                  setError('');
                }}
                onError={setError}
              />
              <div className='canvas-toolbar'>
                <span className='canvas-meta'>
                  <span className='status-dot' />
                  {signature.strokes.length
                    ? `${signature.strokes.length} ${signature.strokes.length === 1 ? 'stroke' : 'strokes'} · ${points.toLocaleString()} ${points === 1 ? 'point' : 'points'}`
                    : 'Ready when you are'}
                </span>
                <div className='tool-actions'>
                  <button
                    className='icon-button'
                    aria-label='Undo last stroke'
                    title='Undo last stroke'
                    disabled={!paths.length}
                    onClick={() => dispatch({ type: 'undo' })}
                  >
                    <Icon name='undo' size={16} />
                  </button>
                  <button
                    className='icon-button'
                    aria-label='Redo last stroke'
                    title='Redo last stroke'
                    disabled={!redo.length}
                    onClick={() => dispatch({ type: 'redo' })}
                  >
                    <Icon name='redo' size={16} />
                  </button>
                  <span className='toolbar-divider' />
                  <button
                    className='text-button clear-button'
                    disabled={!paths.length}
                    onClick={() => dispatch({ type: 'clear' })}
                  >
                    <Icon name='clear' size={15} />
                    Clear
                  </button>
                </div>
              </div>
            </section>

            <SignaturePreview
              color={signature.ink.color}
              markup={animatedSvg}
              cycle={timing.cycle}
              loop={signature.playback.loop}
              empty={!animatedSvg}
            />
            <div className='privacy-note'>
              <Icon name='check' size={14} />
              <span>Your handwriting stays here. Everything happens in your browser.</span>
            </div>
          </div>

          <aside className='settings-panel' aria-label='Signature settings'>
            <div className='settings-intro'>
              <span className='eyebrow'>THE DETAILS</span>
              <h2>Find your flow.</h2>
            </div>
            <section className='settings-group' aria-labelledby='ink-heading'>
              <h3 id='ink-heading'>Ink & stroke</h3>
              <div className='field-label'>
                <span>Ink color</span>
                <span className='color-value'>{signature.ink.color.toUpperCase()}</span>
              </div>
              <div className='color-swatches'>
                {COLORS.map(({ color, name }) => (
                  <button
                    key={color}
                    className={`color-swatch${signature.ink.color === color ? ' selected' : ''}`}
                    aria-label={`${name} ink`}
                    aria-pressed={signature.ink.color === color}
                    onClick={() => dispatch({ type: 'ink', ink: { color } })}
                  >
                    <span className='swatch-color' style={{ backgroundColor: color }}>
                      {signature.ink.color === color && <Icon name='check' size={16} />}
                    </span>
                  </button>
                ))}
                <label className='custom-color' title='Choose a custom ink color'>
                  <span aria-hidden='true'>
                    <Icon name='plus' size={16} />
                  </span>
                  <input
                    type='color'
                    aria-label='Custom ink color'
                    value={signature.ink.color}
                    onChange={event =>
                      dispatch({ type: 'ink', ink: { color: event.target.value } })
                    }
                  />
                </label>
              </div>
              <RangeField
                label='Pen size'
                min={1}
                max={24}
                step={0.5}
                value={signature.ink.size}
                display={`${signature.ink.size} px`}
                onChange={size => dispatch({ type: 'ink', ink: { size } })}
              />
              <RangeField
                label='Smoothing'
                min={0}
                max={1}
                step={0.05}
                value={signature.ink.smoothing}
                display={`${Math.round(signature.ink.smoothing * 100)}%`}
                onChange={smoothing => dispatch({ type: 'ink', ink: { smoothing } })}
              />
            </section>

            <section className='settings-group' aria-labelledby='motion-heading'>
              <h3 id='motion-heading'>A little motion</h3>
              <div className='segmented-control' role='group' aria-label='Playback timing'>
                <button
                  aria-pressed={signature.playback.timing === 'custom'}
                  onClick={() => dispatch({ type: 'playback', playback: { timing: 'custom' } })}
                >
                  Set duration
                </button>
                <button
                  aria-pressed={signature.playback.timing === 'recorded'}
                  onClick={() => dispatch({ type: 'playback', playback: { timing: 'recorded' } })}
                >
                  As drawn
                </button>
              </div>
              <RangeField
                label='Drawing duration'
                min={500}
                max={15000}
                step={100}
                value={signature.playback.duration}
                disabled={signature.playback.timing === 'recorded'}
                display={`${(timing.duration / 1000).toFixed(1)} s`}
                onChange={duration => dispatch({ type: 'playback', playback: { duration } })}
              />
              <RangeField
                label='Pause between loops'
                min={0}
                max={10000}
                step={100}
                value={signature.playback.pause}
                display={`${(signature.playback.pause / 1000).toFixed(1)} s`}
                onChange={pause => dispatch({ type: 'playback', playback: { pause } })}
              />
              <label className='toggle-field'>
                <span>Keep it looping</span>
                <input
                  type='checkbox'
                  checked={signature.playback.loop}
                  onChange={event =>
                    dispatch({ type: 'playback', playback: { loop: event.target.checked } })
                  }
                />
                <span className='toggle-track' aria-hidden='true' />
              </label>
            </section>

            <section className='settings-group crop-group' aria-labelledby='crop-heading'>
              <h3 id='crop-heading'>
                <Icon name='crop' size={15} />A perfect fit
              </h3>
              <p className='helper-text'>
                Automatically cropped to your ink. Only add space if you want it.
              </p>
              <RangeField
                label='Export padding'
                min={0}
                max={64}
                value={signature.padding}
                display={`${signature.padding} px`}
                onChange={padding => dispatch({ type: 'padding', padding })}
              />
              <div className='crop-readout'>
                <span>SVG dimensions</span>
                <strong data-testid='export-dimensions'>
                  {crop ? `${Math.ceil(crop.width)} × ${Math.ceil(crop.height)}` : '— × —'}
                </strong>
              </div>
            </section>

            <div className='export-actions'>
              <button
                className='primary-button'
                disabled={!animatedSvg}
                onClick={() => saveSvg(true)}
              >
                <Icon name='download' />
                Download animated SVG
                <Icon name='arrow' size={16} />
              </button>
              <div className='secondary-actions'>
                <button disabled={!animatedSvg} onClick={() => saveSvg(false)}>
                  Static SVG
                </button>
                <button disabled={!animatedSvg} onClick={copySvg}>
                  <Icon name={copied ? 'check' : 'copy'} size={14} />
                  {copied ? 'Copied' : 'Copy SVG'}
                </button>
              </div>
              <p className='export-caption'>
                {animatedSvg ? `${Math.max(1, Math.round(fileSize / 1024))} KB · ` : ''}Transparent.
                Scalable. Ready for the web.
              </p>
              <button
                className='save-project text-button'
                onClick={() => {
                  download(
                    JSON.stringify(signature, null, 2),
                    'signature.scribblr.json',
                    'application/json',
                  );
                  feedback('Project saved. Open it later to keep editing.');
                }}
              >
                <Icon name='download' size={14} />
                Save editable project
              </button>
            </div>
          </aside>
        </div>

        <div className='feedback-area' aria-live='polite'>
          {error ? (
            <p className='feedback error' role='alert'>
              {error}
            </p>
          ) : notice ? (
            <p className='feedback'>{notice}</p>
          ) : null}
        </div>
        <section className='how-it-works' aria-label='How Scribblr works'>
          <p>
            A small detail.
            <br />
            <em>A lasting impression.</em>
          </p>
          <div>
            <span>01</span>
            <strong>Write it your way.</strong>
            <p>A signature, a flourish, a little hello. Your hand makes it yours.</p>
          </div>
          <div>
            <span>02</span>
            <strong>Give it a rhythm.</strong>
            <p>Keep your natural pace or set a new one. Watch your ink come alive.</p>
          </div>
          <div>
            <span>03</span>
            <strong>Make yourself at home.</strong>
            <p>A neatly cropped SVG for your portfolio, website, or next big thing.</p>
          </div>
        </section>
      </main>
      <footer className='site-footer'>
        <span className='footer-wordmark'>scribblr</span>
        <span>A personal touch, made simple.</span>
        <nav className='footer-links' aria-label='Project links'>
          <a href='https://github.com/sina-byn/scribblr' target='_blank' rel='noreferrer'>
            GitHub <span aria-hidden='true'>↗</span>
          </a>
          <a
            href='https://github.com/steveruizok/perfect-freehand'
            target='_blank'
            rel='noreferrer'
          >
            Built with perfect-freehand <span aria-hidden='true'>↗</span>
          </a>
        </nav>
      </footer>
    </div>
  );
}
