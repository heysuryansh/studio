import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { clamp, clipTime, fitTrim, isClip, lines, total, MAX_STILL } from './timeline.js';

const r1 = n => Math.round(n * 10) / 10;
const r2 = n => Math.round(n * 100) / 100;

function Wave({ peaks, from = 0, secs, pps, loop }) {
  const d = useMemo(() => {
    if (!peaks?.length) return ''; const n = Math.min(1500, Math.ceil(secs * 20)), out = [];
    for (let i = 0; i <= n; i++) { const k = Math.floor((from + (i / n) * secs) * 20), v = loop ? peaks[k % peaks.length] : peaks[k] || 0; out.push(`${((i / n) * secs * pps).toFixed(1)},${(26 - v * 20).toFixed(1)}`); }
    return `M0,28 L${out.join(' L')} L${(secs * pps).toFixed(1)},28 Z`;
  }, [peaks, from, secs, pps, loop]);
  return <svg className="tl-wave" width={secs * pps} height="28" aria-hidden="true"><path d={d} /></svg>;
}

// Everything in the video against time. The line in the middle is "now": slide the tracks under it.
const Timeline = forwardRef(function Timeline({ plan, media, audio, sel, onSelect, onScene, onBox, player, strips }, handle) {
  const [pps, setPps] = useState(() => { const secs = total(plan); return secs > 40 ? 34 : secs > 15 ? 48 : 64; });
  const scroll = useRef(null), inner = useRef(null), mine = useRef(0), drag = useRef(null), scale = useRef(pps); scale.current = pps;
  const secs = total(plan), said = useMemo(() => lines(plan), [plan]);
  let sum = 0; const starts = plan.scenes.map(s => { const a = sum; sum += s.dur; return a; });

  const zoom = k => { const t = player.current.time(); setPps(p => clamp(p * k, 14, 220)); requestAnimationFrame(() => { scroll.current.scrollLeft = t * scale.current; mine.current = scroll.current.scrollLeft; }); };
  // the preview tells the tracks where "now" is, and scrolling the tracks tells the preview
  useImperativeHandle(handle, () => ({ to(t) { const el = scroll.current; if (!el || drag.current) return; const x = t * scale.current; if (Math.abs(el.scrollLeft - x) > 0.9) { el.scrollLeft = x; } mine.current = el.scrollLeft; }, zoom }), []);
  const onScroll = () => { const el = scroll.current; if (drag.current || Math.abs(el.scrollLeft - mine.current) < 1) return; mine.current = el.scrollLeft; player.current.seek(el.scrollLeft / pps); };
  const hold = () => { if (player.current.playing()) player.current.pause(); };

  // --- dragging an end ---
  const grab = (what, side, item) => e => { e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); hold(); drag.current = { what, side, item, x: e.clientX, id: item.id }; };
  const pull = e => { const d = drag.current; if (d) apply(d, (e.clientX - d.x) / pps); };
  function apply({ what, side, item }, by) {
    if (what === 'text') {
      const a = item.from, b = Math.min(secs, item.to ?? secs);
      if (side === 'in') onBox(item.id, { from: r2(clamp(a + by, 0, b - 0.3)), to: item.to }, 'ends'); else if (side === 'out') { const to = clamp(b + by, a + 0.3, secs); onBox(item.id, { to: to > secs - 0.05 ? null : r2(to) }, 'ends'); } else { const from = clamp(a + by, 0, Math.max(0, secs - (b - a))); onBox(item.id, { from: r2(from), to: r2(from + b - a) }, 'ends'); }
      return;
    }
    const clip = isClip(media[item.media]) ? media[item.media] : null, speed = item.speed || 1, i = plan.scenes.findIndex(s => s.id === item.id);
    if (!clip) { const dur = clamp(item.dur + (side === 'in' ? -by : by), 0.5, MAX_STILL); onScene(item.id, { dur: r2(dur) }, 'trim'); if (side === 'in') inner.current.style.transform = `translateX(${(item.dur - dur) * pps}px)`; return; }
    if (side === 'in') {
      const start = clamp((item.in || 0) + by * speed, 0, clipTime(item, item.dur) - 0.2 * speed), dur = item.dur - (start - (item.in || 0)) / speed;
      onScene(item.id, fitTrim({ in: start, speed, dur }, clip), 'trim');
      // the end stays put on screen and the start follows the finger
      inner.current.style.transform = `translateX(${(item.dur - dur) * pps}px)`; player.current.seek(starts[i]);
    } else { const t = fitTrim({ in: item.in || 0, speed, dur: Math.max(0.2, item.dur + by) }, clip); onScene(item.id, t, 'trim'); player.current.seek(starts[i] + t.dur - 0.04); }
  }
  const drop = () => { if (!drag.current) return; drag.current = null; inner.current.style.transform = ''; };
  const keys = (what, side, item) => e => { const by = { ArrowLeft: -0.1, ArrowRight: 0.1, PageDown: -1, PageUp: 1 }[e.key]; if (!by) return; e.preventDefault(); e.stopPropagation(); apply({ what, side, item }, by); drop(); inner.current.style.transform = ''; };
  const ends = (what, item, a, b, name) => ['in', 'out'].map(side => <button key={side} type="button" className={'tl-end ' + side} role="slider" aria-label={`${name} ${side === 'in' ? 'starts' : 'ends'} at`} aria-valuemin={0} aria-valuemax={r1(secs)} aria-valuenow={r1(side === 'in' ? a : b)} aria-valuetext={`${r1(side === 'in' ? a : b)} seconds`} onPointerDown={grab(what, side, item)} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop} onKeyDown={keys(what, side, item)} onClick={e => e.stopPropagation()} />);
  const at = (a, len) => ({ left: a * pps, width: Math.max(4, len * pps) }), is = (kind, id) => sel?.kind === kind && (id === undefined || sel.id === id);

  // boxes that overlap in time get a row each
  const rows = []; plan.boxes.forEach(b => { const to = b.to ?? secs; let r = rows.find(x => x.every(o => (o.to ?? secs) <= b.from || o.from >= to)); if (!r) rows.push(r = []); r.push(b); });
  const every = [0.5, 1, 2, 5, 10, 20, 30].find(s => s * pps >= 54) || 60;

  return (
    <div className="tl">
      <div className="tl-scroll" ref={scroll} onScroll={onScroll} onPointerDown={hold} onWheel={hold} onClick={() => onSelect(null)}>
        <div className="tl-in" ref={inner} style={{ '--w': secs * pps + 'px' }}>
          <div className="tl-ruler" aria-hidden="true">{Array.from({ length: Math.floor(secs / every) + 1 }, (_, i) => <span key={i} style={{ left: i * every * pps }}>{i * every}s</span>)}</div>
          {rows.map((row, k) => <div className="tl-row" key={k}>{row.map(b => { const to = Math.min(secs, b.to ?? secs), on = is('text', b.id); return (
            <div key={b.id} className={'tl-item text' + (on ? ' on' : '')} style={at(b.from, to - b.from)}>
              <button type="button" className="tl-tap" aria-pressed={on} aria-label={`Text: ${b.text || 'empty'}`} style={on ? { touchAction: 'none' } : null} onClick={e => { e.stopPropagation(); onSelect({ kind: 'text', id: b.id }); }} onPointerDown={on ? grab('text', 'all', b) : undefined} onPointerMove={on ? pull : undefined} onPointerUp={on ? drop : undefined} onPointerCancel={drop}><span>{b.text || 'Empty text'}</span></button>
              {on && ends('text', b, b.from, to, 'Text')}
            </div>); })}</div>)}
          {said.some(l => l.text.trim()) && <div className="tl-row">{said.filter(l => l.text.trim()).map(l => <div key={l.first} className={'tl-item line' + (is('line', plan.scenes[l.first].id) ? ' on' : '')} style={at(l.start, l.dur)}><button type="button" className="tl-tap" aria-label={`Caption: ${l.text}`} onClick={e => { e.stopPropagation(); onSelect({ kind: 'line', id: plan.scenes[l.first].id }); }}><span>{l.text}</span></button></div>)}</div>}
          {audio.voice && <div className="tl-row"><div className={'tl-item voice' + (is('voice') ? ' on' : '')} style={at(audio.delay || 0, Math.max(0.5, Math.min(secs - (audio.delay || 0), audio.voice.dur || secs)))}><Wave peaks={audio.voice.peaks} secs={Math.max(0.5, Math.min(secs - (audio.delay || 0), audio.voice.dur || secs))} pps={pps} /><button type="button" className="tl-tap" aria-label="Voice" onClick={e => { e.stopPropagation(); onSelect({ kind: 'voice' }); }}><span>Voice</span></button></div></div>}
          {audio.music && <div className="tl-row"><div className={'tl-item music' + (is('music') ? ' on' : '')} style={at(0, secs)}><Wave peaks={audio.music.peaks} from={audio.musicFrom} secs={secs} pps={pps} loop /><button type="button" className="tl-tap" aria-label={`Music: ${audio.music.name}`} onClick={e => { e.stopPropagation(); onSelect({ kind: 'music' }); }}><span>{audio.music.name.replace(/\.\w+$/, '')}</span></button></div></div>}
          <div className="tl-row clips">
            {plan.scenes.map((s, i) => { const m = media[s.media], clip = isClip(m) ? m : null, on = is('clip', s.id), n = Math.min(40, Math.max(1, Math.round((s.dur * pps) / 40))), strip = clip && strips[clip.src]; return (
              <div key={s.id} className={'tl-item clip' + (on ? ' on' : '') + (m ? '' : ' bare')} style={at(starts[i], s.dur)}>
                <div className="tl-stills" aria-hidden="true">{m && Array.from({ length: clip && strip ? n : 1 }, (_, k) => <i key={k} style={{ backgroundImage: `url(${strip ? strip[clamp(Math.floor((clipTime(s, ((k + 0.5) / n) * s.dur) / clip.duration) * strip.length), 0, strip.length - 1)] : clip ? clip.poster.src : m.src})` }} />)}</div>
                <button type="button" className="tl-tap" aria-pressed={on} aria-label={`Clip ${i + 1}, ${r1(s.dur)} seconds`} onClick={e => { e.stopPropagation(); onSelect({ kind: 'clip', id: s.id }); }}><span>{on ? `${r1(s.dur)}s${(s.speed || 1) !== 1 ? ` ${Math.round(s.speed * 100) / 100}×` : ''}` : i + 1}</span></button>
                {on && ends('clip', s, starts[i], starts[i] + s.dur, `Clip ${i + 1}`)}
              </div>); })}
            {plan.scenes.map((s, i) => i > 0 && !is('clip', s.id) && !is('clip', plan.scenes[i - 1].id) && Math.min(s.dur, plan.scenes[i - 1].dur) * pps > 26 && <button type="button" key={'j' + s.id} className={'tl-join' + (s.via ? ' has' : '') + (is('join', s.id) ? ' on' : '')} style={{ left: starts[i] * pps }} aria-label={`Between clip ${i} and ${i + 1}: ${s.via || 'cut'}`} onClick={e => { e.stopPropagation(); onSelect({ kind: 'join', id: s.id }); }}><i /></button>)}
          </div>
        </div>
      </div>
      <div className="tl-now" aria-hidden="true" />
    </div>
  );
});
export default Timeline;
