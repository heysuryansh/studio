import { useEffect, useRef, useState } from 'react';
import { SHAPES, drawFrame, loadFonts } from './render.js';
import { clamp, clipTime, isClip, sceneAt, total } from './timeline.js';

const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// Plays the edit: trims, speeds, voice, music and clip sound. Draws with the code that makes the file.
// `api` receives { seek, time, pause } so the trim bar can show the exact frame being chosen.
export default function Player({ plan, media, audio, api }) {
  const ref = useRef(null), bar = useRef(null), label = useRef(null);
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [sound, setSound] = useState(false);
  const live = useRef({}), t = useRef(0), pool = useRef(null), track = useRef({});
  live.current = { plan, media, audio, playing, sound };
  const [W, H] = SHAPES[plan.shape];
  const heard = !!(audio.voice || audio.music || plan.scenes.some(s => media[s.media]?.sound && !s.mute));

  useEffect(() => { if (audio.voice || audio.music) setSound(true); }, [audio.voice, audio.music]);
  useEffect(() => {
    // three players take turns: the scene before (for a fade), this one, and the next one getting ready
    pool.current = [0, 1, 2].map(() => { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; return v; });
    return () => { pool.current.forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); }); Object.values(track.current).forEach(a => a.el.pause()); };
  }, []);

  useEffect(() => {
    let raf, last = performance.now(), stuck = 0, on = true, painted = null;
    const ctx = ref.current.getContext('2d', { alpha: false });
    const ready = (i, lt, run) => {
      const { plan, media, sound, audio } = live.current, s = plan.scenes[i], clip = s && media[s.media]; if (!isClip(clip)) return null;
      const v = pool.current[i % 3], want = clamp(clipTime(s, lt), 0, clip.duration - 0.04), speed = s.speed || 1;
      if (v.dataset.src !== clip.src) { v.dataset.src = clip.src; v.src = clip.src; }
      v.preservesPitch = false; v.playbackRate = speed; v.muted = !sound || !!s.mute || !run; v.volume = Math.min(1, audio.clipVolume);
      if (v.readyState >= 1 && !v.seeking && Math.abs(v.currentTime - want) > (run && !v.paused ? 0.25 * Math.max(1, speed) : 0.03)) v.currentTime = want;
      if (run && v.paused && !v.seeking && v.readyState >= 2 && want < clip.duration - 0.05) v.play().catch(() => {}); else if (!run && !v.paused) v.pause();
      return v.readyState >= 2 && !v.seeking ? v : null;
    };
    const tick = now => {
      if (!on) return;
      const { plan, media, playing } = live.current, dur = total(plan), step = Math.min(0.1, (now - last) / 1000); last = now;
      if (dur > 0) {
        if (t.current > dur) t.current = 0;
        const at = sceneAt(plan, t.current), v = ready(at.i, at.lt, playing), waiting = isClip(media[at.s.media]) && !v;
        // a clip that is still loading holds the clock for a moment, so the preview never skips a cut
        stuck = waiting && playing ? stuck + step : 0;
        if (playing && (!waiting || stuck > 1.5)) t.current = (t.current + step) % dur;
        if (at.i + 1 < plan.scenes.length) ready(at.i + 1, 0, false);
        const prev = plan.scenes[at.i - 1], pv = prev && isClip(media[prev.media]) ? pool.current[(at.i - 1) % 3] : null; if (pv && !pv.paused) pv.pause();
        const key = `${t.current},${v?.currentTime}`;
        if (playing || waiting || key !== painted?.key || painted.plan !== plan || painted.media !== media) {
          if (!waiting || stuck > 0.4 || !painted || !playing) drawFrame(ctx, plan, media, Math.min(t.current, dur - 0.001), { ...(v ? { [at.s.id]: v } : {}), ...(pv?.readyState >= 2 && pv.dataset.src === media[prev.media].src ? { [prev.id]: pv } : {}) });
          painted = waiting ? painted : { key, plan, media };
        }
        follow(playing && !waiting, dur);
        if (bar.current) { bar.current.max = dur; if (document.activeElement !== bar.current || playing) bar.current.value = t.current; }
        if (label.current) label.current.textContent = `${clock(t.current)} / ${clock(dur)}`;
      }
      raf = requestAnimationFrame(tick);
    };
    // voice and music are ordinary audio players kept in step with the picture
    const follow = run => {
      const { audio, sound } = live.current, delay = audio.delay || 0, now = t.current;
      const talking = audio.voice?.heard?.talk.some(([a, b]) => now - delay > a - 0.12 && now - delay < b + 0.3);
      for (const [kind, vol] of [['voice', audio.voiceVolume], ['music', audio.musicVolume * (talking ? 0.3 : 1)]]) {
        const asset = audio[kind]; let a = track.current[kind];
        if (a && a.url !== asset?.url) { a.el.pause(); delete track.current[kind]; a = null; }
        if (!asset) continue;
        if (!a) { a = track.current[kind] = { url: asset.url, el: new Audio(asset.url) }; a.el.loop = kind === 'music'; }
        const el = a.el, len = el.duration || 0, want = kind === 'music' ? (len ? now % len : 0) : now - delay, inside = want >= 0 && (!len || want < len);
        el.volume = clamp(vol, 0, 1);
        if (!run || !sound || !inside) { if (!el.paused) el.pause(); continue; }
        if (Math.abs(el.currentTime - want) > 0.2) el.currentTime = want;
        if (el.paused) el.play().catch(() => {});
      }
    };
    loadFonts().then(() => { if (on) raf = requestAnimationFrame(tick); });
    return () => { on = false; cancelAnimationFrame(raf); };
  }, []);

  const seek = x => { t.current = clamp(x, 0, Math.max(0, total(live.current.plan) - 0.01)); };
  if (api) api.current = { seek: x => { setPlaying(false); seek(x); }, time: () => t.current, pause: () => setPlaying(false), playFrom: x => { seek(x); setPlaying(true); } };
  return (
    <div className="mk-player">
      <div className={'mk-preview s' + plan.shape.replace(':', 'x')}><canvas ref={ref} width={W / 2} height={H / 2} role="img" aria-label="Preview of your video" /></div>
      <div className="mk-play">
        <button className="mk-ghost" onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>
        <input ref={bar} type="range" min="0" step="0.01" defaultValue="0" aria-label="Position in the video" onInput={e => { setPlaying(false); seek(+e.target.value); }} />
        <span ref={label} className="mk-clock">0:00</span>
        {heard && <button className="mk-link" aria-pressed={sound} onClick={() => setSound(!sound)}>{sound ? 'Sound on' : 'Sound off'}</button>}
      </div>
    </div>
  );
}
