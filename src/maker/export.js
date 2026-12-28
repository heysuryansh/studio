// Makes the finished MP4 on the visitor's device. Frames are drawn and encoded one by one,
// as fast as the device can go, so nothing is recorded in real time and no frame is dropped.
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeAudio, canEncodeVideo } from 'mediabunny';
import { FPS, SHAPES, drawFrame, loadFonts } from './render.js';
import { clipTime, isClip, total } from './timeline.js';
import { framesAt, soundOf } from './clips.js';
import { decode, listen } from './voice.js';

const RATE = 48000;
const stopIf = signal => { if (signal?.aborted) throw new DOMException('Stopped', 'AbortError'); };

// Mixes voice, music and the clips' own sound. Music and clips dip while the voice speaks.
async function mix(plan, media, audio, notes) {
  const dur = total(plan), clips = plan.scenes.some(s => isClip(media[s.media]) && !s.mute) && audio.clipVolume > 0;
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
    const src = ctx.createBufferSource(), g = gain(audio.musicVolume, bed); src.buffer = await decode(audio.music.blob); src.loop = true; src.connect(g); src.start(); any = true;
    const out = Math.min(1.2, dur / 4); g.gain.setValueAtTime(audio.musicVolume, dur - out); g.gain.linearRampToValueAtTime(0, dur);
  }
  let start = 0; const unread = [];
  for (const [i, s] of plan.scenes.entries()) {
    const clip = media[s.media], speed = s.speed || 1, from = s.in || 0;
    if (clips && isClip(clip) && clip.sound && !s.mute) {
      const to = Math.min(clip.duration, clipTime(s, s.dur)), parts = await soundOf(clip, from, to);
      if (!parts) unread.push(i + 1);
      else if (parts.length) {
        any = true;
        // tiny fades at both ends so cuts do not click
        const g = gain(0, bed), end = start + (to - from) / speed, v = audio.clipVolume;
        g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(v, start + 0.02); g.gain.setValueAtTime(v, Math.max(start + 0.02, end - 0.03)); g.gain.linearRampToValueAtTime(0, end);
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
  const [W, H] = SHAPES[plan.shape].map(n => Math.round((n * SIZES[size]) / 2) * 2), bitrate = Math.round((W * H * FPS) * (size === '2K' ? 0.13 : 0.16)), notes = [];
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
  let cover = null, f = 0, start = 0, before = {};
  const second = n => { const a = n * RATE, len = Math.min(RATE, sound.length - a), b = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: RATE }); for (let c = 0; c < 2; c++) b.copyToChannel(sound.getChannelData(c).subarray(a, a + len), c); return b; };
  try {
    for (const [i, s] of plan.scenes.entries()) {
      const end = i === plan.scenes.length - 1 ? frames : Math.min(frames, Math.round((start + s.dur) * FPS)), clip = isClip(media[s.media]) ? media[s.media] : null, first = f;
      const times = Array.from({ length: end - first }, (_, k) => clipTime(s, k / FPS) + 0.0005); // counted from the scene's first frame, so no frame repeats at a cut
      const shots = clip ? framesAt(clip, times, W, H) : null; let shot = null;
      for (; f < end; f++) {
        stopIf(signal);
        if (shots) { try { shot = (await shots.next()).value || shot; } catch { throw new Error(`The clip in scene ${i + 1} (${clip.name}) could not be read. Try exporting it again as an MP4.`); } }
        // aim inside the frame's own scene, so rounding never flashes a neighbour
        drawFrame(ctx, plan, media, Math.min(start + s.dur - 1e-4, Math.max(start, f / FPS)), { ...before, ...(shot ? { [s.id]: shot } : {}) });
        if (track && f % FPS === 0 && (f / FPS) * RATE < sound.length) await track.add(second(f / FPS));
        await picture.add(f / FPS, 1 / FPS);
        if (f === coverAt) cover = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.9));
        onProgress?.((f + 1) / frames);
      }
      // keep this scene's last picture for a crossfade into the next
      if (shot && plan.between !== 'Cut') { const c = document.createElement('canvas'); c.width = shot.videoWidth || shot.width; c.height = shot.videoHeight || shot.height; c.getContext('2d').drawImage(shot, 0, 0); before = { [s.id]: c }; } else before = {};
      await shots?.return?.(); start += s.dur;
    }
    await out.finalize();
  } catch (e) { await out.cancel?.().catch(() => {}); throw e; }
  return { blob: new Blob([out.target.buffer], { type: 'video/mp4' }), cover, notes, W, H };
}
