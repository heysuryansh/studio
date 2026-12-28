<div align="center">

# Studio

**Type a few lines. Download a video.**

Each line becomes a scene, right in your browser.<br>
Free, no account, and your words never leave your device.

[![Licence: MIT](https://img.shields.io/badge/licence-MIT-1f6feb)](LICENSE)
![Runs in your browser](https://img.shields.io/badge/runs%20in-your%20browser-1f6feb)
![No sign-up, no key](https://img.shields.io/badge/no%20sign--up-no%20key-1f6feb)

### [Try it now →](https://heysuryansh.github.io/studio/)

[<img src="docs/demo.gif" alt="Typing three lines into Studio, pressing Make my video, and getting a finished MP4" width="820">](https://heysuryansh.github.io/studio/)

[Record your screen](https://heysuryansh.github.io/studio/#/record) · [Case study](https://heysuryansh.vercel.app/work/studio.html) · [Companion extension](extension)

</div>

## Type this, get this

Each video came straight out of the app. Click one to start with its words.

| [<img src="public/samples/update.jpg" alt="A words-only product update reel" width="220">](https://heysuryansh.github.io/studio/#/make?example=update) | [<img src="public/samples/tips.jpg" alt="A words-only tips reel" width="220">](https://heysuryansh.github.io/studio/#/make?example=tips) | [<img src="public/samples/stars.jpg" alt="A reel with night-sky pictures" width="220">](https://heysuryansh.github.io/studio/#/make?example=stars) |
| :-- | :-- | :-- |
| We shipped dark mode today.<br>Your eyes can rest now.<br>Find it in Settings, under Appearance.<br>Tell us what to darken next. | Most screens ask you to read before you can act.<br>Start with the one thing people came to do.<br>Put it where the eye lands first.<br>Then remove a step and test again. | Want to see more stars tonight?<br>First, get away from the city lights.<br>Give your eyes twenty minutes in the dark.<br>Then look up and find the Milky Way. |

## How it works

1. **Type.** Write what the video should say. A new line is a new scene, and the preview plays it as you go.
2. **Look it over.** Every scene is listed. Change a line, add a picture, or pick another caption style by eye.
3. **Download.** Studio checks that every caption fits, then hands you the video, a cover image, captions and post text.

You can also link straight to a video in progress: `https://heysuryansh.github.io/studio/#/make?say=Your%20words%20here`

## Features

🎬 **Make a reel** from a few lines: timed scenes, 9 caption styles, 5 colour grades, MP4 at 1080 px

🔠 **No pictures needed.** Big type fills the frame with your words, or add your own photos and clips

🎵 **Add a voiceover or music**, recorded in the page or from a file

🎥 **Record** your whole screen, one window, one tab, a dragged area, or just your camera

🎙️ **Record your microphone and the sound from the page**, with hold to talk when you want quiet

⭕ **Put your camera in a circle** on top of the recording, in any corner, in three sizes

⏱️ **Set a countdown, pause mid-way, or have it stop by itself** after a set number of minutes

✂️ **Get the file straight away** as MP4, or WebM where a browser cannot write MP4

💾 **Save to your own Google Drive** and get a link to share, when the site is built with a Google client ID

✏️ **Draw, cover up, spotlight and show your clicks** on any live page with the [companion extension](extension)

🖼️ **Free pictures with the credits written for you**, from Wikimedia Commons

🔒 **Nothing leaves your device**: no account, no analytics, no server holding your video

🎛️ **Play the whole product**: 23 designed screens for desktop and phone, with the case study behind them

## What works today

|  | What you get | How real is it |
| --- | --- | --- |
| **Make a reel** | Write a script, get timed scenes, pick pictures, choose from 9 caption styles and 5 colour grades, download the video (MP4, 1080 px), cover image, captions file, post text and picture credits | **Real.** The video is made on your device |
| **Record my screen** | Screen, window, tab, area or camera, with microphone and page sound, countdown, pause, auto-stop, camera circle, then download or save to Drive | **Real.** The recording is made on your device |
| **Play the product** | Every designed screen, desktop and mobile, clickable from start to finish | **Prototype** with sample content |
| **Agentic product demo** | The designed flow where Studio signs in, walks your product and records it for you | **Prototype.** Driving a live product needs the real engine below |

The prototype screens say "Prototype · sample content" at the top so nobody mistakes them for the working part.

## Design decisions

Six choices shape the product. Each one came with something I said no to.

1. **The plan is the interface.** The main screen is the numbered scene plan: read it, change a line, approve. _Said no to_ a timeline editor and a chat-only app.
2. **Choose by eye, never by name.** Every caption style, look and transition is a live tile on your own frame. _Said no to_ a dropdown of style names.
3. **A refusal is a feature.** Each check is shown, a failure is explained in one line, and the fix happens in view. _Said no to_ a silent auto-fix.
4. **You sign in, the agent never does.** The hand-off has its own screen, with a plain line on what the agent will and will not touch. _Said no to_ saving a login to make it faster.
5. **The phone decides, the desktop makes.** The phone is built for the seconds it takes to approve a plan. _Said no to_ a full editor squeezed onto a phone.
6. **Blue means the agent.** Blue is only the agent acting or proposing, ink is yours, amber is a gap, green is a passed check. _Said no to_ a dark, cinematic editor theme.

[Read the full case study →](https://heysuryansh.vercel.app/work/studio.html) It covers the problem, the motion rules, the visual system and what I would test next.

## The companion extension

A web page is not allowed to draw on another page, hide part of it, or follow your clicks across tabs. The small Chrome extension in [`extension/`](extension) does those three things while the recorder captures the picture: pen, arrow, box, an opaque cover for anything private, spotlight, click rings. Nothing touches a page until you press the icon, and then only the tab in front of you. No build step, load the folder unpacked.

## Run the real engines

Both engines are free and open source, and run inside Claude Code. They do what a web page
cannot: drive your real product, speak, and check the result before handing it over.

Product Studio, at 1.10.0, records a workflow in your product and returns a narrated video, a
help article, a slide deck, a GIF and a thumbnail from the same recording. It films wide,
square, vertical, or inside a drawn phone with taps and swipes, and it can hand you a silent
cut first so you approve the pictures before a word is voiced. Its
[guide](https://github.com/heysuryansh/product-studio/blob/main/docs/guide.md) lists what you
can ask for.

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

- **Your words, pictures, recordings and finished video:** nothing. They stay on your device.
- **Free pictures:** if you search, your search words go to Wikimedia Commons, and the pictures load from there. Only pictures whose licence allows reuse are shown, and the credits are written for you.
- **AI script plan:** off, and hidden, on the public site. If you build your own copy with the Worker below, your script goes through it to Groq.
- **Save to Drive:** only if you press it. The file goes from your browser straight to Google with the narrow `drive.file` scope, which can only touch files this app created. Studio has no server in the middle and keeps no copy.
- Fonts load from Google Fonts.

A content security policy in the page allows only those destinations, and Google is only allowed in builds that have Drive turned on.

## AI script generation setup

Off unless you build with a Worker address, and the button stays hidden until then. The optional Cloudflare Worker in `worker/` powers it. Create a Groq API key, deploy the Worker, and set it as a secret with `npx wrangler secret put GROQ_API_KEY`. Configure `VITE_SCRIPT_API_URL` to the deployed Worker origin when building the site. The Worker applies a basic per-IP request limit. Groq free-tier availability and limits can change. Do not put provider keys in the frontend.

## Save to Drive setup

Off unless you build with a client ID. In the [Google Cloud console](https://console.cloud.google.com/apis/credentials), create an OAuth client ID of type Web application, add your site's origin to the authorised JavaScript origins, enable the Google Drive API, then build with:

```
VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com npm run build
```

Visitors sign in to their own Google account in Google's own window. Studio never sees the password, and the button is hidden when no client ID is set.

## Known limits

- Studio does not write the script for you. You type the lines.
- A reel is silent unless you add a voiceover or music. With sound, it is recorded in real time and some browsers save WebM.
- MP4 export needs a current Chrome, Edge or Safari. Other browsers fall back to a WebM recording made in real time.
- Captions are timed evenly across each scene, not to speech.
- Screen recording needs a computer. No mobile browser allows it, and Chrome and Edge only offer page sound when you share a tab.
- Hold to talk only hears the key while the Studio tab is in front, so the recording bar has a hold button too.

## Run it yourself

```
npm install
npm run dev
```

`npm run build` compiles the design screens in `screens/` into React (see `tools/compile-screens.mjs`) and builds the site into `dist/`.

`npm test` runs the recording engine against stand-in browser APIs: what ends a recording, when the microphone is live, where a chosen area lands, and what happens when a browser refuses page sound. No screen needed, no dependencies added.



## Licence

MIT. Designed and built by Suryansh Srivastava.
