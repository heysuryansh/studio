// The small runtime the compiled design screens run on.
import React from 'react';
export const h = React.createElement;
export const Fragment = React.Fragment;

// Each screen's logic is a class with state and renderVals(); its template is attached by the compiler.
export class DCLogic extends React.Component {
  render() { return this.constructor.template(this.renderVals ? this.renderVals() : {}); }
}

const LITERAL = { true: true, false: false, null: null, undefined: undefined };
// {{ a.b.c }} lookup. Only dotted paths and simple literals, never expressions.
export function $(scope, path) {
  if (path in LITERAL) return LITERAL[path];
  if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
  let v = scope;
  for (const key of path.split('.')) { if (v == null) return undefined; v = v[key]; }
  return v;
}
export const str = v => (v == null || v === false ? '' : String(v));

const cache = new Map();
// "margin-top: 4px; color: red" -> { marginTop: '4px', color: 'red' }
export function css(text) {
  let o = cache.get(text);
  if (o) return o;
  o = {};
  for (const rule of String(text).split(/;(?![^(]*\))/)) {
    const i = rule.indexOf(':'); if (i < 0) continue;
    const k = rule.slice(0, i).trim(), v = rule.slice(i + 1).trim();
    if (k && v) o[k.startsWith('--') ? k : k.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
  }
  if (cache.size < 5000) cache.set(text, o);
  return o;
}

export function each(list, scope, as, render) {
  if (!Array.isArray(list)) return null;
  return list.map((item, i) => {
    const s = Object.create(scope); s[as] = item; s.$index = i;
    return h(Fragment, { key: i }, ...render(s));
  });
}
