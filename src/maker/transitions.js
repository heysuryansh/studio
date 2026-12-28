// How one picture becomes the next, drawn on the graphics chip.
//
// Three rules keep these from looking cheap:
//   1. The cut hides at the fastest or brightest moment, so two pictures never sit side by side.
//   2. Blur is real: each frame is averaged over the time a camera shutter would be open.
//   3. Light is mixed as light (linear), so nothing turns grey or muddy half way.
// At p = 0 the frame is exactly the first picture and at p = 1 exactly the second.
export const TRANSITIONS = {
  Fade: { secs: 0.6, id: 0 }, Zoom: { secs: 0.55, id: 1 }, Whip: { secs: 0.45, id: 2 }, Spin: { secs: 0.6, id: 3 },
  Slide: { secs: 0.6, id: 4 }, Flash: { secs: 0.5, id: 5 }, 'Light leak': { secs: 1, id: 6 }, Glitch: { secs: 0.35, id: 7 }
};

const VERT = 'attribute vec2 a;varying vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}';
const FRAG = `precision highp float;
varying vec2 v; uniform sampler2D A, B; uniform float p, shut, ratio; uniform int kind;
const float N = 36.;
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
vec3 enc(vec3 c){ return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
// beyond its edge a picture carries on as its own reflection, so a move never uncovers a hole
vec2 fold(vec2 u){ return 1. - abs(mod(u, 2.) - 1.); }
vec3 a(vec2 u){ return lin(texture2D(A, fold(u)).rgb); }
vec3 b(vec2 u){ return lin(texture2D(B, fold(u)).rgb); }
float hash(vec2 q){ return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float cloud(vec2 q){ return .55 * noise(q) + .3 * noise(q * 2.1 + 7.) + .15 * noise(q * 4.3 + 3.); }
// brighter than the screen can show: ease towards warm white, never towards a neon colour
vec3 soft(vec3 c){
  float m = max(c.r, max(c.g, c.b)); if (m <= .8) return c;
  vec3 film = mix(c, .8 + .2 * (1. - exp(-(c - .8) * 2.5)), step(.8, c)), hue = c / m * (.8 + .2 * (1. - exp(-(m - .8) * 2.5)));   // each colour filling up, and the colour held
  return mix(mix(hue, film, .55), vec3(1., .97, .92), 1. - exp(-(m - .8) * .3));
}
// out of focus: a disc of taps, turned a little for every pixel
vec3 defocus(vec2 u, float r, bool first){ vec3 c = vec3(0.); float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832; for (float i = 0.; i < 28.; i++) { float d = sqrt((i + .5) / 28.) * r, an = i * 2.39996 + j; vec2 q = u + d * vec2(cos(an) / ratio, sin(an)); c += first ? a(q) : b(q); } return c / 28.; }
float grain(){ return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); }

// where the picture is at one instant t: the first speeds away, the second arrives and settles
vec3 moving(vec2 u, float t){
  // each frame shows one picture only; the swap falls between two frames, at top speed
  bool first = p < .5; float k = first ? t * 2. : (1. - t) * 2., e = k * k * k * k, way = first ? 1. : -1.;
  if (kind == 2) { vec2 q = (u - .5) / (1. + .12 * e) + .5; q.x += way * e * k * 1.7; return first ? a(q) : b(q); }
  if (kind == 1) { float s = exp(first ? e * 1.35 : -e * .5); vec2 q = (u - .5) / s + .5; return first ? a(q) : b(q); }
  if (kind == 3) { float r = way * e * 1.75, s = 1. + (first ? .6 : .95) * e; vec2 q = (u - .5) * vec2(ratio, 1.) / s; q = mat2(cos(r), sin(r), -sin(r), cos(r)) * q; q = q / vec2(ratio, 1.) + .5; return first ? a(q) : b(q); }
  float o = 1. - t; o = 1. - o * o * o * o * o; o = mix(o, smoothstep(0., 1., t), .25);             // slide: quick off the mark, soft landing
  if (u.y < o) return b(vec2(u.x, u.y + 1. - o));
  float gap = u.y - o, shade = 1. - .55 * o - .35 * o * exp(-gap * 14.);
  return a((vec2(u.x, u.y - o * .22) - .5) * (1. - .05 * o) + .5) * max(shade, 0.);
}

void main(){
  vec3 c = vec3(0.);
  if (kind == 0) {                                                                                   // fade: melts out of focus and back, so the two never read as a double exposure
    float k = sin(3.14159 * p), rad = .045 * k * k, m = smoothstep(.12, .88, p); vec2 q = (v - .5) / (1. + .03 * p) + .5, z = (v - .5) / (1.03 - .03 * p) + .5;
    c = m <= 0. ? defocus(q, rad, true) : m >= 1. ? defocus(z, rad, false) : mix(defocus(q, rad, true), defocus(z, rad, false), m);
    c = mix(c, mix(a(v), b(v), step(.5, p)), step(rad, .0004));
  }
  else if (kind <= 4) {
    float j = grain();
    for (float i = 0.; i < N; i++) c += moving(v, clamp(p + ((i + j) / N - .5) * shut, 0., 1.));
    c /= N;
  }
  else if (kind == 5) {                                                                              // flash: the exposure runs away, then recovers
    bool first = p < .42; float k = first ? p / .42 : 1. - (p - .42) / .58; k = first ? k * k * k : k * k * k * k;
    vec2 q = (v - .5) / (1. + .05 * k) + .5; vec3 s = first ? a(q) : b(q), glow = vec3(0.); float j = grain() * 6.2832;
    for (float i = 0.; i < 16.; i++) { float r = sqrt((i + .5) / 16.) * .11, an = i * 2.39996 + j; vec2 o = r * vec2(cos(an) / ratio, sin(an)); glow += first ? a(q + o) : b(q + o); }
    c = soft(s * exp2(5. * k) + glow / 16. * 4. * k + vec3(1., .96, .9) * k * k * 1.4);
    c = mix(s, c, smoothstep(0., .04, k));
  }
  else if (kind == 6) {                                                                              // light leak: warm light floods in from the side and burns out the cut
    float d = p * 1.2, peak = exp(-pow((p - .5) * 9.5, 2.)), env = smoothstep(0., .22, p) * smoothstep(1., .72, p);
    vec2 q = vec2(v.x * ratio, v.y), warp = vec2(cloud(q * 1.4 + vec2(d, 3.)), cloud(q * 1.4 + vec2(8., -d))) - .5, u = v + warp * vec2(.5, .35);
    // a beam slides in from one side while a second answers from the other; the picture stays visible under both
    float x1 = mix(-.35, .95, smoothstep(0., 1., p)), x2 = mix(1.45, .1, smoothstep(0., 1., p));
    float one = exp(-pow((u.x - x1 + (u.y - .5) * .35) * 2.6, 2.)), two = exp(-pow((u.x - x2 - (u.y - .5) * .5) * 3.4, 2.)), core = exp(-pow((u.x - x1 + .06 + (u.y - .5) * .35) * 7., 2.));
    vec3 light = vec3(1., .13, .015) * one * .75 + vec3(1., .3, .04) * two * .5 + vec3(1., .62, .28) * core * .7;
    light *= env * (.75 + .5 * cloud(q * 2.6 + d));
    vec3 s = p < .5 ? a(v) : b(v);
    c = soft(s * (1. + 1.1 * env * one + 9. * peak * peak) + light * (1. + 2.2 * peak) + vec3(1., .62, .33) * pow(peak, 3.) * 5.);
    // the brightest moment stays amber, deepest where the beam is not
    c *= mix(vec3(1.), mix(vec3(1., .36, .1), vec3(1., .88, .66), clamp(one * .9 + core * .5 + (cloud(q * 1.7 - d) - .5) * .6, 0., 1.)), .92 * peak);
    c = mix(s, c, smoothstep(0., .03, env)); c += (hash(gl_FragCoord.xy + p) - .5) * .012 * env;
  }
  else {                                                                                             // glitch: a torn signal, held on short steps
    float beat = floor(p * 6.), s = beat < 1. ? .4 : beat < 4. ? 1. : beat < 5. ? .75 : .35; s *= step(.02, p) * step(p, .98);
    bool first = p < .5; float shift = 0.;
    for (float i = 0.; i < 7.; i++) { float at = hash(vec2(beat + 3.7, i * 1.31)), h = mix(.015, .13, hash(vec2(beat, i + 20.))); shift += step(at, v.y) * step(v.y, at + h) * (step(.5, hash(vec2(beat, i + 40.))) - .5) * mix(.12, .36, hash(vec2(beat, i + 60.))); }
    float jump = (hash(vec2(beat, 7.)) - .5) * .05, fine = (noise(vec2(v.y * 190., beat * 5.)) - .5) * .012, sp = (.01 + .012 * hash(vec2(beat, 9.))) * s;
    vec2 q = vec2(v.x + (shift + fine) * s, v.y + jump * s); vec2 o = vec2(sp + abs(shift) * .06 * s, 0.);
    c = first ? vec3(a(q + o).r, a(q).g, a(q - o).b) : vec3(b(q + o).r, b(q).g, b(q - o).b);
    c = soft(c * (1. + .45 * s * hash(vec2(beat, 12.))) + abs(shift) * s * vec3(.03, .05, .07));
  }
  gl_FragColor = vec4(enc(c), 1.);
}`;

