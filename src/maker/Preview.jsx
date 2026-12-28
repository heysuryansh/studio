import './maker.css';
import { useEffect, useRef } from 'react';
import { SHAPES, drawFrame, loadFonts, total } from './render.js';

// Plays a plan with the same drawing code that makes the file. `from` is where a changed plan starts playing.
export default function Preview({ plan, media, paused, from = 0 }) {
  const ref = useRef(null);
  const [W, H] = SHAPES[plan.shape];
  useEffect(() => {
    const ctx = ref.current.getContext('2d'); let raf, live = true;
    const dur = total(plan), t0 = performance.now() - from * 1000;
    const tick = now => {
      if (!live) return;
      if (dur > 0) { const t = paused ? Math.min(plan.scenes[0].dur - 0.05, dur - 0.05) : Math.max(0, (now - t0) / 1000) % dur; drawFrame(ctx, plan, media, t); }
      if (!paused) raf = requestAnimationFrame(tick);
    };
    loadFonts().then(() => { if (live) raf = requestAnimationFrame(tick); });
    return () => { live = false; cancelAnimationFrame(raf); };
  }, [plan, media, paused, from]);
  return <div className={'mk-preview s' + plan.shape.replace(':', 'x')}><canvas ref={ref} width={W} height={H} role="img" aria-label="Live preview of your video" /></div>;
}
