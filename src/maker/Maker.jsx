import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ACCENTS, CAPTIONS, LOOKS, SHAPES, runChecks, srt, total } from './render.js';
import { MAX_SCENES, MAX_STILL, cut, firstTrim, headOf, isClip, lines, spread, startOf } from './timeline.js';
import { decode, linesFromTaps, listen, matchLines, retime } from './voice.js';
import Player from './Player.jsx';
import ClipEditor, { Num } from './ClipEditor.jsx';
import TapAlong from './TapAlong.jsx';
import { takeStart } from '../start.js';
import { SAMPLE, creditsText, durFor, loadImage, planFromScript, planWithAI, postText, scene, searchFree } from './plan.js';
import { SCRIPT_FORMATS, DEFAULT_FORMAT } from './scriptFormats.js';
import './maker.css';

// Shown only when the site was built with a script service, so nobody meets a button that cannot work.
const AI_ON = !!(import.meta.env.VITE_SCRIPT_API_URL || window.STUDIO_AI_API_URL);
const STEPS = ['Brief', 'Plan', 'Look', 'Make'];
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
const text = s => new Blob([s], { type: 'text/plain' });
const newId = () => 'u' + Date.now() + Math.random().toString(36).slice(2, 7);
const isVideo = f => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name);
// what a voice match depends on; if any of it changes, the match is out of date
const shapeOf = scenes => JSON.stringify(scenes.map(s => [s.text, s.dur, !!s.join]));

