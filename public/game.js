"use strict";
/* Kart Chaos v2.0.1 — original WebGL arcade kart racer.
   Rendering: hand-written GLSL shaders + procedural low-poly models (no external assets).
   Backend: Node.js leaderboard/profile API with offline local-save fallback. */
const $ = id => document.getElementById(id);
/* Safe storage: sandboxed previews block localStorage — fall back to memory
   so the game always starts instead of freezing on the loading screen. */
const store = (() => {
  const mem = {};
  let ok = false;
  try { localStorage.setItem("__kc_test","1"); localStorage.removeItem("__kc_test"); ok = true; } catch {}
  return {
    get(k){ try { return ok ? localStorage.getItem(k) : (mem[k] ?? null); } catch { return mem[k] ?? null; } },
    set(k,v){ mem[k] = String(v); try { if (ok) localStorage.setItem(k, String(v)); } catch {} }
  };
})();
const canvas = $("gameCanvas"), stage = $("stage");
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
const rand = (a,b) => a + Math.random() * (b-a);
const TAU = Math.PI * 2;
const fmtTime = s => `${String(Math.floor(s/60)).padStart(2,"0")}:${String(Math.floor(s%60)).padStart(2,"0")}`;
const ARENA_R = 58;

/* ---------- pilot profile / meta progression ---------- */
let guestId = store.get("kartchaos-guest-id");
if (!guestId) { guestId = crypto.randomUUID ? crypto.randomUUID() : `guest-${Date.now()}-${Math.random().toString(16).slice(2)}`; store.set("kartchaos-guest-id", guestId); }
let meta = { coins:0, bestScore:0, bestDistance:0, unlockedMaps:1, selectedMap:0, skin:0, upgrades:{ engine:0, drift:0, luck:0, armor:0 } };
try { const saved = JSON.parse(store.get("kartchaos-meta") || "null"); if (saved) meta = { ...meta, ...saved, upgrades:{ ...meta.upgrades, ...(saved.upgrades||{}) } }; } catch {}
let soundOn = store.get("kartchaos-sound") !== "off";
let audioCtx = null;
function ensureAudio(){ try { audioCtx ||= new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === "suspended") audioCtx.resume(); } catch {} return audioCtx; }
function beep(freq=440, dur=.07, type="square", gain=.035){
  if (!soundOn) return; const ac = ensureAudio(); if (!ac) return;
  try {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(gain, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + dur);
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
  } catch {}
}
function noiseBurst(dur=.25, gain=.06){
  if (!soundOn) return; const ac = ensureAudio(); if (!ac) return;
  try {
    const len = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i=0;i<len;i++) d[i] = (Math.random()*2-1) * (1 - i/len);
    const src = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
    src.buffer = buf; f.type = "lowpass"; f.frequency.value = 900; g.gain.value = gain;
    src.connect(f).connect(g).connect(ac.destination); src.start();
  } catch {}
}
/* tiny synth soundtrack: bass + arpeggio, intensity rises with waves */
let BPM = 128, STEP_DUR = 60 / BPM / 2; // eighth notes at 128 BPM
let musicStep = 0, nextNoteTime = 0;
const BASS = [55,55,65.4,55,49,49,73.4,82.4], ARP = [220,261.6,329.6,440,523.3,440,329.6,261.6];
function beepAt(freq, when, dur=.16, type="sine", gain=.03){
  if (!soundOn) return; const ac = ensureAudio(); if (!ac) return;
  try {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, when);
    g.gain.exponentialRampToValueAtTime(.0001, when + dur);
    o.connect(g).connect(ac.destination); o.start(when); o.stop(when + dur + .02);
  } catch {}
}
/* Animation + music share one master beat clock so lights, rings and
   boss cores pulse exactly on the soundtrack. */
function beatPhase(){
  const t = audioCtx ? audioCtx.currentTime : performance.now()/1000;
  return (t * BPM / 60) % 1;
}
function beatPulse(){ const ph = beatPhase(); return Math.pow(1 - ph, 2); }
function updateMusic(){
  if (!soundOn || (state.mode !== "playing" && state.mode !== "menu")) { nextNoteTime = 0; return; }
  const ac = ensureAudio(); if (!ac) return;
  if (!nextNoteTime || nextNoteTime < ac.currentTime - .1) nextNoteTime = ac.currentTime + .06;
  while (nextNoteTime < ac.currentTime + .18) {
    const s = musicStep++, when = nextNoteTime;
    beepAt(BASS[s % BASS.length], when, .22, "triangle", .045);
    if (s % 2 === 0) beepAt(ARP[(s/2) % ARP.length | 0], when, .16, "sine", .02);
    if (state.time > 60 && s % 4 === 2) beepAt(ARP[s % ARP.length] * 2, when, .1, "square", .008);
    nextNoteTime += STEP_DUR;
  }
}
function saveMeta(sync=true){
  store.set("kartchaos-meta", JSON.stringify(meta));
  $("coinCount").textContent = meta.coins.toLocaleString();
  $("bestLine").textContent = meta.bestScore ? `Best run: ${meta.bestScore.toLocaleString()} pts • ${Math.floor(meta.bestDistance)}m` : "Your first run sets the record. Make it loud.";
  const sl=$("stageLine"); if(sl) sl.textContent = `Map: ${MAPS[meta.selectedMap]?.name||MAPS[0].name} • Unlocked ${meta.unlockedMaps}/${MAPS.length} maps`;
  if (sync) fetch(`api/profile?guestId=${encodeURIComponent(guestId)}`, { method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify(meta) }).catch(()=>{});
}
async function loadServerProfile(){
  try {
    const health = await fetch("api/health", { signal: AbortSignal.timeout ? AbortSignal.timeout(2500) : undefined }); if (!health.ok) throw new Error("offline");
    $("serverStatus").textContent = "Server online • Leaderboard + saves active";
    const res = await fetch(`api/profile?guestId=${encodeURIComponent(guestId)}`);
    const data = await res.json();
    if (data.profile) {
      meta.coins = Math.max(meta.coins, data.profile.coins || 0);
      meta.bestScore = Math.max(meta.bestScore, data.profile.bestScore || 0);
      meta.bestDistance = Math.max(meta.bestDistance, data.profile.bestDistance || 0);
      meta.unlockedMaps = Math.max(meta.unlockedMaps, data.profile.unlockedMaps || 1);
      for (const k of Object.keys(meta.upgrades)) meta.upgrades[k] = Math.max(meta.upgrades[k], data.profile.upgrades?.[k] || 0);
      saveMeta(false);
    }
  } catch { $("serverStatus").textContent = "Offline mode • Progress saved on this device"; }
}

/* ---------- WebGL setup (GLSL) ---------- */
const gl = canvas.getContext("webgl", { antialias:true, alpha:false }) || canvas.getContext("experimental-webgl");
let W = 960, H = 620, qualityScale = 0.85, qualityCapW = 1366; // balanced default; auto-quality adapts from here
let _rsW=0,_rsH=0,_rsD=0;
function resize(){
  const r = stage.getBoundingClientRect();
  W = Math.max(320, r.width); H = Math.max(320, r.height);
  // Cap the backing store (~1366x768 max) and scale uniformly: CSS still fills
  // the whole viewport, so the view stays full-screen and crisp, not blurry,
  // while fill-rate cost stays bounded on large / software-rendered displays.
  const capW = qualityCapW;
  const capH = capW*9/16;
  const dpr = Math.min(Math.min(2, window.devicePixelRatio || 1) * qualityScale, capW/W, capH/H);
  const bw=Math.max(320,Math.round(W*dpr)), bh=Math.max(180,Math.round(H*dpr));
  if (bw!==_rsW||bh!==_rsH){ _rsW=bw;_rsH=bh;_rsD=dpr;
    canvas.width=bw; canvas.height=bh;
    if (gl) gl.viewport(0,0,bw,bh); }
}
window.addEventListener("resize", resize);

