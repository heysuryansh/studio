import { useEffect, useMemo, useRef, useState } from 'react';
import { EXAMPLES, begin } from './start.js';
import { planFromScript, loadImage } from './maker/plan.js';
import { CAPTIONS, total } from './maker/render.js';
import Preview from './maker/Preview.jsx';

const ENGINE = {
  reel: '/plugin marketplace add heysuryansh/reel-maker\n/plugin install reel-maker@reel-maker',
  demo: '/plugin marketplace add heysuryansh/product-studio\n/plugin install product-demo@product-studio'
};
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const Mark = () => (
  <span className="mark" aria-hidden="true">
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="6" stroke="#fff" strokeWidth="1.5" /><path d="M6.6 5.6v4.8L10.4 8z" fill="#fff" /></svg>
  </span>
);

function Box({ id, text, setText }) {
  const [note, setNote] = useState('');
  const ref = useRef(null);
  const scenes = useMemo(() => planFromScript('', text), [text]);
  const secs = Math.round(total({ scenes }));
  const go = e => {
    e?.preventDefault();
    if (!scenes.length) { setNote('Write a line first, or pick an example below.'); ref.current.focus(); return; }
    begin(text);
  };
  return (
    <form className="box" onSubmit={go}>
      <label htmlFor={id}>What should your video say?</label>
      <textarea id={id} ref={ref} rows={4} maxLength={1500} value={text} placeholder={'We shipped dark mode today.\nYour eyes can rest now.'}
        onChange={e => { setText(e.target.value); setNote(''); }} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) go(e); }} />
      <div className="box-foot">
        <p role="status">{note || (scenes.length ? `${scenes.length} ${scenes.length === 1 ? 'scene' : 'scenes'}, about ${secs} seconds` : 'Each line becomes a scene')}</p>
        <button className="btn btn-go">Make my video</button>
      </div>
    </form>
  );
}

const Starters = ({ setText, id }) => (
  <p className="starters">Try an example: {EXAMPLES.map(x => <button key={x.id} type="button" onClick={() => { setText(x.text); document.getElementById(id)?.focus({ preventScroll: true }); }}>{x.name}</button>)}</p>
);

// The reel beside the box: the words being typed, drawn by the same code that makes the file.
function LiveReel({ text }) {
  const [shown, setShown] = useState({ text: '', typed: false });
  const [paused, setPaused] = useState(calm);
  const [media, setMedia] = useState({});
  const latest = useRef(text), wait = useRef(0); latest.current = text;
  // follow the typing a few times a second, then play from the top once it pauses
  useEffect(() => {
    if (!wait.current) wait.current = setTimeout(() => { wait.current = 0; const now = latest.current; setShown({ text: now, typed: !!now && !EXAMPLES.some(x => x.text === now) }); }, 220);
    const rest = setTimeout(() => setShown(s => (s.typed ? { ...s, typed: false } : s)), 1500);
    return () => clearTimeout(rest);
  }, [text]);
  const ex = shown.text ? EXAMPLES.find(x => x.text === shown.text) : EXAMPLES[0];
  const plan = useMemo(() => {
    const src = shown.text || EXAMPLES[0].text;
    let scenes = planFromScript(ex?.title || '', src);
    if (!scenes.length) scenes = planFromScript('', EXAMPLES[0].text);
    if (ex?.pictures) scenes = scenes.map((s, i) => ({ ...s, media: ex.id + i }));
    return { title: '', handle: '', shape: '9:16', caption: ex?.caption || CAPTIONS[0], look: 'Cinematic', accent: ex?.accent || '#74bcff', scenes };
  }, [shown.text, ex]);
  // while typing, hold on the line being written with every word lit
  const from = shown.typed ? total(plan) - 0.72 : 0;
  useEffect(() => {
    ex?.pictures?.forEach((p, i) => { if (!media[ex.id + i]) loadImage(p.src).then(img => setMedia(m => ({ ...m, [ex.id + i]: img }))).catch(() => {}); });
  }, [ex]);
  return (
    <div className="live">
      <Preview plan={plan} media={media} paused={paused} from={from} />
      <button className="live-b" onClick={() => setPaused(!paused)}>{paused ? 'Play' : 'Pause'}</button>
    </div>
  );
}

// Plays only while on screen, and not at all for people who ask for less motion.
function Clip({ src, poster, label }) {
  const ref = useRef(null);
  useEffect(() => {
    const v = ref.current; if (calm()) { v.controls = true; return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }, { threshold: 0.35 });
    io.observe(v); return () => io.disconnect();
  }, []);
  return <video ref={ref} src={src} poster={poster} muted loop playsInline preload="none" aria-label={label} />;
}

function Command({ name, text }) {
  const [done, setDone] = useState(false);
  return (
    <div className="cmd">
      <pre tabIndex={0} aria-label={`Commands to install ${name}`}>{text}</pre>
      <button onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1800); }).catch(() => {})}>{done ? 'Copied' : 'Copy'}</button>
    </div>
  );
}

