import { FIELD, LAY, LOOKS, T } from './background.js';
import { isCalm } from './motion.jsx';

/*
 * What shows while an image or video is being made: the start screen's lines, running through every frame of the panel
 * as if each were a window onto one background. When the result is there, its lines widen and the picture is inside them.
 * One hidden graphics canvas draws all of them, because a browser allows only a few.
 */
const FINISH = 2600; // milliseconds from the first line widening to the whole picture
const FADE = 500; // when there is no picture to show, or less motion is wanted
const PATIENCE = 5000; // how long to wait for a finished picture to load

const VERTEX = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}`;

// R size in pixels. W the part of the background seen here: left, bottom, width, height. Q where the picture lies in the frame, in the same order, from 0 to 1.
// P how far the finish is, F how far a plain fade is.
const DRAW = `#version 300 es
precision highp float;precision highp sampler2D;
uniform sampler2D H,L,I;uniform vec2 R;uniform vec4 W,Q,g0,g1,g2,g3,ln1,ln2,rim,sh;uniform float P,F;out vec4 o;
#define S(a,b,x) smoothstep(a,b,x)
vec3 introColor(float a){float q=S(-.35,1.35,a),z=1.-q,t=clamp(a,0.,1.);
  vec3 c=t<.45?mix(g0.rgb,g1.rgb,t/.45):t<.8?mix(g1.rgb,g2.rgb,(t-.45)/.35):mix(g2.rgb,g3.rgb,(t-.8)/.2);
  c=mix(c,z*z*z*g0.rgb+3.*z*z*q*g1.rgb+3.*z*q*q*g2.rgb+q*q*q*g3.rgb,sh.w);return mix(c,rim.rgb,sh.w*.3*S(.76,1.12,a));}
// px: how many pixels one unit of the background takes. Returns the line's strength in a.
vec4 intro(vec2 b,float px,out vec4 v,out float wdt){
  vec2 u=b/2.+3.5,i=floor(u),f=u-i,a=1.-f;
  vec4 X=vec4(a.x*a.x*a.x,4.-6.*f.x*f.x+3.*f.x*f.x*f.x,4.-6.*a.x*a.x+3.*a.x*a.x*a.x,f.x*f.x*f.x)/6.,Y=vec4(a.y*a.y*a.y,4.-6.*f.y*f.y+3.*f.y*f.y*f.y,4.-6.*a.y*a.y+3.*a.y*a.y*a.y,f.y*f.y*f.y)/6.;
  vec4 X1=vec4(-a.x*a.x,3.*f.x*f.x-4.*f.x,4.*a.x-3.*a.x*a.x,f.x*f.x)/2.,Y1=vec4(-a.y*a.y,3.*f.y*f.y-4.*f.y,4.*a.y-3.*a.y*a.y,f.y*f.y)/2.;
  vec4 X2=vec4(a.x,3.*f.x-2.,3.*a.x-2.,f.x),Y2=vec4(a.y,3.*f.y-2.,3.*a.y-2.,f.y);
  v=vec4(0);vec2 G=vec2(0);vec3 Q=vec3(0);
  for(int j=0;j<4;j++)for(int k=0;k<4;k++){vec4 s=texelFetch(H,ivec2(i)+ivec2(k-1,j-1),0);v+=s*X[k]*Y[j];G+=s.r*vec2(X1[k]*Y[j],X[k]*Y1[j]);Q+=s.r*vec3(X2[k]*Y[j],X1[k]*Y1[j],X[k]*Y2[j]);}
  float p=v.r,gl=length(G)+1e-5,w=gl*.5/px+1e-5,d=abs(fract(p)-.5),calm=gl/(length(vec3(Q.x,Q.y*1.414,Q.z))+1e-5)*2.;
  vec2 r=texelFetch(L,ivec2(int(floor(floor(p)+.5+4.669))&1023,0),0).rg;float m=.13;
  wdt=min(m*pow(r.x/m*(.55+.9*v.g),2.38)*3.5,.92);
  float op=clamp(mix(.6,r.y*(.45+.75*v.b),1.6),0.,1.)*S(5.8,58.,calm);
  float l=clamp((wdt*.5-d)/w+.5,0.,1.)*op*clamp(.38/w,0.,1.);
  vec2 M=b-vec2(720,450);float k=.5+.5*sin(dot(M,vec2(cos(sh.x),sin(sh.x)))/250.+v.g*2.);
  vec3 n=mix(ln1.rgb,ln2.rgb,S(.12,.88,k));float glow=pow(.5+.5*sin(dot(M,vec2(.8,-.6))/230.+p*.3-sh.y),10.);
  return vec4(mix(introColor(v.a),mix(n,vec3(step(.3,dot(ln1.rgb,vec3(.333)))),glow*.8),clamp(l*sh.z*(1.+1.5*glow),0.,1.)),w);}