const MESH_VS = `
attribute vec3 aPos; attribute vec3 aNormal; attribute vec3 aColor; attribute float aGlow;
uniform mat4 uMVP; uniform mat4 uView;
varying vec3 vColor; varying vec3 vNormal; varying float vGlow; varying float vDepth;
void main(){
  vec4 mv = uView * vec4(aPos, 1.0);
  vDepth = -mv.z; vColor = aColor; vNormal = aNormal; vGlow = aGlow;
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;
const MESH_FS = `
precision mediump float;
varying vec3 vColor; varying vec3 vNormal; varying float vGlow; varying float vDepth;
uniform vec3 uFogColor; uniform vec3 uSkyTint; uniform vec3 uGroundTint;
void main(){
  vec3 n = normalize(vNormal);
  vec3 lightDir = normalize(vec3(-0.45, 0.85, 0.35));
  float diff = max(dot(n, lightDir), 0.0);
  vec3 hemi = mix(uGroundTint, uSkyTint, n.y * 0.5 + 0.5);
  float rim = pow(1.0 - abs(n.z), 3.0);
  vec3 col = vColor * (0.44 + 0.78 * diff) + vColor * hemi * 0.20
           + uSkyTint * rim * 0.08 + vColor * vGlow * 0.72;
  float fog = smoothstep(95.0, 235.0, vDepth);
  col = mix(col, uFogColor, fog * 0.88);
  gl_FragColor = vec4(col, 1.0);
}`;
const POINT_VS = `
attribute vec3 aPos; attribute vec3 aColor; attribute float aSize;
uniform mat4 uMVP; uniform float uScale;
varying vec3 vColor;
void main(){
  vec4 clip = uMVP * vec4(aPos, 1.0);
  gl_PointSize = clamp(aSize * uScale / max(1.0, -clip.z), 1.0, 10.0);
  vColor = aColor; gl_Position = clip;
}`;
const POINT_FS = `
precision mediump float; varying vec3 vColor;
void main(){
  vec2 d = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.08, length(d));
  if (a < 0.03) discard;
  gl_FragColor = vec4(vColor, a);
}`;
function makeProgram(vsSrc, fsSrc){
  if (!gl) return null;
  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p); return p;
}
const meshProg = makeProgram(MESH_VS, MESH_FS);
const pointProg = makeProgram(POINT_VS, POINT_FS);
const meshBuf = gl ? gl.createBuffer() : null;
const pointBuf = gl ? gl.createBuffer() : null;

/* ---------- mat4 helpers ---------- */
function matPerspective(fov, aspect, near, far){
  const f = 1 / Math.tan(fov/2), nf = 1 / (near - far);
  return [f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0];
}
function matLookAt(eye, target, up){
  let zx=eye[0]-target[0], zy=eye[1]-target[1], zz=eye[2]-target[2];
  let l=Math.hypot(zx,zy,zz)||1; zx/=l; zy/=l; zz/=l;
  let xx=up[1]*zz-up[2]*zy, xy=up[2]*zx-up[0]*zz, xz=up[0]*zy-up[1]*zx;
  l=Math.hypot(xx,xy,xz)||1; xx/=l; xy/=l; xz/=l;
  const yx=zy*xz-zz*xy, yy=zz*xx-zx*xz, yz=zx*xy-zy*xx;
  return [xx,yx,zx,0, xy,yy,zy,0, xz,yz,zz,0,
    -(xx*eye[0]+xy*eye[1]+xz*eye[2]), -(yx*eye[0]+yy*eye[1]+yz*eye[2]), -(zx*eye[0]+zy*eye[1]+zz*eye[2]), 1];
}
function matMultiply(a,b){
  const o=new Array(16);
  for(let c=0;c<4;c++) for(let r=0;r<4;r++)
    o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];
  return o;
}
function project(m, x, y, z){
  const w = m[3]*x + m[7]*y + m[11]*z + m[15];
  if (w <= 0) return null;
  return { x:(m[0]*x+m[4]*y+m[8]*z+m[12])/w, y:(m[1]*x+m[5]*y+m[9]*z+m[13])/w };
}

/* ---------- procedural mesh builder ---------- */
const hexCache = {};
function hexRgb(hex){
  if (!hexCache[hex]) { const n = parseInt(hex.slice(1), 16); hexCache[hex] = [((n>>16)&255)/255, ((n>>8)&255)/255, (n&255)/255]; }
  return hexCache[hex];
}
let verts = [];
function tri(a,b,c,color,glow=0){
  const ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2], vx=c[0]-a[0], vy=c[1]-a[1], vz=c[2]-a[2];
  let nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx;
  const l=Math.sqrt(nx*nx+ny*ny+nz*nz)||1; nx/=l; ny/=l; nz/=l;
  const col = hexRgb(color), r=col[0], g=col[1], bl=col[2];
  verts.push(a[0],a[1],a[2],nx,ny,nz,r,g,bl,glow,
             b[0],b[1],b[2],nx,ny,nz,r,g,bl,glow,
             c[0],c[1],c[2],nx,ny,nz,r,g,bl,glow);
}
function quad(a,b,c,d,color,glow=0){ tri(a,b,c,color,glow); tri(a,c,d,color,glow); }
function xform(p, center, o={}){
  let x=p[0], y=p[1], z=p[2];
  const s = o.scale || [1,1,1]; x*=s[0]; y*=s[1]; z*=s[2];
  if (o.pitch) { const c=Math.cos(o.pitch), sn=Math.sin(o.pitch); const y2=y*c-z*sn, z2=y*sn+z*c; y=y2; z=z2; }
  if (o.bank) { const c=Math.cos(o.bank), sn=Math.sin(o.bank); const x2=x*c-y*sn, y2=x*sn+y*c; x=x2; y=y2; }
  const yaw = o.yaw || 0, c=Math.cos(yaw), sn=Math.sin(yaw);
  return [center[0] + x*c + z*sn, center[1] + y, center[2] - x*sn + z*c];
}
const local = (p, center, o) => xform(p, center, o);
function box(center, size, color, o={}, glow=0){
  const [sx,sy,sz] = [size[0]/2, size[1]/2, size[2]/2];
  const c = [[-sx,-sy,-sz],[sx,-sy,-sz],[sx,sy,-sz],[-sx,sy,-sz],[-sx,-sy,sz],[sx,-sy,sz],[sx,sy,sz],[-sx,sy,sz]]
    .map(p => xform(p, center, o));
  quad(c[4],c[5],c[6],c[7],color,glow); quad(c[1],c[0],c[3],c[2],color,glow);
  quad(c[0],c[4],c[7],c[3],color,glow); quad(c[5],c[1],c[2],c[6],color,glow);
  quad(c[7],c[6],c[2],c[3],color,glow); quad(c[0],c[1],c[5],c[4],color,glow);
}
function octa(center, size, color, o={}, glow=0){
  const t=xform([0,size[1],0],center,o), b=xform([0,-size[1],0],center,o);
  const e=[[size[0],0,0],[0,0,size[2]],[-size[0],0,0],[0,0,-size[2]]].map(p=>xform(p,center,o));
  for(let i=0;i<4;i++){ tri(t,e[i],e[(i+1)%4],color,glow); tri(b,e[(i+1)%4],e[i],color,glow); }
}
function cone(center, radius, height, color, o={}, glow=0, seg=8){
  const apex=xform([0,height/2,0],center,o), baseC=xform([0,-height/2,0],center,o);
  const ring=[]; for(let i=0;i<seg;i++){ const a=i/seg*TAU; ring.push(xform([Math.cos(a)*radius,-height/2,Math.sin(a)*radius],center,o)); }
  for(let i=0;i<seg;i++){ tri(apex,ring[i],ring[(i+1)%seg],color,glow); tri(baseC,ring[(i+1)%seg],ring[i],color,glow); }
}
function cylinder(center, radius, height, color, o={}, glow=0, seg=12){
  const top=[], bot=[];
  for(let i=0;i<seg;i++){ const a=i/seg*TAU;
    top.push(xform([Math.cos(a)*radius,height/2,Math.sin(a)*radius],center,o));
    bot.push(xform([Math.cos(a)*radius,-height/2,Math.sin(a)*radius],center,o)); }
  const tc=xform([0,height/2,0],center,o), bc=xform([0,-height/2,0],center,o);
  for(let i=0;i<seg;i++){ const j=(i+1)%seg; quad(bot[i],bot[j],top[j],top[i],color,glow); tri(tc,top[i],top[j],color,glow); tri(bc,bot[j],bot[i],color,glow); }
}
function ringFlat(center, radius, width, color, glow=0, seg=40){
  for(let i=0;i<seg;i++){ const a1=i/seg*TAU, a2=(i+1)/seg*TAU, r1=radius-width/2, r2=radius+width/2;
    quad([center[0]+Math.cos(a1)*r1,center[1],center[2]+Math.sin(a1)*r1],
         [center[0]+Math.cos(a2)*r1,center[1],center[2]+Math.sin(a2)*r1],
         [center[0]+Math.cos(a2)*r2,center[1],center[2]+Math.sin(a2)*r2],
         [center[0]+Math.cos(a1)*r2,center[1],center[2]+Math.sin(a1)*r2], color, glow); }
}
function poly(points, faces, color, center, o={}, glow=0){
  const pts = points.map(p => xform(p, center, o));
  for (const f of faces) { if (f.length===3) tri(pts[f[0]],pts[f[1]],pts[f[2]],color,glow); else quad(pts[f[0]],pts[f[1]],pts[f[2]],pts[f[3]],color,glow); }
}
const shadeCache = {};
function shade(hex, f){ // f<1 darker, f>1 lighter (toward white)
  const k = hex+"|"+f;
  if (!shadeCache[k]){
    const c = hexRgb(hex).map(v => f<=1 ? v*f : v+(1-v)*(f-1));
    shadeCache[k] = "#"+c.map(v=>Math.round(clamp(v,0,1)*255).toString(16).padStart(2,"0")).join("");
  }
  return shadeCache[k];
}
function mixHex(a,b,t){
  const ca=hexRgb(a), cb=hexRgb(b);
  return "#"+ca.map((v,i)=>Math.round((v+(cb[i]-v)*t)*255).toString(16).padStart(2,"0")).join("");
}
function ringFacing(center, radius, width, color, glow=0, seg=28){ // ring in XY plane, faces camera
  for(let i=0;i<seg;i++){ const a1=i/seg*TAU, a2=(i+1)/seg*TAU, r1=radius-width/2, r2=radius+width/2;
    quad([center[0]+Math.cos(a1)*r1,center[1]+Math.sin(a1)*r1,center[2]],
         [center[0]+Math.cos(a2)*r1,center[1]+Math.sin(a2)*r1,center[2]],
         [center[0]+Math.cos(a2)*r2,center[1]+Math.sin(a2)*r2,center[2]],
         [center[0]+Math.cos(a1)*r2,center[1]+Math.sin(a1)*r2,center[2]], color, glow); }
}
function discFacing(center, radius, color, glow=0, seg=20){
  for(let i=0;i<seg;i++){ const a1=i/seg*TAU, a2=(i+1)/seg*TAU;
    tri(center,[center[0]+Math.cos(a1)*radius,center[1]+Math.sin(a1)*radius,center[2]],
        [center[0]+Math.cos(a2)*radius,center[1]+Math.sin(a2)*radius,center[2]],color,glow); }
}
function shadowDisc(x,z,r){ // soft two-layer blob shadow
  cylinder([x,0.045,z], r*1.18, 0.05, "#24301f", {}, 0, 10);
  cylinder([x,0.075,z], r*0.82, 0.05, "#10160e", {}, 0, 10);
}

/* ---------- tracks / drivers / garage ---------- */
const MAPS = [
  { name:"Bakery Boulevard", goal:1800, desc:"Cupcake houses and donut tires. Sweet first cup.",
    sky:[0.45,0.72,0.95], ground:"#7ec850", track:"#5b5f97", edge:"#ff8fab", accent:"#ffc93c",
    building:["#ffb3c6","#ffe5ec","#ffc8dd","#fff1d6"], prop:"#ff5d8f" },
  { name:"Toybox Speedway", goal:2100, desc:"Building blocks, wind-up ducks and giant dice.",
    sky:[0.35,0.65,0.95], ground:"#f4d35e", track:"#4361ee", edge:"#f72585", accent:"#4cc9f0",
    building:["#ef476f","#ffd166","#06d6a0","#118ab2"], prop:"#ffffff" },
  { name:"Cloud Kingdom", goal:2400, desc:"Rainbow roads above the clouds. Do not look down.",
    sky:[0.55,0.75,1.0], ground:"#ffffff", track:"#7b2ff7", edge:"#00f5d4", accent:"#fee440",
    building:["#ffffff","#caf0f8","#ffe5ec","#e0aaff"], prop:"#ff8fab" },
  { name:"Honey Hive Hills", goal:2700, desc:"Sticky honey patches and sleepy bears.",
    sky:[0.98,0.75,0.35], ground:"#90be6d", track:"#8a5a2b", edge:"#f9c74f", accent:"#f3722c",
    building:["#f9c74f","#f8961e","#90be6d","#43aa8b"], prop:"#ffffff" },
  { name:"Frosty Funfair", goal:3000, desc:"Slippery ice, ferris wheels, neon night lights.",
    sky:[0.05,0.08,0.22], ground:"#caf0f8", track:"#3a506b", edge:"#00f5d4", accent:"#ff4ecd",
    building:["#1b263b","#415a77","#778da9","#e0e1dd"], prop:"#fee440" },
  { name:"Rainbow Volcano", goal:3400, desc:"Final cup: lava, rainbows and pure chaos.",
    sky:[0.25,0.08,0.18], ground:"#3d1710", track:"#2b2d42", edge:"#ff5d47", accent:"#ffc93c",
    building:["#6d2812","#991b1b","#431407","#7c2d12"], prop:"#ff8c42" }
];
const DRIVERS = [
  { name:"Pip the Cat", emoji:"🐱", color:"#ff8fab", perk:"coin", perkText:"Wider coin pickup" },
  { name:"Robo-Bop", emoji:"🤖", color:"#4cc9f0", perk:"trick", perkText:"Faster trick recovery" },
  { name:"Panda Pop", emoji:"🐼", color:"#f5f1e6", perk:"drift", perkText:"Drift charges faster" },
  { name:"Foxy Zoom", emoji:"🦊", color:"#ff8c42", perk:"boost", perkText:"Longer mini-turbo" },
  { name:"Froggy Hop", emoji:"🐸", color:"#2ee6a8", perk:"air", perkText:"Higher ramp tricks" }
];
const BODIES = [
  { id:"classic", name:"Classic Kart", cost:0 }, { id:"teacup", name:"Teacup", cost:200 },
  { id:"rocket", name:"Mini-Rocket", cost:400 }, { id:"catbus", name:"Cat-Bus", cost:650 },
  { id:"box", name:"Cardboard Box", cost:900 }
];
const WHEELS = [
  { id:"donut", name:"Donut Tires", cost:0 }, { id:"monster", name:"Monster Treads", cost:300 },
  { id:"hover", name:"Hover-Pads", cost:600 }
];
const TRAILS = [
  { id:"stars", name:"Star Trail", cost:0, color:"#ffc93c" },
  { id:"rainbow", name:"Rainbow Trail", cost:350, color:"#ff4ecd" },
  { id:"bubbles", name:"Bubble Trail", cost:550, color:"#4cc9f0" }
];
if (!meta.garage) meta.garage = { driver:0, body:0, wheels:0, trail:0, owned:["classic","donut","stars"] };
if (!Array.isArray(meta.stickers)) meta.stickers = [];
const mapCfg = () => MAPS[clamp(meta.selectedMap||0,0,MAPS.length-1)];
/* Premium art direction per map: gradient sky, fog, sun/moon, hills */
const SKY_ART = [
  { top:"#3d8fe0", horizon:"#ffe3ee", fog:"#f6c9dc", sun:"#fff3b0", sunY:44, hill:"#5da85e", night:0 },
  { top:"#2f7fe8", horizon:"#d8f4ff", fog:"#bfe6f7", sun:"#fff7cc", sunY:48, hill:"#e0b84e", night:0 },
  { top:"#6a5cff", horizon:"#ffd6f2", fog:"#e3c8ff", sun:"#ffe9fb", sunY:42, hill:"#b18cff", night:0 },
  { top:"#ff9a3d", horizon:"#ffe9b8", fog:"#f7cf96", sun:"#fff0a6", sunY:30, hill:"#7fae56", night:0 },
  { top:"#0a1030", horizon:"#27406e", fog:"#1d2c52", sun:"#f4f6ff", sunY:46, hill:"#33507e", night:1 },
  { top:"#2a0a2e", horizon:"#ff7a45", fog:"#7a3049", sun:"#ffb347", sunY:26, hill:"#4a1e2e", night:1 }
];
const skyArt = () => SKY_ART[clamp(meta.selectedMap||0,0,SKY_ART.length-1)];
const centerAt = d => Math.sin(d*0.006)*11 + Math.sin(d*0.0021+1.3)*7;
const SURFACES = [
  { name:"Asphalt", grip:1, drag:1, tint:null },
  { name:"Ice", grip:0.45, drag:1.02, tint:"#caf0f8" },
  { name:"Honey", grip:1.25, drag:0.78, tint:"#f9c74f" },
  { name:"Boost Highway", grip:1, drag:1.12, tint:"#00f5d4" }
];
const surfaceAt = d => SURFACES[Math.floor(Math.max(0,d)/320)%4];


/* ---------- audio / api helpers ---------- */
const sfx={
  coin(){beep(1320,.07,"sine",.035);setTimeout(()=>beep(1760,.09,"sine",.03),45);},
  power(){beep(660,.1,"triangle",.045);setTimeout(()=>beep(990,.14,"triangle",.045),80);},
  hurt(){beep(220,.16,"sawtooth",.04);},
  explode(){noiseBurst(.35,.08);beep(140,.3,"sawtooth",.05);},
  level(){[523,659,784,1046].forEach((f,i)=>setTimeout(()=>beep(f,.16,"triangle",.05),i*95));},
  dash(){noiseBurst(.18,.05);}
};
function startMusic(){ soundOn=true; ensureAudio(); }
function stopMusic(){ /* beat clock keeps menu pulse; notes gate on mode */ }
async function syncProfile(){ return loadServerProfile(); }
async function api(path,opts={}){
  try{
    const res=await fetch(path,{headers:{"Content-Type":"application/json"},...opts,
      signal:AbortSignal.timeout?AbortSignal.timeout(3000):undefined});
    if(!res.ok) return null;
    return await res.json();
  }catch{ return null; }
}

/* ---------- 3D models ---------- */
const T = () => performance.now() / 1000;
function hash(n){ const x = Math.sin(n*127.1)*43758.5453; return x - Math.floor(x); }
/* ---------- premium sky / scenery builders (all seeded, no flicker) ---------- */
function drawSky(cfg, dist){
  const art = skyArt(), t = T();
  // gradient sky bands (horizon -> zenith)
  const bands = 9, zSky = -215;
  for (let i=0;i<bands;i++){
    const y0 = -16 + i*6.2, y1 = y0 + 6.6;
    quad([-280,y0,zSky],[280,y0,zSky],[280,y1,zSky],[-280,y1,zSky],
      mixHex(art.horizon, art.top, Math.pow(i/(bands-1),0.72)), 0.55);
  }
  // stars on night maps
  if (art.night) for (let i=0;i<70;i++){
    const sx = (hash(i*3.7)-0.5)*420, sy = 26+hash(i*9.1)*74;
    const tw = 0.45+0.55*Math.abs(Math.sin(t*1.6+i*1.7));
    octa([sx,sy,zSky+6],[0.55,0.55,0.2],"#ffffff",{yaw:t*0.4+i},tw);
  }
  // sun / moon with halo rings
  const sunX = -62, sunY = art.sunY;
  discFacing([sunX,sunY,zSky+8], 13.5, mixHex(art.sun,art.horizon,0.55), 0.35, 36);
  discFacing([sunX,sunY,zSky+9], 10.5, art.sun, 0.85, 36);
  if (art.night) discFacing([sunX+4.4,sunY+2.8,zSky+11], 7.6, mixHex(art.top,art.horizon,0.25), 0.5, 28); // crescent bite
  // rainbow arc on Cloud Kingdom / Rainbow Volcano
  if (meta.selectedMap===2 || meta.selectedMap===5){
    const cols=["#ff5d47","#ff9a3d","#fee440","#2ee6a8","#4cc9f0","#b18cff"];
    cols.forEach((col,ci)=>{
      const R = 96-ci*4.2;
      for (let k=0;k<22;k++){
        const a = Math.PI*(0.06+0.88*k/21);
        box([Math.cos(a)*R, 2+Math.sin(a)*R*0.62, -198],[5.6,3.4,1],col,{bank:a-Math.PI/2},0.5);
      }
    });
  }
  // distant mountain / hill silhouette ring with snow-or-cream caps
  for (let i=0;i<15;i++){
    const mx = -196 + i*28 + (hash(i*17.3)-0.5)*10;
    const mh = 26 + hash(i*5.9)*34, mr = 24 + hash(i*11.1)*14;
    cone([mx, mh/2-6, -192], mr, mh, shade(art.hill, i%2?0.72:0.92), {}, 0.10, 7);
    cone([mx, mh-6-mh*0.14, -192], mr*0.30, mh*0.30, art.night?"#dfe9ff":"#ffffff", {}, 0.28, 7);
  }
  for (let i=0;i<11;i++){ // nearer rolling hills
    const mx = -170 + i*34 + (hash(i*23.7+4)-0.5)*12;
    const mh = 13 + hash(i*7.3+2)*13;
    octa([mx, mh*0.32-4, -168],[24+hash(i*3.1)*12, mh, 16], shade(art.hill,1.08), {}, 0.08);
  }
  // drifting low-poly clouds (parallax wrap, seeded)
  for (let i=0;i<9;i++){
    const h1=hash(i*13.7), h2=hash(i*29.3), h3=hash(i*7.9);
    const span=340;
    let cx = ((h1*span + t*(1.1+h3*1.4) - dist*0.10) % span + span) % span - span/2;
    const cy = 36 + h2*26, cz = -110 - h3*75, s = 0.62+h2*0.8;
    const col = art.night ? "#8fa3cc" : "#ffffff", shadeCol = art.night ? "#5f74a8" : "#d9ecff";
    octa([cx,cy,cz],[7.5*s,3.4*s,4.6*s],col,{},0.85);
    octa([cx-4.6*s,cy-0.7*s,cz],[4.6*s,2.6*s,3.8*s],shadeCol,{},0.3);
    octa([cx+4.8*s,cy-0.5*s,cz],[5.0*s,2.9*s,4.0*s],col,{},0.85);
    octa([cx+0.6*s,cy+1.7*s,cz],[4.4*s,2.2*s,3.6*s],col,{},0.10);
  }
}
function drawHouse(bx,bz,side,h,cfg){
  const wall = cfg.building[Math.floor(h*7)%4];
  const w = 6.2+h*2.4, ht = 4.6+h*2.6;
  shadowDisc(bx+0.8,bz+0.8,w*0.78);                                          // contact shadow
  box([bx,ht/2,bz],[w,ht,w],wall,{},0.05);                                   // walls
  box([bx,0.35,bz],[w+0.7,0.7,w+0.7],shade(wall,0.72),{},0.04);              // foundation
  box([bx,ht-0.22,bz],[w+0.34,0.44,w+0.34],shade(wall,0.82),{},0.05);        // eave trim
  box([bx,ht*0.52,bz],[w+0.16,0.3,w+0.16],shade(wall,1.14),{},0.06);         // wall band
  cone([bx,ht+1.7,bz],w*0.78,3.6,cfg.prop,{yaw:Math.PI/4},0.14,4);           // pyramid roof
  box([bx,ht+3.42,bz],[w*0.42,0.3,0.42],shade(cfg.prop,0.8),{},0.2);         // roof ridge
  octa([bx,ht+3.6,bz],[0.42,0.42,0.42],cfg.accent,{},0.8);                   // roof jewel
  box([bx+w*0.28,ht+2.2,bz+w*0.2],[0.8,1.9,0.8],"#b08968",{},0.05);          // chimney
  octa([bx+w*0.28,ht+3.5+Math.sin(T()*2+h*9)*0.22,bz+w*0.2],[0.55,0.45,0.55],"#ffffff",{},0.3); // smoke puff
  const fx = bx - side*(w/2+0.09);                                            // track-facing facade
  box([fx,1.15,bz],[0.16,2.3,1.25],shade(cfg.prop,0.8),{},0.12);             // door
  octa([fx-side*0.14,1.15,bz+0.42],[0.1,0.1,0.1],"#ffc93c",{},0.9);          // knob
  for (const wy of [ht*0.62, ht*0.62]) for (const wz of [-w*0.27, w*0.27]){
    box([fx+side*0.04,wy,bz+wz],[0.1,1.45,1.35],"#ffffff",{},0.25);          // window frame (flush)
    box([fx-side*0.03,wy,bz+wz],[0.1,1.25,1.15],"#fff3b0",{},0.8);           // glowing pane
    box([fx-side*0.09,wy,bz+wz],[0.06,1.25,0.12],"#ffffff",{},0.3);          // mullions
    box([fx-side*0.09,wy,bz+wz],[0.06,0.12,1.15],"#ffffff",{},0.3);
    box([fx-side*0.32,wy+0.85,bz+wz],[0.75,0.16,1.5],cfg.accent,{bank:side*0.5},0.35); // awning
  }
  for (let k=0;k<3;k++) box([bx-side*(w/2+1.6),0.55,bz-w/2+k*(w/2)],[0.16,1.1,0.16],"#ffffff",{},0.15); // picket fence
  box([bx-side*(w/2+1.6),0.85,bz],[0.1,0.16,w],"#ffffff",{},0.15);
}
function drawTree(bx,bz,h,cfg){
  shadowDisc(bx+0.5,bz+0.5,2.5);
  if (h < 0.22){ // lollipop tree
    cylinder([bx,2.0,bz],0.22,4.0,"#ffffff",{},0.15,8);
    const cols=["#ff5d8f","#4cc9f0","#ffc93c","#2ee6a8"];
    const col=cols[Math.floor(h*40)%4];
    cylinder([bx,5.1,bz],1.9,0.5,col,{pitch:Math.PI/2},0.4,16);
    cylinder([bx,5.1,bz-0.3],1.25,0.52,"#ffffff",{pitch:Math.PI/2},0.35,14);
    cylinder([bx,5.1,bz-0.34],0.62,0.54,col,{pitch:Math.PI/2},0.5,12);
    return;
  }
  cylinder([bx,1.7,bz],0.42,3.4,"#8a5a2b",{},0.04,8);
  cylinder([bx,3.1,bz],0.26,1.6,"#a9713a",{bank:0.5},0.04,7);
  const greens=["#2fbf71","#57cc99","#1f9d63"];
  octa([bx,5.0,bz],[2.6,3.0,2.6],greens[Math.floor(h*9)%3],{},0.09);
  octa([bx+1.5,4.0,bz+0.7],[1.7,1.9,1.7],greens[Math.floor(h*13+1)%3],{},0.09);
  octa([bx-1.4,4.2,bz-0.6],[1.5,1.7,1.5],greens[Math.floor(h*17+2)%3],{},0.09);
  for (let k=0;k<5;k++){ const a=h*20+k*1.9;
    octa([bx+Math.cos(a)*2.1,4.6+Math.sin(a*2)*1.1,bz+Math.sin(a)*2.1],[0.24,0.24,0.24],"#ff5d47",{},0.55); } // fruit
}
function drawLamp(lx,lz,side,cfg){
  shadowDisc(lx+0.4,lz+0.4,1.1);
  cylinder([lx,2.6,lz],0.17,5.2,"#33415e",{},0.08,8);
  box([lx-side*0.7,5.15,lz],[1.55,0.18,0.18],"#33415e",{},0.08);
  octa([lx-side*1.4,4.82,lz],[0.44,0.52,0.44],"#fff3b0",{},0.75);
  ringFlat([lx-side*1.4,0.12,lz],1.25,0.24,"#fff3b0",0.14,20);
  box([lx,0.4,lz],[0.85,0.8,0.85],cfg.edge,{},0.3);
}
function drawCrowd(mx,mz,seg,side,cfg){
  shadowDisc(mx+0.5,mz+0.5,2.3);
  box([mx,0.5,mz],[3.6,1.0,1.4],shade(cfg.accent,0.85),{},0.15);            // stand
  box([mx,1.25,mz],[3.6,0.5,1.1],"#ffffff",{},0.15);
  const cols=[cfg.prop,cfg.accent,cfg.edge,"#4cc9f0","#2ee6a8"];
  for (let k=0;k<3;k++){
    const px=mx-0.95+k*0.95, bob=Math.abs(Math.sin(T()*6+seg*1.3+k*1.1))*0.34;
    octa([px,1.95+bob,mz],[0.4,0.48,0.4],cols[((seg+k)%5+5)%5],{},0.3);            // body
    octa([px,2.62+bob,mz],[0.34,0.34,0.34],"#ffe0bd",{},0.12);               // head
    box([px-0.45,2.35+bob+Math.sin(T()*8+k)*0.12,mz],[0.13,0.55,0.13],cols[((seg+k)%5+5)%5],{bank:0.7},0.3); // arms up
    box([px+0.45,2.35+bob+Math.cos(T()*8+k)*0.12,mz],[0.13,0.55,0.13],cols[((seg+k)%5+5)%5],{bank:-0.7},0.3);
  }
  box([mx-side*0.2,3.6,mz],[0.14,2.2,0.14],"#8a5a2b",{},0.05);                // sign post
  box([mx-side*0.2,4.85,mz],[2.3,0.95,0.14],"#ffffff",{},0.3);               // sign board
  octa([mx-side*0.2,4.85,mz-0.12],[0.42,0.42,0.1],cfg.edge,{yaw:T()*2},0.9); // star badge
}
function drawBunting(cx,z,yaw,cfg,seed){
  const cols=[cfg.edge,cfg.accent,"#ffffff","#4cc9f0","#ff5d8f"];
  for (let k=0;k<=12;k++){
    const fx=-9.6+k*1.6, sag=Math.sin(k/12*Math.PI)*1.5;
    const p=local([fx,9.4-sag,0],[cx,0,z],{yaw});
    if (k<12){ const q=local([fx+1.6,9.4-Math.sin((k+1)/12*Math.PI)*1.5,0],[cx,0,z],{yaw});
      box([(p[0]+q[0])/2,(p[1]+q[1])/2,p[2]],[1.65,0.07,0.07],"#ffffff",{yaw,bank:Math.atan2(q[1]-p[1],1.6)},0.25); }
    tri([p[0]-0.42,p[1],p[2]],[p[0]+0.42,p[1],p[2]],[p[0],p[1]-1.05,p[2]],cols[((k+seed)%5+5)%5],0.55);
  }
}
function drawKart(x, y, z, opts={}){
  const body = opts.body || BODIES[meta.garage.body].id;
  const wheels = opts.wheels || WHEELS[meta.garage.wheels].id;
  const color = opts.color || DRIVERS[meta.garage.driver].color;
  const dark = shade(color,0.62), light = shade(color,1.35);
  const scale = opts.scale || 1;
  const yaw = opts.yaw || 0, bank = opts.bank || 0, pitch = opts.pitch || 0;
  const squash = opts.squash || 1;
  const c = [x, y + 0.55*scale, z];
  const o = { yaw, bank, pitch };
  if (!opts.ghost) shadowDisc(x, z, 1.55*scale);
  const S = v => v*scale;
  const L = (px,py,pz) => local([px,py,pz],c,o);
  // ---- body variants (richer: nose, pods, seat, spoiler, exhausts) ----
  if (body==="teacup"){
    cylinder(c, S(1.05), S(0.85), "#ffffff", o, 0.08, 14);
    cylinder(L(0,0.42,0), S(0.92), S(0.12), "#8a5a2b", o, 0.05, 14);
    ringFlat(L(0,0.46,0), S(1.02), S(0.14), color, 0.4, 18);
    box(L(1.15,0.1,0), [S(0.35),S(0.55),S(0.18)], "#ffffff", o, 0.08);
    for (let k=0;k<6;k++){ const a=k/6*TAU;
      octa(L(Math.cos(a)*1.06,0.05,Math.sin(a)*1.06),[S(0.13),S(0.13),S(0.13)],color,o,0.5); }
  } else if (body==="rocket"){
    cone(L(0,0.15,-0.4), S(0.85), S(2.6), color, { ...o, pitch:pitch-Math.PI/2 }, 0.15, 12);
    cylinder(L(0,0.15,0.75), S(0.86), S(0.35), "#ffffff", { ...o, pitch:pitch+Math.PI/2 }, 0.3, 12);
    octa(L(0,0.72,-0.55),[S(0.42),S(0.34),S(0.6)],"#caf0f8",o,0.7); // canopy bubble
    for (const side of [-1,1]){
      box(L(side*0.95,0,1.0), [S(0.16),S(0.85),S(0.95)], "#ff5d47", o, 0.2);
      octa(L(side*0.95,0.48,1.0),[S(0.14),S(0.14),S(0.14)],"#ffc93c",o,0.8);
    }
  } else if (body==="catbus"){
    box(c, [S(1.9),S(1.15),S(3.0)], color, o, 0.06);
    box(L(0,-0.62,0),[S(1.94),S(0.22),S(3.04)],dark,o,0.05);
    for (const side of [-1,1]){
      cone(L(side*0.62,0.85,-1.25), S(0.3), S(0.65), color, o, 0.05, 6);
      cone(L(side*0.62,0.82,-1.25), S(0.16), S(0.4), "#ff8fab", o, 0.3, 6);
      box(L(side*0.97,0.25,-0.5), [S(0.06),S(0.6),S(1.7)], "#caf0f8", o, 0.4);
      box(L(side*0.97,-0.28,0.6), [S(0.06),S(0.3),S(1.1)], "#ffffff", o, 0.25);
    }
    octa(L(0,0.05,-1.55),[S(0.3),S(0.22),S(0.12)],"#ff8fab",o,0.5); // nose
    for (const side of [-1,1]) for (let k=0;k<3;k++)
      box(L(side*(0.35+k*0.28),0.02,-1.56),[S(0.3),S(0.05),S(0.05)],"#111827",{...o,bank:side*0.18},0.2); // whiskers
  } else if (body==="box"){
    box(c, [S(1.8),S(1.0),S(2.7)], "#c68b4e", o, 0.03);
    box(L(0,0.55,0), [S(1.86),S(0.14),S(0.5)], "#a9713a", o, 0.03);
    box(L(0,0.1,-1.38), [S(1.2),S(0.55),S(0.06)], "#f5f1e6", o, 0.1);
    box(L(0,0.18,-1.42), [S(0.85),S(0.13),S(0.05)], "#ff5d47", o, 0.35);
    box(L(0,-0.08,-1.42), [S(0.6),S(0.11),S(0.05)], "#33415e", o, 0.2);
    for (const side of [-1,1]) box(L(side*0.92,0.32,0),[S(0.07),S(0.5),S(2.2)],"#a9713a",o,0.03);
  } else {
    // classic candy kart: chassis, tapered nose, side pods, seat, spoiler
    box(L(0,-0.28,0), [S(1.7),S(0.34),S(2.95)], dark, o, 0.06);                    // floor pan
    box(c, [S(1.8),S(0.58),S(2.55)], color, o, 0.1);                               // main shell
    poly([[-0.72,-0.28,-1.28],[0.72,-0.28,-1.28],[0.72,0.3,-1.28],[-0.72,0.3,-1.28],
          [-0.34,-0.34,-2.05],[0.34,-0.34,-2.05],[0.34,0.02,-2.05],[-0.34,0.02,-2.05]],
         [[0,1,5,4],[3,7,6,2],[0,4,7,3],[1,2,6,5],[4,5,6,7]], color, c, o, 0.12); // tapered nose
    box(L(0,0.05,-1.72),[S(0.5),S(0.12),S(0.85)],"#ffffff",{...o,pitch:pitch-0.18},0.4); // nose stripe
    octa(L(0,0.12,-2.08),[S(0.3),S(0.2),S(0.14)],"#ffc93c",o,0.9);                 // nose jewel
    for (const side of [-1,1]){
      box(L(side*0.98,-0.05,0.25),[S(0.34),S(0.52),S(1.7)],light,o,0.12);          // side pods
      box(L(side*1.16,0.1,0.25),[S(0.06),S(0.2),S(1.3)],"#ffffff",o,0.35);         // pod stripe
      box(L(side*0.72,0.42,1.32), [S(0.15),S(0.62),S(0.15)], "#111827", o, 0.05);  // spoiler struts
    }
    box(L(0,0.78,1.38), [S(2.0),S(0.13),S(0.58)], dark, { ...o, pitch:pitch+0.16 }, 0.18); // spoiler wing
    box(L(0,0.86,1.38), [S(2.0),S(0.07),S(0.2)], "#ffffff", { ...o, pitch:pitch+0.16 }, 0.4);
    for (const side of [-1,1]) octa(L(side*1.02,0.78,1.38),[S(0.13),S(0.2),S(0.3)],color,o,0.5); // wing tips
  }
  // seat + steering wheel (all bodies)
  box(L(0,0.42,0.78),[S(0.95),S(0.85),S(0.24)],"#33415e",{...o,pitch:pitch+0.14},0.08);
  box(L(0,0.48,0.66),[S(0.8),S(0.7),S(0.12)],color,{...o,pitch:pitch+0.14},0.15);
  const wheelC = L(0,0.72,-0.28);
  ringFacing(wheelC, S(0.34), S(0.11), "#111827", 0.15, 16);
  octa(wheelC,[S(0.13),S(0.13),S(0.13)],"#ffc93c",o,0.7);
  // racing stripes + headlights
  box(L(0,0.34,-0.2), [S(0.55),S(0.1),S(2.5)], "#ffffff", o, 0.35);
  for (const side of [-1,1]){
    octa(L(side*0.58,0.12,-1.52), [S(0.24),S(0.24),S(0.15)], "#fff7cc", o, 1.15);
    ringFacing(L(side*0.58,0.12,-1.58), S(0.3), S(0.09), "#ffc93c", 0.7, 14);
  }
  // exhaust pipes + boost flames
  for (const side of [-1,1]){
    cylinder(L(side*0.45,-0.12,1.52), S(0.17), S(0.55), "#9aa7bd", { ...o, pitch:pitch+Math.PI/2 }, 0.25, 10);
    cylinder(L(side*0.45,-0.12,1.82), S(0.13), S(0.1), "#111827", { ...o, pitch:pitch+Math.PI/2 }, 0.1, 10);
    if (opts.boost){
      const fl = 1+Math.sin(T()*34+side)*0.35;
      cone(L(side*0.45,-0.12,2.25*fl), S(0.3), S(1.15*fl), "#4cc9f0", { ...o, pitch:pitch+Math.PI/2 }, 1.3, 9);
      cone(L(side*0.45,-0.12,2.05*fl), S(0.18), S(0.8*fl), "#ffffff", { ...o, pitch:pitch+Math.PI/2 }, 1.4, 8);
      octa(L(side*0.45,-0.12,2.9*fl),[S(0.16),S(0.16),S(0.3)],"#ff9a3d",o,1.2);
    }
  }
  // ---- wheels: tire, whitewall, hubcap, spinning spokes ----
  const spin = opts.spin || 0, steer = opts.steer || 0;
  for (const sx of [-1,1]) for (const sz of [-1,1]){
    const wp = L(sx*0.98, -0.42*squash, sz*1.02);
    if (wheels==="hover"){
      cylinder(wp, S(0.46), S(0.16), "#00f5d4", o, 0.9+beatPulse()*0.6, 12);
      ringFlat([wp[0],wp[1]-S(0.22),wp[2]], S(0.55), S(0.12), "#4cc9f0", 0.8, 16);
    } else {
      const r = wheels==="monster" ? 0.68 : 0.54;
      const wo = { yaw:yaw+(sz<0?steer:0), bank:Math.PI/2, pitch:spin };
      cylinder(wp, S(r), S(0.52), "#161c2c", wo, 0.03, 14);                        // tire
      cylinder(wp, S(r*0.8), S(0.54), "#f5f1e6", wo, 0.18, 14);                    // whitewall
      cylinder(wp, S(r*0.55), S(0.57), wheels==="donut" ? "#ff8fab" : "#ffc93c", wo, 0.3, 10); // hub
      for (let k=0;k<(opts.simple?0:3);k++){ const a = spin + k*TAU/3;              // spokes
        const sp = L(sx*1.22, -0.42*squash + Math.sin(a)*r*0.34, sz*1.02 + Math.cos(a)*r*0.34);
        octa(sp,[S(0.09),S(0.13),S(0.13)],"#ffffff",o,0.55); }
      octa(L(sx*1.24,-0.42*squash,sz*1.02),[S(0.1),S(0.14),S(0.14)],"#111827",o,0.4); // axle cap
      if (wheels==="donut"&&!opts.simple) for (let k=0;k<5;k++){ const a=spin*1.0+k*1.35; // sprinkles
        octa(L(sx*1.23,-0.42*squash+Math.sin(a)*r*0.55,sz*1.02+Math.cos(a)*r*0.55),
          [S(0.06),S(0.06),S(0.06)],["#fee440","#4cc9f0","#2ee6a8"][k%3],o,0.7); }
    }
  }
  // drift sparks + smoke at rear wheels
  if (opts.driftTier){
    const sparkCol = ["","#4cc9f0","#ff9a3d","#e0aaff"][opts.driftTier];
    for (const sx of [-1,1]) for (let k=0;k<4;k++){
      const ph = (T()*9 + k*0.27 + sx*0.13) % 1;
      octa(L(sx*(1.05+ph*0.7), -0.62+ph*0.55, 1.15+ph*1.5),
        [S(0.13*(1-ph)+0.04),S(0.13*(1-ph)+0.04),S(0.2)], sparkCol, o, 1.35);
      if (k<2) octa(L(sx*1.1, -0.5+ph*0.8, 1.5+ph*1.8),
        [S(0.22+ph*0.3),S(0.18+ph*0.24),S(0.22+ph*0.3)], "#e8edf7", o, 0.25);
    }
  }
  // ---- chibi driver: suit, arms, helmet, ears, face, flowing scarf ----
  const bob = Math.sin(T()*7 + (opts.phase||0)) * 0.06;
  box(L(0,0.62+bob*0.4,0.35), [S(0.85),S(0.58),S(0.62)], color, o, 0.1);           // suit
  box(L(0,0.66+bob*0.4,0.02), [S(0.5),S(0.42),S(0.1)], "#ffffff", o, 0.3);         // chest bib
  octa(L(0,0.7+bob*0.4,-0.04),[S(0.16),S(0.16),S(0.08)],"#ffc93c",o,0.8);          // medal
  for (const side of [-1,1]){                                                       // arms to wheel
    box(L(side*0.52,0.72+bob*0.4,0.02),[S(0.2),S(0.2),S(0.72)],color,{...o,pitch:pitch-0.25},0.1);
    octa(L(side*0.34,0.78+bob*0.4,-0.3),[S(0.15),S(0.15),S(0.15)],"#ffe0bd",o,0.15); // hands
  }
  const head = L(0, 1.08+bob, 0.35);
  octa(head, [S(0.6),S(0.6),S(0.6)], opts.ghost ? "#caf0f8" : "#ffe0bd", o, opts.ghost?0.5:0.06);
  octa(L(0,1.34+bob,0.42),[S(0.64),S(0.44),S(0.64)],color,o,0.16);                   // helmet dome
  box(L(0,1.52+bob,0.42),[S(0.22),S(0.16),S(0.95)],"#ffffff",o,0.4);               // helmet stripe
  box(L(0,1.18+bob,-0.12),[S(0.78),S(0.2),S(0.14)],"#22304d",o,0.55);              // visor
  box(L(0,1.22+bob,-0.2),[S(0.6),S(0.07),S(0.05)],"#9be7ff",o,0.95);               // visor shine
  for (const side of [-1,1]){
    cone(L(side*0.36,1.56+bob,0.35), S(0.2), S(0.46), color, o, 0.1, 6);           // ears
    cone(L(side*0.36,1.52+bob,0.3), S(0.11), S(0.3), "#ff8fab", o, 0.35, 6);       // inner ear
    octa(L(side*0.2,1.08+bob,-0.14), [S(0.09),S(0.13),S(0.06)], "#111827", o, 0.25); // eyes
    octa(L(side*0.38,0.94+bob,-0.1), [S(0.13),S(0.09),S(0.06)], "#ffb3c6", o, 0.4);  // cheeks
  }
  octa(L(0,0.94+bob,-0.16),[S(0.11),S(0.08),S(0.07)],"#ff8fab",o,0.45);            // nose
  // scarf: collar + two flowing tails
  box(L(0,0.8+bob,0.55), [S(0.74),S(0.2),S(0.66)], "#ff5d47", o, 0.32);
  for (const side of (opts.simple?[]:[-1,1])){
    const sway = Math.sin(T()*9+side*1.4+(opts.phase||0))*0.16;
    box(L(side*0.3,0.82+bob+sway*0.4,1.15),[S(0.26),S(0.1),S(0.85)],"#ff5d47",{...o,pitch:pitch+0.22+sway},0.32);
    box(L(side*0.3,0.9+bob+sway,1.62),[S(0.26),S(0.1),S(0.4)],"#ffc93c",{...o,pitch:pitch+0.4+sway},0.4);
  }
  if (opts.balloonCount !== undefined)
    for (let i=0;i<opts.balloonCount;i++){
      const bx = x + Math.sin(T()*3+i*2.1)*0.8, by = y + 3.1 + Math.sin(T()*4+i)*0.25;
      box([(bx+x)/2,(by+y+1.6)/2,z+0.45],[0.035,by-y-1.4,0.035],"#ffffff",{bank:Math.atan2(bx-x,by-y)},0.3);
      octa([bx,by,z+0.6],[0.5,0.62,0.5],["#ff5d8f","#4cc9f0","#ffc93c"][i%3],{},0.55);
      octa([bx-0.16,by+0.24,z+0.22],[0.16,0.2,0.1],"#ffffff",{},0.8);
    }
  if (opts.shield){
    ringFlat([x,y+0.25,z], 2.1+beatPulse()*0.3, 0.22, "#ff8fab", 0.95, 32);
    ringFlat([x,y+1.9,z], 1.7, 0.16, "#4cc9f0", 0.8, 32);
    ringFacing([x,y+1.15,z], 2.0, 0.13, "#e0aaff", 0.65, 30);
  }
  if (opts.heldItem){
    const hp = L(0,0.45,2.15);
    if (opts.heldItem==="banana") cone(hp, S(0.34), S(1.0), "#fee440", { pitch:1.1 }, 0.5, 8);
    else octa(hp, [S(0.55),S(0.55),S(0.55)], "#ff8fab", { yaw:T()*3 }, 0.8);
  }
  if (opts.cloud){
    for (let i=0;i<4;i++)
      octa([x-0.8+i*0.55, y+3.3+Math.sin(T()*5+i)*0.14, z], [0.62,0.42,0.62], "#5b5f97", {}, 0.15);
    cone([x, y+2.55, z], 0.22, 0.9, "#fee440", { pitch:Math.PI }, 1.2, 6);
  }
}
function drawTrack(){
  const cfg = mapCfg(), dist = state.distance;
  const baseC = centerAt(dist);
  drawSky(cfg, dist);
  // far ground apron + soft cloud sea at the edges
  box([0,-3.2,-95],[300,2.4,240],shade(cfg.ground,0.92),{},0.03);
  for (let i=0;i<12;i++){
    const seg = Math.floor(dist/30)+i, z = 16 - i*30 + (dist%30);
    for (const side of [-1,1]){
      const h = hash(seg*7+side*31);
      octa([side*(34+h*40), -5.5+h*4, z], [11+h*9,2.8,7+h*5], "#ffffff", {}, 0.10);
      octa([side*(30+h*34), -4.2+h*4, z-6], [7+h*6,2.1,5+h*4], "#eaf6ff", {}, 0.10);
    }
  }
  // track segments (aligned grid, curved by centre line)
  const segLen = 10;
  for (let i=-1;i<16;i++){
    const z = 12 - i*segLen + (dist % segLen);
    const dHere = dist - z;
    const cx = centerAt(dHere) - baseC;
    const cxNext = centerAt(dHere+segLen) - baseC;
    const yaw = Math.atan2(cxNext-cx, segLen);
    const segIdx = Math.floor(dHere/segLen);
    const surf = surfaceAt(dHere);
    const col = surf.tint && Math.floor(dHere/320)%2===1 ? surf.tint : cfg.track;
    // checker-mown grass either side of the road
    for (const gside of [-1,1]) for (let gi=0;gi<3;gi++)
      box([cx+gside*(24+gi*24),-1.05,z-segLen/2],[48,0.5,segLen+0.35],
        shade(cfg.ground, ((segIdx+gi+(gside>0?1:0))%2===0)?1.04:0.86),{yaw},0.03);
    box([cx,-1.02,z-segLen/2],[21.5,0.52,segLen+0.35],shade(cfg.ground,0.94),{yaw},0.03);
    // road: skirt, surface, sheen centre band
    box([cx,-0.5,z-segLen/2],[20.4,0.85,segLen+0.35],shade(col,0.62),{yaw},0.03);
    box([cx,-0.18,z-segLen/2],[19,0.5,segLen+0.35],col,{yaw},0.05);
    box([cx,0.09,z-segLen/2],[12.5,0.06,segLen+0.2],shade(col,1.13),{yaw},0.06);
    // asphalt speckle + tyre wear bands (seeded, aligned to segment)
    for (const wx of [-2.6,2.6]) box([cx+wx,0.115,z-segLen/2],[1.15,0.03,segLen],shade(col,0.82),{yaw},0.02);
    if (i<13) for (let sp=0;sp<3;sp++){ const sh=hash(segIdx*61+sp*17.7);
      box([cx+(sh-0.5)*16,0.12,z-sh*segLen],[0.4+sh*0.45,0.03,0.3],
        shade(col, sp%2?1.07:0.93),{yaw},0.02); }
    // candy rumble strips + glowing edge lines + barrier blocks + top rail
    for (const side of [-1,1]){
      box([cx+side*9.05,0.1,z-segLen/2],[0.95,0.14,segLen+0.2],
        segIdx%2===0?cfg.edge:"#ffffff",{yaw},0.4);
      box([cx+side*8.35,0.13,z-segLen/2],[0.34,0.1,segLen],"#ffffff",{yaw},0.55);
      box([cx+side*10.05,0.42,z-segLen/2],[0.85,1.05,segLen+0.25],
        segIdx%2===0?cfg.edge:shade(cfg.edge,1.3),{yaw},0.4+beatPulse()*0.25);
      box([cx+side*10.05,1.02,z-segLen/2],[0.95,0.2,segLen+0.25],"#ffffff",{yaw},0.5);
      box([cx+side*10.05,1.2,z-segLen/2],[0.4,0.14,segLen+0.25],cfg.accent,{yaw},0.75+beatPulse()*0.45);
      box([cx+side*10.75,0.06,z-segLen/2],[0.85,0.05,segLen+0.25],"#24301f",{yaw},0.02); // barrier shadow
    }
    // centre + lane dashes (staggered)
    if (segIdx%2===0) box([cx,0.14,z-segLen/2],[0.6,0.08,4.8],"#ffffff",{yaw},0.45);
    else if (i<14) for (const lx of [-3.4,3.4])
      box([cx+lx,0.13,z-segLen/2],[0.42,0.07,3.6],shade(cfg.accent,1.25),{yaw},0.4);
    // start/finish: double checker + candy arch with banner + bunting
    const lapLen = cfg.goal/3;
    if (Math.abs(((dHere % lapLen)+lapLen)%lapLen) < segLen){
      for (let row=0;row<2;row++) for (let k=0;k<9;k++)
        box([cx-8.45+k*2.11,0.16,z-segLen/2+(row-0.5)*2.6],[2.05,0.1,2.5],
          (k+row)%2?"#111827":"#ffffff",{yaw},0.18);
      const gz = z-segLen/2;
      for (const side of [-1,1]){ // striped pillars
        for (let s2=0;s2<6;s2++)
          cylinder([cx+side*11.3,0.9+s2*1.55,gz],0.85,1.55,s2%2?"#ffffff":cfg.edge,{},0.35,12);
        octa([cx+side*11.3,10.6,gz],[0.85,0.85,0.85],cfg.accent,{yaw:T()*2},0.95);
      }
      box([cx,9.9,gz],[24.5,2.0,1.1],cfg.accent,{yaw},0.5);                 // banner
      box([cx,9.9,gz+0.62],[21,1.25,0.16],"#ffffff",{yaw},0.45);
      for (let k=0;k<9;k++) octa([cx-8.8+k*2.2,9.9,gz+0.78],[0.5,0.62,0.14],
        k%2?cfg.edge:"#111827",{yaw:T()*1.5+k},0.7);                        // banner stars
      for (let k=0;k<12;k++) box([cx-11+k*2,8.72,gz+0.62],[1.9,0.42,0.1],
        k%2?"#111827":"#ffffff",{yaw},0.3);                                    // checker strip
      for (let k=0;k<9;k++){ const fx2=cx-8.8+k*2.2;
        tri([fx2-0.55,8.45,gz+0.6],[fx2+0.55,8.45,gz+0.6],[fx2,7.55,gz+0.6],
          [cfg.edge,cfg.accent,"#4cc9f0"][k%3],0.6); }                          // banner flags
      drawBunting(cx,gz+2.5,yaw,cfg,segIdx);
    }
    // flowers + grass tufts near the barriers (seeded per segment)
    for (let k=0;k<(i<13?3:0);k++){
      const h = hash(segIdx*41+k*7.3);
      const side = k%2?1:-1;
      const fx = cx + side*(12.2+h*4.5), fz = z - h*segLen;
      cone([fx,0.42,fz],0.34,0.85,shade(cfg.ground,0.72),{},0.08,6);
      octa([fx,0.95,fz],[0.24,0.24,0.24],["#ff5d8f","#fee440","#ffffff","#e0aaff"][Math.floor(h*16)%4],{},0.6);
    }
    // side scenery: houses / trees / lamps / crowd / balloons
    const seg = Math.floor(dHere/26);
    if (i%3===0) for (const side of [-1,1]){
      const h = hash(seg*13+side*57);
      const bx = cx + side*(19+h*10), bz = z-8;
      if (h > 0.42) drawHouse(bx,bz,side,h,cfg);
      else drawTree(bx,bz,h,cfg);
      if (hash(seg*29+side) > 0.5) drawCrowd(cx+side*14.6, z-3, seg, side, cfg);
      if (hash(seg*37+side*3) > 0.72){ // balloon bunch
        const bx2 = cx+side*13.2, by = 6.4+Math.sin(T()*1.8+seg)*0.4;
        shadowDisc(bx2+0.4,z-5.6,1.2);
        box([bx2,0.45,z-6],[0.95,0.9,0.95],cfg.accent,{},0.3);                 // anchor crate
        box([bx2,3.6,z-6],[0.045,5.4,0.045],"#ffffff",{},0.25);                // string
        for (let k=0;k<3;k++)
          octa([bx2+(k-1)*0.85,by+Math.abs(k-1)*-0.5,z-6],[0.62,0.78,0.62],
            [cfg.edge,cfg.accent,"#4cc9f0"][k],{},0.6);
      }
    }
    if (Math.floor(dHere/52) !== Math.floor((dHere+segLen)/52))
      for (const side of [-1,1]) drawLamp(cx+side*12.1, z-segLen/2, side, cfg);
    if (Math.floor(dHere/130) !== Math.floor((dHere+segLen)/130) && dHere>40)
      drawBunting(cx, z-segLen/2, yaw, cfg, segIdx);
    // rainbow arch gates
    if (Math.floor(dHere/180) !== Math.floor((dHere+segLen)/180) && z-segLen/2 < -16){
      const gz = z-segLen/2;
      const cols=[cfg.edge,cfg.accent,"#ffffff","#4cc9f0"];
      for (const side of [-1,1]){ // arch pillars grounded at barriers
        shadowDisc(cx+side*12.3,gz,1.4);
        cylinder([cx+side*12.3,2.6,gz],0.62,5.2,cols[side>0?0:3],{},0.4,12);
        octa([cx+side*12.3,5.6,gz],[0.55,0.55,0.55],"#fff3b0",{},0.9);
      }
      for (let k=0;k<16;k++){ // connected curved beam, no floating blocks
        const a=(k+0.5)/16*Math.PI;
        box([cx+Math.cos(a)*12.3, 5.4+Math.sin(a)*6.4, gz],[2.75,0.62,0.72],
          cols[k%4],{bank:a-Math.PI/2},0.65);
      }
    }
  }
  // distant candy castles on the horizon
  for (const [px,pz,sc] of [[52,-158,1],[-50,-150,0.8]]){
    box([px,7*sc,pz],[12*sc,18*sc,12*sc],cfg.building[0],{},0.06);
    cone([px,21*sc,pz],9*sc,11*sc,cfg.prop,{},0.16,4);
    for (const side of [-1,1]){
      cylinder([px+side*8.5*sc,6*sc,pz],2.6*sc,15*sc,cfg.building[1],{},0.06,10);
      cone([px+side*8.5*sc,16.5*sc,pz],3.6*sc,6*sc,cfg.accent,{},0.2,8);
      tri([px+side*8.5*sc,20.6*sc,pz],[px+side*8.5*sc,19.2*sc,pz],
          [px+side*8.5*sc+2.6*sc,19.9*sc,pz],cfg.edge,0.7); // pennant
    }
    for (let wy=0;wy<3;wy++) for (let wx=0;wx<2;wx++)
      box([px+(wx-0.5)*5*sc,(5+wy*4.5)*sc,pz+6.1*sc],[1.7*sc,2.2*sc,0.2],"#fff3b0",{},0.8);
    octa([px,27.5*sc,pz],[0.9*sc,0.9*sc,0.9*sc],cfg.accent,{yaw:T()*2},1.0);
  }
}

/* ---------- settings ---------- */
const settings = Object.assign(
  { quality:"auto", music:true, shake:true, particles:true, fps:true, sensitivity:1, autoGas:false, smartSteer:true },
  JSON.parse(store.get("kartchaos-settings") || "{}"));
function saveSettings(){ store.set("kartchaos-settings", JSON.stringify(settings)); applySettings(); }
function applySettings(){
  qualityCapW = settings.quality==="high" ? 1440 : 1366;
  qualityScale = settings.quality==="high" ? 1 : settings.quality==="medium" ? 0.8 : settings.quality==="low" ? 0.6 : qualityScale;
  resize();
  $("fpsText").style.display = settings.fps ? "" : "none";
}

/* ---------- daily missions ---------- */
const MISSION_POOL = [
  { id:"distance", icon:"🏁", name:"Race 3,000m today", target:3000, reward:120 },
  { id:"coins", icon:"◉", name:"Collect 120 coins", target:120, reward:100 },
  { id:"drift", icon:"💨", name:"12 drift boosts", target:12, reward:110 },
  { id:"items", icon:"🎁", name:"Use 6 items", target:6, reward:90 },
  { id:"tricks", icon:"🤸", name:"5 ramp tricks", target:5, reward:100 },
  { id:"podium", icon:"🏆", name:"Finish top 3 once", target:1, reward:200 },
  { id:"near", icon:"🔥", name:"10 near misses", target:10, reward:90 }
];
function todayKey(){ return new Date().toISOString().slice(0,10); }
function dailyMissions(){
  const seed = [...todayKey()].reduce((a,c)=>a+c.charCodeAt(0),0);
  const pool=[...MISSION_POOL], picked=[];
  for (let i=0;i<3;i++) picked.push(pool.splice((seed+i*3)%pool.length,1)[0]);
  return picked;
}
let missionData = { date:todayKey(), progress:{}, claimed:[] };
try { const s=JSON.parse(store.get("kartchaos-missions")||"null"); if (s&&s.date===todayKey()) missionData=s; } catch {}
function saveMissions(){ store.set("kartchaos-missions", JSON.stringify(missionData)); }
function trackMission(id, amt=1){
  if (missionData.date!==todayKey()) missionData={date:todayKey(),progress:{},claimed:[]};
  missionData.progress[id]=(missionData.progress[id]||0)+amt; saveMissions();
}
function openMissions(){
  const rows=dailyMissions().map(m=>{
    const prog=Math.floor(missionData.progress[m.id]||0), done=prog>=m.target, claimed=missionData.claimed.includes(m.id);
    return `<div class="shop-row"><div><b>${m.icon} ${m.name}</b><p>${Math.min(prog,m.target)} / ${m.target} • Reward ◉ ${m.reward}</p></div>
    <button class="secondary-btn" data-claim="${m.id}" ${(!done||claimed)?"disabled":""}>${claimed?"CLAIMED":done?"CLAIM ◉ "+m.reward:"…"}</button></div>`;
  }).join("");
  const stickers = meta.stickers.length ? meta.stickers.map(s=>`<span class="lvl">${s}</span>`).join(" ") : "No stickers yet — finish races!";
  openDrawer("🎯 Missions & Scrapbook", `<p class="drawer-note">Daily missions pay coins. No pay-to-win, ever.</p>${rows}
    <h3>Sticker scrapbook</h3><p>${stickers}</p>`);
  document.querySelectorAll("[data-claim]").forEach(b=>b.onclick=()=>{
    const m=dailyMissions().find(x=>x.id===b.dataset.claim);
    if(!m||missionData.claimed.includes(m.id)||(missionData.progress[m.id]||0)<m.target) return;
    missionData.claimed.push(m.id); meta.coins+=m.reward; saveMissions(); saveMeta(); sfx.level();
    toast(`+◉ ${m.reward} mission reward!`); openMissions();
  });
}

/* ---------- state ---------- */
const RIVAL_DEFS = [
  ["Momo","🐰","#2ee6a8"],["Bibo","🐻","#8a5a2b"],["Zuzu","🦄","#9b5de5"],["Toto","🐢","#00b4d8"],
  ["Kiki","🐥","#fee440"],["Roro","🦁","#f8961e"],["Nini","🐙","#ef476f"]
];
const state = {
  mode:"loading", raceMode:"gp", time:0, distance:0, score:0, runCoins:0, speed:0,
  rivals:[], coinsArr:[], boxes:[], hazards:[], ramps:[], pads:[], bananas:[], missiles:[],
  particles:[], rings:[], spawnIn:40, combo:1, comboTimer:0, nearMisses:0,
  lap:1, position:8, item:null, itemHeld:false, shieldTimer:0, magnetTimer:0, megaTimer:0,
  cloudTimer:0, paintTimer:0, boostTimer:0, driftCharge:0, drifting:false, driftDir:0,
  slipTimer:0, spinTimer:0, squash:0, shake:0, hitStop:0, countdown:0, gasHeldAt:0,
  rocketStart:false, backfire:false, finished:false, finalLap:false, raceTimer:0,
  balloons:3, pops:0, ufoTimer:20, eliminated:0, ghost:[], ghostRec:[], ghostT:0,
  rivalTag:null, emote:"", emoteTimer:0, warnedMissile:0
};
const player = { x:0, vx:0, y:0, vy:0, yaw:0, bank:0, pitch:0, steer:0, spin:0, airTime:0, trickDone:false, invuln:0 };
const keys = {};
let frameEma = 16, lastQualityChange = 0;

function announce(text, sub=""){
  const el=$("announce");
  el.innerHTML=text+(sub?`<small>${sub}</small>`:"");
  el.classList.remove("hidden"); el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop");
  clearTimeout(announce._t); announce._t=setTimeout(()=>el.classList.add("hidden"),2100);
}
function toast(text){
  const el=$("toast"); el.textContent=text; el.classList.remove("hidden");
  clearTimeout(toast._t); toast._t=setTimeout(()=>el.classList.add("hidden"),2600);
}
function floatText(x,y,text,color="#ffc93c"){
  const rect=canvas.getBoundingClientRect();
  const el=document.createElement("div");
  el.className="float-text"; el.textContent=text; el.style.color=color;
  el.style.left=(rect.width/2+x*40)+"px"; el.style.top=(rect.height*0.5-y*34)+"px";
  $("floatLayer").appendChild(el); setTimeout(()=>el.remove(),950);
}
function burst(x,y,z,color,n=14,speed=6){
  if(!settings.particles) return;
  for(let i=0;i<n;i++){
    const a=rand(0,Math.PI*2), v=rand(0.3,1)*speed;
    state.particles.push({x,y,z,vx:Math.cos(a)*v,vy:rand(1,5),vz:Math.sin(a)*v+3,
      life:rand(0.35,0.8),max:0.8,size:rand(0.035,0.085),color});
  }
}
function ring(x,y,z,color,maxR=4){ state.rings.push({x,y,z,color,r:0.4,maxR,life:0.55}); }
function emote(text){ state.emote=text; state.emoteTimer=1.6; }

/* ---------- spawning ---------- */
function coinArc(x,z,n=7,y=1.0){
  for(let i=0;i<n;i++) state.coinsArr.push({x,y:y+Math.sin(i/(n-1)*Math.PI)*0.7,z:z-i*3.4,taken:false,spin:rand(0,6)});
}
function spawnPattern(){
  const z=-150, diff=clamp(state.distance/mapCfg().goal,0,1);
  const lane=()=>rand(-6.5,6.5);
  const roll=Math.random();
  if (roll<0.34){
    coinArc(lane(),z+8,8);
    if(Math.random()<0.6) coinArc(lane(),z-14,6);
  } else if (roll<0.55){
    for(let i=0;i<3;i++) state.boxes.push({x:-5+i*5,z:z-rand(0,8),taken:false,spin:rand(0,6)});
    coinArc(lane(),z-20,6);
  } else if (roll<0.72){
    state.ramps.push({x:lane()*0.7,z,length:7,used:false});
    coinArc(state.ramps[state.ramps.length-1].x,z-10,8,2.4);
  } else if (roll<0.86){
    const types=["duck","mushroom","pendulum","bear"];
    state.hazards.push({type:types[Math.floor(Math.random()*types.length)],x:lane(),z,phase:rand(0,6),passed:false});
    if(state.finalLap) state.hazards.push({type:"mushroom",x:lane(),z:z-18,phase:rand(0,6),passed:false});
  } else {
    state.pads.push({x:lane()*0.8,z,used:false});
    coinArc(lane(),z-12,7);
  }
  if (Math.random()<0.22) state.boxes.push({x:lane(),z:z-rand(24,40),taken:false,spin:rand(0,6)});
  state.spawnIn=rand(20,30)-diff*5;
}
function makeRivals(){
  state.rivals=RIVAL_DEFS.map((d,i)=>({
    name:d[0],emoji:d[1],color:d[2],progress:[-20,-14,6,10.5,15,19.5,24][i],x:[-4.5,4.5,-3.4,3.4,-5.2,5.2,0][i],
    speed:rand(24,29),skill:rand(0.92,1.05),spin:0,spinTimer:0,balloons:3,
    shield:false,cloud:0,flat:0,hitCount:0,phase:rand(0,6),alive:true,body:BODIES[i%BODIES.length].id
  }));
}
function positionNow(){
  if(state.raceMode==="trial") return 1;
  return 1+state.rivals.filter(r=>r.alive&&r.progress>state.distance).length;
}

/* ---------- race control ---------- */
function startRace(mode="gp"){
  closeDrawer();
  Object.assign(state,{mode:"countdown",raceMode:mode,time:0,distance:0,score:0,runCoins:0,speed:0,
    coinsArr:[],boxes:[],hazards:[],ramps:[],pads:[],bananas:[],missiles:[],particles:[],rings:[],
    spawnIn:50,combo:1,comboTimer:0,nearMisses:0,lap:1,item:null,itemHeld:false,shieldTimer:0,
    magnetTimer:0,megaTimer:0,cloudTimer:0,paintTimer:0,boostTimer:0,driftCharge:0,drifting:false,
    slipTimer:0,spinTimer:0,squash:0,shake:0,hitStop:0,countdown:3.2,gasHeldAt:0,rocketStart:false,
    backfire:false,finished:false,finalLap:false,raceTimer:mode==="balloon"?90:0,balloons:3,pops:0,
    ufoTimer:20,eliminated:0,ghostRec:[],ghostT:0,rivalTag:null,emote:"",emoteTimer:0,warnedMissile:0});
  _scoreFloor=0;
  Object.assign(player,{x:0,vx:0,y:0,vy:0,yaw:0,bank:0,pitch:0,steer:0,spin:0,airTime:0,trickDone:false,invuln:0});
  makeRivals();
  if(mode==="trial"){
    state.rivals=[];
    try{ state.ghost=JSON.parse(store.get("kartchaos-ghost-"+meta.selectedMap)||"[]"); }catch{ state.ghost=[]; }
  }
  coinArc(0,-46,9);
  showScreen(null); $("hud").classList.remove("hidden"); $("pauseBtn").classList.remove("hidden");
  $("touchControls").classList.remove("hidden");
  $("mapText").textContent=mapCfg().name.toUpperCase();
  announce("3…", mode==="gp"?"Hold W at 2 for a Rocket Start!":mode==="balloon"?"Pop rival balloons!":mode==="ufo"?"Do not be last when the UFO comes!":"Beat your ghost!");
  if(settings.music) startMusic();
}
function finishRace(reason="finish"){
  if(state.finished) return;
  state.finished=true; state.mode="over"; stopMusic();
  const pos=positionNow(), finalScore=Math.floor(state.score);
  const isNewBest=finalScore>meta.bestScore;
  meta.bestScore=Math.max(meta.bestScore,finalScore);
  meta.bestDistance=Math.max(meta.bestDistance,Math.floor(state.distance));
  const points=[15,12,10,8,6,5,4,3][pos-1]||3;
  if(state.raceMode==="gp"){
    meta.cupPoints=(meta.cupPoints||0)+points;
    if(pos<=3){ trackMission("podium"); }
    if(pos===1 && meta.selectedMap+1<MAPS.length && meta.unlockedMaps<meta.selectedMap+2){
      meta.unlockedMaps=meta.selectedMap+2;
    }
    const sticker=["🏆 Gold Kart","🥈 Silver Star","🥉 Bronze Banana"][pos-1];
    if(sticker&&!meta.stickers.includes(sticker+" • "+mapCfg().name))
      meta.stickers.push(sticker+" • "+mapCfg().name);
  }
  if(state.raceMode==="trial"){
    const prev=JSON.parse(store.get("kartchaos-ghost-"+meta.selectedMap)||"[]");
    if(!prev.length||state.time<(prev[prev.length-1]?.t||1e9))
      store.set("kartchaos-ghost-"+meta.selectedMap,JSON.stringify(state.ghostRec));
  }
  saveMeta();
  $("hud").classList.add("hidden"); $("pauseBtn").classList.add("hidden");
  $("touchControls").classList.add("hidden");
  const podium=[...state.rivals.filter(r=>r.alive).map(r=>({name:r.emoji+" "+r.name,prog:r.progress})),
    {name:"⭐ YOU",prog:state.distance}].sort((a,b)=>b.prog-a.prog).slice(0,3);
  $("overEyebrow").textContent=state.raceMode==="balloon"?"🎈 BALLOON BATTLE":state.raceMode==="ufo"?"🛸 UFO ELIMINATION":state.raceMode==="trial"?"👻 TIME TRIAL":"🏁 GRAND PRIX";
  $("overTitle").textContent=reason==="ufo"?"The UFO got you! 🛸":
    pos===1?"🏆 YOU WIN! Champion!":pos<=3?`Podium finish — P${pos}! 🎉`:`Finished P${pos} — rematch?`;
  $("finalStats").innerHTML=`
    <div><span>Position</span><b>P${pos} / ${state.rivals.length+1}</b></div>
    <div><span>Score</span><b>${finalScore.toLocaleString()}${isNewBest?" ★ BEST":""}</b></div>
    <div><span>Coins</span><b>◉ ${state.runCoins}</b></div>
    <div><span>Near misses</span><b>${state.nearMisses}</b></div>
    <div><span>Cup points</span><b>${meta.cupPoints||0} (+${points})</b></div>
    <div class="podium-cell"><span>Podium</span><b>${podium.map((p,i)=>["🥇","🥈","🥉"][i]+" "+p.name).join("<br>")}</b></div>`;
  $("reviveBtn").classList.remove("hidden");
  $("nextMapBtn").classList.toggle("hidden",!(meta.selectedMap<MAPS.length-1&&meta.unlockedMaps>meta.selectedMap+1));
  $("submitStatus").textContent="";
  showScreen("overScreen");
  if(pos<=3){ sfx.level(); burst(player.x,3,0,"#ffc93c",36,8); }
}
function showScreen(id){
  for(const s of ["menuScreen","pauseScreen","overScreen"]) $(s).classList.toggle("hidden",s!==id);
}
function pauseGame(on){
  if(on&&state.mode==="playing"){state.mode="paused";showScreen("pauseScreen");}
  else if(!on&&state.mode==="paused"){state.mode="playing";showScreen(null);}
}

/* ---------- input ---------- */
let itemKeyAt=0;
addEventListener("keydown",e=>{
  const k=e.key.toLowerCase();
  if(["arrowleft","arrowright","arrowup","arrowdown"," "].includes(k)) e.preventDefault();
  if(k==="e"&&!keys.e) itemKeyAt=performance.now();
  keys[k]=true;
  if(k==="h") horn();
  if(k==="p"||k==="escape") pauseGame(state.mode==="playing");
  if(k==="enter"&&state.mode==="menu") startRace("gp");
  if(k===" "&&state.mode==="playing"&&player.y>0.4&&!player.trickDone) doTrick();
});
addEventListener("keyup",e=>{
  const k=e.key.toLowerCase(); keys[k]=false;
  if(k==="e"&&state.mode==="playing"){
    const held=performance.now()-itemKeyAt;
    if(held>420&&state.itemHeld){ state.itemHeld=false; dropHeld(); }
    else useItem();
  }
  if(k===" "&&state.drifting) releaseDrift();
});
document.querySelectorAll("#touchControls button").forEach(btn=>{
  const map={left:"a",right:"d",gas:"w",brake:"s",drift:" ",nitro:"e"};
  const key=map[btn.dataset.key];
  const on=e=>{e.preventDefault();keys[key]=true;if(key==="e")itemKeyAt=performance.now();
    if(key===" "&&player.y>0.4&&!player.trickDone)doTrick();};
  const off=e=>{e.preventDefault();keys[key]=false;
    if(key==="e"){const held=performance.now()-itemKeyAt;
      if(held>420&&state.itemHeld){state.itemHeld=false;dropHeld();}else useItem();}
    if(key===" "&&state.drifting)releaseDrift();};
  btn.addEventListener("touchstart",on,{passive:false});
  btn.addEventListener("touchend",off,{passive:false});
  btn.addEventListener("mousedown",on); btn.addEventListener("mouseup",off);
});
function horn(){
  if(state.mode!=="playing") return;
  beep(880,.14,"sine",.05); setTimeout(()=>beep(1174,.18,"sine",.05),110);
  emote(["❤️","👋","😉","🎵"][Math.floor(Math.random()*4)]);
  const near=state.rivals.find(r=>Math.abs(r.progress-state.distance)<14);
  if(near) floatText(near.x-player.x,3.4,near.emoji+" "+["❤️","👋","😄"][Math.floor(Math.random()*3)],"#ff8fab");
}
function doTrick(){
  player.trickDone=true; state.score+=150*state.combo;
  floatText(player.x,3.4,"🤸 TRICK! +150","#2ee6a8"); emote("🤸");
  trackMission("tricks"); sfx.power();
}
function releaseDrift(){
  if(!state.drifting) return;
  state.drifting=false;
  const tier=state.driftCharge>=2.2?3:state.driftCharge>=1.3?2:state.driftCharge>=0.55?1:0;
  if(tier>0){
    const perk=DRIVERS[meta.garage.driver].perk==="boost"?1.35:1;
    state.boostTimer=Math.max(state.boostTimer,(0.7+tier*0.55)*perk);
    state.score+=tier*120; trackMission("drift");
    floatText(player.x,2.8,["","💨 MINI-TURBO!","🔥 SUPER TURBO!","🌈 ULTRA TURBO!"][tier],
      ["","#4cc9f0","#ff8c42","#e0aaff"][tier]);
    sfx.power();
  }
  state.driftCharge=0;
}

/* ---------- items ---------- */
const ITEMS={
  missile:{icon:"🚀",name:"Homing Star Missile"},banana:{icon:"🍌",name:"Banana Peel"},
  shield:{icon:"🫧",name:"Rainbow Bubble Shield"},mushroom:{icon:"🍄",name:"Mega Puff Mushroom"},
  cloud:{icon:"⛈️",name:"Grumpy Raincloud"},paint:{icon:"🎨",name:"Pastel Paint Splash"},
  magnet:{icon:"🧲",name:"Coin Magnet"},boost:{icon:"⭐",name:"Star Boost"}
};
function rollItem(){
  const pos=positionNow(), total=state.rivals.length+1;
  let pool;
  if(pos===1) pool=["banana","shield","magnet","banana","shield"];
  else if(pos>=total-1) pool=["missile","mushroom","boost","cloud","missile","paint"];
  else pool=["missile","banana","shield","mushroom","cloud","paint","magnet","boost"];
  if((meta.upgrades.luck||0)>0&&Math.random()<meta.upgrades.luck*0.08) pool.push("mushroom","boost");
  return pool[Math.floor(Math.random()*pool.length)];
}
function useItem(){
  if(!state.item||state.mode!=="playing") return;
  const item=state.item; state.item=null; state.itemHeld=false;
  trackMission("items"); sfx.power();
  announce(ITEMS[item].icon+" "+ITEMS[item].name);
  if(item==="missile"){
    const target=state.rivals.filter(r=>r.alive&&r.progress>state.distance)
      .sort((a,b)=>a.progress-b.progress)[0];
    state.missiles.push({x:player.x,y:1.2,z:-2,target:target||null,fromPlayer:true,life:5});
    if(target) floatText(target.x-player.x,3.6,"🎯 "+target.emoji,"#ff5d47");
  } else if(item==="banana"){
    state.bananas.push({x:player.x,z:3.2,fromPlayer:true});
  } else if(item==="shield"){ state.shieldTimer=999; }
  else if(item==="mushroom"){ state.megaTimer=7; emote("🍄"); }
  else if(item==="cloud"){ state.cloudTimer=9; state.boostTimer=Math.max(state.boostTimer,2.5); }
  else if(item==="paint"){
    for(const r of state.rivals) if(r.alive&&Math.abs(r.progress-state.distance)<70){r.spinTimer=Math.max(r.spinTimer,0.7);r.speed*=0.8;}
    burst(player.x,2.4,-6,"#ff8fab",36,9);
  } else if(item==="magnet"){ state.magnetTimer=10; }
  else if(item==="boost"){ state.boostTimer=Math.max(state.boostTimer,3.2); }
}
function dropHeld(){
  if(state.item==="banana") state.bananas.push({x:player.x,z:3.4,fromPlayer:true});
  state.item=null; toast("Item dropped behind you!");
}
function hitPlayer(source){
  if(player.invuln>0||state.mode!=="playing") return;
  if(state.shieldTimer>0){
    state.shieldTimer=0; player.invuln=1.6;
    floatText(player.x,3,"🫧 SHIELD POP!","#ff8fab"); burst(player.x,1.6,0,"#ff8fab",30,8); sfx.hurt();
    return;
  }
  if(state.itemHeld){ state.itemHeld=false; state.item=null; player.invuln=1.2;
    floatText(player.x,3,"🛡 Rear item blocked it!","#ffc93c"); return; }
  state.spinTimer=1.25; state.speed*=0.35; player.invuln=1.8; state.squash=1;
  if(state.raceMode==="balloon"&&state.balloons>0){ state.balloons--; announce("🎈 Balloon popped!",state.balloons+" left"); }
  emote("😵"); floatText(player.x,3.2,"💫 SPIN OUT!","#ff5d47");
  burst(player.x,1.8,0,"#fee440",34,8); sfx.explode();
  if(settings.shake) state.shake=0.7;
  if(source) tagRival(source);
}
function tagRival(r){
  r.hitCount=(r.hitCount||0)+1;
  if(r.hitCount>=2&&state.rivalTag!==r){ state.rivalTag=r; announce("🔥 RIVAL! "+r.emoji+" "+r.name,"Your nemesis this race!"); }
}
function hitRival(r,byPlayer=true){
  if(!r.alive) return;
  if(r.shield){ r.shield=false; burst(r.x,1.6,-(r.progress-state.distance),"#ff8fab",22,7); return; }
  r.spinTimer=1.5; r.speed*=0.4;
  if(state.raceMode==="balloon"&&r.balloons>0){
    r.balloons--; if(byPlayer){state.pops++;state.score+=400;}
    announce("🎈 Pop! "+r.emoji+" "+r.name,r.balloons+" balloons left");
    if(r.balloons<=0){r.alive=false;announce("💥 "+r.name+" is out!");}
  }
  if(byPlayer){ state.score+=250; tagRival(r); }
  burst(r.x,1.8,-(r.progress-state.distance),"#fee440",30,8);
}

/* ---------- update ---------- */
function update(dt){
  // countdown + rocket start
  if(state.mode==="countdown"){
    state.countdown-=dt;
    const gas=keys.w||keys.arrowup||settings.autoGas;
    if(gas&&!state.gasHeldAt) state.gasHeldAt=state.countdown;
    if(state.countdown<=2.05&&state.countdown>1.95) announce("2…");
    if(state.countdown<=1.05&&state.countdown>0.95) announce("1…");
    if(state.countdown<=0){
      state.mode="playing";
      if(state.gasHeldAt>2.6){ state.backfire=true; state.spinTimer=0.9; announce("💨 BACKFIRE!","Too early!"); noiseBurst(.4,.08); }
      else if(state.gasHeldAt>0&&state.gasHeldAt<=2.6){ state.rocketStart=true; state.boostTimer=2.6; announce("🚀 ROCKET START!"); sfx.level(); }
      else announce("GO! 🏁");
    }
    return;
  }
  state.time+=dt;
  const cfg=mapCfg(), lapLen=cfg.goal/3;
  const surf=surfaceAt(state.distance);
  // steering
  let steer=(keys.a||keys.arrowleft?-1:0)+(keys.d||keys.arrowright?1:0);
  const gp=navigator.getGamepads?[...navigator.getGamepads()].find(Boolean):null;
  if(gp){ steer+=gp.axes[0]||0; if(gp.buttons[7]?.pressed)keys.w=true; if(gp.buttons[6]?.pressed)keys.s=true;
    if(gp.buttons[0]?.pressed&&!keys.e){keys.e=true;useItem();} if(!gp.buttons[0]?.pressed)keys.e=false; }
  steer=clamp(steer,-1,1);
  player.steer+=(steer-player.steer)*Math.min(1,dt*10);
  const driftKey=keys[" "]||keys.shift;
  const wasDrifting=state.drifting;
  state.drifting=!!(driftKey&&Math.abs(steer)>0.25&&state.speed>16&&player.y<0.3&&state.spinTimer<=0);
  if(state.drifting){
    state.driftDir=steer;
    const rate=(DRIVERS[meta.garage.driver].perk==="drift"?1.3:1)*(1+(meta.upgrades.drift||0)*0.12);
    state.driftCharge+=dt*rate;
    const tier=state.driftCharge>=2.2?3:state.driftCharge>=1.3?2:state.driftCharge>=0.55?1:0;
    const spark=["#ffffff","#4cc9f0","#ff8c42","#e0aaff"][tier];
    if(settings.particles) for(const side of [-1,1])
      state.particles.push({x:player.x+side*0.95,y:0.35,z:1.15,vx:-steer*3+rand(-1,1),vy:rand(1,3),vz:6,
        life:0.4,max:0.4,size:0.13,color:spark});
    state.score+=dt*55*state.combo;
  } else if(wasDrifting&&state.driftCharge>0) releaseDrift();
  // speed
  const maxSpeed=(34+(meta.upgrades.engine||0)*1.6)*(state.boostTimer>0?1.45:1)*(state.megaTimer>0?1.12:1);
  const gas=keys.w||keys.arrowup||settings.autoGas;
  if(state.spinTimer>0){ state.spinTimer-=dt; state.speed=Math.max(0,state.speed-dt*26); }
  else if(gas) state.speed=Math.min(maxSpeed,state.speed+dt*(state.boostTimer>0?30:17));
  else state.speed=Math.max(0,state.speed-dt*9);
  if(keys.s||keys.arrowdown) state.speed=Math.max(0,state.speed-dt*34);
  state.speed*=Math.pow(surf.drag,dt*0.55);
  if(state.boostTimer>0) state.boostTimer-=dt;
  const dz=state.speed*dt;
  state.distance+=dz; trackMission("distance",dz);
  state.score+=dz*state.combo*1.4;
  // lateral movement + curve pull
  const curvePull=(centerAt(state.distance+30)-centerAt(state.distance))*0.012;
  const grip=surf.grip*(1+(meta.upgrades.grip||0)*0.07);
  player.vx+=(steer*(state.drifting?30:24)*grip+curvePull*state.speed*0.55)*dt;
  player.vx*=Math.pow(state.drifting?0.32:0.08,dt);
  player.x+=player.vx*dt;
  // walls: bouncy bonk
  if(Math.abs(player.x)>8.4){
    if(settings.smartSteer&&Math.abs(player.x)>9.4){player.x=Math.sign(player.x)*9.4;player.vx*=-0.35;}
    else{
      player.x=Math.sign(player.x)*8.4;
      if(Math.abs(player.vx)>4){ state.squash=1; beep(620,.09,"sine",.045); floatText(player.x,2.4,"BOING!","#ff8fab"); }
      player.vx*=-0.62; state.speed*=0.94;
    }
  }
  player.yaw=player.steer*0.42+(state.drifting?state.driftDir*0.55:0);
  player.bank=-player.steer*0.26-(state.drifting?state.driftDir*0.18:0);
  player.spin+=state.speed*dt*1.9;
  state.squash=Math.max(0,state.squash-dt*4);
  player.invuln=Math.max(0,player.invuln-dt);
  state.emoteTimer=Math.max(0,state.emoteTimer-dt);
  // air physics
  if(player.y>0||player.vy>0){
    player.airTime+=dt; player.vy-=26*dt; player.y+=player.vy*dt;
    player.pitch=clamp(-player.vy*0.035,-0.5,0.6);
    if(player.y<=0){
      player.y=0;player.vy=0;player.pitch=0;state.squash=0.8;
      if(player.trickDone){ state.boostTimer=Math.max(state.boostTimer,DRIVERS[meta.garage.driver].perk==="trick"?2.2:1.6);
        floatText(player.x,2.8,"✨ LANDING BOOST!","#2ee6a8"); }
      player.trickDone=false;player.airTime=0;
      burst(player.x,0.4,0.6,"#ffffff",12,4);
    }
  }
  // laps / final lap
  const newLap=clamp(Math.floor(state.distance/lapLen)+1,1,3);
  if(newLap!==state.lap){
    state.lap=newLap;
    if(newLap===3&&state.raceMode==="gp"){
      state.finalLap=true; announce("🏁 FINAL LAP!","Track transforms — shortcuts open! Music up!");
      BPM=147; STEP_DUR=60/BPM/2;
      coinArc(0,-60,12,1.2);
    } else announce("Lap "+newLap+" / 3");
    sfx.level();
  }
  // timers
  for(const k of ["magnetTimer","megaTimer","cloudTimer","paintTimer"])
    if(state[k]>0)state[k]=Math.max(0,state[k]-dt);
  if(state.shieldTimer>0&&state.shieldTimer<900)state.shieldTimer=Math.max(0,state.shieldTimer-dt);
  if(state.cloudTimer>0&&state.cloudTimer<0.05){ hitPlayer(null); announce("⛈️ Cloud zapped you!","Bump a rival to pass it next time"); }
  if(state.comboTimer>0){state.comboTimer-=dt;if(state.comboTimer<=0)state.combo=1;}
  if(state.warnedMissile>0)state.warnedMissile-=dt;
  // item holding (hold E)
  if(keys.e&&state.item&&(state.item==="banana"||state.item==="shield")&&performance.now()-itemKeyAt>420)
    state.itemHeld=true;
  // spawning + motion
  state.spawnIn-=dz;
  if(state.spawnIn<=0)spawnPattern();
  for(const arr of [state.coinsArr,state.boxes,state.hazards,state.ramps,state.pads,state.bananas])
    for(const o of arr)o.z+=dz;
  state.coinsArr=state.coinsArr.filter(c=>!c.taken&&c.z<16);
  state.boxes=state.boxes.filter(b=>!b.taken&&b.z<16);
  state.hazards=state.hazards.filter(h=>h.z<16);
  state.ramps=state.ramps.filter(r=>r.z<16);
  state.pads=state.pads.filter(p=>p.z<16);
  state.bananas=state.bananas.filter(b=>b.z<18&&!b.dead);
  // rivals AI
  for(const r of state.rivals){
    if(!r.alive)continue;
    if(r.spinTimer>0){r.spinTimer-=dt;r.speed=Math.max(6,r.speed-dt*22);}
    else{
      const rubber=clamp((state.distance-r.progress)*0.02,-3.2,4.6);
      const target=(25.5+r.skill*4.5+rubber)*(state.finalLap?1.05:1);
      r.speed+=(target-r.speed)*Math.min(1,dt*0.7);
    }
    if(r.flat>0)r.flat-=dt;
    if(r.cloud>0){r.cloud-=dt;if(r.cloud<=0)hitRival(r,false);}
    r.progress+=r.speed*dt;
    r.x+=Math.sin(state.time*0.7+r.phase)*dt*3.2;
    r.x=clamp(r.x,-7,7);
    // rival items occasionally
    if(Math.random()<dt*0.045&&Math.abs(r.progress-state.distance)<85&&state.raceMode!=="trial"){
      if(r.progress<state.distance&&Math.random()<0.55){
        state.warnedMissile=1.4; emote("😰"); beep(1560,.12,"sine",.05);
        setTimeout(()=>{if(state.mode==="playing")hitPlayer(r);},850);
        announce("🚀 Missile incoming!","Shield or dodge!");
      } else if(r.progress>state.distance){
        state.bananas.push({x:r.x,z:-(r.progress-state.distance)+3,fromPlayer:false,owner:r});
      }
    }
    // contact
    const rz=-(r.progress-state.distance);
    if(Math.abs(rz)<2.6&&Math.abs(r.x-player.x)<2.1&&player.y<1.2){
      if(state.megaTimer>0){ r.flat=1.5; hitRival(r,true); floatText(r.x-player.x,3,"🥞 FLATTENED!","#ffc93c"); }
      else if(state.cloudTimer>0){ state.cloudTimer=0; r.cloud=8; announce("⛈️ Cloud passed to "+r.name+"!"); }
      else if(state.shieldTimer>0){ r.x+=Math.sign(r.x-player.x||1)*3.4; r.spinTimer=Math.max(r.spinTimer,0.8); }
      else{
        // anti-gravity bump: both boost on boost highway, else bounce
        if(surfaceAt(state.distance).name==="Boost Highway"){
          state.boostTimer=Math.max(state.boostTimer,1.4); r.speed+=4;
          floatText(player.x,3,"🌀 BUMP BOOST!","#00f5d4");
        } else { player.vx+=Math.sign(player.x-r.x||1)*7; state.speed*=0.88; state.squash=0.8; beep(520,.09,"sine",.04); }
      }
    }
    // near miss / slipstream
    if(!r.passedFlag&&r.progress<state.distance-2&&Math.abs(r.x-player.x)<4.6){
      r.passedFlag=true; state.nearMisses++; trackMission("near");
      state.combo=Math.min(8,state.combo+1); state.comboTimer=4;
      state.score+=90*state.combo;
      floatText(player.x,3,"🔥 OVERTAKE ×"+state.combo,"#ffc93c"); emote("😄");
    }
    if(r.progress>state.distance+4)r.passedFlag=false;
  }
  // slipstream: tail a rival closely
  const tail=state.rivals.find(r=>r.alive&&r.progress>state.distance+3&&r.progress<state.distance+17&&Math.abs(r.x-player.x)<2.4);
  if(tail){
    state.slipTimer+=dt;
    if(settings.particles&&Math.random()<0.8)
      state.particles.push({x:player.x+rand(-1.6,1.6),y:1+rand(0,1.4),z:2,vx:0,vy:0,vz:13,life:0.35,max:0.35,size:0.11,color:"#ffffff"});
    if(state.slipTimer>=1.5){
      state.slipTimer=0; state.boostTimer=Math.max(state.boostTimer,2.1);
      announce("💨 SLIPSTREAM!","Slingshot overtake!"); sfx.power();
    }
  } else state.slipTimer=Math.max(0,state.slipTimer-dt*2);
  state.position=positionNow();
  // coins
  const magnetR=state.magnetTimer>0?8.5:(DRIVERS[meta.garage.driver].perk==="coin"?2.6:1.9);
  for(const c of state.coinsArr){
    const dx=player.x-c.x,dy=(player.y+1)-c.y,dzz=-c.z,d=Math.hypot(dx,dy,dzz);
    if(state.magnetTimer>0&&d<magnetR&&d>0.01){const pull=Math.min(1,dt*9);c.x+=dx*pull;c.y+=dy*pull;c.z+=dzz*pull;}
    if(d<1.7){c.taken=true;state.runCoins++;meta.coins++;trackMission("coins");state.score+=25*state.combo;
      $("coinCount").textContent=meta.coins;
      burst(c.x,c.y,c.z,"#ffc93c",6,3.5);sfx.coin();}
  }
  // item boxes
  for(const b of state.boxes){
    if(Math.abs(b.z)<2&&Math.abs(player.x-b.x)<2.2&&player.y<2.2&&!state.item){
      b.taken=true; state.item=rollItem();
      announce(ITEMS[state.item].icon+" "+ITEMS[state.item].name,"Press E to use • Hold E to hold behind");
      burst(b.x,1.6,b.z,"#ff8fab",24,7); sfx.level();
    }
  }
  // ramps / pads / hazards / bananas
  for(const r of state.ramps){
    if(!r.used&&Math.abs(r.z)<2.2&&Math.abs(player.x-r.x)<3.4&&state.speed>15){
      r.used=true; player.vy=11+state.speed*0.16+(DRIVERS[meta.garage.driver].perk==="air"?2.5:0);
      player.airTime=0; floatText(player.x,3,"🚀 AIRBORNE! Tap Space for trick!","#4cc9f0"); sfx.dash();
    }
  }
  for(const p of state.pads){
    if(!p.used&&Math.abs(p.z)<2.4&&Math.abs(player.x-p.x)<3){
      p.used=true; state.boostTimer=Math.max(state.boostTimer,2.4);
      floatText(player.x,2.8,"⚡ BOOST PAD!","#00f5d4"); sfx.power();
    }
  }
  for(const h of state.hazards){
    const hx=h.x+(h.type==="duck"?Math.sin(state.time*1.6+h.phase)*3.4:h.type==="pendulum"?Math.sin(state.time*2.2+h.phase)*5.5:0);
    if(Math.abs(h.z)<1.9&&Math.abs(player.x-hx)<2.0&&player.y<1.1){
      if(h.type==="mushroom"){ player.vy=13; floatText(player.x,3,"🍄 BOUNCE!","#ff8fab"); sfx.power(); h.z=99; }
      else if(h.type==="bear"){ player.vx+=Math.sign(player.x-hx||1)*11; announce("🐻 Bear sneeze gust!"); h.z=99; }
      else hitPlayer(null);
    }
  }
  for(const b of state.bananas){
    if(Math.abs(b.z)<1.8&&Math.abs(player.x-b.x)<1.8&&player.y<1){
      b.dead=true; hitPlayer(b.owner||null);
    }
    for(const r of state.rivals){
      const rz=-(r.progress-state.distance);
      if(b.fromPlayer&&Math.abs(b.z-rz)<2&&Math.abs(r.x-b.x)<2){b.dead=true;hitRival(r,true);}
    }
  }
  // missiles
  for(const m of state.missiles){
    m.life-=dt; m.z-=dt*46;
    if(m.target&&m.target.alive){
      const tz=-(m.target.progress-state.distance);
      m.x+=(m.target.x-m.x)*Math.min(1,dt*5);
      if(Math.abs(m.z-tz)<2.4&&Math.abs(m.x-m.target.x)<2.4){hitRival(m.target,true);m.life=0;burst(m.x,1.8,m.z,"#ff5d47",36,9);}
    }
    if(settings.particles)state.particles.push({x:m.x,y:m.y,z:m.z+1,vx:rand(-1,1),vy:rand(0,2),vz:7,life:0.4,max:0.4,size:0.14,color:"#ffb703"});
  }
  state.missiles=state.missiles.filter(m=>m.life>0&&m.z>-170);
  // trail particles
  if(settings.particles&&state.speed>12&&Math.random()<0.85){
    const trail=TRAILS[meta.garage.trail];
    state.particles.push({x:player.x+rand(-0.7,0.7),y:0.55+player.y,z:1.9,vx:rand(-1,1),vy:rand(0.5,2.2),vz:9,
      life:0.55,max:0.55,size:0.16,color:trail.color});
  }
  for(const pt of state.particles){pt.life-=dt;pt.x+=pt.vx*dt;pt.y+=pt.vy*dt;pt.z+=pt.vz*dt;pt.vy-=7*dt;}
  state.particles=state.particles.filter(p=>p.life>0);
  for(const r of state.rings){r.r+=dt*11;r.life-=dt;}
  state.rings=state.rings.filter(r=>r.life>0);
  // ghost record
  state.ghostT+=dt;
  if(state.ghostT>=0.25){state.ghostT=0;state.ghostRec.push({t:state.time,d:state.distance,x:player.x});}
  // modes end conditions
  if(state.raceMode==="gp"||state.raceMode==="trial"){
    if(state.distance>=cfg.goal)finishRace("finish");
  } else if(state.raceMode==="balloon"){
    state.raceTimer-=dt;
    if(state.balloons<=0)finishRace("balloon");
    else if(state.raceTimer<=0)finishRace("time");
    else if(state.rivals.every(r=>!r.alive))finishRace("win");
  } else if(state.raceMode==="ufo"){
    state.ufoTimer-=dt;
    if(state.ufoTimer<=0){
      state.ufoTimer=20;
      const all=[...state.rivals.filter(r=>r.alive).map(r=>({r,prog:r.progress})),{r:null,prog:state.distance}]
        .sort((a,b)=>a.prog-b.prog);
      const last=all[0];
      if(!last.r){finishRace("ufo");return;}
      last.r.alive=false;state.eliminated++;
      announce("🛸 UFO took "+last.r.emoji+" "+last.r.name+"!",(state.rivals.filter(r=>r.alive).length+1)+" racers left");
      if(state.rivals.every(r=>!r.alive))finishRace("win");
    }
    if(state.distance>=cfg.goal)finishRace("finish");
  }
  updateHud();
}
let _scoreFloor=0;
function updateHud(){
  const cfg=mapCfg();
  if(state.score<_scoreFloor)state.score=_scoreFloor; else _scoreFloor=state.score;
  $("coinCount").textContent=meta.coins;
  $("distanceText").textContent=state.raceMode==="balloon"?Math.ceil(state.raceTimer)+"s":
    state.raceMode==="ufo"?"🛸 "+Math.ceil(state.ufoTimer)+"s":Math.floor(state.distance)+"m";
  $("speedText").textContent="LAP "+state.lap+"/3 • "+Math.round(state.speed*3.6)+" km/h • "+surfaceAt(state.distance).name;
  $("scoreText").textContent=Math.floor(state.score).toLocaleString();
  $("runCoins").textContent=state.runCoins;
  $("dashText").innerHTML="P"+state.position+"<span> / "+(state.rivals.length+1)+
    (state.raceMode==="balloon"?" 🎈×"+state.balloons:"")+"</span>";
  $("goalText").textContent=state.item?ITEMS[state.item].icon+" "+ITEMS[state.item].name+" [E]":
    Math.floor(state.distance)+" / "+cfg.goal+"m";
  $("goalBar").style.width=clamp(state.distance/cfg.goal*100,0,100)+"%";
  const combo=$("comboText");
  combo.classList.toggle("hidden",state.combo<2&&!state.drifting);
  combo.textContent=state.drifting?"DRIFT "+["","💙","🧡","💜"][state.driftCharge>=2.2?3:state.driftCharge>=1.3?2:state.driftCharge>=0.55?1:0]:"COMBO ×"+state.combo;
  $("powerMagnet").classList.toggle("ready",!!state.item);
  $("powerMagnet").textContent=state.item?ITEMS[state.item].icon+" Item [E]":"🎁 Item";
  $("powerShield").classList.toggle("ready",state.shieldTimer>0);
  $("powerJet").classList.toggle("ready",state.drifting);
  $("powerDouble").classList.toggle("ready",state.boostTimer>0);
  if(state.paintTimer>0)$("vignette").style.boxShadow="inset 0 0 120px 60px rgba(255,105,180,.75)";
  else $("vignette").style.boxShadow="";
}

/* ---------- render ---------- */
let camX=0, camY=6.4, fovCur=1.08;
function render(){
  if(!gl||!meshProg) return;
  const cfg=mapCfg();
  resize();
  verts=[];
  drawTrack();
  const baseC=centerAt(state.distance);
  const relX=(x,d)=>x+(centerAt(d)-baseC);
  // coins / boxes / pads / ramps
  for(const c of state.coinsArr){
    const d=state.distance-c.z;
    const cspin=T()*4+c.spin, cxr=relX(c.x,d);
    cylinder([cxr,c.y,c.z],0.58,0.16,"#f5a623",{yaw:cspin,bank:Math.PI/2},0.75,18);   // rim
    cylinder([cxr,c.y,c.z],0.47,0.2,"#ffc93c",{yaw:cspin,bank:Math.PI/2},0.95,18);    // face
    octa([cxr,c.y,c.z],[0.2,0.28,0.24],"#fff3b0",{yaw:cspin},1.15);                   // star core
    ringFlat([relX(c.x,d),0.14,c.z],0.62,0.13,"#ffc93c",0.45,12);
  }
  for(const b of state.boxes){
    const d=state.distance-b.z, bx=relX(b.x,d), bob=Math.sin(T()*3.4+b.spin)*0.28;
    box([bx,1.35+bob,b.z],[1.35,1.35,1.35],"#ff8fab",{yaw:T()*2.2+b.spin,bank:0.35},0.55);
    box([bx,1.35+bob,b.z],[1.5,0.34,1.5],"#ffffff",{yaw:T()*2.2+b.spin},0.65);
    box([bx,1.35+bob,b.z],[0.34,1.5,1.5],"#ffffff",{yaw:T()*2.2+b.spin},0.6);
    octa([bx,1.35+bob,b.z],[0.42,0.42,0.42],"#fee440",{yaw:-T()*3},1.0);
    ringFlat([bx,0.16,b.z],1.25+beatPulse()*0.25,0.18,"#ff8fab",0.8,24);
  }
  for(const p of state.pads){
    const d=state.distance-p.z, px=relX(p.x,d);
    box([px,0.1,p.z],[4.6,0.16,5.4],"#00f5d4",{},0.75+beatPulse()*0.5);
    for(let i=0;i<3;i++)cone([px,0.32,p.z+1.6-i*1.6],0.85,1.5,"#ffffff",{pitch:-Math.PI/2},0.8,4);
  }
  for(const r of state.ramps){
    const d=state.distance-r.z, rx=relX(r.x,d);
    box([rx,0.75,r.z],[6.4,0.4,7.5],"#f72585",{pitch:-0.34},0.35);
    box([rx,0.95,r.z-0.4],[5.2,0.24,6.4],"#ffffff",{pitch:-0.34},0.3);
    for(const side of [-1,1])box([rx+side*3.1,0.5,r.z],[0.45,1.5,7],"#ffc93c",{pitch:-0.34},0.5);
  }
  for(const h of state.hazards){
    const d=state.distance-h.z;
    let hx=relX(h.x,d);
    if(h.type==="duck"){
      hx+=Math.sin(state.time*1.6+h.phase)*3.4;
      for(let i=0;i<4;i++){
        const dx=hx+(i-1.5)*1.15, dz=h.z+Math.abs(i-1.5)*0.8;
        octa([dx,0.62+Math.abs(Math.sin(T()*7+i))*0.16,dz],[0.52,0.46,0.66],"#fee440",{},0.2);
        octa([dx,1.12,dz-0.42],[0.36,0.36,0.36],"#fee440",{},0.2);
        cone([dx,1.05,dz-0.85],0.18,0.42,"#ff8c42",{pitch:-Math.PI/2},0.3,6);
      }
    } else if(h.type==="mushroom"){
      cylinder([hx,0.75,h.z],0.72,1.5,"#ffffff",{},0.05,12);
      cone([hx,2.05,h.z],1.85,1.35,"#ff5d47",{},0.25,14);
      for(let i=0;i<5;i++)octa([hx+Math.cos(i*1.7)*0.95,2.25,h.z+Math.sin(i*1.7)*0.95],[0.26,0.16,0.26],"#ffffff",{},0.4);
    } else if(h.type==="pendulum"){
      const px=hx+Math.sin(state.time*2.2+h.phase)*5.5;
      for(const side of [-1,1])box([hx+side*8.6,4.6,h.z],[0.6,9.2,0.6],"#5b5f97",{},0.1);
      box([hx,9.4,h.z],[18,0.7,0.7],"#5b5f97",{},0.1);
      box([(hx+px)/2,6.6,h.z],[0.22,6.4,0.22],"#111827",{bank:Math.atan2(px-hx,6.4)},0.05);
      cylinder([px,3.1,h.z],1.65,0.55,"#ffc93c",{bank:Math.PI/2},0.65,18);
    } else {
      octa([hx,1.25,h.z],[1.55,1.35,1.15],"#8a5a2b",{},0.05);
      octa([hx,2.75,h.z],[0.95,0.9,0.9],"#a9713a",{},0.05);
      for(const side of [-1,1])octa([hx+side*0.72,3.55,h.z],[0.34,0.34,0.2],"#8a5a2b",{},0.05);
      octa([hx,2.55,h.z-0.88],[0.42,0.3,0.24],"#ffe0bd",{},0.1);
      if(Math.sin(T()*0.9+h.phase)>0.92)burst(hx,2.6,h.z-1.4,"#ffffff",8,5);
    }
  }
  for(const b of state.bananas){
    const d=state.distance-b.z;
    cone([relX(b.x,d),0.42,b.z],0.42,1.25,"#fee440",{pitch:1.15,yaw:T()*2},0.55,8);
  }
  for(const m of state.missiles){
    const d=state.distance-m.z;
    cone([relX(m.x,d),m.y,m.z],0.42,1.9,"#ffffff",{pitch:-Math.PI/2},0.7,10);
    octa([relX(m.x,d),m.y,m.z-1.0],[0.34,0.34,0.34],"#ff5d47",{},1.1);
    for(let i=0;i<4;i++)box([relX(m.x,d)+Math.cos(i*Math.PI/2)*0.55,m.y+Math.sin(i*Math.PI/2)*0.55,m.z+0.75],
      [0.14,0.55,0.55],"#ff8fab",{},0.6);
  }
  // ghost (time trial)
  if(state.raceMode==="trial"&&state.ghost.length){
    const g=state.ghost.reduce((best,s)=>Math.abs(s.t-state.time)<Math.abs(best.t-state.time)?s:best,state.ghost[0]);
    const gz=-(g.d-state.distance);
    if(Math.abs(gz)<90)drawKart(relX(g.x,g.d),0,gz,{ghost:true,color:"#caf0f8",spin:player.spin});
  }
  // rivals
  for(const r of state.rivals){
    if(!r.alive)continue;
    const rz=-(r.progress-state.distance);
    if(rz>3||rz<-165)continue; // behind the player = behind camera, never draw huge/cut-off
    const rx=relX(r.x,r.progress);
    const spinYaw=r.spinTimer>0?T()*14:Math.sin(state.time*2+r.phase)*0.14;
    drawKart(rx,Math.abs(Math.sin(T()*6+r.phase))*0.07,rz,{body:r.body,color:r.color,yaw:spinYaw,
      bank:Math.sin(state.time*2+r.phase)*0.1,spin:player.spin*0.9,phase:r.phase,simple:rz<-65,
      scale:r.flat>0?1.12:1,squash:r.flat>0?0.35:1,shield:r.shield,cloud:r.cloud>0,
      balloonCount:state.raceMode==="balloon"?r.balloons:undefined});
    if(state.rivalTag===r)octa([rx,4.3+Math.sin(T()*6)*0.2,rz],[0.55,0.55,0.2],"#ff5d47",{yaw:T()*4},1.0);
  }
  // player
  const squashY=1-state.squash*0.32, squashXZ=1+state.squash*0.22;
  const spinYaw=state.spinTimer>0?T()*16:player.yaw;
  const driftTier = state.drifting ? (state.driftCharge>=2.2?3:state.driftCharge>=1.3?2:state.driftCharge>=0.55?1:0) : 0;
  drawKart(player.x,player.y,state.mode==="menu"?-7.5:0,{yaw:spinYaw,bank:player.bank,pitch:player.pitch,
    spin:player.spin,steer:player.steer,scale:(state.megaTimer>0?1.85:1)*squashXZ,squash:squashY,
    boost:state.boostTimer>0,driftTier,
    shield:state.shieldTimer>0,cloud:state.cloudTimer>0,
    heldItem:state.itemHeld?state.item:null,
    balloonCount:state.raceMode==="balloon"?state.balloons:undefined});
  if(state.emoteTimer>0)octa([player.x+1.7,3.9+Math.sin(T()*7)*0.18,0],[0.62,0.62,0.18],"#ffffff",{yaw:T()*3},0.75);
  // particles / rings
  for(const pt of state.particles){
    if(pt.z>4.5)continue; // never let particles reach the camera plane
    const s=pt.size*clamp(pt.life/pt.max,0,1);
    box([pt.x,pt.y,pt.z],[s*0.5,s*0.5,s*0.5],pt.color,{yaw:T()*5},0.45);
  }
  for(const r of state.rings)ringFlat([r.x,r.y,r.z],r.r,0.3,r.color,0.9,36);
  // camera: perfectly aligned behind kart, smooth follow, look-ahead into curve
  const targetX=state.mode==="menu"?player.x*0.35:
    player.x*0.62+(centerAt(state.distance+42)-centerAt(state.distance))*0.16;
  camX+=(targetX-camX)*0.09;
  const targetY=(state.mode==="menu"?7.6:5.1)+player.y*0.55+clamp(state.speed*0.01,0,0.55);
  camY+=(targetY-camY)*0.08;
  let shakeX=0,shakeY=0;
  if(settings.shake&&state.shake>0){shakeX=rand(-1,1)*state.shake*0.4;shakeY=rand(-1,1)*state.shake*0.3;state.shake*=0.86;}
  const eye=[camX+shakeX,camY+shakeY,state.mode==="menu"?9.2:8.8];
  const look=[state.mode==="menu"?player.x*0.55:
    player.x*0.82+(centerAt(state.distance+55)-centerAt(state.distance))*0.22,
    (state.mode==="menu"?-1.6:1.45)+player.y*0.7,state.mode==="menu"?-22:-26];
  const fovT=(state.mode==="menu"?1.06:1.02)+clamp(state.speed/55,0,0.3)+(state.boostTimer>0?0.1:0);
  fovCur+=(fovT-fovCur)*0.06; const fov=fovCur;
  const proj=matPerspective(fov,W/H,0.1,420);
  const view=matLookAt(eye,look,[0,1,0]);
  const mvp=matMultiply(proj,view);
  const art=skyArt(), horizonRgb=hexRgb(art.horizon);
  gl.clearColor(horizonRgb[0],horizonRgb[1],horizonRgb[2],1);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
  gl.useProgram(meshProg);
  gl.bindBuffer(gl.ARRAY_BUFFER,meshBuf);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(verts),gl.DYNAMIC_DRAW);
  const stride=10*4;
  const bind=(name,size,off)=>{const loc=gl.getAttribLocation(meshProg,name);
    if(loc>=0){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,stride,off*4);}};
  bind("aPos",3,0);bind("aNormal",3,3);bind("aColor",3,6);bind("aGlow",1,9);
  gl.uniformMatrix4fv(gl.getUniformLocation(meshProg,"uMVP"),false,mvp);
  gl.uniformMatrix4fv(gl.getUniformLocation(meshProg,"uView"),false,view);
  const setVec3=(name,hex)=>{const loc=gl.getUniformLocation(meshProg,name);
    if(loc){const c=hexRgb(hex);gl.uniform3f(loc,c[0],c[1],c[2]);}};
  setVec3("uFogColor",art.fog); setVec3("uSkyTint",art.top); setVec3("uGroundTint",cfg.ground);
  gl.drawArrays(gl.TRIANGLES,0,verts.length/10);
  const pts=[];
  if(settings.particles)for(let i=0;i<36;i++){ // faint sky motes, kept off the road
    const wt=T();
    const wx=(i%2?1:-1)*(13+((i*37.7)%20)), wz=-28-((i*53.3+wt*14)%95);
    const wy=7+((i*29.1+wt*3)%11);
    const c=hexRgb("#cfe8ff");pts.push(wx,wy,wz,c[0]*0.32,c[1]*0.32,c[2]*0.32,0.4);
  }
  if(settings.particles&&state.speed>27&&state.mode==="playing")for(let i=0;i<22;i++){ // speed streaks at edges
    const wt=T()*3+i*1.618, side=i%2?1:-1;
    const sx=player.x+side*(7.5+(i*2.39)%5), sy=1.2+(i*1.73)%4.5, sz=4-((wt*38)%46);
    const c=hexRgb("#ffffff");pts.push(sx,sy,sz,c[0]*0.5,c[1]*0.5,c[2]*0.5,0.32);}
  for(const pt of state.particles){if(pt.z>4.5)continue;const c=hexRgb(pt.color);
    pts.push(pt.x,pt.y,pt.z,c[0],c[1],c[2],pt.size*6*clamp(pt.life/pt.max,0,1));}
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.depthMask(false);
  gl.useProgram(pointProg);
  gl.bindBuffer(gl.ARRAY_BUFFER,pointBuf);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(pts),gl.DYNAMIC_DRAW);
  const pstride=7*4;
  const pbind=(name,size,off)=>{const loc=gl.getAttribLocation(pointProg,name);
    if(loc>=0){gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,pstride,off*4);}};
  pbind("aPos",3,0);pbind("aColor",3,3);pbind("aSize",1,6);
  gl.uniformMatrix4fv(gl.getUniformLocation(pointProg,"uMVP"),false,mvp);
  gl.uniform1f(gl.getUniformLocation(pointProg,"uScale"),canvas.height*0.028);
  gl.drawArrays(gl.POINTS,0,pts.length/7);
  gl.depthMask(true);gl.disable(gl.BLEND);
}

/* ---------- UI drawers ---------- */
function openDrawer(title,html){
  $("drawerTitle").textContent=title; $("drawerBody").innerHTML=html;
  $("drawer").classList.remove("hidden");
}
function closeDrawer(){$("drawer").classList.add("hidden");}
function openMaps(){
  const rows=MAPS.map((m,i)=>{
    const unlocked=meta.unlockedMaps>i, selected=meta.selectedMap===i;
    const cost=i*500;
    return `<div class="shop-row"><div><b>${i+1}. ${m.name}</b><p>${m.desc} • 3 laps • ${m.goal}m</p></div>
    <button class="secondary-btn" data-map="${i}">${selected?"SELECTED":unlocked?"RACE":"◉ "+cost}</button></div>`;
  }).join("");
  openDrawer("🏁 Tracks & Cups",`<p class="drawer-note">Win a track (P1) to unlock the next free, or buy early with coins. Cup points: ${meta.cupPoints||0}</p>${rows}`);
  document.querySelectorAll("[data-map]").forEach(b=>b.onclick=()=>{
    const i=+b.dataset.map;
    if(meta.unlockedMaps>i){meta.selectedMap=i;saveMeta();refreshMenu();closeDrawer();toast(MAPS[i].name+" selected!");}
    else if(meta.coins>=i*500){meta.coins-=i*500;meta.unlockedMaps=i+1;meta.selectedMap=i;saveMeta();refreshMenu();openMaps();sfx.level();}
    else toast("Need ◉ "+(i*500)+" — race more!");
  });
}
function garageRow(title,items,key){
  return `<h3>${title}</h3>`+items.map((it,i)=>{
    const owned=meta.garage.owned.includes(it.id), sel=meta.garage[key]===i;
    return `<div class="shop-row"><div><b>${it.name}</b><p>${it.cost?("◉ "+it.cost):"Free"}</p></div>
    <button class="secondary-btn" data-garage="${key}:${i}">${sel?"EQUIPPED":owned?"EQUIP":"BUY ◉ "+it.cost}</button></div>`;
  }).join("");
}
function openGarage(){
  const drivers=DRIVERS.map((d,i)=>`<div class="shop-row"><div><b>${d.emoji} ${d.name}</b><p>${d.perkText}</p></div>
    <button class="secondary-btn" data-driver="${i}">${meta.garage.driver===i?"SELECTED":"SELECT"}</button></div>`).join("");
  const upgrades=[["engine","⚙️ Engine","Top speed +"],["drift","💨 Drift","Charge faster"],
    ["luck","🍀 Luck","Better items"],["armor","🛡 Armor","Spin recovery"]]
    .map(([id,name,desc])=>{
      const lvl=meta.upgrades[id]||0,cost=120+lvl*140;
      return `<div class="shop-row"><div><b>${name} <span class="lvl">Lv ${lvl}</span></b><p>${desc}</p></div>
      <button class="secondary-btn" data-upgrade="${id}" ${lvl>=5?"disabled":""}>${lvl>=5?"MAX":"◉ "+cost}</button></div>`;
    }).join("");
  openDrawer("🛠 Garage",`<p class="drawer-note">Coins ◉ ${meta.coins}. Mix bodies, wheels and trails — zero pay-to-win.</p>
    <h3>Drivers</h3>${drivers}${garageRow("Kart bodies",BODIES,"body")}
    ${garageRow("Wheels",WHEELS,"wheels")}${garageRow("Boost trails",TRAILS,"trail")}
    <h3>Upgrades</h3>${upgrades}`);
  document.querySelectorAll("[data-driver]").forEach(b=>b.onclick=()=>{meta.garage.driver=+b.dataset.driver;saveMeta();openGarage();});
  document.querySelectorAll("[data-garage]").forEach(b=>b.onclick=()=>{
    const [key,i]=b.dataset.garage.split(":");const idx=+i;
    const item={body:BODIES,wheels:WHEELS,trail:TRAILS}[key][idx];
    if(meta.garage.owned.includes(item.id)){meta.garage[key]=idx;}
    else if(meta.coins>=item.cost){meta.coins-=item.cost;meta.garage.owned.push(item.id);meta.garage[key]=idx;sfx.level();}
    else{toast("Need ◉ "+item.cost);return;}
    saveMeta();refreshMenu();openGarage();
  });
  document.querySelectorAll("[data-upgrade]").forEach(b=>b.onclick=()=>{
    const id=b.dataset.upgrade,lvl=meta.upgrades[id]||0,cost=120+lvl*140;
    if(lvl>=5||meta.coins<cost){toast("Need ◉ "+cost);return;}
    meta.coins-=cost;meta.upgrades[id]=lvl+1;saveMeta();refreshMenu();sfx.level();openGarage();
  });
}
function openSettings(){
  const sel=(id,opts)=>`<select id="${id}" class="setting-select">${opts.map(o=>`<option value="${o[0]}" ${settings[id.replace("set","").toLowerCase()]===o[0]?"selected":""}>${o[1]}</option>`).join("")}</select>`;
  const tog=(id,label)=>`<div class="shop-row"><div><b>${label}</b></div><button class="secondary-btn" data-toggle="${id}">${settings[id]?"ON":"OFF"}</button></div>`;
  openDrawer("⚙ Settings",`
    <div class="shop-row"><div><b>Quality</b><p>Auto adapts to FPS</p></div>${sel("setQuality",[["auto","Auto"],["high","High"],["medium","Medium"],["low","Low"]])}</div>
    ${tog("music","🎵 Music")}${tog("shake","📳 Screen shake")}${tog("particles","✨ Particles")}${tog("fps","FPS counter")}
    ${tog("autoGas","🚗 Auto-accelerate (assist)")}${tog("smartSteer","🧭 Smart steering (assist)")}
    <div class="shop-row"><div><b>Steering sensitivity</b></div>
    <input id="setSensitivity" type="range" min="0.6" max="1.6" step="0.1" value="${settings.sensitivity}"></div>
    <p class="drawer-note">Controls: W gas • A/D steer • Space drift/trick • E item (hold = rear shield) • H horn • P pause. Gamepad supported.</p>`);
  $("setQuality").onchange=e=>{settings.quality=e.target.value;saveSettings();};
  $("setSensitivity").oninput=e=>{settings.sensitivity=+e.target.value;saveSettings();};
  document.querySelectorAll("[data-toggle]").forEach(b=>b.onclick=()=>{
    settings[b.dataset.toggle]=!settings[b.dataset.toggle];saveSettings();openSettings();
  });
}
async function openLeaderboard(){
  openDrawer("🏆 Leaderboard","<p class='drawer-note'>Loading…</p>");
  const data=await api("api/leaderboard");
  if(!data||!data.scores?.length){
    openDrawer("🏆 Leaderboard",`<p class="drawer-note">No scores yet — finish a race and submit yours. Best: ${meta.bestScore.toLocaleString()}</p>`);return;
  }
  openDrawer("🏆 Leaderboard",data.scores.map((s,i)=>
    `<div class="shop-row"><div><b>#${i+1} ${s.name}</b><p>${s.map||""}</p></div><b>${(+s.score).toLocaleString()}</b></div>`).join(""));
}
function refreshMenu(){
  $("coinCount").textContent=meta.coins;
  $("mapText").textContent=mapCfg().name.toUpperCase();
  const d=DRIVERS[meta.garage.driver];
  $("bestLine").textContent=(meta.bestScore?`Best race: ${meta.bestScore.toLocaleString()} pts`:"Your first race sets the record.")+
    ` • ${d.emoji} ${d.name} • Cup points ${meta.cupPoints||0}`;
  $("stageLine").textContent=`Track: ${mapCfg().name} • Unlocked ${meta.unlockedMaps}/${MAPS.length} tracks • ◉ ${meta.coins}`;
  const dn=$("driverName"),tn=$("trackName");
  if(dn)dn.textContent=d.emoji+" "+d.name;
  if(tn)tn.textContent=mapCfg().name+(meta.unlockedMaps>meta.selectedMap?"":" 🔒");
}
function photoMode(){
  render();
  try{
    const a=document.createElement("a");
    a.download="kart-chaos-photo.png"; a.href=canvas.toDataURL("image/png"); a.click();
    toast("📸 Photo saved!");
  }catch{ toast("Photo not available in this browser."); }
}