const engines = new Map(); // one small drawing engine per picture size
function engine(W, H) {
  const key = W + 'x' + H; if (engines.has(key)) return engines.get(key);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false }); let made = null;
  if (gl) {
    const part = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram(); gl.attachShader(prog, part(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, part(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);
    if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(prog, 'a'), 2, gl.FLOAT, false, 0, 0);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.viewport(0, 0, W, H);
      const tex = [0, 1].map(i => { gl.activeTexture(gl.TEXTURE0 + i); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, x] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, x); return t; });
      made = { canvas, gl, tex, at: Object.fromEntries(['A', 'B', 'p', 'shut', 'ratio', 'kind'].map(n => [n, gl.getUniformLocation(prog, n)])) };
    }
  }
  // browsers allow only a handful of these at once
  if (engines.size > 4) { const [old, e] = engines.entries().next().value; e?.gl.getExtension('WEBGL_lose_context')?.loseContext(); engines.delete(old); }
  engines.set(key, made); return made;
}

// Paints the change from picture `a` to picture `b` (both canvases the size of ctx) at p, 0 to 1.
export function drawTransition(ctx, name, a, b, p, secs) {
  const { width: W, height: H } = ctx.canvas, e = engine(W, H), t = TRANSITIONS[name] || TRANSITIONS.Fade;
  if (!e || e.gl.isContextLost()) { if (e) engines.delete(W + 'x' + H); const q = p * p * (3 - 2 * p); ctx.drawImage(a, 0, 0); ctx.globalAlpha = q; ctx.drawImage(b, 0, 0); ctx.globalAlpha = 1; return; }
  const { gl, tex, at } = e;
  [a, b].forEach((c, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c); });
  gl.uniform1i(at.A, 0); gl.uniform1i(at.B, 1); gl.uniform1i(at.kind, t.id); gl.uniform1f(at.p, p); gl.uniform1f(at.ratio, W / H);
  // the shutter stays open for just over one frame, and closes as the move starts and ends
  gl.uniform1f(at.shut, Math.min((1.3 / 30) / secs, 2 * p, 2 * (1 - p)));
  gl.drawArrays(gl.TRIANGLES, 0, 3); ctx.drawImage(e.canvas, 0, 0);
}
