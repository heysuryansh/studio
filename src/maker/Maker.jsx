import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ACCENTS, CAPTIONS, LOOKS, SHAPES, coverJpeg, exportVideo, runChecks, srt, total } from './render.js';
import Preview from './Preview.jsx';
import { takeStart } from '../start.js';
import { SAMPLE, creditsText, durFor, loadImage, planFromScript, planWithAI, postText, scene, searchFree } from './plan.js';
import { SCRIPT_FORMATS, DEFAULT_FORMAT } from './scriptFormats.js';
import './maker.css';

// Shown only when the site was built with a script service, so nobody meets a button that cannot work.
const AI_ON = !!(import.meta.env.VITE_SCRIPT_API_URL || window.STUDIO_AI_API_URL);
const STEPS = ['Brief', 'Plan', 'Look', 'Make'];
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
const text = s => new Blob([s], { type: 'text/plain' });

export default function Maker() {
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState('');
  const [script, setScript] = useState('');
  const [handle, setHandle] = useState('');
  const [shape, setShape] = useState('9:16');
  const [caption, setCaption] = useState(CAPTIONS[0]);
  const [look, setLook] = useState('Cinematic');
  const [accent, setAccent] = useState(ACCENTS[0]);
  const [scenes, setScenes] = useState([]);
  const [media, setMedia] = useState({});
  const [credits, setCredits] = useState({});
  const [formatCategory, setFormatCategory] = useState(SCRIPT_FORMATS[0].category);
  const [format, setFormat] = useState(DEFAULT_FORMAT);
  const [tone, setTone] = useState('Clear and engaging');
  const [language, setLanguage] = useState('English');
  const [duration, setDuration] = useState('30');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [pick, setPick] = useState(null); // { sceneId, q, results, loading, error }
  const [progress, setProgress] = useState(null);
  const [result, setResult] = useState(null);
  const [voice, setVoice] = useState(null);
  const [music, setMusic] = useState(null);
  const [voiceVolume, setVoiceVolume] = useState(1);
  const [musicVolume, setMusicVolume] = useState(0.18);
  const [clipVolume, setClipVolume] = useState(0.65);
  const [recording, setRecording] = useState(false);
  const voiceRecorder = useRef(null);
  const voiceChunks = useRef([]);
  const voiceStream = useRef(null);
  const voiceInput = useRef(null);
  const musicInput = useRef(null);
  const abort = useRef(null);
  const up = useRef(null);
  useEffect(() => () => { if (voiceRecorder.current?.state === 'recording') voiceRecorder.current.stop(); voiceStream.current?.getTracks().forEach(track => track.stop()); }, []);

  const plan = useMemo(() => ({ title, handle, shape, caption, look, accent, scenes }), [title, handle, shape, caption, look, accent, scenes]);
  const checks = useMemo(() => (scenes.length ? runChecks(plan, media, credits) : []), [plan, media, credits]);

  // Words from the home page, or from a link, open straight on the plan with the preview playing.
  useEffect(() => {
    const s = takeStart(); if (!s) return;
    const next = planFromScript(s.title || '', s.text); if (!next.length) return;
    setTitle(s.title || ''); setScript(s.text); setCaption(s.caption); setAccent(s.accent); setScenes(next); setStep(1);
    (s.pictures || []).forEach(async (p, i) => {
      if (!next[i]) return;
      try {
        const img = await loadImage(p.src), id = 'x' + i;
        setMedia(m => ({ ...m, [id]: img })); setCredits(c => ({ ...c, [id]: p.credit })); patch(next[i].id, { media: id });
      } catch { /* the scene still works as words only */ }
    });
  }, []);

  const patch = (id, p) => { setResult(null); setScenes(ss => ss.map(s => (s.id === id ? { ...s, ...p } : s))); };

  async function makePlan(ai) {
    setNote(''); setResult(null);
    if (!script.trim()) { setNote('Write a line or two first.'); return; }
    try {
      setBusy(ai ? 'Asking the AI for a plan…' : '');
      const next = ai ? await planWithAI({ title, script, format, tone, language, duration: Number(duration) }) : planFromScript(title, script);
      if (!next.length) { setNote('Write a line or two first.'); return; }
      setScenes(next); setStep(1);
    } catch (e) { setNote(e.message || 'That did not work.'); }
    finally { setBusy(''); }
  }

  async function addPicture(sceneId, id, img, credit) {
    setMedia(m => ({ ...m, [id]: img })); if (credit) setCredits(c => ({ ...c, [id]: credit }));
    patch(sceneId, { media: id }); setPick(null);
  }
  async function onUpload(e) {
    const files = [...e.target.files].filter(f => f.type.startsWith('image/') || f.type.startsWith('video/')); e.target.value = '';
    const target = up.current; let i = scenes.findIndex(s => s.id === target);
    for (const f of files) {
      try {
        const url = URL.createObjectURL(f);
        let asset;
        if (f.type.startsWith('video/')) {
          const video = document.createElement('video');
          video.src = url; video.muted = true; video.playsInline = true; video.preload = 'auto';
          await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = () => reject(new Error('That video could not be loaded.')); });
          asset = { video, src: url, type: 'video' };
        } else {
          asset = await loadImage(url);
          asset.type = 'image';
        }
        const id = 'u' + Date.now() + Math.random().toString(36).slice(2, 6);
        const sc = scenes[i++]; if (!sc) break;
        await addPicture(sc.id, id, asset);
      }
      catch (err) { setNote(err.message); }
    }
  }
  async function search(sceneId, q) {
    setPick({ sceneId, q, results: [], loading: true });
    try { const results = await searchFree(q); setPick({ sceneId, q, results, loading: false, error: results.length ? '' : 'No free pictures found for that. Try other words.' }); }
    catch (e) { setPick({ sceneId, q, results: [], loading: false, error: e.message }); }
  }
  async function choose(r) {
    try { await addPicture(pick.sceneId, r.id, await loadImage(r.url, true), r.credit); } catch (e) { setPick(p => ({ ...p, error: e.message })); }
  }

  function setAudioFile(kind, file) {
    if (!file) return;
    const asset = { blob: file, url: URL.createObjectURL(file), name: file.name };
    (kind === 'voice' ? setVoice : setMusic)(asset);
    setResult(null);
  }

  async function startVoiceRecording() {
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Voice recording is not supported in this browser. Try a current Chrome, Edge or Safari over HTTPS.');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStream.current = stream; voiceChunks.current = [];
      const recorder = new MediaRecorder(stream);
      voiceRecorder.current = recorder;
      recorder.ondataavailable = e => { if (e.data.size) voiceChunks.current.push(e.data); };
      recorder.onstop = () => {
        const blob = new Blob(voiceChunks.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size) setAudioFile('voice', new File([blob], `voiceover.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`, { type: blob.type }));
        stream.getTracks().forEach(track => track.stop()); voiceStream.current = null;
        setRecording(false);
      };
      recorder.start(); setRecording(true); setNote('Recording voiceover. Speak naturally, then stop when you are done.');
    } catch (e) { setNote(e.message || 'Microphone access was not available.'); }
  }

  function stopVoiceRecording() {
    if (voiceRecorder.current?.state === 'recording') voiceRecorder.current.stop();
  }

  async function make() {
    setNote(''); setResult(null); setProgress(0);
    abort.current = new AbortController();
    try {
      const { blob, ext } = await exportVideo(plan, media, setProgress, abort.current.signal, { voice, music, voiceVolume, musicVolume, clipVolume });
      const cover = await coverJpeg(plan, media);
      setResult({ blob, ext, cover, url: URL.createObjectURL(blob), size: blob.size });
    } catch (e) { if (e.name !== 'AbortError') setNote(e.message || 'The video could not be made in this browser.'); }
    finally { setProgress(null); }
  }

  const makeNow = () => { setStep(3); make(); };
  const slug = (title || scenes[0]?.text || 'reel').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'reel';
  const secs = total(plan);

  return (
    <div className="mk">
      <header className="mk-bar">
        <a href="#/" className="mk-back">← Studio</a>
        <ol className="mk-steps">{STEPS.map((s, i) => <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''}><button disabled={i > 0 && !scenes.length} onClick={() => setStep(i)}><span>{i + 1}</span>{s}</button></li>)}</ol>
        <span className="mk-local">Made on your device. Nothing is uploaded.</span>
      </header>

      <main className="mk-main">
        <section className="mk-work">
          {step === 0 && <>
            <h1>What is the video about?</h1>
            <p className="mk-sub">Write the words you want on screen. Each line or sentence becomes a scene. <button className="mk-link" onClick={() => { setTitle(SAMPLE.title); setScript(SAMPLE.script); }}>Fill in an example</button></p>
            <label>Title (optional) <input value={title} onChange={e => setTitle(e.target.value)} maxLength={60} placeholder="Shown on the first scene" /></label>
            <label>Script <textarea rows={7} value={script} onChange={e => setScript(e.target.value)} maxLength={1500} /></label>
            <div className="mk-row">
              <label>Your handle (optional) <input value={handle} onChange={e => setHandle(e.target.value.replace(/\s/g, ''))} maxLength={30} placeholder="yourname" /></label>
              <div className="mk-field"><span>Shape</span><div className="mk-seg">{Object.keys(SHAPES).map(s => <button key={s} className={s === shape ? 'on' : ''} onClick={() => { setShape(s); setResult(null); }}>{s}</button>)}</div></div>
            </div>
            <div className="mk-actions"><button className="mk-primary" onClick={() => makePlan(false)}>Plan my video</button></div>
            {AI_ON && <section className="mk-ai">
              <div className="mk-ai-heading"><div><h2>Write the plan with AI</h2><p>Choose a format and let AI turn your idea into a scene-by-scene script.</p></div><span className="mk-ai-tag">100+ formats</span></div>
              <label>Script format
                <select value={formatCategory} onChange={e => { setFormatCategory(e.target.value); const group = SCRIPT_FORMATS.find(g => g.category === e.target.value); if (group && !group.items.includes(format)) setFormat(group.items[0]); }}>
                  {SCRIPT_FORMATS.map(group => <option key={group.category} value={group.category}>{group.category}</option>)}
                </select>
              </label>
              <label>Format
                <select value={format} onChange={e => setFormat(e.target.value)}>
                  {SCRIPT_FORMATS.find(group => group.category === formatCategory)?.items.map(item => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <div className="mk-row">
                <label>Tone
                  <select value={tone} onChange={e => setTone(e.target.value)}>{['Clear and engaging','Conversational','Cinematic','Warm and personal','Witty','Authoritative','Inspirational','Documentary','Playful','Dramatic','Minimal and thoughtful'].map(x => <option key={x}>{x}</option>)}</select>
                </label>
                <label>Language
                  <select value={language} onChange={e => setLanguage(e.target.value)}>{['English','Hindi','Hinglish','Spanish','French','German','Portuguese','Japanese','Korean','Arabic'].map(x => <option key={x}>{x}</option>)}</select>
                </label>
              </div>
              <label>Target duration
                <select value={duration} onChange={e => setDuration(e.target.value)}>{[['15','15 seconds'],['30','30 seconds'],['45','45 seconds'],['60','1 minute'],['90','90 seconds'],['120','2 minutes'],['180','3 minutes']].map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select>
              </label>
              <p className="mk-fine">AI requests go through Studio's secure generation service. Your script is sent to the AI provider to create the plan. No visitor API key is needed.</p>
              <div className="mk-actions"><button className="mk-ghost" onClick={() => makePlan(false)}>Plan without AI</button><button className="mk-primary" disabled={!!busy} onClick={() => makePlan(true)}>{busy || 'Generate script with AI'}</button></div>
            </section>}
          </>}

          {step === 1 && <>
            <h1>Here is the plan</h1>
            <p className="mk-sub">{scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'}, {secs.toFixed(1)} seconds. Make it now, or change a line, its length or its picture first.</p>
            <div className="mk-go"><button className="mk-primary" onClick={makeNow}>Make my video</button><button className="mk-ghost" onClick={() => setStep(2)}>Change the look</button></div>
            <input ref={el => (up.el = el)} type="file" accept="image/*,video/*" multiple hidden onChange={onUpload} />
            <ol className="mk-scenes">{scenes.map((s, i) => (
              <li key={s.id}>
                <div className="mk-thumb" style={media[s.media] ? { backgroundImage: `url(${media[s.media].src})` } : null}><b>{i + 1}</b></div>
                <div className="mk-sbody">
                  <textarea rows={2} value={s.text} aria-label={`Scene ${i + 1} words`} onChange={e => patch(s.id, { text: e.target.value })} onBlur={e => patch(s.id, { dur: Math.max(s.dur, durFor(e.target.value)) })} />
                  <div className="mk-srow">
                    <label className="mk-dur">Seconds <input type="number" min="1" max="8" step="0.1" value={s.dur} onChange={e => patch(s.id, { dur: Math.max(1, Math.min(8, +e.target.value || 1)) })} /></label>
                    <button className="mk-link" onClick={() => { up.current = s.id; up.el.click(); }}>Add photo or video</button>
                    <button className="mk-link" onClick={() => search(s.id, s.search || s.text.split(/\s+/).filter(w => w.length > 3).slice(0, 3).join(' '))}>Find a free one</button>
                    {credits[s.media] && <span className="mk-credit">{credits[s.media].words}</span>}
                    <button className="mk-link mk-del" disabled={scenes.length < 2} onClick={() => setScenes(ss => ss.filter(x => x.id !== s.id))}>Remove</button>
                  </div>
                  {pick?.sceneId === s.id && <div className="mk-pick">
                    <form onSubmit={e => { e.preventDefault(); search(s.id, pick.q); }}><input value={pick.q} onChange={e => setPick({ ...pick, q: e.target.value })} aria-label="Search free pictures" /><button className="mk-ghost">Search</button><button type="button" className="mk-link" onClick={() => setPick(null)}>Close</button></form>
                    {pick.loading && <p>Searching Wikimedia Commons…</p>}
                    {pick.error && <p className="mk-warn">{pick.error}</p>}
                    <div className="mk-grid">{pick.results.map(r => <button key={r.id} onClick={() => choose(r)} title={`${r.credit.title} by ${r.credit.author}`}><img src={r.url} alt={r.credit.title} loading="lazy" /><span>{r.credit.words}</span></button>)}</div>
                  </div>}
                </div>
              </li>))}
            </ol>
            <div className="mk-actions"><button className="mk-ghost" onClick={() => setScenes(ss => [...ss, scene('New line', ss.length)])}>Add a scene</button><button className="mk-ghost" onClick={() => setStep(2)}>Change the look</button></div>
          </>}

          {step === 2 && <>
            <h1>Choose the look</h1>
            <p className="mk-sub">The preview updates as you choose.</p>
            <div className="mk-field"><span>Captions</span><div className="mk-chips">{CAPTIONS.map(c => <button key={c} className={c === caption ? 'on' : ''} onClick={() => { setCaption(c); setResult(null); }}>{c}</button>)}</div></div>
            <div className="mk-field"><span>Colour grade</span><div className="mk-chips">{Object.keys(LOOKS).map(c => <button key={c} className={c === look ? 'on' : ''} onClick={() => { setLook(c); setResult(null); }}>{c}</button>)}</div></div>
            <div className="mk-field"><span>Accent</span><div className="mk-swatches">{ACCENTS.map(c => <button key={c} aria-label={`Accent ${c}`} className={c === accent ? 'on' : ''} style={{ background: c }} onClick={() => { setAccent(c); setResult(null); }} />)}</div></div>
            <section className="mk-audio">
              <h2>Sound</h2>
              <p className="mk-audio-note">Add your own narration, record a voiceover, or place music under your video. Everything stays in this browser.</p>
              <div className="mk-audio-card">
                <div className="mk-audio-head"><b>Voiceover</b><span>{voice ? voice.name : 'No narration added'}</span></div>
                <div className="mk-audio-actions">
                  <button className="mk-ghost" onClick={() => voiceInput.current?.click()}>Upload voiceover</button>
                  {!recording ? <button className="mk-ghost" onClick={startVoiceRecording}>Record voiceover</button> : <button className="mk-primary" onClick={stopVoiceRecording}>Stop recording</button>}
                  {voice && <button className="mk-link" onClick={() => { URL.revokeObjectURL(voice.url); setVoice(null); setResult(null); }}>Remove</button>}
                </div>
                <input ref={voiceInput} type="file" accept="audio/*" hidden onChange={e => { setAudioFile('voice', e.target.files?.[0]); e.target.value = ''; }} />
                {voice && <audio className="mk-audio-player" controls src={voice.url} />}
                <label className="mk-audio-volume">Voice volume <input type="range" min="0" max="1.5" step="0.05" value={voiceVolume} onChange={e => setVoiceVolume(+e.target.value)} /><span>{Math.round(voiceVolume * 100)}%</span></label>
              </div>
              <div className="mk-audio-card">
                <div className="mk-audio-head"><b>Background music</b><span>{music ? music.name : 'Optional'}</span></div>
                <div className="mk-audio-actions">
                  <button className="mk-ghost" onClick={() => musicInput.current?.click()}>Upload music</button>
                  {music && <button className="mk-link" onClick={() => { URL.revokeObjectURL(music.url); setMusic(null); setResult(null); }}>Remove</button>}
                </div>
                <input ref={musicInput} type="file" accept="audio/*" hidden onChange={e => { setAudioFile('music', e.target.files?.[0]); e.target.value = ''; }} />
                {music && <audio className="mk-audio-player" controls src={music.url} />}
                <label className="mk-audio-volume">Music volume <input type="range" min="0" max="1" step="0.01" value={musicVolume} onChange={e => setMusicVolume(+e.target.value)} /><span>{Math.round(musicVolume * 100)}%</span></label>
              </div>
              <div className="mk-audio-card">
                <div className="mk-audio-head"><b>Clip sound</b><span>Original audio from uploaded video clips</span></div>
                <label className="mk-audio-volume">Clip volume <input type="range" min="0" max="1.5" step="0.05" value={clipVolume} onChange={e => setClipVolume(+e.target.value)} /><span>{Math.round(clipVolume * 100)}%</span></label>
              </div>
            </section>
            <div className="mk-actions"><button className="mk-primary" onClick={makeNow}>Make my video</button></div>
          </>}

          {step === 3 && <>
            <h1>{result ? 'Your video is ready' : progress !== null ? 'Making your video' : 'Check, then make'}</h1>
            <p className="mk-sub">{result ? `${secs.toFixed(1)} seconds, ${SHAPES[shape].join(' × ')}, ${(result.size / 1048576).toFixed(1)} MB, ${result.ext.toUpperCase()}.` : 'These are measured on your plan, not assumed.'}</p>
            {result && <div className="mk-go"><button className="mk-primary" onClick={() => save(result.blob, `${slug}.${result.ext}`)}>Download video</button><button className="mk-ghost" onClick={() => setStep(1)}>Change something</button></div>}
            {progress !== null && <div className="mk-progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin="0" aria-valuemax="100"><div style={{ width: progress * 100 + '%' }} /><span>Making your video… {Math.round(progress * 100)}%</span><button className="mk-link" onClick={() => abort.current?.abort()}>Stop</button></div>}
            <ul className="mk-checks">{checks.map(c => <li key={c.name} className={c.ok ? 'ok' : 'no'}><i aria-hidden="true">{c.ok ? '✓' : '!'}</i><div><b>{c.name}</b>{c.note && <span>{c.note}</span>}</div></li>)}</ul>
            {!result && progress === null && <div className="mk-actions"><button className="mk-primary" onClick={make}>Make the video</button></div>}
            {result && <div className="mk-deliver">
              <button className="mk-ghost" onClick={() => save(result.cover, `${slug}-cover.jpg`)}>Cover image</button>
              <button className="mk-ghost" onClick={() => save(text(srt(plan)), `${slug}-captions.srt`)}>Captions file</button>
              <button className="mk-ghost" onClick={() => save(text(postText(plan)), `${slug}-post.txt`)}>Post text</button>
              <button className="mk-ghost" onClick={() => save(text(creditsText(plan, credits)), `${slug}-credits.txt`)}>Credits</button>
            </div>}
            {result && <p className="mk-fine">{voice || music || Object.values(media).some(x => x?.type === 'video') ? 'Your selected audio tracks are mixed into the exported video.' : 'This one is silent. Add a voiceover or music under Look, then make it again.'}</p>}
          </>}
          {note && <p className="mk-warn" role="alert">{note}</p>}
        </section>

        <aside className="mk-side">
          {result && step === 3 ? <div className={'mk-preview s' + shape.replace(':', 'x')}><video src={result.url} controls loop playsInline /></div>
            : scenes.length ? <Preview plan={plan} media={media} paused={progress !== null} />
            : <div className={'mk-preview empty s' + shape.replace(':', 'x')}><p>Your preview appears here</p></div>}
        </aside>
      </main>
    </div>
  );
}
