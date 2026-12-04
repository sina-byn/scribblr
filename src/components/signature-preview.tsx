import { useEffect, useRef, useState } from 'react';
import { Icon } from './icon.tsx';
import { isLightInk } from '../lib/signature.ts';

type Props = { markup: string; cycle: number; loop: boolean; empty: boolean; color: string };

export function SignaturePreview({ markup, cycle, loop, empty, color }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [background, setBackground] = useState<{ color: string; dark: boolean } | null>(null);
  const dark = background?.color === color ? background.dark : isLightInk(color);
  const [reduced, setReduced] = useState(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const svg = container.current?.querySelector('svg');
    if (!svg) return;
    svg.pauseAnimations();
    svg.setCurrentTime(0);
    if (!reduced) svg.unpauseAnimations();
    setPlaying(!reduced);
    setElapsed(0);
  }, [markup, reduced]);

  useEffect(() => {
    if (!playing || empty || reduced) return;
    let frame = 0;
    let lastUpdate = 0;
    const tick = (now: number) => {
      const svg = container.current?.querySelector('svg');
      if (!svg) return;
      const time = svg.getCurrentTime() * 1000;
      if (now - lastUpdate >= 100) {
        setElapsed(loop ? time % cycle : Math.min(time, cycle));
        lastUpdate = now;
      }
      if (!loop && time >= cycle) {
        svg.pauseAnimations();
        setPlaying(false);
        setElapsed(cycle);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, empty, reduced, loop, cycle, markup]);

  function toggle() {
    const svg = container.current?.querySelector('svg');
    if (!svg) return;
    if (playing) svg.pauseAnimations();
    else {
      if (!loop && svg.getCurrentTime() * 1000 >= cycle) svg.setCurrentTime(0);
      svg.unpauseAnimations();
    }
    setPlaying(!playing);
  }

  function replay() {
    const svg = container.current?.querySelector('svg');
    if (!svg) return;
    svg.setCurrentTime(0);
    svg.unpauseAnimations();
    setElapsed(0);
    setPlaying(true);
  }

  return (
    <section className='preview-section' aria-labelledby='preview-heading'>
      <div className='section-heading'>
        <div>
          <span className='eyebrow'>02 / BRING IT TO LIFE</span>
          <h2 id='preview-heading'>The finishing touch.</h2>
        </div>
        <button
          className='icon-button surface-toggle'
          aria-label={dark ? 'Use light preview background' : 'Use dark preview background'}
          onClick={() => setBackground({ color, dark: !dark })}
        >
          <Icon name={dark ? 'sun' : 'moon'} />
        </button>
      </div>
      <div className={`preview-surface${dark ? ' dark-preview' : ''}`}>
        <span className='preview-tag'>TRANSPARENT SVG</span>
        {empty ? (
          <p className='preview-empty'>Your signature will come to life here.</p>
        ) : (
          <div
            ref={container}
            className='signature-preview'
            data-testid='signature-preview'
            dangerouslySetInnerHTML={{ __html: markup }}
          />
        )}
        <span className='preview-corner' aria-hidden='true'>
          ↗
        </span>
      </div>
      <div className='playback-bar'>
        <button
          className='icon-button'
          aria-label={playing ? 'Pause preview' : 'Play preview'}
          disabled={empty || reduced}
          onClick={toggle}
        >
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <button
          className='icon-button'
          aria-label='Replay signature'
          disabled={empty || reduced}
          onClick={replay}
        >
          <Icon name='replay' size={16} />
        </button>
        <div
          className='playback-progress'
          role='progressbar'
          aria-label='Signature playback'
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={empty ? 0 : Math.round((elapsed / cycle) * 100)}
        >
          <span style={{ width: `${empty ? 0 : (elapsed / cycle) * 100}%` }} />
        </div>
        <span className='playback-time'>
          {(empty ? 0 : elapsed / 1000).toFixed(1)}
          <span> / {(cycle / 1000).toFixed(1)}s</span>
        </span>
      </div>
      {reduced && (
        <p className='helper-text'>Reduced motion is enabled. Showing the completed signature.</p>
      )}
    </section>
  );
}