/* ---------- wiring ---------- */
const _cycleDriver=dir=>{meta.garage.driver=(meta.garage.driver+dir+DRIVERS.length)%DRIVERS.length;saveMeta(false);refreshMenu();beep(880,.06,"sine",.03);};
const _cycleTrack=dir=>{meta.selectedMap=(meta.selectedMap+dir+MAPS.length)%MAPS.length;saveMeta(false);refreshMenu();beep(660,.06,"sine",.03);};
if($("driverPrev"))$("driverPrev").onclick=()=>_cycleDriver(-1);
if($("driverNext"))$("driverNext").onclick=()=>_cycleDriver(1);
if($("trackPrev"))$("trackPrev").onclick=()=>_cycleTrack(-1);
if($("trackNext"))$("trackNext").onclick=()=>_cycleTrack(1);
$("playBtn").onclick=()=>startRace("gp");
$("balloonBtn").onclick=()=>startRace("balloon");
$("ufoBtn").onclick=()=>startRace("ufo");
$("trialBtn").onclick=()=>startRace("trial");
$("mapsBtn").onclick=openMaps;
$("shopBtn").onclick=openGarage;
$("missionsBtn").onclick=openMissions;
$("leaderBtn").onclick=openLeaderboard;
$("settingsBtn").onclick=openSettings;
$("howBtn").onclick=()=>openDrawer("🎮 How to Play",`<p class="drawer-note">
W / ↑ gas • S brake • A/D steer • <b>Space</b> hold while steering = drift (sparks Blue→Orange→Purple, release for mini-turbo) •
Space mid-air = trick • <b>E</b> use item, hold E = drag banana/shield behind you • <b>H</b> horn/emote • P pause.<br><br>
Hold W exactly when countdown hits <b>2</b> for a Rocket Start (too early = backfire!). Tail a rival 1.5s for slipstream.
Item boxes give missiles, bananas, bubble shield, mega mushroom, raincloud, paint, magnet and star boost —
racers at the back get stronger items. Win Grand Prix P1 to unlock the next track free!</p>`);
$("soundBtn").onclick=()=>{settings.music=!settings.music;saveSettings();
  $("soundBtn").textContent="Sound: "+(settings.music?"On":"Off");
  if(settings.music&&state.mode!=="over")startMusic();else stopMusic();};
