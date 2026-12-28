import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Content security policy for the built site: only this app's own files may run,
// and the page may only talk to the services it actually uses.
// Google is allowed only when the site is built with a Google client ID, so a plain
// build stays as closed as it was before Save to Drive existed.
function policy(withGoogle, scriptApi) {
  const google = {
    script: ' https://accounts.google.com/gsi/client',
    style: ' https://accounts.google.com/gsi/style',
    connect: ' https://accounts.google.com/gsi/ https://www.googleapis.com',
    frame: "frame-src https://accounts.google.com/gsi/",
    img: ' https://*.googleusercontent.com'
  };
  return [
    "default-src 'none'",
    // wasm-unsafe-eval lets the sound encoder run in browsers that have none of their own
    "script-src 'self' 'wasm-unsafe-eval'" + (withGoogle ? google.script : ''),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com" + (withGoogle ? google.style : ''),
    'font-src https://fonts.gstatic.com',
    "img-src 'self' data: blob: https://upload.wikimedia.org https://thumb.wikimedia.org" + (withGoogle ? google.img : ''),
    "media-src 'self' blob:",
    "connect-src 'self' https://commons.wikimedia.org https://upload.wikimedia.org https://thumb.wikimedia.org" + (scriptApi ? ' ' + new URL(scriptApi).origin : '') + (withGoogle ? google.connect : ''),
    ...(withGoogle ? [google.frame] : []),
    "worker-src 'self' blob:",
    "base-uri 'self'",
    "form-action 'none'",
    "object-src 'none'"
  ].join('; ');
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const csp = {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy(!!env.VITE_GOOGLE_CLIENT_ID, env.VITE_SCRIPT_API_URL) }, injectTo: 'head-prepend' }
    ]
  };
  return { base: './', plugins: [react(), csp] };
});
