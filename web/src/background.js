// Ana's settings, from the mock-ups: 40b for light, 50 for dark. `turn` is the seconds for one full turn of the colors,
// `ease` blends all four colors in one long curve, and `rim` is a hint of another color at its end.
export const LOOKS = {
  light: {"density": 92, "scale": 138, "waviness": 143, "thickness": 350, "variance": 238, "opacity": 13, "line": "#476896", "c1": "#bbd2ea", "c2": "#e2e6ee", "c3": "#f6ebe2", "c4": "#f2ccb5", "angle": 53, "seed": 0, "speed": 0, "morph": 31, "breathe": 34, "softness": 50, "line2": "#9f5f44"},
  dark: {"density": 92, "scale": 138, "waviness": 143, "thickness": 350, "variance": 238, "opacity": 22, "line": "#04050c", "c1": "#233661", "c2": "#222139", "c3": "#41283c", "c4": "#724b46", "angle": 53, "seed": 0, "speed": 0, "morph": 31, "breathe": 34, "softness": 50, "line2": "#0b0408", "turn": 75, "ease": 1, "rim": "#4a8af2"},
};
// The numbers and the shader behind the curves. The lines shown while an image is being made (lines.js) use them too.
export const T={"pmin":-4.669,"wd":[0.2,0.2,0.09,0.06,0.06,0.09,0.09,0.06,0.06,0.34,0.13,0.06,0.09,0.34,0.2,0.2,0.09,0.09,0.13,0.06,0.09,0.06,0.2,0.06,0.13,0.2,0.06,0.2,0.2,0.06,0.13,0.06,0.09,0.09,0.06,0.09,0.2,0.09,0.06,0.13,0.09,0.13,0.06,0.09,0.13,0.09,0.09,0.06,0.06,0.34,0.06,0.2,0.09,0.34,0.09,0.34,0.09,0.06,0.13,0.13,0.13,0.09,0.06,0.13,0.06,0.13,0.13,0.09,0.13,0.06,0.09,0.13,0.09,0.13,0.13,0.34,0.34,0.13,0.2],"op":[0.449,0.813,0.901,0.611,0.71,0.662,0.973,0.556,0.611,0.351,0.623,0.76,0.958,0.95,0.563,0.993,0.472,0.885,0.452,0.613,0.398,0.908,0.889,0.441,0.693,0.518,0.67,0.71,0.419,0.912,0.531,0.641,0.387,0.352,0.477,0.572,0.953,0.928,0.662,0.646,0.784,0.908,0.569,0.866,0.609,0.736,0.829,0.676,0.799,0.803,0.354,0.375,0.447,0.489,0.482,0.382,0.491,0.741,0.926,0.577,0.588,0.621,0.792,0.86,0.962,0.594,0.809,0.572,0.886,0.5,0.916,0.678,0.821,0.698,0.555,0.671,0.383,0.378,0.694],"L":{"ax":[5,5,[0.324,0.027,0.055,0.99,0.863,0.551,0.968,0.992,0.393,0.32,0.679,0.021,0.568,0.78,0.603,0.572,0.524,0.21,0.431,0.111,0.294,0.501,0.001,0.546,0.999]],"ay":[5,5,[0.609,0.748,0.781,0.288,0.693,0.926,0.514,0.874,0.827,0.236,0.827,0.021,0.215,0.308,0.119,0.439,0.633,0.433,0.832,0.638,0.851,0.322,0.612,0.025,0.112]],"bx":[8,7,[0.374,0.772,0.671,0.709,0.434,0.997,0.998,0.948,0.192,0.685,0.668,0.605,0.573,0.656,0.239,0.465,0.078,0.839,0.02,0.022,0.936,0.97,0.859,0.69,0.157,0.908,0.505,0.7,0.023,0.118,0.695,0.949,0.244,0.193,0.273,0.565,0.186,0.084,0.532,0.626,0.508,0.896,0.263,0.478,0.632,0.843,0.976,0.61,0.766,0.647,0.111,0.814,0.13,0.609,0.367,0.891]],"by":[8,7,[0.56,0.992,0.197,0.505,0.2,0.172,0.368,0.288,0.414,0.989,0.495,0.488,0.182,0.375,0.335,0.322,0.506,0.078,0.78,0.383,0.382,0.872,0.142,0.516,0.271,0.025,0.983,0.42,0.487,0.796,0.848,0.484,0.63,0.58,0.663,0.445,0.196,0.925,0.527,0.734,0.475,0.405,0.387,0.985,0.941,0.052,0.082,0.423,0.331,0.067,0.094,0.677,0.777,0.036,0.355,0.164]],"c":[6,5,[0.943,0.523,0.066,0.319,0.858,0.085,0.985,0.625,0.151,0.034,0.418,0.556,0.694,0.047,0.96,0.559,0.505,0.784,0.687,0.565,0.567,0.786,0.829,0.03,0.891,0.031,0.485,0.054,0.848,0.24]],"d":[12,9,[0.047,0.518,0.375,0.229,0.942,0.595,0.279,0.043,0.144,0.011,0.315,0.026,0.944,0.496,0.375,0.857,0.629,0.484,0.908,0.364,0.554,0.999,0.164,0.536,0.45,0.439,0.77,0.028,0.181,0.862,0.151,0.96,0.172,0.76,0.99,0.614,0.108,0.025,0.846,0.524,0.445,0.857,0.299,0.687,0.063,0.278,0.12,0.565,0.696,0.164,0.201,0.893,0.13,0.551,0.002,0.002,0.891,0.01,0.448,0.93,0.739,0.272,0.795,0.903,0.237,0.739,0.214,0.503,0.736,0.819,0.967,0.537,0.354,0.83,0.774,0.86,0.412,0.34,0.492,0.339,0.32,0.299,0.538,0.602,0.577,0.426,0.38,0.421,0.644,0.546,0.577,0.194,0.098,0.255,0.551,0.807,0.977,0.224,0.498,0.522,0.997,0.449,0.476,0.823,0.205,0.062,0.007,0.539]],"e":[10,7,[0.251,0.947,0.189,0.179,0.35,0.231,0.67,0.115,0.896,0.858,0.003,0.541,0.107,0.258,0.417,0.454,0.468,0.928,0.259,0.188,0.671,0.947,0.923,0.88,0.064,0.937,0.649,0.872,0.408,0.219,0.793,0.662,0.779,0.201,0.134,0.764,0.02,0.946,0.135,0.6,0.419,0.324,0.17,0.78,0.915,0.729,0.6,0.711,0.536,0.558,0.906,0.283,0.222,0.947,0.943,0.476,0.801,0.743,0.949,0.082,0.898,0.5,0.449,0.687,0.616,0.437,0.291,0.919,0.819,0.102]],"f":[8,6,[0.865,0.855,0.811,0.261,0.077,0.946,0.614,0.003,0.91,0.985,0.286,0.814,0.082,0.438,0.818,0.409,0.518,0.117,0.814,0.498,0.248,0.777,0.979,0.538,0.737,0.993,0.03,0.599,0.967,0.117,0.223,0.55,0.722,0.553,0.548,0.052,0.739,0.321,0.074,0.958,0.66,0.456,0.733,0.478,0.125,0.605,0.747,0.744]],"w":[6,5,[0.942,0.307,0.255,0.223,0.786,0.217,0.806,0.733,0.422,0.492,0.909,0.791,0.154,0.749,0.403,0.991,0.212,0.41,0.943,0.58,0.736,0.605,0.231,0.055,0.095,0.36,0.092,0.17,0.486,0.355]]}};
export const FIELD=`#version 300 es
precision highp float;precision highp sampler2DArray;
uniform sampler2DArray N;uniform float dens,scl,wav,vary,ang,wob;out vec4 o;
const vec2 F=vec2(1440.,900.);const float K=130.;
float sd(vec2 d){return sqrt(dot(d,d)+3600.);}
float kw(float x){x=abs(x);return x<1.?(1.5*x-2.5)*x*x+1.:x<2.?((-.5*x+2.5)*x-4.)*x+2.:0.;}
vec2 noi(vec2 q,vec2 n,int k){vec2 u=q/F*n-.5,b=floor(u),f=u-b,s=vec2(0);for(int j=-1;j<3;j++){float wy=kw(f.y-float(j));for(int i=-1;i<3;i++)s+=texelFetch(N,ivec3((ivec2(b)+ivec2(i,j))&63,k),0).rg*kw(f.x-float(i))*wy;}return s;}
void main(){
 vec2 P=(gl_FragCoord.xy-4.)*2.,q=(P-F*.5)/scl+F*.5;P.y=F.y-P.y;q.y=F.y-q.y;
 vec2 w=q+wav*(300.*(noi(q,vec2(5,5),0)-.5)+90.*(noi(q,vec2(8,7),1)-.5));
 float e=0.;for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){vec2 d=w-vec2(float(i)*3080.,float(j)*1900.); // distances blend, so they never meet at a crease
  e+=exp(-sd(d-vec2(-40,120))/K)+exp(-sd(d-vec2(1500,60))*.9/K)+exp(-sd(d-vec2(1180,1010))/K)+exp(-sd(d-vec2(260,1050))*1.15/K);}
 float p=scl*dens*(-K*log(e)/11.5+vary*(9.*(noi(q,vec2(6,5),2).r-.5)+1.6*(noi(q,vec2(12,9),3).r-.5)));
 vec2 D=vec2(cos(ang),sin(ang));
 o=vec4(p,noi(q,vec2(10,7),4).r,noi(q,vec2(8,6),5).r,dot(P/F-.5,D)/(abs(D.x)+abs(D.y))+.5+wob*(noi(P,vec2(6,5),6).r-.5));}`;