void main(){
  vec2 uv=gl_FragCoord.xy/R,at=(uv-Q.xy)/Q.zw;float w;vec4 v;
  vec4 c=intro(W.xy+uv*W.zw,R.x/W.z,v,w);
  float e=abs(fract(v.r)-.5)*2.,h=fract(sin((floor(v.r)+3.)*127.1)*43758.5453);
  float grow=S(h*.35,h*.35+.6,P)*1.3-.16;
  float m=max(S(c.a*2.,-c.a*2.,e-grow)*S(0.,.04,P),S(.94,1.,P));
  vec3 im=textureLod(I,clamp(at,.001,.999),0.).rgb;
  float edge=exp(-abs(e-grow)*9.)*(1.-S(.6,.95,P));
  uvec2 n=uvec2(gl_FragCoord.xy);uint z=n.x*1973u+n.y*9277u+26699u;z=(z^(z>>13))*1274126177u;z^=z>>16;
  vec3 k=mix(c.rgb+(float(z&1023u)/1023.-.5)*.02,mix(im,im*.4+.6,edge*.5),m);
  // Next to a picture that doesn't fill its frame, the lines fade away.
  float a=1.-S(.1,.8,P)*(1.-step(0.,min(min(at.x,1.-at.x),min(at.y,1.-at.y))));
  a*=1.-F;o=vec4(k*a,a);
}`;

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).concat(1);

function start() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 16;
  const gl = cv.getContext('webgl2', { antialias: false, premultipliedAlpha: true });
  if (!gl?.getExtension('EXT_color_buffer_float')) return null;
  const program = (fs) => {
    const p = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, code);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return console.error(gl.getProgramInfoLog(p));
    const at = {};
    return { p, u: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
  };
  const curves = program(FIELD);
  const paint = program(DRAW);
  if (!curves || !paint) return null;

  const texture = (unit, target = gl.TEXTURE_2D, filter = gl.NEAREST) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(target, k, filter);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(target, k, gl.CLAMP_TO_EDGE);
    return t;
  };
  const field = texture(0);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 728, 458);
  const buffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, field, 0);
  texture(1, gl.TEXTURE_2D_ARRAY);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RG32F, 64, 64, 7);
  texture(2);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG32F, 1024, 1);
  const blank = texture(3);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));

  // The same numbers as on the start screen, and two more sets that the pattern travels through.
  let seed = 12345;
  const R = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const a = Float32Array.from({ length: 64 * 64 * 7 * 2 }, R);
  LAY.forEach((keys, z) => keys.forEach((k, c) => { const [w, h, v] = T.L[k]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[((z * 64 + y) * 64 + x) * 2 + c] = v[y * w + x]; }));
  const lines = new Float32Array(2048);
  for (let i = 0; i < 1024; i++) {
    const u = R();
    lines[i * 2] = T.wd[i] ?? [.06, .09, .13, .2, .34][[.3, .6, .8, .93, 1.01].findIndex((c) => u < c)];
    lines[i * 2 + 1] = T.op[i] ?? .35 + .65 * R();
  }
  const b = Float32Array.from(a, R);
  const c = Float32Array.from(a, R);
  const now = new Float32Array(a.length);
  gl.activeTexture(gl.TEXTURE2);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, 1, gl.RG, gl.FLOAT, lines);

  return {
    gl, cv, blank,
    /** Works out where the lines run at `t` seconds. One loop takes 100 seconds; the start screen's takes 5 minutes, and a wait is short. */
    bend(t, S) {
      const w = (t / 100) * 2 * Math.PI, m = S.morph / 50, s = m * Math.sin(w), k = m * (1 - Math.cos(w)), n = 1 / Math.sqrt(1 + s * s + k * k);
      for (let i = 0; i < now.length; i++) now[i] = .5 + n * (a[i] - .5 + s * (b[i] - .5) + k * (c[i] - .5));
      gl.disable(gl.BLEND);
      gl.activeTexture(gl.TEXTURE1);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, 64, 64, 7, gl.RG, gl.FLOAT, now);
      gl.useProgram(curves.p);
      gl.uniform1i(curves.u('N'), 1);
      const o = { wob: S.ease ? .1 : .18, dens: 2 ** ((S.density - 50) / 42), vary: S.variance / 100, scl: (S.scale / 100) * (1 + (S.breathe / 100) * Math.sin(w)), wav: S.waviness / 100, ang: (S.angle * Math.PI) / 180 + (t * 2 * Math.PI) / 90 };
      for (const x in o) gl.uniform1f(curves.u(x), o[x]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.viewport(0, 0, 728, 458);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(paint.p);
      gl.uniform1i(paint.u('H'), 0);
      gl.uniform1i(paint.u('L'), 2);
      gl.uniform1i(paint.u('I'), 3);
      ['c1', 'c2', 'c3', 'c4'].forEach((x, i) => gl.uniform4fv(paint.u(`g${i}`), rgb(S[x])));
      gl.uniform4fv(paint.u('ln1'), rgb(S.line));
      gl.uniform4fv(paint.u('ln2'), rgb(S.line2));
      gl.uniform4fv(paint.u('rim'), rgb(S.rim || S.c4));
      gl.uniform4f(paint.u('sh'), .8 + (t * 2 * Math.PI) / 90, (t * Math.PI) / 7, (S.opacity / 100) * 2.8, S.ease || 0);
    },
    draw(to, w, h, part, lies, picture, p, f) {
      // The canvas only ever grows, so that frames of different sizes don't make it start over.
      if (cv.width < w || cv.height < h) { cv.width = Math.max(cv.width, w); cv.height = Math.max(cv.height, h); }
      gl.viewport(0, 0, w, h);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, picture ?? blank);
      gl.uniform2f(paint.u('R'), w, h);
      gl.uniform4f(paint.u('W'), ...part);
      gl.uniform4f(paint.u('Q'), ...lies);
      gl.uniform1f(paint.u('P'), p);
      gl.uniform1f(paint.u('F'), f);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (to.width !== w || to.height !== h) { to.width = w; to.height = h; }
      const c2 = to.getContext('2d');
      c2.clearRect(0, 0, w, h);
      c2.drawImage(cv, 0, cv.height - h, w, h, 0, 0, w, h);
    },
    /** Copies a finished image, or a video's current frame, to the graphics card. */
    load(media, old) {
      gl.activeTexture(gl.TEXTURE3);
      const t = old ?? texture(3, gl.TEXTURE_2D, gl.LINEAR);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, media);
      if (media.tagName !== 'VIDEO') { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
      return t;
    },
    drop(t) { gl.deleteTexture(t); },
  };
}

let engine; // made when first needed; null when this browser can't
const frames = new Set();
let due = 0;
let last = 0;
let curvesAt = '';

const sizeOf = (m) => (m.tagName === 'VIDEO' ? [m.videoWidth, m.videoHeight] : [m.naturalWidth, m.naturalHeight]);
const isReady = (m) => (m.tagName === 'VIDEO' ? m.readyState >= 2 && m.videoWidth > 0 : m.complete && m.naturalWidth > 0);

/** Where the picture lies in its frame, as left, bottom, width and height from 0 to 1. The large one shows all of it, at the top; a small one fills its frame. */
function placeOf(media, box) {
  const [w, h] = sizeOf(media);
  const fit = getComputedStyle(media);
  const k = (fit.objectFit === 'cover' ? Math.max : Math.min)(box.width / w, box.height / h);
  const x = (w * k) / box.width, y = (h * k) / box.height;
  const top = fit.objectPosition.endsWith(' 0%') ? 0 : (1 - y) / 2;
  return [(1 - x) / 2, 1 - top - y, x, y];
}

function finish(f) {
  if (!frames.delete(f)) return;
  if (f.picture) engine?.drop(f.picture);
  f.onOver();
}

function paintFrame(f, now) {
  const box = f.canvas.getBoundingClientRect();
  const seen = box.width > 0 && box.bottom > 0 && box.top < innerHeight && (f.canvas.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) ?? true);
  if (!seen) return f.state !== 'working' && finish(f);

  let p = 0, fade = 0;
  if (f.state !== 'working') {
    f.asked ??= now;
    const wanted = f.state === 'done' && !isCalm();
    const media = wanted ? f.canvas.closest('figure, button')?.querySelector('video, img') : null; // a small video gets its still picture a little later
    if (f.began === undefined && (!wanted || media?.error || now - f.asked > PATIENCE)) { f.began = now; f.plain = true; }
    if (f.began === undefined && media && isReady(media)) f.began = now;
    if (f.began !== undefined && !f.plain) {
      try {
        if (media && isReady(media)) {
          if (!f.picture || media.tagName === 'VIDEO') f.picture = engine.load(media, f.picture);
          f.lies = placeOf(media, box);
        }
        p = (now - f.began) / FINISH;
      } catch { f.plain = true; f.began = now; }
    }
    if (f.plain) fade = (now - f.began) / FADE;
    if (p >= 1 || fade >= 1) return finish(f);
  }

  // The panel is one window onto the background, so the lines run on from one frame to the next.
  const panel = (f.canvas.closest('.output, .strip-pane') ?? f.canvas).getBoundingClientRect();
  const k = Math.min(1.5, 1440 / panel.width, 900 / panel.height);
  const left = 720 + (box.left - panel.left - panel.width / 2) * k, bottom = 450 - (box.bottom - panel.top - panel.height / 2) * k;
  const sharp = Math.min(devicePixelRatio || 1, 2);
  engine.draw(f.canvas, Math.max(1, Math.round(box.width * sharp)), Math.max(1, Math.round(box.height * sharp)), [left, bottom, box.width * k, box.height * k], f.lies ?? [0, 0, 1, 1], f.picture, p, fade);
  return undefined;
}

function tick(now) {
  due = frames.size ? requestAnimationFrame(tick) : 0;
  // 30 pictures a second is plenty while waiting. A finish gets all of them.
  if (now - last < 30 && ![...frames].some((f) => f.state !== 'working')) return;
  last = now;
  paintAll(now);
}

function paintAll(now) {
  const t = isCalm() ? 20 : now / 1000;
  for (const look of ['light', 'dark']) {
    const here = [...frames].filter((f) => (f.canvas.closest('[data-look]')?.dataset.look === 'dark' ? 'dark' : 'light') === look);
    if (!here.length) continue;
    if (curvesAt !== `${look} ${t}`) { engine.bend(t, LOOKS[look]); curvesAt = `${look} ${t}`; }
    here.forEach((f) => paintFrame(f, now));
  }
}

/**
 * Starts the lines on a canvas. Set `state` on what comes back when the status changes; `onOver` runs when the finish is done.
 * Returns null when this browser can't draw them.
 */
export function showLines(canvas, state, onOver) {
  if (engine === undefined) {
    engine = start();
    engine?.cv.addEventListener('webglcontextlost', () => { [...frames].forEach(finish); engine = undefined; });
  }
  if (!engine) return null;
  const f = { canvas, state, onOver };
  frames.add(f);
  paintAll(performance.now());
  if (!due) due = requestAnimationFrame(tick);
  return f;
}

export function hideLines(f) {
  if (frames.delete(f) && f.picture) engine?.drop(f.picture);
}