const ASKED = [
  ['Is it free?', <>Yes. There is no account, no trial and no watermark. The code is <a href="https://github.com/heysuryansh/studio">open source</a> under the MIT licence.</>],
  ['Does anything leave my device?', <>Your words, pictures and finished video stay in your browser. If you search for a free picture, only the search words go to Wikimedia Commons. The page loads its fonts from Google Fonts.</>],
  ['How long does it take?', <>A words-only video is usually ready in seconds. Footage takes longer, and it depends on your device.</>],
  ['Can it write the script for me?', <>Not yet. You write the lines, and Studio handles the scenes, the timing and the type.</>],
  ['Can I edit my own footage?', <>Yes. Add up to 60 clips at once, then trim, split, speed up and reorder them on a timeline, with eight transitions, text you can place anywhere, and undo. It works on a phone too.</>],
  ['Can I add a voice or music?', <>Yes. Record a voiceover or add a file, and Studio moves the cuts and captions to where each line is said. Music and clip sound dip while the voice speaks.</>],
  ['Which browsers work?', <>Making a video needs a current Chrome, Edge or Safari, and it is always an MP4. iPhone clips open best in Safari, or in Chrome on a Mac. Recording your screen needs a computer.</>]
];

export default function Home() {
  const [text, setText] = useState('');
  useEffect(() => { document.title = 'Studio: type a few lines, download a video'; }, []);
  const use = x => { setText(x.text); begin(x.text); };
  return (
    <div className="home">
      <a className="skip" href="#top" onClick={e => { e.preventDefault(); document.getElementById('say').focus(); }}>Skip to the box</a>
      <header className="home-top">
        <a className="brand" href="#/"><Mark /> Studio</a>
        <nav aria-label="Main">
          <a href="#/record">Record</a>
          <a href="https://heysuryansh.vercel.app/work/studio.html">Case study</a>
          <a href="https://github.com/heysuryansh/studio">GitHub</a>
        </nav>
      </header>

      <main>
        <section className="hero">
          <div className="hero-t">
            <h1>Type a few lines. Download a video.</h1>
            <p className="lede">Studio turns each line into a scene, right here in your browser.</p>
            <Box id="say" text={text} setText={setText} />
            <Starters id="say" setText={setText} />
            <p className="starters">Filmed it already? <a href="#/make?clips">Start from your clips</a></p>
            <p className="fine">Free, no account. Your words and video never leave your device.</p>
          </div>
          <LiveReel text={text} />
        </section>

        <section className="sec">
          <h2>Type this, get this</h2>
          <p className="sec-p">Each video came out of the box above, exactly as you see it.</p>
          <div className="shots">
            {EXAMPLES.map(x => (
              <article key={x.id}>
                <Clip src={`./samples/${x.id}.mp4`} poster={`./samples/${x.id}.jpg`} label={`${x.name}: a video made with Studio`} />
                <blockquote>{x.text.split('\n').map(l => <span key={l}>{l}</span>)}</blockquote>
                <button className="btn ghost" onClick={() => use(x)}>Start with these words</button>
              </article>))}
          </div>
        </section>

        <section className="sec">
          <h2>Three steps, one of them typing</h2>
          <ol className="steps">
            <li><b>Type</b><span>Write what the video should say. A new line is a new scene, and the preview plays it as you go.</span></li>
            <li><b>Look it over</b><span>It opens on a timeline. Tap a word to change it, a clip to trim it, or the mark between two clips to pick a transition.</span></li>
            <li><b>Download</b><span>Studio checks that every caption fits, then hands you the video, a cover, captions and post text.</span></li>
          </ol>
        </section>

        <section className="sec two">
          <div>
            <h2>Rather show than tell?</h2>
            <p className="sec-p">Record your screen, a window, a tab or your camera, with your microphone. Add a countdown, pause midway, and download the file.</p>
            <a className="btn" href="#/record">Record my screen</a>
          </div>
          <div>
            <h2>See where it is going</h2>
            <p className="sec-p">The full app as 23 linked screens, for desktop and phone. This part is a prototype with sample content.</p>
            <div className="row"><a className="btn ghost" href="#/play/desktop/Brief">Open on desktop</a><a className="btn ghost" href="#/play/mobile/Home">Open on phone</a></div>
          </div>
        </section>

        <section className="sec">
          <h2>For bigger jobs, bring in the engines</h2>
          <p className="sec-p">Two open-source tools that run inside Claude Code. They can speak, add music, and film your real product, which a web page cannot do.</p>
          <div className="engines">
            <article>
              <video src="./samples/engine-reel.mp4" poster="./samples/engine-reel.jpg" controls playsInline preload="none" aria-label="A narrated reel made with Reel Maker" />
              <div>
                <h3>Reel Maker</h3>
                <p>Narrated reels with music, moving graphics and free pictures.</p>
                <Command name="Reel Maker" text={ENGINE.reel} />
                <a href="https://github.com/heysuryansh/reel-maker">Reel Maker on GitHub</a>
              </div>
            </article>
            <article className="wide">
              <video src="./samples/engine-demo.mp4" poster="./samples/engine-demo.jpg" controls playsInline preload="none" aria-label="A narrated product demo made with Product Studio" />
              <div>
                <h3>Product Studio</h3>
                <p>Walks through your product and returns a narrated video, a help article and a slide deck. Shown here on Harbor, a made-up app.</p>
                <Command name="Product Studio" text={ENGINE.demo} />
                <a href="https://github.com/heysuryansh/product-studio">Product Studio on GitHub</a>
              </div>
            </article>
          </div>
        </section>

        <section className="sec asked">
          <h2>Good to know</h2>
          <div>{ASKED.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
        </section>

        <section className="sec last">
          <h2>What will yours say?</h2>
          <Box id="say2" text={text} setText={setText} />
        </section>
      </main>

      <footer className="home-foot">
        Designed and built by <a href="https://heysuryansh.vercel.app">Suryansh Srivastava</a>. Free and open source.
      </footer>
    </div>
  );
}