export const LAY=[['ax','ay'],['bx','by'],['c'],['d'],['e'],['f'],['w']];
// Where the movement is, kept so that it goes on from there on a new canvas.
const at={spin:0,clock:0,phase:0};
// The moving background. Returns a function that stops it, or null if this can't run; then the plain colors underneath show.
// The computer can take the graphics away, such as after sleep. `onLost` is called then, and a new canvas is needed.
export function moveBackground(cv, look, onLost) {
const quiet=matchMedia('(prefers-reduced-motion: reduce)').matches; // then one still picture, no movement
const S=LOOKS[look],gl=cv.getContext('webgl2',{antialias:false});if(!gl||gl.isContextLost()||!gl.getExtension('EXT_color_buffer_float'))return null;
const LINES=`#version 300 es
precision highp float;precision highp sampler2D;
uniform sampler2D H,L;uniform float soft,dens,thk,vary,opa,pmin,R;uniform vec3 lc,lc2,g[4];uniform float turn,glow,ease;uniform vec3 rim;out vec4 o;
void main(){
 vec2 u=gl_FragCoord.xy/R/2.+3.5,b=floor(u),f=u-b,a=1.-f;
 vec4 X=vec4(a.x*a.x*a.x,4.-6.*f.x*f.x+3.*f.x*f.x*f.x,4.-6.*a.x*a.x+3.*a.x*a.x*a.x,f.x*f.x*f.x)/6.,Y=vec4(a.y*a.y*a.y,4.-6.*f.y*f.y+3.*f.y*f.y*f.y,4.-6.*a.y*a.y+3.*a.y*a.y*a.y,f.y*f.y*f.y)/6.;
 vec4 X1=vec4(-a.x*a.x,3.*f.x*f.x-4.*f.x,4.*a.x-3.*a.x*a.x,f.x*f.x)/2.,Y1=vec4(-a.y*a.y,3.*f.y*f.y-4.*f.y,4.*a.y-3.*a.y*a.y,f.y*f.y)/2.;
 vec4 X2=vec4(a.x,3.*f.x-2.,3.*a.x-2.,f.x),Y2=vec4(a.y,3.*f.y-2.,3.*a.y-2.,f.y);
 vec4 v=vec4(0);vec2 G=vec2(0);vec3 Q=vec3(0);
 for(int j=0;j<4;j++)for(int i=0;i<4;i++){vec4 s=texelFetch(H,ivec2(b)+ivec2(i-1,j-1),0);v+=s*X[i]*Y[j];G+=s.r*vec2(X1[i]*Y[j],X[i]*Y1[j]);Q+=s.r*vec3(X2[i]*Y[j],X1[i]*Y1[j],X[i]*Y2[j]);}
 float p=v.r,gl=length(G)+1e-5,px=gl*.5/R+1e-5,d=abs(fract(p)-.5);
 float calm=gl/(length(vec3(Q.x,Q.y*1.414,Q.z))+1e-5)*2.; // roughly how far the nearest meeting point of the curves is, in units
 vec2 r=texelFetch(L,ivec2(int(floor(floor(p)+.5-pmin))&1023,0),0).rg;
 float m=.13,wd=min(m*pow(r.x/m*(.55+.9*v.g),vary)*thk,.92);
 float op=clamp(mix(.6,r.y*(.45+.75*v.b),min(vary,1.6)),0.,1.);
 op*=smoothstep(soft*.1,soft,calm); // lines melt into the color before they meet, so no corner ever shows
 float l=clamp((wd*.5-d)/px+.5,0.,1.)*op*clamp(.19*max(1.,dens)/(px*R*.5),0.,1.),t=clamp(v.a,0.,1.),q=smoothstep(-.35,1.35,v.a),z1=1.-q;
 vec3 c=t<.45?mix(g[0],g[1],t/.45):t<.8?mix(g[1],g[2],(t-.45)/.35):mix(g[2],g[3],(t-.8)/.2);
 c=mix(c,z1*z1*z1*g[0]+3.*z1*z1*q*g[1]+3.*z1*q*q*g[2]+q*q*q*g[3],ease);c=mix(c,rim,ease*.3*smoothstep(.76,1.12,v.a)); // ease: one long curve through all four colors; rim: a hint of lighter blue at the very end
 vec2 M=gl_FragCoord.xy/R-vec2(720.,450.);float k=.5+.5*sin(dot(M,vec2(cos(turn),sin(turn)))/250.+v.g*2.);
 vec3 ln=mix(lc,lc2,smoothstep(.12,.88,k));float sh=pow(.5+.5*sin(dot(M,vec2(.8,-.6))/230.+p*.3-glow),10.); // a soft band of light passes over the lines
 c=mix(c,mix(ln,vec3(step(.3,dot(lc,vec3(.333)))),sh*.8),clamp(l*opa*(1.+1.5*sh),0.,1.));uvec2 h=uvec2(gl_FragCoord.xy);uint z=h.x*1973u+h.y*9277u+26699u;z=(z^(z>>13))*1274126177u;z^=z>>16;
 o=vec4(c+(float(z&1023u)/1023.-.5)*.026,1);}`;
const GW=728,GH=458;let A=null,B=null,seedNow=-1,base=null,tn,fb;
const prog=fs=>{const pr=gl.createProgram();for(const [t,s] of [[gl.VERTEX_SHADER,`#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}`],[gl.FRAGMENT_SHADER,fs]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);gl.attachShader(pr,h)}
  gl.linkProgram(pr);if(!gl.getProgramParameter(pr,gl.LINK_STATUS)){console.error(gl.getProgramInfoLog(pr));return null}
  const loc={};return{pr,u:n=>loc[n]??=gl.getUniformLocation(pr,n)}};
const near=t=>{for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(t,k,gl.NEAREST)};
  A=prog(FIELD);B=prog(LINES);
  if(A&&B){gl.useProgram(A.pr);gl.uniform1i(A.u('N'),0);gl.useProgram(B.pr);gl.uniform1i(B.u('L'),1);gl.uniform1i(B.u('H'),2);
    gl.activeTexture(gl.TEXTURE2);const h=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,h);near(gl.TEXTURE_2D);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,GW,GH);
    fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,h,0);
    gl.activeTexture(gl.TEXTURE0);tn=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D_ARRAY,tn);near(gl.TEXTURE_2D_ARRAY);gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1,gl.RG32F,64,64,7);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());near(gl.TEXTURE_2D);gl.texStorage2D(gl.TEXTURE_2D,1,gl.RG32F,1024,1)}
