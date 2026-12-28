import { useEffect, useMemo, useRef, useState } from 'react';
import { SHAPES, boxShows, drawFrame, layoutBox, loadFonts } from './render.js';
import { clamp, clipTime, fadeAt, isClip, joinAt, joinSecs, sceneAt, total } from './timeline.js';

// Plays the edit: trims, speeds, transitions, voice, music and clip sound, drawn by the code that
// makes the file. `api` receives { seek, time, play, pause, playing }. `onTime` hears every frame.
export default function Stage({ plan, media, audio, api, onTime, onPlaying, autoPlay, sel, onSelect, onBox }) {
  const ref = useRef(null), box = useRef(null), t = useRef(0), pool = useRef([]), track = useRef({}), until = useRef(Infinity), live = useRef({}), drag = useRef(null);
  const [playing, setPlaying] = useState(autoPlay), [now, setNow] = useState(0);
  live.current = { plan, media, audio, playing, onTime };
  const [W, H] = SHAPES[plan.shape], dur = total(plan);

  useEffect(() => { onPlaying(playing); }, [playing]);
  useEffect(() => {
    // three players take turns: both sides of a cut, and the next clip getting ready
    pool.current = [0, 1, 2].map(() => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.preservesPitch = false; return v; });
    return () => { pool.current.forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); }); Object.values(track.current).forEach(a => a.el.pause()); };
  }, []);

  useEffect(() => {
    let raf, last = performance.now(), stuck = 0, on = true, painted = {}, told = -1;
    const ctx = ref.current.getContext('2d', { alpha: false });
    // points a player at scene k, `lt` seconds from its start. That can be before 0 or after its end,
    // because a transition borrows a little footage from both sides.
    const ready = (k, lt, run, loud) => {
      const { plan, media } = live.current, s = plan.scenes[k], clip = s && media[s.media]; if (!isClip(clip)) return null;
      const v = pool.current[k % 3], want = clamp(clipTime(s, lt), 0, clip.duration - 0.04), speed = s.speed || 1;
      if (v.dataset.src !== clip.src) { v.dataset.src = clip.src; v.src = clip.src; }
      v.playbackRate = speed; v.muted = !loud; v.volume = clamp(loud || 0, 0, 1);
      if (v.readyState >= 1 && !v.seeking && Math.abs(v.currentTime - want) > (run && !v.paused ? 0.25 * Math.max(1, speed) : 0.03)) v.currentTime = want;
      if (run && v.paused && !v.seeking && v.readyState >= 2 && want < clip.duration - 0.05 && clipTime(s, lt) >= 0) v.play().catch(() => {}); else if (!run && !v.paused) v.pause();
      return v.readyState >= 2 && !v.seeking ? v : null;
    };
    // voice and music are ordinary audio players kept in step with the picture
    const follow = (run, len, talking) => {
      const { audio } = live.current, delay = audio.delay || 0, at = t.current;
      for (const kind of ['voice', 'music']) {
        const asset = audio[kind]; let a = track.current[kind];
        if (a && a.url !== asset?.url) { a.el.pause(); delete track.current[kind]; a = null; }
        if (!asset) continue;
        if (!a) { a = track.current[kind] = { url: asset.url, el: new Audio(asset.url) }; a.el.loop = kind === 'music'; }
        const el = a.el, own = el.duration || 0, want = kind === 'music' ? (own ? ((audio.musicFrom || 0) + at) % own : 0) : at - delay, inside = want >= 0 && (!own || want < own);
        el.volume = clamp(kind === 'voice' ? audio.voiceVolume : audio.musicVolume * (talking ? 0.3 : 1) * fadeAt(at, len, audio.musicIn, audio.musicOut), 0, 1);
        if (!run || !inside) { if (!el.paused) el.pause(); continue; }
        if (Math.abs(el.currentTime - want) > 0.2) el.currentTime = want;
        if (el.paused) el.play().catch(() => {});
      }
    };
    const tick = time => {
      if (!on) return;
      const { plan, media, audio, playing } = live.current, dur = total(plan), step = Math.min(0.1, (time - last) / 1000); last = time;
      if (dur > 0) {
        if (t.current > dur) t.current = dur - 0.01;
        const at = sceneAt(plan, t.current), j = joinAt(plan, t.current), delay = audio.delay || 0;
        const talking = audio.voice?.heard?.talk.some(([a, b]) => t.current - delay > a - 0.12 && t.current - delay < b + 0.3);
        const other = j ? (j.to === at.i ? at.i - 1 : j.to) : -1, starts = k => plan.scenes.slice(0, k).reduce((a, s) => a + s.dur, 0);
        const v = ready(at.i, at.lt, playing, playing ? (at.s.volume ?? 1) * (talking ? 0.3 : 1) * fadeAt(at.lt, at.s.dur, at.s.fadeIn, at.s.fadeOut) : 0);
        const o = j ? ready(other, t.current - starts(other), playing, 0) : null;
        const next = at.i + 1; if (next < plan.scenes.length && next !== other) ready(next, -joinSecs(plan, next) / 2, false, 0);
        pool.current.forEach((p, n) => { if (!p.paused && n !== at.i % 3 && !(j && n === other % 3)) p.pause(); });
        const waiting = isClip(media[at.s.media]) && !v;
        // a clip that is still loading holds the clock for a moment, so the preview never skips a cut
        stuck = waiting && playing ? stuck + step : 0;
        const key = `${t.current},${v?.currentTime},${o?.currentTime}`;
        if (playing || waiting || key !== painted.key || painted.plan !== plan || painted.media !== media) {
          if (!waiting || stuck > 0.4 || !painted.key || !playing) drawFrame(ctx, plan, media, Math.min(t.current, dur - 0.001), { ...(v ? { [at.s.id]: v } : {}), ...(o ? { [plan.scenes[other].id]: o } : {}) });
          painted = waiting ? { key: 'waiting' } : { key, plan, media };
        }
        follow(playing && !waiting, dur, talking);
        if (playing && (!waiting || stuck > 1.5)) {
          t.current += step;
          if (t.current >= Math.min(dur, until.current)) { const range = until.current < dur; t.current = range ? until.current : 0; until.current = Infinity; setPlaying(false); }
        }
        live.current.onTime(t.current, playing);
        if (Math.abs(told - t.current) > 0.09) { told = t.current; setNow(told); }
      }
      raf = requestAnimationFrame(tick);
    };
    loadFonts().then(() => { if (on) raf = requestAnimationFrame(tick); });
    return () => { on = false; cancelAnimationFrame(raf); };
  }, []);

  const seek = x => { t.current = clamp(x, 0, Math.max(0, total(live.current.plan) - 0.01)); live.current.onTime(t.current, false); };
  api.current = { seek: x => { setPlaying(false); seek(x); }, time: () => t.current, playing: () => live.current.playing, pause: () => setPlaying(false), play: (from, to) => { if (from !== undefined) seek(from); until.current = to ?? Infinity; setPlaying(true); }, toggle: () => { until.current = Infinity; setPlaying(p => !p); } };

  // text boxes are dragged straight on the picture
  const pen = useMemo(() => document.createElement('canvas').getContext('2d'), []);
  const chosen = sel?.kind === 'text' && plan.boxes.find(b => b.id === sel.id), L = chosen && boxShows(chosen, now, dur) && chosen.text.trim() ? layoutBox(pen, W, H, chosen) : null;
  const where = e => { const r = box.current.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const down = e => {
    const [x, y] = where(e), hit = [...plan.boxes].reverse().find(b => { if (!boxShows(b, t.current, dur) || !b.text.trim()) return false; const l = layoutBox(pen, W, H, b); return x * W > l.x - 20 && x * W < l.x + l.w + 20 && y * H > l.y - 20 && y * H < l.y + l.h + 20; });
    drag.current = { hit, x, y, moved: false }; if (hit) { e.currentTarget.setPointerCapture(e.pointerId); setPlaying(false); onSelect({ kind: 'text', id: hit.id }); }
  };
  const move = e => { const d = drag.current; if (!d?.hit) return; const [x, y] = where(e); if (!d.moved && Math.hypot(x - d.x, y - d.y) < 0.01) return; d.moved = true;
    let nx = clamp(d.hit.x + x - d.x, 0.05, 0.95); if (Math.abs(nx - 0.5) < 0.02) nx = 0.5; // settles in the middle
    onBox(d.hit.id, { x: nx, y: clamp(d.hit.y + y - d.y, 0.04, 0.96) }, 'drag'); };
  const up = () => { const d = drag.current; drag.current = null; if (d && !d.hit) api.current.toggle(); };
  return (
    <div className={'ed-stage s' + plan.shape.replace(':', 'x')} style={{ '--ratio': W / H }}>
      <div className="ed-frame" ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }}>
        <canvas ref={ref} width={W / 2} height={H / 2} role="img" aria-label="Preview of your video" />
        {L && <i className="ed-pick" style={{ left: (L.x / W) * 100 + '%', top: (L.y / H) * 100 + '%', width: (L.w / W) * 100 + '%', height: (L.h / H) * 100 + '%' }} />}
      </div>
    </div>
  );
}
