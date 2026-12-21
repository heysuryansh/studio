import { useEffect } from 'react';

const Mark = () => (
  <span className="mark" aria-hidden="true">
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><circle cx="8" cy="8" r="6" stroke="#fff" strokeWidth="1.5" /><path d="M6.6 5.6v4.8L10.4 8z" fill="#fff" /></svg>
  </span>
);

export default function Home() {
  useEffect(() => { document.title = 'Studio: a sentence in, a finished video out'; }, []);
  return (
    <div className="home">
      <header className="home-top">
        <a className="brand" href="#/"><Mark /> Studio</a>
        <nav>
          <a href="#/play/Main">Case study</a>
          <a href="https://github.com/heysuryansh/studio">GitHub</a>
        </nav>
      </header>

      <main className="home-main">
        <p className="eyebrow">Agentic video app · desktop and phone</p>
        <h1>A sentence in.<br />A checked, finished video out.</h1>
        <p className="lede">
          Studio is the face for two open-source video engines: Reel Maker for short social reels, and Product Studio for real product demos.
          Make a reel right here, or play the whole designed product.
        </p>

        <section className="doors">
          <a className="door door-main" href="#/make">
            <span className="tag live">Works now</span>
            <h2>Make a reel</h2>
            <p>Write a few lines, add photos or pick free ones, choose captions by eye, and download the video. It all runs in your browser. Your photos never leave it.</p>
            <span className="go">Start →</span>
          </a>
          <div className="door">
            <span className="tag">Prototype · sample content</span>
            <h2>Play the product</h2>
            <p>The full design as 23 linked screens: brief, plan, look, making, checks and hand-over.</p>
            <div className="row">
              <a className="btn" href="#/play/desktop/Brief">Desktop</a>
              <a className="btn ghost" href="#/play/mobile/Home">Phone</a>
            </div>
          </div>
          <div className="door">
            <span className="tag live">Works now</span>
            <h2>Record my screen</h2>
            <p>Record your screen, a window, a tab, an area or your camera, with your microphone and the sound from the page. Countdown, pause, a circle for your camera, and a file you download. It runs on your device.</p>
            <div className="row">
              <a className="btn" href="#/record">Record →</a>
            </div>
            <p className="door-foot">
              The agent that walks a product on its own is still a prototype:
              {' '}<a href="#/play/desktop/DemoBrief">desktop</a> · <a href="#/play/mobile/New">phone</a>
            </p>
          </div>
        </section>

        <section className="engines">
          <h3>Run the real engines</h3>
          <p>
            Driving a live product needs a browser the agent can steer, speak over and check, which a web page cannot do.
            Product Studio films a workflow wide, square, vertical or inside a drawn phone, and can hand you a silent cut
            to approve before anything is voiced. The engines run inside a coding agent. In Claude Code:
          </p>
          <div className="cmds">
            <div>
              <b>Product Studio</b>
              <pre>{`/plugin marketplace add heysuryansh/product-studio
/plugin install product-demo@product-studio`}</pre>
              <a href="https://github.com/heysuryansh/product-studio">github.com/heysuryansh/product-studio</a>
            </div>
            <div>
              <b>Reel Maker</b>
              <pre>{`/plugin marketplace add heysuryansh/reel-maker
/plugin install reel-maker@reel-maker`}</pre>
              <a href="https://github.com/heysuryansh/reel-maker">github.com/heysuryansh/reel-maker</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="home-foot">
        Designed and built by <a href="https://github.com/heysuryansh">Suryansh Srivastava</a>. Free and open source.
      </footer>
    </div>
  );
}