export default function Maker() {
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState('');
  const [script, setScript] = useState('');
  const [handle, setHandle] = useState('');
  const [shape, setShape] = useState('9:16');
  const [caption, setCaption] = useState(CAPTIONS[0]);
  const [look, setLook] = useState('Cinematic');
  const [accent, setAccent] = useState(ACCENTS[0]);
  const [between, setBetween] = useState('Fade');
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
  const [open, setOpen] = useState(null); // the scene whose trim bar is showing
  const [matched, setMatched] = useState(null); // { shape } once captions follow the voice
  const [tapping, setTapping] = useState(false);
  const [size, setSize] = useState('1080p');
  const [over, setOver] = useState(false);
  const player = useRef(null), dropZone = useRef(null), clipInput = useRef(null), dragged = useRef(null), chosen = useRef(false);
  const voiceRecorder = useRef(null);
  const voiceChunks = useRef([]);
  const voiceStream = useRef(null);
  const voiceInput = useRef(null);
  const musicInput = useRef(null);
  const abort = useRef(null);
  const up = useRef(null);
  useEffect(() => () => { if (voiceRecorder.current?.state === 'recording') voiceRecorder.current.stop(); voiceStream.current?.getTracks().forEach(track => track.stop()); }, []);

  const plan = useMemo(() => ({ title, handle, shape, caption, look, accent, between, scenes }), [title, handle, shape, caption, look, accent, between, scenes]);
  const delay = matched ? headOf(plan) : 0;
  const stale = !!matched && matched.shape !== shapeOf(scenes);
  const audio = useMemo(() => ({ voice, music, voiceVolume, musicVolume, clipVolume, delay }), [voice, music, voiceVolume, musicVolume, clipVolume, delay]);
  const checks = useMemo(() => (scenes.length ? runChecks(plan, media, credits, voice?.dur ? voice : null, delay) : []), [plan, media, credits, voice, delay]);
  const hasClips = scenes.some(s => isClip(media[s.media]));

  // Footage lives only in this tab, so ask before it is lost.
  useEffect(() => {
    if (!hasClips) return; const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [hasClips]);

  // Words from the home page, or from a link, open straight on the plan with the preview playing.
  useEffect(() => {
    if (/[?&]clips\b/.test(location.hash)) { dropZone.current?.scrollIntoView({ block: 'center' }); return; }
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
      // footage already here is shared out over the new lines, keeping the moments picked
      const kept = scenes.filter(s => isClip(media[s.media]));
      setScenes(kept.length ? spread(next, kept.map(s => ({ ...s, clip: media[s.media] })), c => ({ ...scene('', 0), ...sceneFrom(c) })).slice(0, MAX_SCENES) : next); setMatched(null); setStep(1);
    } catch (e) { setNote(e.message || 'That did not work.'); }
    finally { setBusy(''); }
  }

  async function addPicture(sceneId, id, img, credit) {
    setMedia(m => ({ ...m, [id]: img })); if (credit) setCredits(c => ({ ...c, [id]: credit }));
    patch(sceneId, { media: id }); setPick(null);
  }
  const sceneFrom = c => ({ media: c.media, speed: c.speed || 1, mute: c.mute, focus: c.focus });
  // One file for one scene; any more go to the scenes after it.
  async function onUpload(e) {
    const files = [...e.target.files].filter(f => f.type.startsWith('image/') || isVideo(f)); e.target.value = '';
    let i = scenes.findIndex(s => s.id === up.current); setNote('');
    for (const f of files) {
      const sc = scenes[i++]; if (!sc) break;
      try {
        const id = newId();
        if (isVideo(f)) {
          setBusy(`Reading ${f.name}…`);
          const clip = await (await import('./clips.js')).readClip(f), own = firstTrim(clip), dur = Math.min(clip.duration, sc.text.trim() ? sc.dur : own.dur);
          setMedia(m => ({ ...m, [id]: clip })); patch(sc.id, { media: id, speed: 1, dur: Math.round(dur * 100) / 100, in: Math.round(Math.max(0, (clip.duration - dur) / 2) * 100) / 100 }); setOpen(sc.id); setPick(null);
        } else { const img = await loadImage(URL.createObjectURL(f)); img.type = 'image'; await addPicture(sc.id, id, img); }
      } catch (err) { setNote(`${f.name}: ${err.message}`); }
    }
    setBusy('');
  }

  // Many clips at once: shared out over the lines if there are words waiting for pictures, or one scene each.
  async function addClips(fileList) {
    const { inOrder, readClip } = await import('./clips.js');
    const files = inOrder([...fileList].filter(isVideo)); if (!files.length) { setNote('Those are not video files. Photos can be added to a scene in the plan.'); return; }
    setNote(''); setResult(null);
    const typed = scenes.length ? scenes : planFromScript(title, script), fill = typed.length > 0 && typed.every(s => !media[s.media]);
    const space = fill ? MAX_SCENES : MAX_SCENES - scenes.length, got = [], bad = [];
    for (const [k, f] of files.slice(0, space).entries()) {
      setBusy(`Reading clip ${k + 1} of ${Math.min(space, files.length)}…`);
      try { got.push({ media: newId(), clip: await readClip(f) }); } catch { bad.push(f.name); }
    }
    setBusy('');
    if (got.length) {
      setMedia(m => ({ ...m, ...Object.fromEntries(got.map(c => [c.media, c.clip])) }));
      setScenes(fill ? spread(typed, got, c => ({ ...scene('', 0), ...sceneFrom(c) })).slice(0, MAX_SCENES) : [...scenes, ...got.map(c => ({ ...scene('', 0), ...sceneFrom(c), ...firstTrim(c.clip) }))]);
      // footage wants captions over it, its own colours and clean cuts, unless a look was already picked
      if (!chosen.current && !hasClips) { setCaption(c => (c === 'Big type' ? 'Karaoke' : c)); setLook('Plain'); setBetween('Cut'); }
      setStep(1);
    }
    setNote([bad.length && `Could not open ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ` and ${bad.length - 3} more` : ''}. iPhone clips open best in Safari, or in Chrome on a Mac.`, files.length > space && `A video holds up to ${MAX_SCENES} scenes, so ${files.length - space} clips were left out.`].filter(Boolean).join(' '));
  }
  const drop = { onDragOver: e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setOver(true); } }, onDragLeave: () => setOver(false), onDrop: e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); addClips(e.dataTransfer.files); } };

  const move = (from, to) => { if (to < 0 || to >= scenes.length || from === to) return; setResult(null); setScenes(ss => { const out = [...ss]; const [x] = out.splice(from, 1); out.splice(to, 0, x); return out; }); };
  function cutHere(i) {
    const s = scenes[i], lt = (player.current?.time() ?? 0) - startOf(plan, i);
    if (lt < 0.2 || lt > s.dur - 0.2) { setNote(`Move the playhead inside scene ${i + 1} first, at least 0.2 seconds from either end.`); return; }
    if (scenes.length >= MAX_SCENES) { setNote(`A video holds up to ${MAX_SCENES} scenes.`); return; }
    setNote(''); setResult(null);
    setScenes(ss => ss.flatMap(x => (x.id === s.id ? cut(x, lt, scene('', 0).id) : [x])));
  }

  async function search(sceneId, q) {
    setPick({ sceneId, q, results: [], loading: true });
    try { const results = await searchFree(q); setPick({ sceneId, q, results, loading: false, error: results.length ? '' : 'No free pictures found for that. Try other words.' }); }
    catch (e) { setPick({ sceneId, q, results: [], loading: false, error: e.message }); }
  }
  async function choose(r) {
    try { await addPicture(pick.sceneId, r.id, await loadImage(r.url, true), r.credit); } catch (e) { setPick(p => ({ ...p, error: e.message })); }
  }

  async function setAudioFile(kind, file) {
    if (!file) return;
    const asset = { blob: file, url: URL.createObjectURL(file), name: file.name };
    setResult(null); setNote(''); if (kind === 'voice') setMatched(null);
    const set = kind === 'voice' ? setVoice : setMusic; set(asset);
    if (kind !== 'voice') return;
    try { const b = await decode(file); setVoice({ ...asset, dur: b.duration, heard: listen(b.getChannelData(0), b.sampleRate) }); }
    catch (e) { setVoice(null); setNote(e.message); }
  }

  // Moves every cut and caption to where the voice says its line.
  const spokenTexts = lines(plan).filter(l => l.text.trim()).map(l => l.text);
  function followVoice(taps) {
    setTapping(false); setNote(''); setResult(null);
    if (!spokenTexts.length) { setNote('Write the lines the voice says in the plan first.'); return; }
    const found = taps ? linesFromTaps(spokenTexts, taps, voice.heard) : matchLines(spokenTexts, voice.heard);
    if (!found) { setNote('Could not tell the lines apart in this recording. Try tapping along instead.'); return; }
    const next = retime(plan, media, found, voice.dur).scenes;
    setScenes(next); setMatched({ shape: shapeOf(next) }); player.current?.playFrom(0);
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
      player.current?.pause();
      const { exportVideo } = await import('./export.js');
      const { blob, cover, notes, W, H } = await exportVideo(plan, media, setProgress, abort.current.signal, audio, size);
      if (notes.length) setNote(notes.join(' '));
      setResult({ blob, cover, W, H, silent: !voice && !music && !(clipVolume > 0 && scenes.some(s => media[s.media]?.sound && !s.mute)), url: URL.createObjectURL(blob), size: blob.size });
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

      <main className={'mk-main' + (step === 1 && open !== null ? ' trimming' : '')}>
        <section className="mk-work">
          <input ref={clipInput} type="file" accept="video/*,.mov,.mkv" multiple hidden aria-label="Choose clips" onChange={e => { const f = [...e.target.files]; e.target.value = ''; addClips(f); }} />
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
            <section ref={dropZone} className={'mk-drop' + (over ? ' over' : '')} {...drop}>
              <div><h2>Have footage? Start from your clips</h2><p>Pick up to {MAX_SCENES} at once. Each opens ready to trim, and any script above is shared across them.</p></div>
              <button className="mk-ghost" disabled={!!busy} onClick={() => clipInput.current.click()}>{busy || 'Choose clips'}</button>
            </section>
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
            <p className="mk-sub">{scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'}, {secs.toFixed(1)} seconds. {hasClips ? 'Open a clip to trim it. A line can run across several clips.' : 'Make it now, or change a line, its length or its picture first.'}</p>
            <div className="mk-go"><button className="mk-primary" onClick={makeNow}>Make my video</button><button className="mk-ghost" onClick={() => setStep(2)}>Look and sound</button><button className="mk-ghost" disabled={!!busy} onClick={() => clipInput.current.click()}>{busy || 'Add clips'}</button></div>
            {stale && <p className="mk-stale">The cuts changed after they were matched to the voice. <button className="mk-link" onClick={() => followVoice()}>Match again</button></p>}
            <input ref={el => (up.el = el)} type="file" accept="image/*,video/*" multiple hidden onChange={onUpload} />
            <ol className={'mk-scenes' + (over ? ' over' : '')} {...drop}>{scenes.map((s, i) => { const m = media[s.media], clip = isClip(m) ? m : null, joined = s.join && i > 0; return (
              <li key={s.id} className={joined ? 'joined' : ''} onDragOver={e => { if (dragged.current !== null) e.preventDefault(); }} onDrop={e => { if (dragged.current === null) return; e.preventDefault(); move(dragged.current, i); dragged.current = null; }}>
                <button type="button" className="mk-thumb" draggable onDragStart={e => { dragged.current = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i + 1)); }} onDragEnd={() => { dragged.current = null; }} onClick={() => player.current?.seek(startOf(plan, i))} aria-label={`Show scene ${i + 1}`} title="Click to show, drag to reorder" style={m ? { backgroundImage: `url(${clip ? clip.strip?.[Math.min(clip.strip.length - 1, Math.floor(((s.in || 0) / clip.duration) * clip.strip.length))] || clip.poster.src : m.src})` } : null}><b>{i + 1}</b></button>
                <div className="mk-sbody">
                  {!joined && <textarea rows={clip && !s.text ? 1 : 2} value={s.text} placeholder="Caption (optional)" aria-label={`Scene ${i + 1} words`} onChange={e => patch(s.id, { text: e.target.value, times: undefined })} onBlur={e => { if (!clip && e.target.value.trim()) patch(s.id, { dur: Math.max(s.dur, durFor(e.target.value)) }); }} />}
                  <div className="mk-srow">
                    {clip ? <button className="mk-link" aria-expanded={open === s.id} onClick={() => { setOpen(open === s.id ? null : s.id); player.current?.seek(startOf(plan, i)); }}>{open === s.id ? 'Close trim' : `Trim, ${s.dur.toFixed(1)} s`}</button>
                      : <Num label="Seconds" value={s.dur} min={0.5} max={MAX_STILL} onSet={v => patch(s.id, { dur: Math.round(v * 100) / 100 })} />}
                    <button className="mk-link" disabled={!!busy} onClick={() => { up.current = s.id; up.el.click(); }}>{m ? 'Replace' : 'Add photo or video'}</button>
                    {!clip && <button className="mk-link" onClick={() => search(s.id, s.search || s.text.split(/\s+/).filter(w => w.length > 3).slice(0, 3).join(' '))}>Find a free one</button>}
                    {joined && <button className="mk-link" onClick={() => patch(s.id, { join: false })}>Give it its own line</button>}
                    {i > 0 && !joined && !s.text.trim() && <button className="mk-link" onClick={() => patch(s.id, { join: true, text: '' })}>Same line as above</button>}
                    {credits[s.media] && <span className="mk-credit">{credits[s.media].words}</span>}
                    <span className="mk-move"><button className="mk-link" disabled={!i} aria-label={`Move scene ${i + 1} up`} onClick={() => move(i, i - 1)}>↑</button><button className="mk-link" disabled={i === scenes.length - 1} aria-label={`Move scene ${i + 1} down`} onClick={() => move(i, i + 1)}>↓</button></span>
                    <button className="mk-link mk-del" disabled={scenes.length < 2} aria-label={`Remove scene ${i + 1}`} onClick={() => { setResult(null); setScenes(ss => ss.filter(x => x.id !== s.id)); }}>Remove</button>
                  </div>
                  {clip && open === s.id && <ClipEditor s={s} n={i + 1} clip={clip} shape={shape} onChange={p => patch(s.id, p)} onCut={() => cutHere(i)} onShow={lt => player.current?.seek(startOf(plan, i) + Math.max(0, lt))} />}
                  {pick?.sceneId === s.id && <div className="mk-pick">
                    <form onSubmit={e => { e.preventDefault(); search(s.id, pick.q); }}><input value={pick.q} onChange={e => setPick({ ...pick, q: e.target.value })} aria-label="Search free pictures" /><button className="mk-ghost">Search</button><button type="button" className="mk-link" onClick={() => setPick(null)}>Close</button></form>
                    {pick.loading && <p>Searching Wikimedia Commons…</p>}
                    {pick.error && <p className="mk-warn">{pick.error}</p>}
                    <div className="mk-grid">{pick.results.map(r => <button key={r.id} onClick={() => choose(r)} title={`${r.credit.title} by ${r.credit.author}`}><img src={r.url} alt={r.credit.title} loading="lazy" /><span>{r.credit.words}</span></button>)}</div>
                  </div>}
                </div>
              </li>); })}
            </ol>
            <div className="mk-actions"><button className="mk-ghost" disabled={scenes.length >= MAX_SCENES} onClick={() => { setResult(null); setScenes(ss => [...ss, scene('New line', ss.length)]); }}>Add a scene</button><button className="mk-ghost" onClick={() => setStep(2)}>Look and sound</button></div>
          </>}

          {step === 2 && <>
            <h1>Choose the look</h1>
            <p className="mk-sub">The preview updates as you choose.</p>
            <div className="mk-field"><span>Captions</span><div className="mk-chips">{CAPTIONS.map(c => <button key={c} className={c === caption ? 'on' : ''} onClick={() => { chosen.current = true; setCaption(c); setResult(null); }}>{c}</button>)}</div></div>
            <div className="mk-field"><span>Colour grade</span><div className="mk-chips">{Object.keys(LOOKS).map(c => <button key={c} className={c === look ? 'on' : ''} onClick={() => { chosen.current = true; setLook(c); setResult(null); }}>{c}</button>)}</div></div>
            <div className="mk-field"><span>Accent</span><div className="mk-swatches">{ACCENTS.map(c => <button key={c} aria-label={`Accent ${c}`} className={c === accent ? 'on' : ''} style={{ background: c }} onClick={() => { setAccent(c); setResult(null); }} />)}</div></div>
            <div className="mk-field"><span>Between scenes</span><div className="mk-chips">{['Cut', 'Fade'].map(c => <button key={c} className={c === between ? 'on' : ''} onClick={() => { chosen.current = true; setBetween(c); setResult(null); }}>{c}</button>)}</div></div>
            <section className="mk-audio">
              <h2>Sound</h2>
              <p className="mk-audio-note">Add your own narration, record a voiceover, or place music under your video. Everything stays in this browser.</p>
              <div className="mk-audio-card">
                <div className="mk-audio-head"><b>Voiceover</b><span>{voice ? voice.name : 'No narration added'}</span></div>
                <div className="mk-audio-actions">
                  <button className="mk-ghost" onClick={() => voiceInput.current?.click()}>Upload voiceover</button>
                  {!recording ? <button className="mk-ghost" onClick={startVoiceRecording}>Record voiceover</button> : <button className="mk-primary" onClick={stopVoiceRecording}>Stop recording</button>}
                  {voice && <button className="mk-link" onClick={() => { URL.revokeObjectURL(voice.url); setVoice(null); setMatched(null); setTapping(false); setScenes(ss => ss.map(s => ({ ...s, times: undefined }))); setResult(null); }}>Remove</button>}
                </div>
                <input ref={voiceInput} type="file" accept="audio/*" hidden onChange={e => { setAudioFile('voice', e.target.files?.[0]); e.target.value = ''; }} />
                {voice && <audio className="mk-audio-player" controls src={voice.url} />}
                {voice && !tapping && <div className="mk-follow">
                  <p className="mk-fine">{stale ? 'The cuts changed since they were matched.' : matched ? 'Cuts and captions follow the voice. If a line lands early or late, tap along instead.' : `Move the cuts and captions to where the voice says each of your ${spokenTexts.length} lines. It listens for the pauses, so it works in any language.`}</p>
                  <div className="mk-audio-actions"><button className="mk-primary" disabled={!voice.heard} onClick={() => followVoice()}>{!voice.heard ? 'Listening…' : matched ? 'Match again' : 'Match captions to the voice'}</button><button className="mk-link" disabled={!voice.heard || !spokenTexts.length} onClick={() => { player.current?.pause(); setTapping(true); }}>Tap along instead</button></div>
                </div>}
                {voice && tapping && <TapAlong voice={voice} texts={spokenTexts} onDone={followVoice} onClose={() => setTapping(false)} />}
                <label className="mk-audio-volume">Voice volume <input type="range" min="0" max="1.5" step="0.05" value={voiceVolume} onChange={e => { setVoiceVolume(+e.target.value); setResult(null); }} /><span>{Math.round(voiceVolume * 100)}%</span></label>
              </div>
              <div className="mk-audio-card">
                <div className="mk-audio-head"><b>Background music</b><span>{music ? music.name : 'Optional'}</span></div>
                <div className="mk-audio-actions">
                  <button className="mk-ghost" onClick={() => musicInput.current?.click()}>Upload music</button>
                  {music && <button className="mk-link" onClick={() => { URL.revokeObjectURL(music.url); setMusic(null); setResult(null); }}>Remove</button>}
                </div>
                <input ref={musicInput} type="file" accept="audio/*" hidden onChange={e => { setAudioFile('music', e.target.files?.[0]); e.target.value = ''; }} />
                {music && <audio className="mk-audio-player" controls src={music.url} />}
                <label className="mk-audio-volume">Music volume <input type="range" min="0" max="1" step="0.01" value={musicVolume} onChange={e => { setMusicVolume(+e.target.value); setResult(null); }} /><span>{Math.round(musicVolume * 100)}%</span></label>
              </div>
              <div className="mk-audio-card">
                <div className="mk-audio-head"><b>Clip sound</b><span>From your own clips. It dips while the voice speaks.</span></div>
                <label className="mk-audio-volume">Clip volume <input type="range" min="0" max="1.5" step="0.05" value={clipVolume} onChange={e => { setClipVolume(+e.target.value); setResult(null); }} /><span>{Math.round(clipVolume * 100)}%</span></label>
              </div>
            </section>
            <div className="mk-actions"><button className="mk-primary" onClick={makeNow}>Make my video</button></div>
          </>}

          {step === 3 && <>
            <h1>{result ? 'Your video is ready' : progress !== null ? 'Making your video' : 'Check, then make'}</h1>
            <p className="mk-sub">{result ? `${secs.toFixed(1)} seconds, ${result.W} × ${result.H}, ${(result.size / 1048576).toFixed(1)} MB, MP4.` : 'These are measured on your plan, not assumed.'}</p>
            {result && <div className="mk-go"><button className="mk-primary" onClick={() => save(result.blob, `${slug}.mp4`)}>Download video</button><button className="mk-ghost" onClick={() => setStep(1)}>Change something</button></div>}
            {progress !== null && <div className="mk-progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin="0" aria-valuemax="100"><div style={{ width: progress * 100 + '%' }} /><span>Making your video… {Math.round(progress * 100)}%</span><button className="mk-link" onClick={() => abort.current?.abort()}>Stop</button></div>}
            <ul className="mk-checks">{checks.map(c => <li key={c.name} className={c.ok ? 'ok' : 'no'}><i aria-hidden="true">{c.ok ? '✓' : '!'}</i><div><b>{c.name}</b>{c.note && <span>{c.note}</span>}</div></li>)}</ul>
            {progress === null && <div className="mk-size"><div className="mk-seg" role="group" aria-label="Size">{[['1080p', '1080p'], ['2K', '2K, sharper and larger']].map(([v, l]) => <button key={v} className={v === size ? 'on' : ''} aria-pressed={v === size} onClick={() => { setSize(v); setResult(null); }}>{l}</button>)}</div>{!result && <button className="mk-primary" onClick={make}>Make the video</button>}</div>}
            {result && <div className="mk-deliver">
              <button className="mk-ghost" onClick={() => save(result.cover, `${slug}-cover.jpg`)}>Cover image</button>
              <button className="mk-ghost" onClick={() => save(text(srt(plan)), `${slug}-captions.srt`)}>Captions file</button>
              <button className="mk-ghost" onClick={() => save(text(postText(plan)), `${slug}-post.txt`)}>Post text</button>
              <button className="mk-ghost" onClick={() => save(text(creditsText(plan, credits)), `${slug}-credits.txt`)}>Credits</button>
            </div>}
            {result?.silent && <p className="mk-fine">This one is silent. Add a voiceover or music under Look, then make it again.</p>}
          </>}
          {note && <p className="mk-warn" role="alert">{note}</p>}
        </section>

        <aside className="mk-side">
          {result && step === 3 ? <div className={'mk-preview s' + shape.replace(':', 'x')}><video src={result.url} controls loop playsInline /></div>
            : scenes.length ? <Player plan={plan} media={media} audio={audio} api={player} />
            : <div className={'mk-preview empty s' + shape.replace(':', 'x')}><p>Your preview appears here</p></div>}
        </aside>
      </main>
    </div>
  );
}