if(!A||!B)return null;
function tables(seed){ // random numbers behind the pattern; seed 0 is the current background
  let a=seed*2654435761+12345>>>0;const R=()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
  const n=new Float32Array(64*64*7*2),l=new Float32Array(2048);for(let i=0;i<n.length;i++)n[i]=R();
  if(!seed)LAY.forEach((ks,z)=>ks.forEach((k,c)=>{const [w,h,v]=T.L[k];for(let y=0;y<h;y++)for(let x=0;x<w;x++)n[((z*64+y)*64+x)*2+c]=v[y*w+x]}));
  const pick=[.06,.09,.13,.2,.34],cum=[.3,.6,.8,.93,1.01];
  for(let i=0;i<1024;i++){const u=R();l[i*2]=pick[cum.findIndex(c=>u<c)];l[i*2+1]=.35+.65*R();if(!seed&&i<T.wd.length){l[i*2]=T.wd[i];l[i*2+1]=T.op[i]}}
  // two more sets of numbers: the pattern travels around a circle through all three, so it always comes back to where it began
  base=[n,...[0,0].map(()=>Float32Array.from(n,R)),new Float32Array(n.length)];
  gl.activeTexture(gl.TEXTURE1);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,1024,1,gl.RG,gl.FLOAT,l);
}
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
const pace=matchMedia('(max-width: 700px)').matches?3:1; // a phone shows only a small part, where the slow movement can't be seen
const loop=300*18**(-S.speed/100)/pace; // seconds for one loop
let {spin,clock,phase}=at,last=0,slow=0,due=0,seen=true,res=Math.min(2,Math.max(1,Math.ceil(cv.getBoundingClientRect().width/1440*devicePixelRatio*2)/2));
tables(S.seed);
function draw(){
  const a=phase*2*Math.PI,m=S.morph/50,s=m*Math.sin(a),c=m*(1-Math.cos(a)),k=1/Math.sqrt(1+s*s+c*c),[n0,n1,n2,n]=base;
  for(let i=0;i<n.length;i++)n[i]=.5+k*(n0[i]-.5+s*(n1[i]-.5)+c*(n2[i]-.5));
  gl.activeTexture(gl.TEXTURE0);gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,0,64,64,7,gl.RG,gl.FLOAT,n);
  const r=res;if(cv.width!==1440*r){cv.width=1440*r;cv.height=900*r}
  const put=(P,o)=>{gl.useProgram(P.pr);for(const n in o)gl.uniform1f(P.u(n),o[n])},dens=2**((S.density-50)/(S.density>50?42:25)),vary=S.variance/100;
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,GW,GH);put(A,{wob:S.ease?.1:.18,dens,vary,scl:S.scale/100*(1+S.breathe/100*Math.sin(a)),wav:S.waviness/100,ang:S.angle*Math.PI/180+spin});gl.drawArrays(gl.TRIANGLES,0,3);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,cv.width,cv.height);put(B,{soft:8+S.softness,dens,vary,thk:S.thickness/100,opa:S.opacity/100,pmin:T.pmin,R:r});
  gl.uniform1f(B.u('ease'),S.ease||0);gl.uniform3fv(B.u('rim'),rgb(S.rim||S.c4));gl.uniform1f(B.u('turn'),.8+spin);gl.uniform1f(B.u('glow'),clock*Math.PI/14);gl.uniform3fv(B.u('lc'),rgb(S.line));gl.uniform3fv(B.u('lc2'),rgb(S.line2));gl.uniform3fv(B.u('g'),['c1','c2','c3','c4'].flatMap(k=>rgb(S[k])));gl.drawArrays(gl.TRIANGLES,0,3)}
function tick(now){due=0;if(!seen)return;due=requestAnimationFrame(tick);if(last&&now-last<30)return; // 30 pictures a second is plenty at this speed
  const dt=last&&!quiet?now-last:0;last=now;clock+=Math.min(dt,200)/1000;spin+=Math.min(dt,200)/1000*2*Math.PI*pace/(S.turn||150);phase=(phase+Math.min(dt,200)/1000/loop)%1;Object.assign(at,{spin,clock,phase});slow=slow*.95+dt*.05;if(slow>50&&res>1){res-=.5;slow=0}draw();cv.style.opacity=1}
const eye=new IntersectionObserver(e=>{seen=e[e.length-1].isIntersecting;last=0;if(seen&&!due)due=requestAnimationFrame(tick)});eye.observe(cv);
const lost=()=>{seen=false;cv.style.opacity=0;onLost()};cv.addEventListener('webglcontextlost',lost);
return()=>{seen=false;cancelAnimationFrame(due);eye.disconnect();cv.removeEventListener('webglcontextlost',lost);
  // A browser keeps only about 16 of these open and then takes one away, so a canvas that is gone gives its own back.
  setTimeout(()=>{if(!cv.isConnected)gl.getExtension('WEBGL_lose_context')?.loseContext()})};
}
