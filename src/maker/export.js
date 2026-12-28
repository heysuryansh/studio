// Makes the finished MP4 on the visitor's device. Frames are drawn and encoded one by one,
// as fast as the device can go, so nothing is recorded in real time and no frame is dropped.
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeAudio, canEncodeVideo } from 'mediabunny';
import { FPS, SHAPES, drawFrame, loadFonts } from './render.js';
import { clipTime, isClip, joinSecs, total } from './timeline.js';
import { framesAt, soundOf } from './clips.js';
import { decode, listen } from './voice.js';

const RATE = 48000;
const stopIf = signal => { if (signal?.aborted) throw new DOMException('Stopped', 'AbortError'); };

// Mixes voice, music and the clips' own sound. Music and clips dip while the voice speaks.
async function mix(plan, media, audio, notes) {
  const dur = total(plan), clips = plan.scenes.some(s => isClip(media[s.media]) && s.volume !== 0);
  if (!audio.voice && !audio.music && !clips) return null;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * RATE), RATE), bed = ctx.createGain(); bed.connect(ctx.destination);
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  let any = false;
  if (audio.voice) {
    const b = await decode(audio.voice.blob), src = ctx.createBufferSource(), delay = audio.delay || 0; src.buffer = b; src.connect(gain(audio.voiceVolume, ctx.destination)); src.start(delay); any = true;
    const talk = listen(b.getChannelData(0), b.sampleRate).talk.reduce((o, x) => { const p = o[o.length - 1]; if (p && x[0] - p[1] < 0.7) p[1] = x[1]; else o.push([...x]); return o; }, []);
    for (const [a, z] of talk) { bed.gain.setTargetAtTime(0.3, Math.max(0, delay + a - 0.12), 0.06); bed.gain.setTargetAtTime(1, delay + z + 0.1, 0.25); }
  }
  if (audio.music) {
    const src = ctx.createBufferSource(), g = gain(audio.musicVolume, bed); src.buffer = await decode(audio.music.blob); src.loop = true; src.connect(g); src.start(0, Math.min(audio.musicFrom || 0, src.buffer.duration - 0.1)); any = true;
    const into = Math.min(audio.musicIn || 0, dur / 2), out = Math.min(audio.musicOut || 0, dur / 2);
    if (into) { g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(audio.musicVolume, into); }
    if (out) { g.gain.setValueAtTime(audio.musicVolume, dur - out); g.gain.linearRampToValueAtTime(0, dur); }
  }
  let start = 0; const unread = [];
  for (const [i, s] of plan.scenes.entries()) {
    const clip = media[s.media], speed = s.speed || 1, from = s.in || 0;
    if (clips && isClip(clip) && clip.sound && s.volume !== 0) {
      const to = Math.min(clip.duration, clipTime(s, s.dur)), parts = await soundOf(clip, from, to);
      if (!parts) unread.push(i + 1);
      else if (parts.length) {
        any = true;
        // at least a tiny fade at both ends, so cuts do not click
        const g = gain(0, bed), end = start + (to - from) / speed, v = s.volume ?? 1, len = end - start, into = Math.min(Math.max(0.02, s.fadeIn || 0), len / 2), out = Math.min(Math.max(0.03, s.fadeOut || 0), len / 2);
        g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(v, start + into); g.gain.setValueAtTime(v, end - out); g.gain.linearRampToValueAtTime(0, end);
        for (const p of parts) {
          const src = ctx.createBufferSource(), skip = Math.max(0, from - p.at), left = Math.min(p.buffer.duration, to - p.at) - skip; if (left <= 0) continue;
          src.buffer = p.buffer; src.playbackRate.value = speed; src.connect(g); src.start(start + Math.max(0, p.at - from) / speed, skip, left);
        }
      }
    }
    start += s.dur;
  }
  if (unread.length) notes.push(`The sound of the clip in scene ${unread.join(', ')} could not be read in this browser, so it is silent there.`);
  if (!any) return null;
  const out = await ctx.startRendering();
  let peak = 0; for (let c = 0; c < 2; c++) for (const x of out.getChannelData(c)) if (Math.abs(x) > peak) peak = Math.abs(x);
  if (peak > 0.98) for (let c = 0; c < 2; c++) { const d = out.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= 0.98 / peak; }
  return out;
}

