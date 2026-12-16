# Studio

[![Studio: a sentence in, a checked, finished video out](docs/banner.png)](https://heysuryansh.github.io/studio/)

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
- **AI plan (optional):** if you paste your own Anthropic key, your title and script go straight from your browser to Anthropic. The key is kept in memory only and is gone when you close the tab. This path has not been tested with a live key.
- Fonts load from Google Fonts.

A content security policy in the page allows only those destinations.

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
