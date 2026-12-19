# Studio companion

A small Chrome extension for the three things a web page is not allowed to do: draw on a live page, hide something private on it, and follow your clicks while you record.

Use it next to [the Studio recorder](https://heysuryansh.github.io/studio/#/record). The recorder captures the picture. This draws on top of it.

## What it does

✏️ **Pen, arrow, box** on any page, in five colours
🫥 **Cover** a rectangle over anything private, painted opaque rather than blurred, so the recording shows the cover and not what sat under it
🔦 **Spotlight** that dims the page except a circle around the pointer
👀 **Click rings** so a viewer can follow where you clicked
⌨️ **Shortcuts**: `Alt+Shift+D` to draw, `Alt+Shift+S` for the spotlight

## What it does not do

It does not record. It sends nothing anywhere, has no server, no analytics and no sign-in.

Being straight about the permission: `activeTab` plus `scripting` means that when you press the icon, Chrome does give this extension access to the page in front of you, which is what putting an overlay on it requires. The code here uses that access to add one layer on top and nothing else. It reads no text, no form fields and no cookies, and keeps no state between pages. The whole of it is four short files you can read in a few minutes, which is the only assurance worth offering.

Nothing is injected into any page until you press the icon or a shortcut, and only into the tab in front of you. Browser pages such as `chrome://` cannot be drawn on, which is Chrome's rule rather than a choice here.

While a drawing tool is on, the overlay sits over the page, so clicks go to the overlay and not to the page. Turn the tool off to click through. The spotlight and drawing share one canvas, so turning one on turns the other off.

## Install it

1. Open `chrome://extensions` and turn on developer mode.
2. Click **Load unpacked** and pick this `extension` folder.
3. Pin the icon, open the page you want to record, and press the icon.

There is no build step. The files here are the extension.

## Licence

MIT, the same as the rest of Studio. Written from the extension APIs, with no code taken from any other recorder.