export const SIZES = { '1080p': 1, '2K': 4 / 3 };

// Returns { blob, cover, notes }. Always an MP4: H.264 picture, AAC sound.
export async function exportVideo(plan, media, onProgress, signal, audio = {}, size = '1080p') {
  const [W, H] = SHAPES[plan.shape].map(n => Math.round((n * SIZES[size]) / 2) * 2), bitrate = Math.round((W * H * FPS) * (size === '2K' ? 0.16 : 0.21)), notes = [];
  if (!('VideoEncoder' in window) || !(await canEncodeVideo('avc', { width: W, height: H, bitrate }))) throw new Error(size === '2K' ? 'This device cannot make 2K video. Choose 1080p.' : 'This browser cannot make an MP4. Try a current Chrome, Edge or Safari.');
  await loadFonts();
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  const sound = await mix(plan, media, audio, notes); stopIf(signal);
  if (sound && !(await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: RATE, bitrate: 192000 }))) (await import('@mediabunny/aac-encoder')).registerAacEncoder();

  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const picture = new CanvasSource(canvas, { codec: 'avc', bitrate, keyFrameInterval: 2 }); out.addVideoTrack(picture, { frameRate: FPS });
  const track = sound && new AudioBufferSource({ codec: 'aac', bitrate: 192000 }); if (track) out.addAudioTrack(track);
  await out.start();
  const frames = Math.max(1, Math.round(total(plan) * FPS)), coverAt = Math.floor(Math.min(plan.scenes[0].dur * 0.6, total(plan) - 0.05) * FPS);
  let cover = null;
  // Each clip is read once, front to back, from a little before its scene to a little after it,
  // because a transition shows both sides of a cut at the same time.
  let sum = 0; const half = k => Math.ceil((joinSecs(plan, k) / 2) * FPS);
  const reels = plan.scenes.map((s, i) => {
    const first = Math.round(sum * FPS); sum += s.dur; const last = i === plan.scenes.length - 1 ? frames : Math.round(sum * FPS);
    return { s, i, clip: isClip(media[s.media]) ? media[s.media] : null, first, from: Math.max(0, first - half(i)), to: Math.min(frames, last + half(i + 1)), shots: null, shot: null };
  });
  const second = n => { const a = n * RATE, len = Math.min(RATE, sound.length - a), b = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: RATE }); for (let c = 0; c < 2; c++) b.copyToChannel(sound.getChannelData(c).subarray(a, a + len), c); return b; };
  try {
    for (let f = 0; f < frames; f++) {
      stopIf(signal); const shown = {};
      for (const r of reels) {
        if (!r.clip || f < r.from) continue;
        if (f >= r.to) { if (r.shots) { await r.shots.return(); r.shots = null; r.clip = null; } continue; }
        // counted from the scene's first frame, so no frame repeats at a cut
        r.shots ||= framesAt(r.clip, Array.from({ length: r.to - r.from }, (_, k) => clipTime(r.s, (r.from + k - r.first) / FPS) + 0.0005), W, H);
        try { r.shot = (await r.shots.next()).value || r.shot; } catch { throw new Error(`The clip in scene ${r.i + 1} (${r.clip.name}) could not be read. Try exporting it again as an MP4.`); }
        shown[r.s.id] = r.shot;
      }
      // aim inside the frame's own scene, so rounding never flashes a neighbour
      const own = reels.findLast(r => r.first <= f), start = plan.scenes.slice(0, own.i).reduce((a, s) => a + s.dur, 0);
      drawFrame(ctx, plan, media, Math.min(start + own.s.dur - 1e-4, Math.max(start, f / FPS)), shown);
      if (track && f % FPS === 0 && (f / FPS) * RATE < sound.length) await track.add(second(f / FPS));
      await picture.add(f / FPS, 1 / FPS);
      if (f === coverAt) cover = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.9));
      onProgress?.((f + 1) / frames);
    }
    await out.finalize();
  } catch (e) { await out.cancel?.().catch(() => {}); throw e; }
  return { blob: new Blob([out.target.buffer], { type: 'video/mp4' }), cover, notes, W, H };
}