$("drawerClose").onclick=closeDrawer;
$("pauseBtn").onclick=()=>pauseGame(true);
$("resumeBtn").onclick=()=>pauseGame(false);
$("restartBtn").onclick=()=>startRace(state.raceMode);
$("quitBtn").onclick=()=>{state.mode="menu";stopMusic();showScreen("menuScreen");
  $("hud").classList.add("hidden");$("pauseBtn").classList.add("hidden");$("touchControls").classList.add("hidden");refreshMenu();};
$("againBtn").onclick=()=>startRace(state.raceMode);
$("menuBtn").onclick=()=>{state.mode="menu";showScreen("menuScreen");refreshMenu();};
$("nextMapBtn").onclick=()=>{meta.selectedMap=Math.min(MAPS.length-1,meta.selectedMap+1);saveMeta();refreshMenu();startRace("gp");};
$("reviveBtn").onclick=photoMode;
const submitBtnEl=$("submitBtn"); if(submitBtnEl) submitBtnEl.onclick=async()=>{
  const name=($("playerName").value||"Driver").slice(0,24);
  meta.playerName=name;saveMeta();
  $("submitStatus").textContent="Submitting…";
  const res=await api("api/leaderboard",{method:"POST",body:JSON.stringify({
    name,score:Math.floor(state.score),distance:Math.floor(state.distance),map:mapCfg().name,coins:state.runCoins})});
  $("submitStatus").textContent=res?"✅ Score submitted!":"Offline — score saved on this device.";
};
$("playerName").value=meta.playerName||"";

