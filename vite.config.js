import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Content security policy for the built site: only this app's own files may run,
// and the page may only talk to the services it actually uses.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://upload.wikimedia.org https://thumb.wikimedia.org",
  "media-src 'self' blob:",
  "connect-src 'self' https://commons.wikimedia.org https://upload.wikimedia.org https://thumb.wikimedia.org https://api.anthropic.com",
  "worker-src 'self' blob:",
  "base-uri 'self'",
  "form-action 'none'",
  "object-src 'none'"
].join('; ');

const csp = {
  name: 'csp-meta',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }]
};

export default defineConfig({ base: './', plugins: [react(), csp] });
