import { useRef, useState } from 'react';
import { SHAPES } from './render.js';
import { clamp, clipTime, fitTrim } from './timeline.js';

const r1 = n => Math.round(n * 10) / 10;

// A number box you can clear and retype; it applies when you leave it or press Enter.
export function Num({ label, value, min = 0, max, onSet }) {
  const [v, setV] = useState(null);
  const done = () => { if (v !== null && v !== '' && Number.isFinite(+v)) onSet(clamp(+v, min, max)); setV(null); };
  return <label className="mk-dur">{label} <input type="number" inputMode="decimal" step="0.1" min={min} max={max} value={v ?? r1(value)} onChange={e => setV(e.target.value)} onBlur={done} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); done(); } }} /></label>;
}
export const Range = ({ label, value, min = 0, max = 1, step = 0.01, show, onSet }) => <label className="mk-audio-volume">{label} <input type="range" min={min} max={max} step={step} value={value} onChange={e => onSet(+e.target.value)} /><span>{show}</span></label>;

// Slip: the whole clip as stills, with the part in use in the clear. Drag it to use another
// moment without changing how long the clip runs.
export default function ClipEditor({ s, clip, strip = [], shape, onChange, onShow }) {
  const bar = useRef(null), from = useRef(null);
  const speed = s.speed || 1, a = s.in || 0, b = Math.min(clip.duration, clipTime(s, s.dur));
  const slide = x => { onChange({ in: Math.round(clamp(x, 0, Math.max(0, clip.duration - (b - a))) * 100) / 100 }, 'slip'); onShow(); };
  const at = e => { const r = bar.current.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * clip.duration; };
  const pct = x => (x / clip.duration) * 100 + '%';
  const [W, H] = SHAPES[shape], wide = clip.w / clip.h - W / H;
  return (
    <div className="mk-clip">
      <div className="mk-strip" ref={bar} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); const x = at(e); if (x < a || x > b) slide(x - (b - a) / 2); from.current = x < a || x > b ? (b - a) / 2 : x - a; }} onPointerMove={e => { if (from.current !== null) slide(at(e) - from.current); }} onPointerUp={() => { from.current = null; }} onPointerCancel={() => { from.current = null; }}>
        <div className="mk-stills" aria-hidden="true">{strip.map((x, i) => <img key={i} src={x} alt="" draggable={false} />)}</div>
        <div className="mk-off" style={{ left: 0, width: pct(a) }} /><div className="mk-off" style={{ left: pct(b), right: 0 }} />
        <div className="mk-keep" style={{ left: pct(a), width: pct(b - a) }} />
      </div>
      <p className="mk-fine">Using {r1(a)} to {r1(b)} s of {r1(clip.duration)} s. Drag to use another moment.</p>
      <div className="mk-srow">
        <Num label="Start" value={a} max={Math.max(0, clip.duration - 0.2 * speed)} onSet={x => { onChange(fitTrim({ in: x, speed, dur: s.dur }, clip)); onShow(); }} />
        <Num label="Length" value={s.dur} min={0.2} max={Math.max(0.2, (clip.duration - a) / speed)} onSet={x => onChange(fitTrim({ in: a, speed, dur: x }, clip))} />
      </div>
      {Math.abs(wide) > 0.02 && <Range label={wide > 0 ? 'Left to right' : 'Top to bottom'} value={s.focus ?? 0.5} show="crop" onSet={v => onChange({ focus: v }, 'focus')} />}
    </div>
  );
}