/* ---------- main loop ---------- */
let lastT=performance.now(), accumulator=0;
function frame(now){
  requestAnimationFrame(frame);
  const frameMs=now-lastT; lastT=now;
  frameEma=frameEma*0.92+Math.min(frameMs,80)*0.08;
  if(settings.quality==="auto"&&now-lastQualityChange>900){
    const minScale=Math.min(0.85,Math.max(0.5,1024/Math.max(W,1))); // never drop below ~1024px backing: stays crisp
    if(frameEma>20&&qualityScale>minScale){qualityScale=Math.max(minScale,qualityScale-0.1);lastQualityChange=now;resize();}
    else if(frameEma<13.5&&qualityScale<0.95){qualityScale=Math.min(0.95,qualityScale+0.05);lastQualityChange=now;resize();}
  }
  $("fpsText").textContent=Math.round(1000/Math.max(frameEma,1))+" FPS";
  if(state.mode==="playing"||state.mode==="countdown"){
    accumulator+=Math.min(frameMs,100)/1000;
    const step=1/120; let n=0;
    while(accumulator>=step&&n<16){update(step);accumulator-=step;n++;}
  } else {
    state.time+=Math.min(frameMs,50)/1000;
    state.distance+=Math.min(frameMs,50)/1000*7; // menu attract drive
    player.x=4.6+Math.sin(state.time*0.55)*0.8;   // hero kart centre-right, clear of copy/dock
    player.y=0.18+Math.sin(state.time*2.2)*0.1;
    player.yaw=0.38+Math.cos(state.time*0.55)*0.22;
    player.bank=Math.sin(state.time*0.55)*0.06;
    player.spin+=Math.min(frameMs,50)/1000*13;
    for(const pt of state.particles){pt.life-=frameMs/1000;pt.z+=pt.vz*frameMs/1000;}
    state.particles=state.particles.filter(p=>p.life>0);
  }
  updateMusic();
  render();
}

