import { useEffect, useRef, useState } from 'react';
import { SHAPES } from './render.js';
import { SPEEDS, clamp, clipTime, fitTrim } from './timeline.js';

const r1 = n => Math.round(n * 10) / 10;

// A number box you can clear and retype; it applies when you leave it or press Enter.
export function Num({ label, value, min = 0, max, onSet }) {
  const [v, setV] = useState(null);
  const done = () => { if (v !== null && v !== '' && Number.isFinite(+v)) onSet(clamp(+v, min, max)); setV(null); };
  return <label className="mk-dur">{label} <input type="number" step="0.1" min={min} max={max} value={v ?? r1(value)} onChange={e => setV(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); done(); } }} /></label>;
}

// The trim bar: the whole clip as stills, with the part you keep in the clear.
export default function ClipEditor({ s, n, clip, shape, onChange, onCut, onShow }) {
  const bar = useRef(null), drag = useRef(null);
  const [strip, setStrip] = useState(clip.strip || []);
  const speed = s.speed || 1, a = s.in || 0, b = Math.min(clip.duration, clipTime(s, s.dur)), least = 0.2 * speed;
  useEffect(() => {
    let on = true; if (clip.strip) { setStrip(clip.strip); return; }
    import('./clips.js').then(m => m.filmstrip(clip)).then(x => { clip.strip = x; if (on) setStrip(x); }).catch(() => {});
    return () => { on = false; };
  }, [clip]);

  // Moving the start keeps the end where it is, and the other way round.
  const setStart = x => { const i = clamp(x, 0, b - least); onChange(fitTrim({ in: i, speed, dur: (b - i) / speed }, clip)); onShow(0); };
  const setEnd = x => { const o = clamp(x, a + least, clip.duration), dur = (o - a) / speed; onChange(fitTrim({ in: a, speed, dur }, clip)); onShow(dur - 0.05); };
  const slide = x => { const i = clamp(x, 0, clip.duration - (b - a)); onChange({ in: Math.round(i * 100) / 100 }); onShow(0); };
  const at = e => { const r = bar.current.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * clip.duration; };
  const down = kind => e => { e.preventDefault(); e.stopPropagation(); e.currentTarget.focus?.(); bar.current.setPointerCapture(e.pointerId); drag.current = { kind, off: at(e) - a }; };
  const move = e => { const d = drag.current; if (!d) return; if (d.kind === 'in') setStart(at(e)); else if (d.kind === 'out') setEnd(at(e)); else slide(at(e) - d.off); };
  const up = () => { drag.current = null; };
  const keys = (v, set) => e => { const by = { ArrowLeft: -0.1, ArrowRight: 0.1, ArrowDown: -0.1, ArrowUp: 0.1, PageDown: -1, PageUp: 1 }[e.key]; if (by) { e.preventDefault(); set(v + by); } };
  const pct = x => (x / clip.duration) * 100 + '%';
  const [W, H] = SHAPES[shape], wide = clip.w / clip.h - W / H, cropped = Math.abs(wide) > 0.02;

  return (
    <div className="mk-clip">
      <div className="mk-strip" ref={bar} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="mk-stills" aria-hidden="true">{strip.map((x, i) => <img key={i} src={x} alt="" draggable={false} />)}</div>
        <div className="mk-off" style={{ left: 0, width: pct(a) }} /><div className="mk-off" style={{ left: pct(b), right: 0 }} />
        <div className="mk-keep" style={{ left: pct(a), width: pct(b - a) }} onPointerDown={down('all')} />
        <button type="button" className="mk-edge in" style={{ left: pct(a) }} role="slider" aria-label={`Scene ${n} starts at`} aria-valuemin={0} aria-valuemax={r1(clip.duration)} aria-valuenow={r1(a)} aria-valuetext={`${r1(a)} seconds`} onPointerDown={down('in')} onKeyDown={keys(a, setStart)} />
        <button type="button" className="mk-edge out" style={{ left: pct(b) }} role="slider" aria-label={`Scene ${n} ends at`} aria-valuemin={0} aria-valuemax={r1(clip.duration)} aria-valuenow={r1(b)} aria-valuetext={`${r1(b)} seconds`} onPointerDown={down('out')} onKeyDown={keys(b, setEnd)} />
      </div>
      <p className="mk-fine">Using {r1(a)} to {r1(b)} s of {r1(clip.duration)} s. Drag the ends to trim, or the middle to pick another moment.</p>
      <div className="mk-srow">
        <Num label="Start" value={a} max={Math.max(0, clip.duration - least)} onSet={x => { onChange(fitTrim({ in: x, speed, dur: s.dur }, clip)); onShow(0); }} />
        <Num label="Length" value={s.dur} min={0.2} max={Math.max(0.2, (clip.duration - a) / speed)} onSet={x => onChange(fitTrim({ in: a, speed, dur: x }, clip))} />
        <label className="mk-dur">Speed <select value={SPEEDS.includes(speed) ? speed : 'own'} onChange={e => { const v = +e.target.value; onChange(fitTrim({ in: a, speed: v, dur: (b - a) / v }, clip)); }}>{!SPEEDS.includes(speed) && <option value="own">{Math.round(speed * 100) / 100}×</option>}{SPEEDS.map(x => <option key={x} value={x}>{x}×</option>)}</select></label>
        <button type="button" className="mk-link" onClick={onCut}>Cut at the playhead</button>
        {clip.sound && <label className="mk-tick"><input type="checkbox" checked={!s.mute} onChange={e => onChange({ mute: !e.target.checked })} /> Clip sound</label>}
      </div>
      {cropped && <label className="mk-audio-volume mk-focus">{wide > 0 ? 'Left to right' : 'Top to bottom'} <input type="range" min="0" max="1" step="0.01" value={s.focus ?? 0.5} onChange={e => onChange({ focus: +e.target.value })} /><span>crop</span></label>}
    </div>
  );
}
