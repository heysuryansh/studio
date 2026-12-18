# Studio

<a href="https://heysuryansh.github.io/studio/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png"><img src="docs/banner.png" alt="Studio: one sentence in, one video out"></picture></a>

**A sentence in. A checked, finished video out.**

Studio brings two of my tools into one place: **Reel Maker** (short vertical videos from a script) and **Product Studio** (a recorded demo of your own product). It is a design project first: 23 designed screens for desktop and mobile, a case study, and a working reel maker you can use in your browser.

### [Try it now →](https://heysuryansh.github.io/studio/)

No sign-up, no install, no key needed.

## What works today

| | What you get | How real is it |
|---|---|---|
| **Make a reel** | Write a script, get timed scenes, pick pictures, choose from 8 caption styles and 5 colour grades, download the video (MP4, 1080 px), cover image, captions file, post text and picture credits | **Real.** The video is made on your device |
| **Play the product** | Every designed screen, desktop and mobile, clickable from start to finish | **Prototype** with sample content |
| **Record my product** | The designed flow for signing in, walking through and recording a product demo | **Prototype.** Recording a live product needs the real engine below |

The prototype screens say "Prototype · sample content" at the top so nobody mistakes them for the working part.

## Design decisions

Six choices shape the product. Each one came with something I said no to.

1. **The plan is the interface.** The main screen is the numbered scene plan: read it, change a line, approve. *Said no to* a timeline editor and a chat-only app.
2. **Choose by eye, never by name.** Every caption style, look and transition is a live tile on your own frame. *Said no to* a dropdown of style names.
3. **A refusal is a feature.** Each check is shown, a failure is explained in one line, and the fix happens in view. *Said no to* a silent auto-fix.
4. **You sign in, the agent never does.** The hand-off has its own screen, with a plain line on what the agent will and will not touch. *Said no to* saving a login to make it faster.
5. **The phone decides, the desktop makes.** The phone is built for the seconds it takes to approve a plan. *Said no to* a full editor squeezed onto a phone.
6. **Blue means the agent.** Blue is only the agent acting or proposing, ink is yours, amber is a gap, green is a passed check. *Said no to* a dark, cinematic editor theme.

[Read the full case study →](https://heysuryansh.github.io/studio/#/play/Main) It covers the problem, the motion rules, the visual system and what I would test next.

## Run the real engines

Both engines are free and open source, and run inside Claude Code.

```
/plugin marketplace add heysuryansh/product-studio
/plugin install product-demo@product-studio
```

```
/plugin marketplace add heysuryansh/reel-maker
/plugin install reel-maker@reel-maker
```

Source: [product-studio](https://github.com/heysuryansh/product-studio) · [reel-maker](https://github.com/heysuryansh/reel-maker)

## What leaves your browser

- **Your script, pictures and finished video:** nothing. They stay on your device.
- **Free pictures:** if you search, your search words go to Wikimedia Commons, and the pictures load from there. Only pictures whose licence allows reuse are shown, and the credits are written for you.
- **AI script plan:** script briefs are sent through the Studio AI Worker to Groq for generation. Provider credentials stay server-side. The AI Worker must be deployed and configured by the site owner; visitors do not need API keys.
- Fonts load from Google Fonts.

A content security policy in the page allows only those destinations.

## AI script generation setup

The optional Cloudflare Worker in `worker/` powers AI script generation. Create a Groq API key, deploy the Worker, and set it as a secret with `npx wrangler secret put GROQ_API_KEY`. Configure `VITE_SCRIPT_API_URL` to the deployed Worker origin when building the site. The Worker applies a basic per-IP request limit. Groq free-tier availability and limits can change. Do not put provider keys in the frontend.

## Known limits

- No voice and no music. Add sound in the app you post from.
- MP4 export needs a current Chrome, Edge or Safari. Other browsers fall back to a WebM recording made in real time.
- Captions are timed evenly across each scene, not to speech.

## Run it yourself

```
npm install
npm run dev
```

`npm run build` compiles the design screens in `screens/` into React (see `tools/compile-screens.mjs`) and builds the site into `dist/`.

## Licence

MIT. Designed and built by Suryansh Srivastava.