/* ---------- loading ---------- */
const LOAD_STEPS=[
  ["Inflating the karts…",()=>{drawKart(0,0,-8,{});}],
  ["Painting Bakery Boulevard…",()=>{drawTrack();}],
  ["Charging drift sparks…",()=>{burst(0,1.5,-6,"#e0aaff",24,7);}],
  ["Hiding bananas…",()=>{}],
  ["Checking the cup standings…",async()=>{await Promise.race([syncProfile(),new Promise(r=>setTimeout(r,1500))]);}],
  ["Ready, set…",()=>{refreshMenu();applySettings();}]
];
async function boot(){
  resize(); applySettings(); refreshMenu();
  const fill=$("loadingFill"),pct=$("loadingPct"),label=$("loadingStage"),tip=$("loadingTip");
  const tips=["Tip: Drift sparks Blue → Orange → Purple = bigger boost!",
    "Tip: Hold W exactly at 2 for a Rocket Start.",
    "Tip: Hold E to drag a banana behind you as a shield.",
    "Tip: Tail a rival for 1.5s to slipstream past them.",
    "Tip: Tap Space mid-air off a ramp for a trick boost."];
  tip.textContent=tips[Math.floor(Math.random()*tips.length)];
  for(let i=0;i<LOAD_STEPS.length;i++){
    label.textContent=LOAD_STEPS[i][0];
    const target=Math.round((i+1)/LOAD_STEPS.length*100);
    try{await LOAD_STEPS[i][1]();}catch{}
    await new Promise(r=>{let done=false;const fin=()=>{if(!done){done=true;r();}};
      requestAnimationFrame(fin);setTimeout(fin,90);});
    fill.style.width=target+"%";pct.textContent=target+"%";
    await new Promise(r=>setTimeout(r,130));
  }
  fill.style.width="100%";pct.textContent="100%";label.textContent="Ready!";
  const enter=$("enterBtn");enter.classList.remove("hidden");
  let entered=false;
  const go=()=>{if(entered||state.mode!=="loading")return;entered=true;
    $("loadingScreen").classList.add("hidden");
    state.mode="menu";showScreen("menuScreen");refreshMenu();
    if(settings.music)startMusic();
  };
  enter.onclick=go; setTimeout(go,3500);
  requestAnimationFrame(frame);
}
boot();
setTimeout(()=>{try{const e=$("enterBtn");if(e&&e.classList.contains("hidden")){e.classList.remove("hidden");e.onclick=()=>{$("loadingScreen").classList.add("hidden");state.mode="menu";showScreen("menuScreen");refreshMenu();};}}catch{}},6000);
