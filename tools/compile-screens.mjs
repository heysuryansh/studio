// Compiles the design screens (screens/**/*.dc.html) into plain React modules
// under src/screens/. The screens are authored as templates with {{holes}},
// <sc-if>, <sc-for> and a small logic class; this turns each into real code
// at build time, so nothing is evaluated at runtime.
import { parse } from 'node-html-parser';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, rmSync } from 'node:fs';
import { join, dirname, posix, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const IN = join(ROOT, 'screens');
const OUT = join(ROOT, 'src', 'screens');
const assetExt = Object.fromEntries(readdirSync(join(ROOT, 'public', 'assets')).map(f => f.split('.')));
const boards = JSON.parse(readFileSync(join(IN, 'canvas.json'), 'utf8')).boards;

const walk = d => readdirSync(d).flatMap(f => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : f.endsWith('.dc.html') ? [join(d, f)] : []);
const J = JSON.stringify;
const HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;
const camel = s => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const RENAME = { class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', maxlength: 'maxLength', autocomplete: 'autoComplete', colspan: 'colSpan', rowspan: 'rowSpan', crossorigin: 'crossOrigin', srcset: 'srcSet', autofocus: 'autoFocus', spellcheck: 'spellCheck' };

// "a {{b}} c" -> code producing a string; "{{b}}" alone -> the raw value
function value(raw) {
  const whole = raw.match(/^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/);
  if (whole) return `$(s,${J(whole[1])})`;
  if (!HOLE.test(raw)) return J(raw);
  HOLE.lastIndex = 0;
  const parts = []; let last = 0, m;
  while ((m = HOLE.exec(raw))) { if (m.index > last) parts.push(J(raw.slice(last, m.index))); parts.push(`str($(s,${J(m[1])}))`); last = HOLE.lastIndex; }
  if (last < raw.length) parts.push(J(raw.slice(last)));
  return parts.join('+');
}

function link(href, file) {
  if (/\.dc\.html$/.test(href)) {
    const base = posix.dirname(file);
    const target = href.startsWith('/') ? href.slice(1) : posix.normalize(posix.join(base, href));
    return '#/play/' + target.replace(/\.dc\.html$/, '');
  }
  return href;
}

function node(n, file) {
  if (n.nodeType === 3) {
    const t = n.text;
    if (!t.trim() && t.includes('\n')) return null;
    return value(t.replace(/\s+/g, ' '));
  }
  if (n.nodeType !== 1) return null;
  const tag = n.rawTagName;
  const kids = () => n.childNodes.map(c => node(c, file)).filter(Boolean);
  if (tag === 'helmet') return null;
  if (tag === 'sc-if') return `($(s,${J(n.getAttribute('value').replace(/[{}\s]/g, ''))})?h(Fragment,null,${kids().join(',') || 'null'}):null)`;
  if (tag === 'sc-for') {
    const list = n.getAttribute('list').replace(/[{}\s]/g, ''), as = n.getAttribute('as') || 'item';
    return `each($(s,${J(list)}),s,${J(as)},(s)=>[${kids().join(',')}])`;
  }
  const props = [];
  for (let [k, v] of Object.entries(n.attributes)) {
    if (k.startsWith('hint-')) continue;
    if (k === 'style') { props.push(`style:css(${value(v)})`); continue; }
    if (k === 'href') {
      if (v.startsWith('#') && v.length > 1) { props.push(`href:${J(v)}`, `"data-scroll":${J(v.slice(1))}`); continue; }
      v = link(v, file);
      if (/^https?:/.test(v)) props.push('target:"_blank"', 'rel:"noopener noreferrer"');
    }
    if ((tag === 'input' || tag === 'textarea') && k === 'value' && !v.includes('{{')) k = 'defaultValue';
    if (k === 'checked') { props.push('defaultChecked:true'); continue; }
    if (v === '' && ['disabled', 'hidden', 'required', 'multiple', 'selected', 'readonly', 'autofocus'].includes(k)) { props.push(`${RENAME[k] || k}:true`); continue; }
    const name = RENAME[k] || (k.includes('-') && !/^(aria|data)-/.test(k) ? camel(k) : k);
    props.push(`${J(name)}:${value(v)}`);
  }
  if (tag === 'textarea') { props.push(`defaultValue:${J(n.text.trim())}`); return `h("textarea",{${props.join(',')}})`; }
  const c = kids();
  return `h(${J(tag)},{${props.join(',')}}${c.length ? ',' + c.join(',') : ''})`;
}

rmSync(OUT, { recursive: true, force: true });
const index = [];
for (const path of walk(IN)) {
  const file = relative(IN, path).split('\\').join('/');
  let src = readFileSync(path, 'utf8').replace(/\/_blob\/([0-9a-f]{32})/g, (_, id) => `./assets/${id}.${assetExt[id] || 'jpg'}`);
  const root = parse(src, { comment: false });
  const dc = root.querySelector('x-dc');
  const helmet = dc.querySelector('helmet');
  const styles = helmet ? helmet.querySelectorAll('style').map(s => s.text).join('\n') : '';
  const script = root.querySelector('script[data-dc-script]');
  const logic = script ? script.text : 'class Component extends DCLogic { renderVals() { return {}; } }';
  const body = dc.childNodes.map(c => node(c, file)).filter(Boolean);
  const name = file.replace(/\.dc\.html$/, '');
  const b = boards[file] || {};
  const out = `// Generated from screens/${file} by tools/compile-screens.mjs. Edit the source screen, not this file.
import { h, Fragment, DCLogic, $, str, css, each } from '../${'../'.repeat(name.split('/').length - 1)}dc.js';
${logic}
Component.template = (s) => h(Fragment, null, ${body.join(',\n')});
export default { Component, styles: ${J(styles)}, title: ${J(root.querySelector('title')?.text || name)}, w: ${b.w || 0}, h: ${b.h || 0}, fill: ${b.expand === 'fill'} };
`;
  mkdirSync(dirname(join(OUT, name)), { recursive: true });
  writeFileSync(join(OUT, name + '.js'), out);
  index.push(name);
}
writeFileSync(join(OUT, 'index.js'), `// Generated. One lazy import per screen.\nexport default {\n${index.sort().map(n => `  ${J(n)}: () => import(${J('./' + n + '.js')}),`).join('\n')}\n};\n`);
console.log(`compiled ${index.length} screens`);
