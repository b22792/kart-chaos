/* Kart Chaos v3.0.1 — Three.js rebuild. Original art, no external assets.
   Curved spline track, real shadows, instanced scenery, synced animation. */
import * as THREE from "./vendor/three.module.min.js";

const $ = id => document.getElementById(id);
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const lerp = (a,b,t)=>a+(b-a)*t;
const TAU = Math.PI*2;
function mulberry(seed){return function(){seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

/* ---------- safe storage ---------- */
const store=(()=>{const mem={};let ok=false;
  try{localStorage.setItem("__kc3","1");localStorage.removeItem("__kc3");ok=true;}catch{}
  return{get(k){try{return ok?localStorage.getItem(k):(mem[k]??null);}catch{return mem[k]??null;}},
         set(k,v){mem[k]=String(v);try{if(ok)localStorage.setItem(k,String(v));}catch{}}}})();
let guestId=store.get("kartchaos-guest-id");
if(!guestId){guestId=(crypto.randomUUID?crypto.randomUUID():"guest-"+Date.now());store.set("kartchaos-guest-id",guestId);}
let meta={coins:0,bestScore:0,unlockedMaps:1,selectedMap:0,playerName:"",
  garage:{driver:0,body:0,wheels:0,trail:0,owned:["classic","donut","stars"]}};
try{const s=JSON.parse(store.get("kartchaos-meta")||"null");if(s)meta={...meta,...s,garage:{...meta.garage,...(s.garage||{})}};}catch{}
const settings=Object.assign({music:true,quality:"auto",sensitivity:1,shake:true,particles:true},
  (()=>{try{return JSON.parse(store.get("kartchaos-settings")||"{}");}catch{return{};}})());
function saveMeta(){store.set("kartchaos-meta",JSON.stringify(meta));$("coinCount").textContent=meta.coins.toLocaleString();}
function saveSettings(){store.set("kartchaos-settings",JSON.stringify(settings));}
const apiBase = location.pathname.includes("/public/") ? "../api/" : "api/";
async function api(path,opts={}){try{const r=await fetch(apiBase+path,{...opts,signal:AbortSignal.timeout?AbortSignal.timeout(2500):undefined});
  if(!r.ok)throw 0;return await r.json();}catch{return null;}}

/* ---------- data ---------- */
const THEMES=[
 {name:"Bakery Boulevard",desc:"Cupcake houses and donut tires.",skyTop:0x3d8fd1,skyHor:0xfde8f0,fog:0xf6d9e8,grass:0x69c24a,grass2:0x57ad3c,road:0x4a4e7a,edge:0xff8fab,accent:0xffc93c,house:[0xffb3c6,0xffe5ec,0xffc8dd,0xfff1d6],roof:0xd94f70,tree:0x2e9e5b,sun:0xfff2b0,shape:0},
 {name:"Toybox Speedway",desc:"Building blocks and giant dice.",skyTop:0x2f7fe0,skyHor:0xd8f4ff,fog:0xcfeaff,grass:0xf4d35e,grass2:0xe8c44a,road:0x3a5bd9,edge:0xf72585,accent:0x4cc9f0,house:[0xef476f,0xffd166,0x06d6a0,0x118ab2],roof:0x073b6e,tree:0x06a66a,sun:0xffffff,shape:1},
 {name:"Cloud Kingdom",desc:"Rainbow roads above the clouds.",skyTop:0x5aa7ff,skyHor:0xffe9fb,fog:0xe8dcff,grass:0xf2ecff,grass2:0xdccdf7,road:0x6d28d9,edge:0x00d9c0,accent:0xfee440,house:[0xffffff,0xcaf0f8,0xffe5ec,0xe0aaff],roof:0xff8fab,tree:0xff9ecb,sun:0xfff7ae,shape:2},
 {name:"Honey Hive Hills",desc:"Sticky honey and sleepy bears.",skyTop:0x4a90d9,skyHor:0xffe3ae,fog:0xf7dcb0,grass:0x7fb84e,grass2:0x6aa33f,road:0x7a4a21,edge:0xf9c74f,accent:0xf3722c,house:[0xf9c74f,0xf8961e,0xffe8b0,0x43aa8b],roof:0x8a4b12,tree:0x3f8f3a,sun:0xffdf80,shape:3},
 {name:"Frosty Funfair",desc:"Slippery ice and neon lights.",skyTop:0x0b1230,skyHor:0x3a4a8a,fog:0x2a3560,grass:0xcfe8f5,grass2:0xb3d4ea,road:0x2e4057,edge:0x00f5d4,accent:0xff4ecd,house:[0x415a97,0x5a7ab5,0x778da9,0xe0e1dd],roof:0xff4ecd,tree:0x9fd8e8,sun:0xe8f4ff,shape:4},
 {name:"Rainbow Volcano",desc:"Lava, rainbows, pure chaos.",skyTop:0x2a0a2e,skyHor:0xff8c5a,fog:0x6e2a3a,grass:0x4a2418,grass2:0x3a1a10,road:0x2b2d42,edge:0xff5d47,accent:0xffc93c,house:[0x6d2812,0x991b1b,0x8a3a1a,0x7c2d12],roof:0xffc93c,tree:0xd94f30,sun:0xffb347,shape:5}];
const DRIVERS=[
 {name:"Pip the Cat",emoji:"🐱",color:0xff8fab,skin:0xffe0ec,ears:true},
 {name:"Robo-Bop",emoji:"🤖",color:0x4cc9f0,skin:0xd6f2ff,ears:false},
 {name:"Panda Pop",emoji:"🐼",color:0xf5f1e6,skin:0xffffff,ears:true},
 {name:"Foxy Zoom",emoji:"🦊",color:0xff8c42,skin:0xffe3c2,ears:true},
 {name:"Froggy Hop",emoji:"🐸",color:0x2ee6a8,skin:0xd8ffe9,ears:false}];
const RIVAL_DEFS=[
 {name:"Kiki",color:0x06d6a0},{name:"Zuzu",color:0x7b2ff7},{name:"Nini",color:0xffd166},
 {name:"Bobo",color:0x118ab2},{name:"Momo",color:0xef476f},{name:"Toto",color:0x8ac926},{name:"Lulu",color:0xff6b35}];
const BODIES=[{id:"classic",name:"Classic Kart",cost:0},{id:"teacup",name:"Teacup",cost:200},
 {id:"rocket",name:"Mini-Rocket",cost:400},{id:"catbus",name:"Cat-Bus",cost:650},{id:"box",name:"Cardboard Box",cost:900}];
const WHEELS=[{id:"donut",name:"Donut Tires",cost:0},{id:"monster",name:"Monster Treads",cost:300},{id:"hover",name:"Hover-Pads",cost:600}];
const ITEMS=["missile","banana","shield","mushroom","star"];
const ITEM_LABEL={missile:"🚀 Missile",banana:"🍌 Banana",shield:"🫧 Shield",mushroom:"🍄 Mushroom",star:"⭐ Star"};

/* ---------- renderer / scene ---------- */
const canvas=$("gameCanvas"),stage=$("stage");
const renderer=new THREE.WebGLRenderer({canvas,antialias:false /* MSAA is the top cost on integrated/software GL; pixel-ratio tiers compensate */,powerPreference:"high-performance"});
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping; // cheaper fragments, colours tuned for it
renderer.shadowMap.autoUpdate=false; // refreshed every 2nd frame in loop
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(62,16/9,0.1,900);
let renderScale=1;
let qualityLevel=settings.quality==="high"?2:settings.quality==="low"?0:1; // 2 high 1 med 0 low
const QSCALE=[0.6,0.82,1.0],QCAP=[1024,1280,1600]; // aggressive: fast everywhere
function resize(){
  const w=stage.clientWidth||innerWidth,h=stage.clientHeight||innerHeight;
  const dpr=Math.min(devicePixelRatio||1,1.25);
  renderScale=Math.min(dpr*QSCALE[qualityLevel],QCAP[qualityLevel]/Math.max(1,w));
  renderer.setPixelRatio(renderScale);renderer.setSize(w,h,false);
  camera.aspect=w/h;camera.updateProjectionMatrix();
}
addEventListener("resize",resize);

const hemi=new THREE.HemisphereLight(0xcfe8ff,0x6aa84f,0.85);scene.add(hemi);
const sunLight=new THREE.DirectionalLight(0xffffff,1.55);
sunLight.castShadow=true;sunLight.shadow.mapSize.set(1024,1024);
sunLight.shadow.camera.left=-38;sunLight.shadow.camera.right=38;
sunLight.shadow.camera.top=38;sunLight.shadow.camera.bottom=-38;
sunLight.shadow.camera.near=1;sunLight.shadow.camera.far=170;sunLight.shadow.bias=-0.0006;
scene.add(sunLight);scene.add(sunLight.target);

/* sky dome */
const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,
  uniforms:{top:{value:new THREE.Color(0x3d8fd1)},hor:{value:new THREE.Color(0xfde8f0)}},
  vertexShader:"varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
  fragmentShader:"uniform vec3 top;uniform vec3 hor;varying vec3 vP;void main(){float t=clamp(normalize(vP).y*1.6+0.12,0.0,1.0);gl_FragColor=vec4(mix(hor,top,pow(t,0.75)),1.0);}"});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(760,20,12),skyMat));
const sunMesh=new THREE.Mesh(new THREE.SphereGeometry(26,16,12),
  new THREE.MeshBasicMaterial({color:0xfff2b0,fog:false}));
sunMesh.position.set(-260,190,-420);scene.add(sunMesh);

/* ---------- canvas textures ---------- */
function canvasTex(w,h,draw,rx=1,ry=1){const c=document.createElement("canvas");c.width=w;c.height=h;
  draw(c.getContext("2d"),w,h);const t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx,ry);t.anisotropy=1;t.colorSpace=THREE.SRGBColorSpace;return t;}
function roadTexture(theme){const edge="#"+theme.edge.toString(16).padStart(6,"0");
  return canvasTex(256,256,(g,w,h)=>{
    g.fillStyle="#"+theme.road.toString(16).padStart(6,"0");g.fillRect(0,0,w,h);
    const rnd=mulberry(7);g.fillStyle="rgba(255,255,255,0.07)";
    for(let i=0;i<700;i++)g.fillRect(rnd()*w,rnd()*h,2,2);
    g.fillStyle="rgba(0,0,0,0.16)";g.fillRect(w*0.24,0,w*0.13,h);g.fillRect(w*0.63,0,w*0.13,h);
    for(let y=0;y<h;y+=32){g.fillStyle=(y/32)%2?edge:"#ffffff";
      g.fillRect(0,y,14,32);g.fillRect(w-14,y,14,32);}
    g.fillStyle="rgba(255,255,255,0.92)";g.fillRect(w/2-4,14,8,86);
    g.fillStyle="rgba(255,255,255,0.4)";g.fillRect(w*0.25-3,60,6,60);g.fillRect(w*0.75-3,60,6,60);
  },1,1);}
function grassTexture(theme){const a="#"+theme.grass.toString(16).padStart(6,"0"),b="#"+theme.grass2.toString(16).padStart(6,"0");
  return canvasTex(256,256,(g,w,h)=>{const s=64;
    for(let y=0;y<h/s;y++)for(let x=0;x<w/s;x++){g.fillStyle=(x+y)%2?a:b;g.fillRect(x*s,y*s,s,s);}
    const rnd=mulberry(11);g.fillStyle="rgba(255,255,255,0.10)";
    for(let i=0;i<500;i++)g.fillRect(rnd()*w,rnd()*h,2,3);},150,150);}
function checkerTexture(){return canvasTex(128,128,(g,w,h)=>{const s=16;
  for(let y=0;y<h/s;y++)for(let x=0;x<w/s;x++){g.fillStyle=(x+y)%2?"#14141c":"#ffffff";g.fillRect(x*s,y*s,s,s);}},3,1);}
function bannerTexture(theme){return canvasTex(512,96,(g,w,h)=>{
  g.fillStyle="#fff7e6";g.fillRect(0,0,w,h);
  g.fillStyle="#"+theme.edge.toString(16).padStart(6,"0");g.fillRect(0,0,w,12);g.fillRect(0,h-12,w,12);
  g.fillStyle="#23233a";g.font="900 52px system-ui,sans-serif";g.textAlign="center";g.textBaseline="middle";
  g.fillText("🏁 KART CHAOS 🏁",w/2,h/2+2);});}

/* ---------- materials helpers ---------- */
const matCache=new Map();
function M(color,rough=0.75,extra={}){const k=color+"|"+rough+"|"+JSON.stringify(extra);
  if(!matCache.has(k))matCache.set(k,new THREE.MeshLambertMaterial({color,...extra}));
  return matCache.get(k);}
const geoCache=new Map();
function cachedGeo(key,make){if(!geoCache.has(key))geoCache.set(key,make());return geoCache.get(key);}
const boxGeo=(w,h,d)=>cachedGeo(`b${w},${h},${d}`,()=>new THREE.BoxGeometry(w,h,d));
const sphGeo=r=>cachedGeo(`s${r}`,()=>new THREE.SphereGeometry(r,12,9));
const cylGeo=(rt,rb,h,seg)=>cachedGeo(`c${rt},${rb},${h},${seg}`,()=>new THREE.CylinderGeometry(rt,rb,h,seg));
const coneGeo=(r,h,seg)=>cachedGeo(`k${r},${h},${seg}`,()=>new THREE.ConeGeometry(r,h,seg));
const torGeo=(r,t,seg,arc)=>cachedGeo(`t${r},${t},${seg},${arc}`,()=>new THREE.TorusGeometry(r,t,8,seg,arc));
function box(w,h,d,color,x=0,y=0,z=0,rough=0.75){const m=new THREE.Mesh(boxGeo(w,h,d),M(color,rough));
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m;}
function sph(r,color,x=0,y=0,z=0,sx=1,sy=1,sz=1){const m=new THREE.Mesh(sphGeo(r),M(color,0.65));
  m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;return m;}
function cyl(rt,rb,h,color,x=0,y=0,z=0,seg=12){const m=new THREE.Mesh(cylGeo(rt,rb,h,seg),M(color,0.7));
  m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m;}
/* Merge static parts sharing a material into one mesh — big draw-call cut for karts. */
function mergeGeos(list){
  let total=0;const parts=list.map(g=>{const n=g.index?g.toNonIndexed():g;total+=n.attributes.position.count;return n;});
  const pos=new Float32Array(total*3),nor=new Float32Array(total*3);let off=0;
  for(const g of parts){pos.set(g.attributes.position.array,off*3);
    nor.set(g.attributes.normal.array,off*3);off+=g.attributes.position.count;}
  const out=new THREE.BufferGeometry();
  out.setAttribute("position",new THREE.BufferAttribute(pos,3));
  out.setAttribute("normal",new THREE.BufferAttribute(nor,3));
  return out;
}
const vcMaterial=new THREE.MeshLambertMaterial({vertexColors:true});
class Parts{
  constructor(){this.byMat=new Map();}
  add(geo,color,x=0,y=0,z=0,o={}){
    const g=geo.clone();
    const m=new THREE.Matrix4().compose(
      new THREE.Vector3(x,y,z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx||0,o.ry||0,o.rz||0)),
      new THREE.Vector3(o.sx??1,o.sy??1,o.sz??1));
    g.applyMatrix4(m);
    if(!this.byMat.has(color))this.byMat.set(color,[]);
    this.byMat.get(color).push(g);return this;}
  box(w,h,d,color,x,y,z,o){return this.add(boxGeo(w,h,d),color,x,y,z,o);}
  sph(r,color,x,y,z,o){return this.add(sphGeo(r),color,x,y,z,o);}
  cyl(rt,rb,h,color,x,y,z,o={},seg=12){return this.add(cylGeo(rt,rb,h,seg),color,x,y,z,o);}
  cone(r,h,color,x,y,z,o={},seg=10){return this.add(coneGeo(r,h,seg),color,x,y,z,o);}
  tor(r,t,color,x,y,z,o={},seg=20,arc=TAU){return this.add(torGeo(r,t,seg,arc),color,x,y,z,o);}
  build(parent,cast=true){for(const[color,geos]of this.byMat){
    const mesh=new THREE.Mesh(mergeGeos(geos),M(color,0.7));
    mesh.castShadow=cast;mesh.receiveShadow=true;parent.add(mesh);}return parent;}
  buildVC(parent,cast=true){ // one draw call, vertex colours
    let total=0;const parts=[];
    for(const[color,geos]of this.byMat)for(const g of geos){
      const n=g.index?g.toNonIndexed():g;parts.push([n,new THREE.Color(color)]);
      total+=n.attributes.position.count;}
    const pos=new Float32Array(total*3),nor=new Float32Array(total*3),col=new Float32Array(total*3);
    let off=0;
    for(const[g,c]of parts){pos.set(g.attributes.position.array,off*3);
      nor.set(g.attributes.normal.array,off*3);
      for(let i=0;i<g.attributes.position.count;i++)col.set([c.r,c.g,c.b],(off+i)*3);
      off+=g.attributes.position.count;}
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.BufferAttribute(pos,3));
    geo.setAttribute("normal",new THREE.BufferAttribute(nor,3));
    geo.setAttribute("color",new THREE.BufferAttribute(col,3));
    const mesh=new THREE.Mesh(geo,vcMaterial);
    mesh.castShadow=cast;mesh.receiveShadow=true;parent.add(mesh);return parent;}
}

/* ---------- track ---------- */
const SHAPES=[
 [[0,-150],[95,-130],[150,-55],[120,35],[155,110],[70,160],[-25,130],[-95,165],[-155,85],[-125,-10],[-160,-95],[-80,-145]],
 [[0,-170],[120,-150],[175,-60],[95,10],[170,90],[90,175],[-30,140],[-120,180],[-175,70],[-90,-20],[-165,-110],[-75,-160]],
 [[0,-140],[80,-165],[165,-90],[130,20],[180,105],[60,150],[-45,175],[-140,120],[-105,10],[-175,-70],[-95,-150],[-40,-120]],
 [[0,-165],[105,-120],[150,-25],[90,55],[150,140],[45,175],[-60,135],[-150,160],[-170,45],[-105,-45],[-150,-130],[-65,-155]],
 [[0,-150],[90,-175],[170,-95],[115,-5],[175,80],[75,165],[-35,125],[-125,170],[-180,60],[-95,-35],[-160,-115],[-70,-140]],
 [[0,-175],[130,-135],[160,-35],[85,35],[165,125],[55,180],[-55,140],[-155,165],[-175,35],[-90,-55],[-155,-140],[-60,-165]]];
const ROAD_HALF=8.2;
let trackGroup=null,curve=null,trackLen=800,samples=[];
const SAMPLE_N=720;
function buildSamples(){
  samples=[];
  for(let i=0;i<SAMPLE_N;i++){const u=i/SAMPLE_N;
    const p=curve.getPointAt(u),t=curve.getTangentAt(u);t.y=0;t.normalize();
    const n=new THREE.Vector3(-t.z,0,t.x);
    samples.push({u,p,t,n});}
  trackLen=curve.getLength();
}
function sampleAt(s){const u=((s%trackLen)+trackLen)%trackLen/trackLen;
  const f=u*SAMPLE_N,i=Math.floor(f)%SAMPLE_N,j=(i+1)%SAMPLE_N,fr=f-Math.floor(f);
  const a=samples[i],b=samples[j];
  return{p:a.p.clone().lerp(b.p,fr),t:a.t.clone().lerp(b.t,fr).normalize(),
         n:a.n.clone().lerp(b.n,fr).normalize()};}
function posAt(s,x,y=0){const sm=sampleAt(s);return sm.p.clone().addScaledVector(sm.n,x).setY(y);}
function headingAt(s){const sm=sampleAt(s);return Math.atan2(sm.t.x,sm.t.z);}

function ribbonGeometry(half,y,vScale=0.055){
  const seg=300,pos=[],uv=[],idx=[];
  for(let i=0;i<=seg;i++){const s=i/seg*trackLen,sm=sampleAt(s);
    const l=sm.p.clone().addScaledVector(sm.n,-half),r=sm.p.clone().addScaledVector(sm.n,half);
    pos.push(l.x,y,l.z,r.x,y,r.z);uv.push(0,s*vScale,1,s*vScale);
    if(i<seg){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2);}}
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
  return g;
}

function buildTrack(themeIdx){
  const theme=THEMES[themeIdx];
  if(trackGroup){scene.remove(trackGroup);
    trackGroup.traverse(o=>{if(o.geometry)o.geometry.dispose();});}
  trackGroup=new THREE.Group();scene.add(trackGroup);
  const pts=SHAPES[theme.shape].map(([x,z])=>new THREE.Vector3(x,0,z));
  curve=new THREE.CatmullRomCurve3(pts,true,"catmullrom",0.62);
  buildSamples();
  skyMat.uniforms.top.value.set(theme.skyTop);skyMat.uniforms.hor.value.set(theme.skyHor);
  scene.fog=new THREE.Fog(theme.fog,150,620);
  sunMesh.material.color.set(theme.sun);
  hemi.color.set(theme.skyHor);hemi.groundColor.set(theme.grass);
  sunLight.color.set(theme.sun);

  const grass=new THREE.Mesh(new THREE.CircleGeometry(560,40),
    new THREE.MeshLambertMaterial({map:grassTexture(theme)}));
  grass.rotation.x=-Math.PI/2;grass.position.y=-0.08;grass.receiveShadow=true;trackGroup.add(grass);

  const shoulder=new THREE.Mesh(ribbonGeometry(ROAD_HALF+2.6,0.01),
    M(theme.edge,0.9));shoulder.receiveShadow=true;trackGroup.add(shoulder);
  const road=new THREE.Mesh(ribbonGeometry(ROAD_HALF,0.05),
    new THREE.MeshLambertMaterial({map:roadTexture(theme)}));
  road.receiveShadow=true;trackGroup.add(road);

  /* start checker */
  const start=new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF*2,5),
    new THREE.MeshLambertMaterial({map:checkerTexture()}));
  const s0=sampleAt(0);start.position.copy(s0.p).setY(0.09);
  start.rotation.set(-Math.PI/2,0,Math.atan2(s0.t.x,s0.t.z)+Math.PI);
  start.receiveShadow=true;trackGroup.add(start);

  /* barriers instanced */
  const bGeo=new THREE.BoxGeometry(0.85,0.85,4.6);
  const bMat=new THREE.MeshLambertMaterial({color:0xffffff});
  const step=4.7,CH=8,chunks=Array.from({length:CH},()=>[]);
  const dummy=new THREE.Object3D();
  for(let s=0;s<trackLen;s+=step){const sm=sampleAt(s),yaw=Math.atan2(sm.t.x,sm.t.z);
    const ch=Math.min(CH-1,Math.floor(s/trackLen*CH));
    for(const side of[-1,1]){const p=sm.p.clone().addScaledVector(sm.n,side*(ROAD_HALF+1.15));
      dummy.position.set(p.x,0.45,p.z);dummy.rotation.set(0,yaw,0);dummy.scale.setScalar(1);
      dummy.updateMatrix();
      chunks[ch].push({m:dummy.matrix.clone(),
        c:(Math.floor(s/step)%2===0)?theme.edge:0xffffff});}}
  const col=new THREE.Color();
  for(const items of chunks){if(!items.length)continue;
    const barriers=new THREE.InstancedMesh(bGeo,bMat,items.length);
    barriers.castShadow=true;barriers.receiveShadow=true;
    items.forEach((it,i)=>{barriers.setMatrixAt(i,it.m);barriers.setColorAt(i,col.set(it.c));});
    barriers.computeBoundingSphere();trackGroup.add(barriers);}

  buildGantry(theme);buildScenery(theme);buildPickups(theme);
}
function buildGantry(theme){
  const g=new THREE.Group(),sm=sampleAt(7),yaw=Math.atan2(sm.t.x,sm.t.z);
  for(const side of[-1,1]){const p=sm.p.clone().addScaledVector(sm.n,side*(ROAD_HALF+1.9));
    for(let i=0;i<6;i++){const seg=cyl(0.55,0.55,1.7,i%2?0xffffff:theme.edge,p.x,0.85+i*1.7,p.z,12);g.add(seg);}
    g.add(sph(0.85,theme.accent,p.x,10.8,p.z));}
  const banner=new THREE.Mesh(new THREE.BoxGeometry((ROAD_HALF+1.9)*2,2.0,0.22),
    [M(0xfff7e6),M(0xfff7e6),M(theme.edge),M(theme.edge),
     new THREE.MeshLambertMaterial({map:bannerTexture(theme)}),
     new THREE.MeshLambertMaterial({map:bannerTexture(theme)})]);
  banner.position.copy(sm.p).setY(8.9);banner.rotation.y=yaw+Math.PI/2;
  banner.castShadow=true;g.add(banner);
  /* bunting */
  const flagCols=[theme.edge,theme.accent,0x4cc9f0,0x06d6a0,0xff8fab];
  const flags=new THREE.InstancedMesh(coneGeo(0.42,0.95,3),
    new THREE.MeshBasicMaterial({color:0xffffff}),16);
  const fd=new THREE.Object3D(),fc=new THREE.Color();
  for(let i=0;i<16;i++){const f=i/15,x=lerp(-ROAD_HALF-1,ROAD_HALF+1,f);
    const p=sm.p.clone().addScaledVector(sm.n,x);const sag=Math.sin(f*Math.PI)*-0.9;
    fd.position.set(p.x,7.6+sag,p.z);fd.rotation.set(Math.PI,yaw,0);fd.scale.setScalar(1);
    fd.updateMatrix();flags.setMatrixAt(i,fd.matrix);flags.setColorAt(i,fc.set(flagCols[i%5]));}
  g.add(flags);
  trackGroup.add(g);
}
function farFromTrack(p,minD){for(let i=0;i<SAMPLE_N;i+=6){
  const q=samples[i].p,dx=p.x-q.x,dz=p.z-q.z;if(dx*dx+dz*dz<minD*minD)return false;}return true;}
function buildScenery(theme){
  const rnd=mulberry(1000+theme.shape*77);
  const d=new THREE.Object3D(),c=new THREE.Color();
  const setInst=(mesh,i,x,y,z,ry=0,sx=1,sy=sx,sz=sx,rx=0,rz=0)=>{
    d.position.set(x,y,z);d.rotation.set(rx,ry,rz);d.scale.set(sx,sy,sz);
    d.updateMatrix();mesh.setMatrixAt(i,d.matrix);};
  /* mountains (instanced) */
  const mtnN=22;
  const mtnI=new THREE.InstancedMesh(coneGeo(1,1,6),M(theme.shape>=4?0x3a4a7a:0x7a9cc6,1),mtnN);
  const capI=new THREE.InstancedMesh(coneGeo(1,1,6),M(0xffffff,0.9),mtnN);
  for(let i=0;i<mtnN;i++){const a=i/mtnN*TAU+rnd()*0.2,r=430+rnd()*90,h=70+rnd()*85,rad=75+rnd()*55,rot=rnd()*TAU;
    const x=Math.cos(a)*r,z=Math.sin(a)*r;
    setInst(mtnI,i,x,h/2-4,z,rot,rad,h,rad);
    setInst(capI,i,x,h*0.83,z,rot,26,h*0.34,26);}
  trackGroup.add(mtnI,capI);
  /* clouds */
  window.__cloudData=[];
  {const puffs=[];
   for(let i=0;i<14;i++){const a=rnd()*TAU,r=120+rnd()*330;
     const cx=Math.cos(a)*r,cy=78+rnd()*55,cz=Math.sin(a)*r,n=4+Math.floor(rnd()*3);
     window.__cloudData.push({x:cx,y:cy,z:cz,speed:0.7+rnd()*1.1,puffs:[]});
     for(let j=0;j<n;j++){const puff={dx:j*7-n*3.2,dy:rnd()*2.5,dz:rnd()*4,r:6+rnd()*7};
       window.__cloudData[i].puffs.push(puff);puffs.push({c:i,...puff});}}
   const cloudI=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshBasicMaterial({color:0xffffff}),puffs.length);
   cloudI.frustumCulled=false;window.__cloudMesh=cloudI;window.__cloudPuffs=puffs;
   puffs.forEach((pf,i)=>{const cl=window.__cloudData[pf.c];
     setInst(cloudI,i,cl.x+pf.dx,cl.y+pf.dy,cl.z+pf.dz,0,pf.r*1.35,pf.r*0.55,pf.r);});
   trackGroup.add(cloudI);}
  /* trees instanced */
  const treePos=[];
  for(let tries=0;tries<900&&treePos.length<130;tries++){
    const s=rnd()*trackLen,side=rnd()<0.5?-1:1,off=15+rnd()*65;
    const p=posAt(s,side*off);if(Math.hypot(p.x,p.z)>400)continue;
    if(!farFromTrack(p,13.5))continue;treePos.push({p,s,sc:0.8+rnd()*0.9,rot:rnd()*TAU});}
  const trunkMat=M(0x7a4a21,0.95);
  const canMat=new THREE.MeshLambertMaterial({color:0xffffff,flatShading:true});
  const treeChunks=Array.from({length:8},()=>[]);
  for(const t of treePos)treeChunks[Math.min(7,Math.floor(t.s/trackLen*8))].push(t);
  for(const items of treeChunks){if(!items.length)continue;
    const trunkI=new THREE.InstancedMesh(cylGeo(0.32,0.45,2.6,7),trunkMat,items.length);
    const canI=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.15,0),canMat,items.length*2);
    canI.castShadow=true;
    items.forEach((t,i)=>{
      setInst(trunkI,i,t.p.x,1.3*t.sc,t.p.z,t.rot,t.sc);
      setInst(canI,i*2,t.p.x,3.9*t.sc,t.p.z,t.rot,t.sc);
      canI.setColorAt(i*2,c.set(theme.tree).offsetHSL(0,0,(rnd()-0.5)*0.08));
      setInst(canI,i*2+1,t.p.x,5.3*t.sc,t.p.z,t.rot,t.sc*0.66);
      canI.setColorAt(i*2+1,c.set(theme.tree).offsetHSL(0.02,0,0.05));});
    trunkI.computeBoundingSphere();canI.computeBoundingSphere();
    trackGroup.add(trunkI,canI);}
  /* houses (instanced parts, instance colours) */
  const houseData=[];
  for(let tries=0;tries<500&&houseData.length<26;tries++){
    const s=rnd()*trackLen,side=rnd()<0.5?-1:1,off=24+rnd()*55;
    const p=posAt(s,side*off);if(Math.hypot(p.x,p.z)>380||!farFromTrack(p,20))continue;
    houseData.push({p,w:7+rnd()*4,h:4.6+rnd()*2.6,dep:6+rnd()*3,
      wall:theme.house[houseData.length%theme.house.length],
      rot:Math.atan2(-p.x,-p.z)+(rnd()-0.5)*0.5});}
  const HN=Math.max(1,houseData.length);
  const unitBox=boxGeo(1,1,1);
  const foundI=new THREE.InstancedMesh(unitBox,M(0x8a7a6a,0.9),HN);
  const wallI=new THREE.InstancedMesh(unitBox,new THREE.MeshLambertMaterial({color:0xffffff}),HN);
  const roofI=new THREE.InstancedMesh(coneGeo(1,1,4),M(theme.roof,0.8),HN);
  const doorI=new THREE.InstancedMesh(unitBox,M(0x6b3a1e,0.85),HN);
  const winI=new THREE.InstancedMesh(unitBox,new THREE.MeshLambertMaterial({color:0xfff3b0,emissive:0xccaa33,emissiveIntensity:0.35}),HN*2);
  const sillI=new THREE.InstancedMesh(unitBox,M(0xffffff,0.8),HN*2);
  const chimI=new THREE.InstancedMesh(cylGeo(0.34,0.34,2.2,8),M(0x9a6a5a,0.9),HN);
  wallI.receiveShadow=true;
  houseData.forEach((hs,i)=>{
    const cos=Math.cos(hs.rot),sin=Math.sin(hs.rot);
    const local=(lx,ly,lz)=>[hs.p.x+lx*cos+lz*sin,ly,hs.p.z-lx*sin+lz*cos];
    let q=local(0,0.35,0);setInst(foundI,i,q[0],q[1],q[2],hs.rot,hs.w+0.7,0.7,hs.dep+0.7);
    q=local(0,hs.h/2+0.6,0);setInst(wallI,i,q[0],q[1],q[2],hs.rot,hs.w,hs.h,hs.dep);
    wallI.setColorAt(i,c.set(hs.wall));
    q=local(0,hs.h+2.1,0);
    setInst(roofI,i,q[0],q[1],q[2],hs.rot+Math.PI/4,Math.max(hs.w,hs.dep)*0.78,3.1,Math.max(hs.w,hs.dep)*0.78*hs.dep/hs.w);
    q=local(0,1.8,hs.dep/2+0.05);setInst(doorI,i,q[0],q[1],q[2],hs.rot,1.3,2.4,0.18);
    [-hs.w*0.3,hs.w*0.3].forEach((wx,j)=>{
      q=local(wx,hs.h*0.62+0.6,hs.dep/2+0.05);
      setInst(winI,i*2+j,q[0],q[1],q[2],hs.rot,1.25,1.25,0.14);
      q=local(wx,hs.h*0.62+1.32,hs.dep/2+0.08);
      setInst(sillI,i*2+j,q[0],q[1],q[2],hs.rot,1.45,0.18,0.2);});
    q=local(hs.w*0.3,hs.h+2.6,0);setInst(chimI,i,q[0],q[1],q[2],hs.rot,1);});
  trackGroup.add(foundI,wallI,roofI,doorI,winI,sillI,chimI);
  /* lamps instanced (no shadow casting — blob-less, cheap) */
  const lampStep=55,lampN=Math.floor(trackLen/lampStep);
  const poleMat=M(0x2b2d42,0.6);
  const headMat=new THREE.MeshLambertMaterial({color:0xfff3b0,emissive:0xffdf80,emissiveIntensity:1.5});
  const lampChunks=Array.from({length:8},()=>[]);
  for(let i=0;i<lampN;i++){const s=i*lampStep,side=i%2?1:-1;
    lampChunks[Math.min(7,Math.floor(s/trackLen*8))].push(posAt(s,side*(ROAD_HALF+2.9)));}
  for(const items of lampChunks){if(!items.length)continue;
    const poleI=new THREE.InstancedMesh(cylGeo(0.13,0.17,5.4,7),poleMat,items.length);
    const headI=new THREE.InstancedMesh(sphGeo(0.52),headMat,items.length);
    items.forEach((p,i)=>{setInst(poleI,i,p.x,2.7,p.z);setInst(headI,i,p.x,5.6,p.z);});
    poleI.computeBoundingSphere();headI.computeBoundingSphere();
    trackGroup.add(poleI,headI);}
  /* balloons: farther off-track, smaller, instanced */
  const balData=[];
  for(let i=0;i<10;i++){const s=rnd()*trackLen,side=rnd()<0.5?-1:1,p=posAt(s,side*(25+rnd()*12));
    if(!farFromTrack(p,21))continue;balData.push(p);}
  const BN=Math.max(1,balData.length);
  const crateI=new THREE.InstancedMesh(boxGeo(1.1,1.1,1.1),M(0xb08968,0.9),BN);
  const balI=new THREE.InstancedMesh(sphGeo(0.72),new THREE.MeshLambertMaterial({color:0xffffff}),BN*3);
  const strI=new THREE.InstancedMesh(cylGeo(0.025,0.025,3.0,4),M(0x333344,0.8),BN*3);
  const balCols=[0xff5d8f,0x4cc9f0,0xffc93c];
  balData.forEach((p,i)=>{setInst(crateI,i,p.x,0.55,p.z);
    balCols.forEach((bc,j)=>{
      setInst(balI,i*3+j,p.x+(j-1)*0.78,4.3+(j%2)*0.6,p.z,0,0.9,1.12,0.9);
      balI.setColorAt(i*3+j,c.set(bc));
      setInst(strI,i*3+j,p.x+(j-1)*0.39,2.6,p.z,0,1,1,1,0,(j-1)*0.24);});});
  trackGroup.add(crateI,balI,strI);
  /* crowd stands: instanced benches + fans */
  const benchI=new THREE.InstancedMesh(unitBox,M(theme.accent,0.85),15);
  const fanI=new THREE.InstancedMesh(sphGeo(0.52),new THREE.MeshLambertMaterial({color:0xffffff}),75);
  const fanCols=[0xff8fab,0x4cc9f0,0xffc93c,0x06d6a0,0xffffff,0xff6b35];
  let bi2=0,fi=0;
  for(let i=0;i<5;i++){const s=(i+0.35)/5*trackLen,side=i%2?1:-1,p=posAt(s,side*(ROAD_HALF+7.5));
    const rot=headingAt(s)+(side>0?Math.PI:0)+Math.PI/2,cos=Math.cos(rot),sin=Math.sin(rot);
    const local=(lx,ly,lz)=>[p.x+lx*cos+lz*sin,ly,p.z-lx*sin+lz*cos];
    for(let r=0;r<3;r++){const q=local(0,0.6+r*1.15,-r*1.55);
      setInst(benchI,bi2++,q[0],q[1],q[2],rot,11,0.7,1.7);}
    for(let k=0;k<15;k++){const r=k%3,x=-4.6+(k/3|0)*2.3;
      const q=local(x,1.65+r*1.15,-r*1.55);
      setInst(fanI,fi,q[0],q[1],q[2],rot);fanI.setColorAt(fi,c.set(fanCols[k%6]));fi++;}}
  trackGroup.add(benchI,fanI);
}

/* ---------- kart builder ---------- */
function buildKart(color,driver,bodyId="classic",wheelId="donut",simple=false){
  const kart=new THREE.Group(),body=new THREE.Group();kart.add(body);
  const dark=0x23233a,acc=themeAccent();
  const bp=new Parts(); // static body parts, merged by material
  if(bodyId==="teacup"){
    bp.cyl(1.35,0.95,1.15,0xffffff,0,0.95,0,{},20);
    bp.cyl(1.42,1.42,0.22,color,0,1.5,0,{},20);
    bp.tor(0.62,0.14,color,1.5,1.05,0,{},20);
  }else if(bodyId==="rocket"){
    bp.cyl(0.25,0.95,3.4,color,0,0.95,0.2,{rx:Math.PI/2},16);
    bp.sph(0.72,0xbfeaff,0,1.45,-0.2,{sy:0.75,sz:1.25});
    for(const sx of[-1,1])bp.box(0.14,1.15,1.0,acc,sx*0.95,0.95,1.55,{rz:sx*0.35});
  }else if(bodyId==="catbus"){
    bp.box(2.0,1.5,3.5,color,0,1.15,0);
    bp.sph(0.95,color,0,1.55,-1.85,{sx:1.05,sy:0.9,sz:0.8});
    for(const sx of[-1,1]){bp.cone(0.34,0.8,color,sx*0.62,2.55,-1.8,{},4);
      bp.sph(0.17,0xffffff,sx*0.4,1.75,-2.55);bp.sph(0.09,dark,sx*0.4,1.75,-2.7);}
    for(let i=0;i<3;i++){bp.box(0.12,0.7,0.8,0xbfeaff,-1.02,1.45,-0.9+i*1.0);
      bp.box(0.12,0.7,0.8,0xbfeaff,1.02,1.45,-0.9+i*1.0);}
  }else if(bodyId==="box"){
    bp.box(2.0,1.35,3.3,0xc89b6a,0,1.05,0);
    bp.box(2.06,0.3,3.36,0xa87a4e,0,1.78,0);
    bp.box(1.2,0.65,0.1,0xffffff,0,1.15,-1.68);
  }else{
    bp.box(1.9,0.42,3.3,dark,0,0.52,0);                       // floor pan
    bp.box(1.35,0.55,1.5,color,0,0.82,-1.35,{rx:0.10});       // nose
    bp.box(0.5,0.2,1.45,0xffffff,0,1.12,-1.38);               // nose stripe
    bp.sph(0.22,acc,0,1.05,-2.12);                            // jewel
    bp.box(1.85,0.85,1.7,color,0,0.95,0.75);                  // rear body
    for(const sx of[-1,1])bp.box(0.42,0.6,1.9,color,sx*1.02,0.78,0.15); // side pods
    bp.box(1.25,0.28,1.05,dark,0,1.28,0.85);                  // seat base
    bp.box(1.25,1.05,0.26,dark,0,1.75,1.38,{rx:-0.16});       // seat back
    for(const sx of[-1,1])bp.box(0.16,0.85,0.16,dark,sx*0.78,1.55,1.72); // spoiler posts
    bp.box(2.35,0.16,0.72,color,0,2.02,1.82,{rx:0.18});       // wing
    for(const sx of[-1,1])bp.box(0.14,0.5,0.72,acc,sx*1.18,2.05,1.82);
    bp.cyl(0.07,0.07,0.85,dark,0,1.32,-0.55,{rx:0.8},8);      // steering column
    if(!simple){const sw=new THREE.Mesh(torGeo(0.42,0.075,20),M(dark,0.55));
      sw.position.set(0,1.62,-0.72);sw.rotation.x=-0.55;sw.castShadow=true;body.add(sw);
      kart.userData.steerWheel=sw;}
  }
  /* exhausts merged into body; flames animated separately */
  const flames=[];
  for(const sx of[-1,1]){bp.cyl(0.17,0.21,0.75,0x9aa3b2,sx*0.55,0.72,1.95,{rx:Math.PI/2},10);
    const fl=new THREE.Mesh(coneGeo(0.30,1.5,10),
      new THREE.MeshBasicMaterial({color:0x53c8ff,transparent:true,opacity:0.9}));
    fl.position.set(sx*0.55,0.72,2.95);fl.rotation.x=-Math.PI/2;fl.visible=false;body.add(fl);flames.push(fl);}
  bp.buildVC(body);
  /* wheels: one merged mesh per wheel */
  const wheels=[],frontPivots=[];
  const wR=wheelId==="monster"?0.78:0.62,wW=wheelId==="monster"?0.62:0.5;
  for(const [sx,sz,front] of [[-1,-1.25,1],[1,-1.25,1],[-1,1.3,0],[1,1.3,0]]){
    const pivot=new THREE.Group();pivot.position.set(sx*1.08,wR,sz);kart.add(pivot);
    const wp=new Parts();
    if(wheelId==="hover"){wp.cyl(0.72,0.85,0.3,0x3a4a6a,0,-0.25,0,{},16);
      const glow=new THREE.Mesh(torGeo(0.72,0.09,20),
        new THREE.MeshBasicMaterial({color:0x53f5ff}));glow.rotation.x=Math.PI/2;glow.position.y=-0.42;
      const wg=new THREE.Group();wp.buildVC(wg);wg.add(glow);pivot.add(wg);wheels.push(wg);}
    else{wp.cyl(wR,wR,wW,0x1c1c26,0,0,0,{rz:Math.PI/2},18);
      wp.cyl(wR*0.52,wR*0.52,wW+0.06,0xffffff,0,0,0,{rz:Math.PI/2},14);
      wp.cyl(wR*0.24,wR*0.24,wW+0.14,color,0,0,0,{rz:Math.PI/2},10);
      if(!simple)for(let k=0;k<3;k++)wp.box(wW+0.1,wR*0.2,wR*1.5,0xd8dee9,0,0,0,{rx:k*Math.PI/3});
      if(wheelId==="donut")wp.tor(wR*0.78,0.13,0xff8fab,sx*(wW/2),0,0,{ry:Math.PI/2},20);
      const wg=new THREE.Group();wp.buildVC(wg);pivot.add(wg);wheels.push(wg);}
    if(front)frontPivots.push(pivot);}
  /* driver: torso merged, head merged (animated as groups) */
  const drv=new THREE.Group();drv.position.set(0,1.35,0.72);body.add(drv);
  const dp=new Parts();
  dp.cyl(0.52,0.68,0.95,driver.color,0,0.42,0,{},14);            // suit
  if(!simple){dp.box(0.62,0.55,0.16,0xffffff,0,0.5,-0.55);
    dp.sph(0.17,0xffc93c,0,0.52,-0.66);}
  for(const sx of[-1,1]){dp.cyl(0.16,0.19,0.95,driver.color,sx*0.62,0.55,-0.42,{rx:0.95,rz:sx*0.5},10);
    dp.sph(0.21,driver.skin,sx*0.42,0.72,-0.92);}                // hands
  dp.tor(0.5,0.17,acc,0,0.92,0.1,{rx:Math.PI/2.25},18);          // scarf ring
  dp.buildVC(drv);
  const head=new THREE.Group();head.position.set(0,1.28,0);drv.add(head);
  const hp=new Parts();
  hp.sph(0.62,driver.skin,0,0,0,{sy:0.95,sz:0.95});
  hp.sph(0.70,color,0,0.20,0.10,{sy:0.82});                       // helmet
  hp.box(0.34,0.16,1.15,0xffffff,0,0.72,0.05);                    // helmet stripe
  hp.box(0.95,0.34,0.18,0x1c2a44,0,0.08,-0.55,{rx:0.12});         // visor
  hp.box(0.7,0.09,0.05,0xbfeaff,0,0.16,-0.65);                    // visor shine
  if(!simple){for(const sx of[-1,1])hp.sph(0.13,0xffb3c6,sx*0.5,-0.22,-0.42,{sy:0.7,sz:0.5});
    hp.sph(0.11,0xff8fab,0,-0.18,-0.6);}
  if(driver.ears)for(const sx of[-1,1]){
    hp.cone(0.26,0.62,color,sx*0.48,0.82,0.05,{rz:-sx*0.18},4);
    hp.cone(0.14,0.36,0xffc2d4,sx*0.48,0.8,-0.08,{rz:-sx*0.18},4);}
  hp.buildVC(head);
  const scarfTails=[];
  for(const sx of(simple?[]:[-1,1])){const tail=new THREE.Mesh(boxGeo(0.3,0.1,1.05),M(acc,0.8));
    tail.geometry=tail.geometry.clone();tail.geometry.translate(0,0,0.4);
    tail.position.set(sx*0.28,0.85,0.85);tail.castShadow=true;drv.add(tail);scarfTails.push(tail);}
  /* blob shadow (kept at low tier when real shadows are off) */
  const blob=new THREE.Mesh(new THREE.CircleGeometry(1.9,20),
    new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:0.26,depthWrite:false}));
  blob.rotation.x=-Math.PI/2;blob.position.y=0.07;blob.scale.set(1,1.55,1);kart.add(blob);
  kart.userData={...kart.userData,body,wheels,frontPivots,drv,head,scarfTails,flames};
  return kart;
}
function themeAccent(){return THEMES[meta.selectedMap].accent;}

/* ---------- pickups ---------- */
let coins=[],itemBoxes=[],boostPads=[];
function buildPickups(theme){
  coins=[];itemBoxes=[];boostPads=[];
  const rnd=mulberry(500+theme.shape);
  const coinData=[];
  for(let row=0;row<26;row++){const s0=(row+0.5)/26*trackLen,x0=(rnd()-0.5)*9;
    for(let k=0;k<5;k++){const s=s0+k*3.4,x=x0+Math.sin(k*0.9)*1.6;
      coinData.push({s,x,taken:false,ph:rnd()*TAU,pos:posAt(s,x,1.0)});}}
  coins=coinData;
  const coinI=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.55,0.55,0.14,16),
    new THREE.MeshLambertMaterial({color:0xffc93c,emissive:0xcc8800,emissiveIntensity:0.55}),coins.length);
  coinI.frustumCulled=false;trackGroup.add(coinI);
  window.__coinMesh=coinI;
  const boxData=[];
  for(let row=0;row<9;row++){const s=(row+0.72)/9*trackLen;
    for(const x of[-4.6,0,4.6])boxData.push({s,x,taken:false,ph:row+x,pos:posAt(s,x,1.7)});}
  itemBoxes=boxData;
  const boxI=new THREE.InstancedMesh(new THREE.BoxGeometry(1.3,1.3,1.3),
    new THREE.MeshLambertMaterial({color:0xff5d8f,emissive:0xaa2255,emissiveIntensity:0.5}),itemBoxes.length);
  boxI.frustumCulled=false;trackGroup.add(boxI);
  window.__boxMesh=boxI;
  const ringI=new THREE.InstancedMesh(torGeo(1.1,0.08,20),
    new THREE.MeshBasicMaterial({color:0xfee440}),itemBoxes.length);
  ringI.frustumCulled=false;trackGroup.add(ringI);window.__ringMesh=ringI;
  for(let i=0;i<7;i++){const s=(i+0.3)/7*trackLen,x=(i%3-1)*3.6;
    const pad=new THREE.Mesh(new THREE.PlaneGeometry(4.6,7),
      new THREE.MeshLambertMaterial({color:0x00d9ff,emissive:0x0099cc,emissiveIntensity:0.9}));
    pad.position.copy(posAt(s,x,0.1));pad.rotation.set(-Math.PI/2,0,headingAt(s)+Math.PI);
    trackGroup.add(pad);boostPads.push({s,x,mesh:pad});}
}
const _dummy=new THREE.Object3D();
function updatePickupMeshes(t,cloudsToo=true){
  const cam=camera.position;
  if(window.__coinMesh){coins.forEach((c,i)=>{
    _dummy.position.copy(c.pos);_dummy.position.y=1.0+Math.sin(t*2.6+c.ph)*0.14;
    _dummy.rotation.set(Math.PI/2,0,t*3.2+c.ph);
    const near=_dummy.position.distanceToSquared(cam)<49; // cull giant foreground coins
    _dummy.scale.setScalar(c.taken||near?0.001:1);_dummy.updateMatrix();
    window.__coinMesh.setMatrixAt(i,_dummy.matrix);});
    window.__coinMesh.instanceMatrix.needsUpdate=true;}
  if(window.__boxMesh){itemBoxes.forEach((b,i)=>{
    _dummy.position.copy(b.pos);_dummy.position.y=1.7+Math.sin(t*2.2+b.ph)*0.22;
    const near=_dummy.position.distanceToSquared(cam)<36;
    _dummy.rotation.set(0,t*2.2+b.ph,0);_dummy.scale.setScalar(b.taken||near?0.001:1);
    _dummy.updateMatrix();window.__boxMesh.setMatrixAt(i,_dummy.matrix);
    _dummy.position.y-=0.95;_dummy.rotation.set(Math.PI/2,0,0);_dummy.updateMatrix();
    window.__ringMesh.setMatrixAt(i,_dummy.matrix);});
    window.__boxMesh.instanceMatrix.needsUpdate=true;
    window.__ringMesh.instanceMatrix.needsUpdate=true;}
  if(cloudsToo&&window.__cloudMesh){window.__cloudPuffs.forEach((pf,i)=>{
    const c=window.__cloudData[pf.c];
    _dummy.position.set(c.x+pf.dx,c.y+pf.dy,c.z+pf.dz);
    _dummy.rotation.set(0,0,0);_dummy.scale.set(pf.r*1.35,pf.r*0.55,pf.r);
    _dummy.updateMatrix();window.__cloudMesh.setMatrixAt(i,_dummy.matrix);});
    window.__cloudMesh.instanceMatrix.needsUpdate=true;}
}

/* ---------- particles ---------- */
const P_MAX=900;
const pGeo=new THREE.BufferGeometry();
const pPos=new Float32Array(P_MAX*3),pCol=new Float32Array(P_MAX*3);
pGeo.setAttribute("position",new THREE.BufferAttribute(pPos,3));
pGeo.setAttribute("color",new THREE.BufferAttribute(pCol,3));
const points=new THREE.Points(pGeo,new THREE.PointsMaterial({size:0.42,vertexColors:true,transparent:true,opacity:0.95,depthWrite:false}));
points.frustumCulled=false;scene.add(points);
const particles=[];
function burst(pos,colorHex,n=16,speed=7,up=4,life=0.7){
  if(!settings.particles)return;
  const c=new THREE.Color(colorHex);
  for(let i=0;i<n&&particles.length<P_MAX;i++){
    particles.push({x:pos.x,y:pos.y,z:pos.z,
      vx:(Math.random()-0.5)*speed,vy:Math.random()*up,vz:(Math.random()-0.5)*speed,
      life:life*(0.6+Math.random()*0.7),max:life,r:c.r,g:c.g,b:c.b});}}
function updateParticles(dt){
  for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt;
    if(p.life<=0){particles.splice(i,1);continue;}
    p.vy-=13*dt;p.x+=p.vx*dt;p.y=Math.max(0.15,p.y+p.vy*dt);p.z+=p.vz*dt;}
  for(let i=0;i<P_MAX;i++){const p=particles[i];
    if(p){pPos.set([p.x,p.y,p.z],i*3);const f=p.life/p.max;pCol.set([p.r*f,p.g*f,p.b*f],i*3);}
    else pPos.set([0,-50,0],i*3);}
  pGeo.setDrawRange(0,particles.length);
  pGeo.attributes.position.needsUpdate=true;pGeo.attributes.color.needsUpdate=true;
}

/* ---------- audio ---------- */
let audioCtx=null,musicTimer=null,noteIdx=0;
function ensureAudio(){try{audioCtx=audioCtx||new(window.AudioContext||window.webkitAudioContext)();
  if(audioCtx.state==="suspended")audioCtx.resume();}catch{}return audioCtx;}
function beep(f=440,d=0.08,type="square",g=0.035,slide=0){if(!settings.music)return;const ac=ensureAudio();if(!ac)return;
  try{const o=ac.createOscillator(),gn=ac.createGain();o.type=type;o.frequency.value=f;
  if(slide)o.frequency.exponentialRampToValueAtTime(Math.max(40,f+slide),ac.currentTime+d);
  gn.gain.setValueAtTime(g,ac.currentTime);gn.gain.exponentialRampToValueAtTime(0.0001,ac.currentTime+d);
  o.connect(gn).connect(ac.destination);o.start();o.stop(ac.currentTime+d);}catch{}}
const sfx={coin:()=>beep(1320,0.09,"sine",0.04,500),item:()=>{beep(660,0.09,"square",0.035);setTimeout(()=>beep(990,0.11,"square",0.035),70);},
  boost:()=>beep(300,0.35,"sawtooth",0.03,700),hit:()=>beep(160,0.2,"sawtooth",0.045,-80),
  horn:()=>{beep(523,0.16,"square",0.045);beep(659,0.16,"square",0.04);},
  count:()=>beep(440,0.14,"square",0.05),go:()=>beep(880,0.4,"square",0.055),
  level:()=>{[523,659,784,1046].forEach((f,i)=>setTimeout(()=>beep(f,0.14,"square",0.04),i*95));}};
const MELODY=[523,587,659,784,659,587,523,587,440,523,587,659,587,523,0,0];
function startMusic(){stopMusic();if(!settings.music)return;
  musicTimer=setInterval(()=>{if(state.mode!=="playing"&&state.mode!=="menu")return;
    const f=MELODY[noteIdx++%MELODY.length];if(f)beep(f,0.16,"triangle",0.016);},215);}
function stopMusic(){if(musicTimer)clearInterval(musicTimer);musicTimer=null;}

/* ---------- game state ---------- */
const state={mode:"loading",raceMode:"gp",time:0,countdown:0,lap:1,totalLaps:3,
  score:0,runCoins:0,position:6,item:null,shield:0,star:0,boost:0,driftTier:0,
  combo:1,comboTimer:0,nearMiss:0,ufoTimer:25,finished:false,shake:0,menuT:0};
const player={s:0,x:0,speed:0,steer:0,drift:0,driftCharge:0,drifting:false,
  wheelSpin:0,bobPh:0,slip:0,spinOut:0,balloons:3,total:0,prevS:0};
let rivals=[],heroKart=null,playerKart=null,missiles=[],bananas=[];
const keys={};
addEventListener("keydown",e=>{keys[e.key.toLowerCase()]=true;
  if([" ","arrowup","arrowdown","arrowleft","arrowright"].includes(e.key.toLowerCase()))e.preventDefault();
  if(e.key.toLowerCase()==="p"&&(state.mode==="playing"||state.mode==="paused"))pauseGame(state.mode==="playing");
  if(e.key.toLowerCase()==="e")useItem();
  if(e.key.toLowerCase()==="h"&&state.mode==="playing")sfx.horn();});
addEventListener("keyup",e=>{keys[e.key.toLowerCase()]=false;});
document.querySelectorAll("[data-key]").forEach(b=>{
  const k=b.dataset.key,map={left:"a",right:"d",gas:"w",brake:"s",drift:" ",nitro:"e"};
  const on=e=>{e.preventDefault();keys[map[k]]=true;if(k==="nitro")useItem();};
  const off=e=>{e.preventDefault();keys[map[k]]=false;};
  b.addEventListener("pointerdown",on);b.addEventListener("pointerup",off);
  b.addEventListener("pointerleave",off);b.addEventListener("pointercancel",off);});

function clearRacers(){
  const drop=o=>{if(!o)return;scene.remove(o);
    o.traverse(m=>{if(m.isMesh&&m.geometry)m.geometry.dispose();});};
  for(const r of rivals)drop(r.kart);
  drop(playerKart);
  if(heroKart&&heroKart.userData.disc)drop(heroKart.userData.disc);
  drop(heroKart);
  for(const m of missiles)scene.remove(m.mesh);
  for(const b of bananas)scene.remove(b.mesh);
  rivals=[];missiles=[];bananas=[];playerKart=null;heroKart=null;
}
function spawnHero(){
  clearRacers();
  const drv=DRIVERS[meta.garage.driver];
  heroKart=buildKart(drv.color,drv,BODIES[meta.garage.body].id,WHEELS[meta.garage.wheels].id);
  scene.add(heroKart);
  const disc=cyl(3.4,3.7,0.35,0x23233a,0,0.18,0,28);disc.name="heroDisc";scene.add(disc);
  heroKart.userData.disc=disc;
  const sm=sampleAt(6),heroP=sm.p.clone().addScaledVector(sm.n,3.2);
  camPos.copy(heroP).addScaledVector(sm.n,-4.5).addScaledVector(sm.t,-12.5).setY(4.6);
  camTarget.copy(heroP).setY(1.7);
}
function spawnRacers(){
  clearRacers();
  const drv=DRIVERS[meta.garage.driver];
  playerKart=buildKart(drv.color,drv,BODIES[meta.garage.body].id,WHEELS[meta.garage.wheels].id);
  scene.add(playerKart);
  const gridOff=[-21,-15,2,7,12,17,22]; // two behind player (-6) => start P6, pack stays close
  rivals=RIVAL_DEFS.map((def,i)=>{
    const rd=DRIVERS[(meta.garage.driver+i+1)%DRIVERS.length];
    const kart=buildKart(def.color,rd,"classic","donut",true);scene.add(kart);
    return{def,kart,s:gridOff[i],x:(i%2?3.4:-3.4),speed:0,base:26.8+Math.random()*2.6,
      lane:(i%2?3.4:-3.4),laneT:Math.random()*4,total:gridOff[i],prevS:0,lap:1,
      balloons:3,spinOut:0,eliminated:false,wheelSpin:0,ph:Math.random()*TAU,finished:false};
  });
}
function resetPickups(){for(const c of coins)c.taken=false;for(const b of itemBoxes)b.taken=false;}

function startRace(mode){
  state.raceMode=mode;state.mode="countdown";state.countdown=3.6;state.time=0;
  state.lap=1;state.totalLaps=mode==="trial"?3:3;state.score=0;state.runCoins=0;
  state.item=null;state.shield=0;state.star=0;state.boost=0;state.combo=1;state.comboTimer=0;
  state.nearMiss=0;state.ufoTimer=25;state.finished=false;state.position=6;
  Object.assign(player,{s:-6,x:0,speed:0,steer:0,driftCharge:0,drifting:false,slip:0,spinOut:0,balloons:3,total:-6,prevS:-6});
  spawnRacers();resetPickups();
  if(mode==="trial")for(const r of rivals){r.kart.visible=false;r.eliminated=true;}
  showScreen(null);$("hud").classList.remove("hidden");$("minimap").classList.remove("hidden");$("pauseBtn").classList.remove("hidden");
  if(matchMedia("(pointer:coarse)").matches)$("touchControls").classList.remove("hidden");
  {const sm=sampleAt(player.s-11);camPos.copy(sm.p).addScaledVector(sm.n,0).setY(4.6);
  camTarget.copy(posAt(player.s+14,0,1.55));}
  announce("3");sfx.count();ensureAudio();startMusic();updateHUD();
}
function positionNow(){
  if(state.raceMode==="trial")return 1;
  let pos=1;for(const r of rivals)if(!r.eliminated&&r.total>player.total)pos++;
  return pos;
}
function addScore(n){state.score=Math.max(state.score,state.score+n);}
function announce(txt,ms=900){const a=$("announce");a.textContent=txt;a.classList.remove("hidden");
  clearTimeout(a._t);a._t=setTimeout(()=>a.classList.add("hidden"),ms);}
function toast(txt,ms=1800){const a=$("toast");a.textContent=txt;a.classList.remove("hidden");
  clearTimeout(a._t);a._t=setTimeout(()=>a.classList.add("hidden"),ms);}
function floatText(txt,color="#ffc93c"){const el=document.createElement("div");
  el.className="float-text";el.textContent=txt;el.style.color=color;
  el.style.left=(44+Math.random()*12)+"%";el.style.top="42%";
  $("floatLayer").appendChild(el);setTimeout(()=>el.remove(),1100);}

function giveItem(){
  const pos=positionNow();
  const pool=pos<=2?["banana","shield","mushroom"]:pos<=5?ITEMS:["missile","mushroom","star","shield"];
  state.item=pool[Math.floor(Math.random()*pool.length)];
  toast("🎁 "+ITEM_LABEL[state.item]+" — press E");sfx.item();updateHUD();
}
function useItem(){
  if(state.mode!=="playing"||!state.item)return;
  const it=state.item;state.item=null;
  if(it==="mushroom"){state.boost=Math.max(state.boost,1.6);sfx.boost();floatText("🍄 BOOST!","#ff8c42");}
  else if(it==="star"){state.star=6;state.boost=Math.max(state.boost,2.2);sfx.level();floatText("⭐ STAR POWER!");}
  else if(it==="shield"){state.shield=8;sfx.item();floatText("🫧 SHIELD!","#8be9ff");}
  else if(it==="banana"){
    const mesh=new THREE.Group();
    for(let i=0;i<3;i++){const b=new THREE.Mesh(new THREE.TorusGeometry(0.55,0.17,8,14,Math.PI*0.95),M(0xfee440,0.55));
      b.rotation.set(0,i*TAU/3,0.5);b.castShadow=true;mesh.add(b);}
    const s=player.s-4;mesh.position.copy(posAt(s,player.x,0.55));scene.add(mesh);
    bananas.push({s:((s%trackLen)+trackLen)%trackLen,x:player.x,mesh,arm:1.2});
    toast("🍌 Banana dropped!");}
  else if(it==="missile"){
    let target=null,best=1e9;
    for(const r of rivals){if(r.eliminated)continue;const d=r.total-player.total;
      if(d>0&&d<best){best=d;target=r;}}
    const mesh=new THREE.Group();
    const bodyM=cyl(0.32,0.38,1.7,0xff5d47,0,0,0,12);bodyM.rotation.x=Math.PI/2;mesh.add(bodyM);
    const tip=new THREE.Mesh(new THREE.ConeGeometry(0.34,0.8,12),M(0xffffff,0.5));
    tip.rotation.x=-Math.PI/2;tip.position.z=-1.2;tip.castShadow=true;mesh.add(tip);
    for(const sx of[-1,1])mesh.add(box(0.12,0.7,0.6,0xffc93c,sx*0.42,0,0.75));
    scene.add(mesh);
    missiles.push({s:player.s+3,x:player.x,speed:player.speed+34,mesh,target,life:6});
    sfx.boost();toast("🚀 Missile away!");}
  updateHUD();
}
function hitRival(r,byPlayer){
  if(r.eliminated||r.spinOut>0)return;
  r.spinOut=1.6;r.speed*=0.35;
  burst(r.kart.position.clone().setY(1.6),0xfee440,26,8,5,0.8);sfx.hit();
  if(state.raceMode==="balloon"){r.balloons--;
    if(byPlayer){addScore(400);floatText("🎈 POP! "+r.def.name);}
    if(r.balloons<=0){r.eliminated=true;r.kart.visible=false;toast("💥 "+r.def.name+" is out!");}}
  else if(byPlayer){addScore(250);floatText("💥 "+r.def.name+" spun!");}
}
function hitPlayer(){
  if(state.star>0)return;
  if(state.shield>0){state.shield=0;floatText("🫧 Shield saved you!","#8be9ff");sfx.item();return;}
  if(player.spinOut>0)return;
  player.spinOut=1.5;player.speed*=0.35;state.shake=settings.shake?0.7:0;
  burst(playerKart.position.clone().setY(1.6),0xff5d47,26,8,5,0.8);sfx.hit();
  if(state.raceMode==="balloon"){player.balloons--;floatText("🎈 Balloon lost! "+player.balloons+" left","#ff8fab");
    if(player.balloons<=0)finishRace(false);}
}

/* ---------- update ---------- */
function wrapDelta(a,b){let d=a-b;if(d>trackLen/2)d-=trackLen;if(d<-trackLen/2)d+=trackLen;return d;}
function updatePlayer(dt){
  const gas=keys.w||keys.arrowup,brake=keys.s||keys.arrowdown;
  const left=keys.a||keys.arrowleft,right=keys.d||keys.arrowright;
  const steerIn=(left?-1:0)+(right?1:0);
  player.steer=lerp(player.steer,steerIn,1-Math.exp(-10*dt));
  const maxSpeed=state.boost>0||state.star>0?52:38;
  if(player.spinOut>0){player.spinOut-=dt;player.speed=Math.max(0,player.speed-26*dt);}
  else if(gas)player.speed=Math.min(maxSpeed,player.speed+(state.boost>0?30:17)*dt);
  else player.speed=Math.max(0,player.speed-9*dt);
  if(brake)player.speed=Math.max(-8,player.speed-30*dt);
  if(state.boost>0)state.boost-=dt;
  if(state.star>0)state.star-=dt;
  if(state.shield>0)state.shield-=dt;
  /* drift */
  const wantDrift=keys[" "]&&Math.abs(steerIn)>0&&player.speed>17&&player.spinOut<=0;
  if(wantDrift){if(!player.drifting){player.drifting=true;player.driftCharge=0;}
    player.driftCharge+=dt*(meta.garage.driver===2?1.35:1);
    player.speed=Math.max(19,player.speed-3.2*dt);
    const tier=player.driftCharge>1.9?3:player.driftCharge>1.05?2:player.driftCharge>0.45?1:0;
    state.driftTier=tier;
    const cols=[0xffffff,0x53c8ff,0xff9f1c,0xc77dff];
    const back=posAt(player.s-2,player.x,0.5);
    burst(back,cols[tier],2,3.5,2.5,0.45);
  }else{if(player.drifting&&player.driftCharge>0.45){
      const tier=player.driftCharge>1.9?3:player.driftCharge>1.05?2:1;
      state.boost=Math.max(state.boost,0.55*tier);addScore(tier*120);
      floatText(["","💙 Mini-Turbo!","🧡 Super Turbo!","💜 ULTRA TURBO!"][tier],
        ["","#53c8ff","#ff9f1c","#c77dff"][tier]);sfx.boost();}
    player.drifting=false;player.driftCharge=0;state.driftTier=0;}
  /* lateral */
  const latSpeed=(7.5+player.speed*0.16)*settings.sensitivity*(player.drifting?1.35:1);
  player.x+=player.steer*latSpeed*dt*(player.speed<0?-1:1);
  if(Math.abs(player.x)>ROAD_HALF-0.9){
    if(Math.abs(player.x)>ROAD_HALF-0.55&&player.speed>20){
      burst(playerKart.position.clone().setY(0.8),0xffc93c,10,5,3,0.5);
      if(state.shake<0.25)state.shake=settings.shake?0.3:0;sfx.hit();}
    player.x=clamp(player.x,-(ROAD_HALF-0.9),ROAD_HALF-0.9);
    player.speed*=1-0.55*dt;}
  /* slipstream */
  let slipping=false;
  for(const r of rivals){if(r.eliminated)continue;const d=r.total-player.total;
    if(d>4&&d<17&&Math.abs(r.x-player.x)<2.2)slipping=true;}
  if(slipping&&player.speed>18){player.slip+=dt;
    if(player.slip>1.4){state.boost=Math.max(state.boost,1.1);player.slip=0;
      floatText("💨 SLIPSTREAM!","#8be9ff");sfx.boost();addScore(150);}}
  else player.slip=Math.max(0,player.slip-dt*2);
  /* advance */
  player.prevS=player.s;
  const ds=player.speed*dt;player.s+=ds;player.total+=ds;
  if(player.s>=trackLen)player.s-=trackLen;
  const newLap=Math.floor(Math.max(0,player.total)/trackLen)+1;
  if(newLap>state.lap){state.lap=newLap;onLapCross();}
  addScore(Math.max(0,ds)*state.combo*0.55);
  /* pickups */
  for(const c of coins){if(c.taken)continue;
    if(Math.abs(wrapDelta(c.s,player.s))<2.6&&Math.abs(c.x-player.x)<2.1){
      c.taken=true;state.runCoins++;meta.coins++;
      $("coinCount").textContent=meta.coins.toLocaleString();
      addScore(25*state.combo);sfx.coin();
      burst(c.pos,0xffc93c,8,4,3.5,0.5);}}
  for(const b of itemBoxes){if(b.taken)continue;
    if(Math.abs(wrapDelta(b.s,player.s))<3&&Math.abs(b.x-player.x)<2.4){
      b.taken=true;setTimeout(()=>{b.taken=false;},7000);
      if(!state.item)giveItem();else addScore(60);}}
  for(const p of boostPads){
    if(Math.abs(wrapDelta(p.s,player.s))<3.6&&Math.abs(p.x-player.x)<2.6&&player.speed>10){
      if(state.boost<0.7){state.boost=0.85;sfx.boost();floatText("⚡ BOOST PAD!","#53f5ff");}}}
  for(const b of bananas){if(b.arm>0){b.arm-=dt;continue;}
    if(Math.abs(wrapDelta(b.s,player.s))<2.2&&Math.abs(b.x-player.x)<1.9){
      scene.remove(b.mesh);b.dead=true;hitPlayer();}}
  bananas=bananas.filter(b=>!b.dead);
  /* rival contact / near miss */
  for(const r of rivals){if(r.eliminated)continue;
    const d=r.total-player.total;
    if(Math.abs(d)<3.4&&Math.abs(r.x-player.x)<2.1){
      if(state.star>0)hitRival(r,true);
      else if(player.speed>r.speed+7){hitRival(r,true);player.speed*=0.92;}
      else{player.x+=(player.x<r.x?-1:1)*3.2*dt*4;player.speed*=1-0.8*dt;}}
    else if(Math.abs(d)<5&&Math.abs(r.x-player.x)>=2.1&&Math.abs(r.x-player.x)<3.6&&player.speed>24&&!r._nm){
      r._nm=true;setTimeout(()=>r._nm=false,4000);state.nearMiss++;
      state.combo=Math.min(5,state.combo+1);state.comboTimer=4;
      floatText("🔥 NEAR MISS ×"+state.combo);addScore(90*state.combo);}}
}
function onLapCross(){
  if(state.mode!=="playing")return;
  if(state.lap>state.totalLaps){finishRace(true);return;}
  announce(state.lap===state.totalLaps?"🏁 FINAL LAP!":"LAP "+state.lap+" / "+state.totalLaps,1300);
  sfx.level();resetPickups();
}
function updateRivals(dt){
  for(const r of rivals){if(r.eliminated)continue;
    if(r.spinOut>0){r.spinOut-=dt;r.speed=Math.max(0,r.speed-24*dt);}
    else{const gap=r.total-player.total;
      let target=r.base+(state.raceMode==="gp"?clamp(-gap*0.09,-5.5,7.5):0);
      if(state.time<2)target*=state.time/2;
      r.speed=lerp(r.speed,target,1-Math.exp(-1.6*dt));}
    r.laneT-=dt;
    if(r.laneT<=0){r.laneT=2+Math.random()*3.5;r.lane=(Math.random()-0.5)*11;}
    /* dodge bananas a bit */
    for(const b of bananas)if(Math.abs(wrapDelta(b.s,r.s))<9&&Math.abs(b.x-r.x)<2.4)r.lane=b.x>0?-4.5:4.5;
    r.x=lerp(r.x,r.lane,1-Math.exp(-1.1*dt));
    r.prevS=r.s;const ds=r.speed*dt;r.s+=ds;r.total+=ds;
    if(r.s>=trackLen){r.s-=trackLen;r.lap++;}
    for(const b of bananas){if(b.arm>0)continue;
      if(Math.abs(wrapDelta(b.s,r.s))<2.2&&Math.abs(b.x-r.x)<1.9){
        scene.remove(b.mesh);b.dead=true;hitRival(r,false);}}
    bananas=bananas.filter(b=>!b.dead);
    if(state.raceMode==="gp"&&r.lap>state.totalLaps&&!r.finished){r.finished=true;}
  }
  /* missiles */
  for(const m of missiles){m.life-=dt;m.speed+=26*dt;
    if(m.target&&!m.target.eliminated)m.x=lerp(m.x,m.target.x,1-Math.exp(-3.2*dt));
    m.s+=m.speed*dt;if(m.s>=trackLen)m.s-=trackLen;
    m.mesh.position.copy(posAt(m.s,m.x,1.15));m.mesh.rotation.y=headingAt(m.s)+Math.PI;
    burst(m.mesh.position.clone(),0xff9f1c,1,1.6,1,0.4);
    if(m.target&&Math.abs(wrapDelta(m.s,m.target.s))<3.2&&Math.abs(m.x-m.target.x)<2.6){
      hitRival(m.target,true);m.life=0;}
    if(m.life<=0){scene.remove(m.mesh);m.dead=true;}}
  missiles=missiles.filter(m=>!m.dead);
  if(state.raceMode==="ufo"&&state.mode==="playing"){
    state.ufoTimer-=dt;
    if(state.ufoTimer<=0){state.ufoTimer=25;
      const alive=rivals.filter(r=>!r.eliminated);
      if(alive.length){const last=alive.reduce((a,b)=>a.total<b.total?a:b);
        if(player.total<last.total){toast("🛸 UFO got you — last place!");finishRace(false);}
        else{last.eliminated=true;last.kart.visible=false;
          burst(last.kart.position.clone().setY(2),0x8be9ff,34,8,7,1);
          toast("🛸 UFO eliminated "+last.def.name+"!");
          if(alive.length===1)finishRace(true);}}}}
  if(state.raceMode==="balloon"&&rivals.every(r=>r.eliminated))finishRace(true);
}
function placeKart(kart,s,x,steer,speed,dt,ph,spinOut=0,drifting=false){
  const sm=sampleAt(s);
  kart.position.copy(sm.p).addScaledVector(sm.n,x);
  kart.position.y=0.12+Math.abs(Math.sin(ph))*0.07*(speed>2?1:0.3);
  let yaw=Math.atan2(sm.t.x,sm.t.z)+Math.PI+steer*0.34+(drifting?steer*0.5:0);
  if(spinOut>0)yaw+=spinOut*7;
  kart.rotation.set(0,yaw,0);
  const u=kart.userData;
  u.body.rotation.z=lerp(u.body.rotation.z,-steer*(drifting?0.30:0.16),1-Math.exp(-8*dt));
  u.body.rotation.x=lerp(u.body.rotation.x,clamp((speed-30)*0.003,-0.04,0.09),1-Math.exp(-5*dt));
  u.drv.rotation.z=-steer*0.22;u.head.rotation.y=steer*0.4;
  u.drv.position.y=1.35+Math.sin(ph*2)*0.045*(speed>2?1:0.4);
  u.scarfTails.forEach((t,i)=>{t.rotation.x=-0.25-clamp(speed/38,0,1)*0.85+Math.sin(ph*3+i*2)*0.14;
    t.rotation.y=Math.sin(ph*2.4+i)*0.2;});
  const spin=speed*dt/0.62;
  u.wheels.forEach(w=>w.rotation.x+=spin);
  u.frontPivots.forEach(p=>p.rotation.y=steer*0.42);
  if(u.steerWheel)u.steerWheel.rotation.z=-steer*1.5;
  const boosting=(kart===playerKart&&(state.boost>0||state.star>0));
  u.flames.forEach((f,i)=>{f.visible=boosting;
    if(boosting)f.scale.set(1,0.8+Math.random()*0.7,1);});
}

/* ---------- camera ---------- */
const camPos=new THREE.Vector3(0,8,-18),camTarget=new THREE.Vector3();
let fovCur=62;
function updateCamera(dt,t){
  if(state.mode==="menu"||state.mode==="loading"){
    const sm=sampleAt(6);
    const heroP=sm.p.clone().addScaledVector(sm.n,3.2);
    if(heroKart){heroKart.position.copy(heroP).setY(0.55+Math.sin(t*1.6)*0.14);
      heroKart.rotation.y=t*0.55;
      if(heroKart.userData.disc)heroKart.userData.disc.position.copy(heroP).setY(0.18);
      const u=heroKart.userData;u.wheels.forEach(w=>w.rotation.x+=dt*1.2);
      u.scarfTails.forEach((tl,i)=>tl.rotation.x=-0.5+Math.sin(t*3+i*2)*0.18);
      u.head.rotation.y=Math.sin(t*0.8)*0.35;}
    const wide=stage.clientWidth>760;
    const camOff=sm.n.clone().multiplyScalar(wide?-4.5:0.5).addScaledVector(sm.t,-12.5);
    const desired=heroP.clone().add(camOff).setY(4.6);
    camPos.lerp(desired,1-Math.exp(-2.4*dt));camera.position.copy(camPos);
    camTarget.lerp(heroP.clone().setY(1.7).addScaledVector(sm.n,wide?2.2:0),1-Math.exp(-3*dt));
    camera.lookAt(camTarget);
    if(Math.abs(camera.fov-55)>0.1){camera.fov=lerp(camera.fov,55,dt*3);camera.updateProjectionMatrix();}
    return;
  }
  const back=11.5+player.speed*0.055,height=4.9+player.speed*0.016;
  const sm=sampleAt(player.s-back),ahead=sampleAt(player.s+16+player.speed*0.35);
  const desired=sm.p.clone().addScaledVector(sm.n,player.x*0.72).setY(height);
  camPos.lerp(desired,1-Math.exp(-6.5*dt));
  camera.position.copy(camPos);
  if(state.shake>0){state.shake-=dt*1.6;
    camera.position.x+=(Math.random()-0.5)*state.shake*0.7;
    camera.position.y+=(Math.random()-0.5)*state.shake*0.5;}
  const look=ahead.p.clone().addScaledVector(ahead.n,player.x*0.85).setY(1.55);
  camTarget.lerp(look,1-Math.exp(-9*dt));camera.lookAt(camTarget);
  const targetFov=62+clamp(player.speed-30,0,24)*0.55+(state.boost>0?5:0);
  fovCur=lerp(fovCur,targetFov,1-Math.exp(-3.5*dt));
  if(Math.abs(camera.fov-fovCur)>0.05){camera.fov=fovCur;camera.updateProjectionMatrix();}
  /* sun shadow follows player */
  const pp=playerKart?playerKart.position:new THREE.Vector3();
  sunLight.position.set(pp.x-60,95,pp.z-45);sunLight.target.position.copy(pp);
}

/* ---------- HUD ---------- */
const minimap=$("minimap"),mmCtx=minimap?minimap.getContext("2d"):null;
let mmBounds=null;
function drawMinimap(){
  if(!mmCtx)return;const w=minimap.width,h=minimap.height;
  mmCtx.clearRect(0,0,w,h);
  if(!mmBounds||mmBounds.len!==trackLen){let minX=1e9,maxX=-1e9,minZ=1e9,maxZ=-1e9;
    for(let i=0;i<SAMPLE_N;i+=12){const p=samples[i].p;
      minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minZ=Math.min(minZ,p.z);maxZ=Math.max(maxZ,p.z);}
    mmBounds={len:trackLen,minX,maxX,minZ,maxZ};}
  const{minX,maxX,minZ,maxZ}=mmBounds;
  const sc=Math.min(w/(maxX-minX),h/(maxZ-minZ))*0.88;
  const px=p=>[w/2+(p.x-(minX+maxX)/2)*sc,h/2+(p.z-(minZ+maxZ)/2)*sc];
  mmCtx.strokeStyle="rgba(255,255,255,0.85)";mmCtx.lineWidth=5;mmCtx.lineJoin="round";
  mmCtx.beginPath();
  for(let i=0;i<=SAMPLE_N;i+=12){const [x,y]=px(samples[i%SAMPLE_N].p);
    i===0?mmCtx.moveTo(x,y):mmCtx.lineTo(x,y);}
  mmCtx.stroke();
  for(const r of rivals){if(r.eliminated)continue;const [x,y]=px(r.kart.position);
    mmCtx.fillStyle="#"+r.def.color.toString(16).padStart(6,"0");
    mmCtx.beginPath();mmCtx.arc(x,y,3.4,0,TAU);mmCtx.fill();}
  if(playerKart){const [x,y]=px(playerKart.position);
    mmCtx.fillStyle="#ffffff";mmCtx.strokeStyle="#ff5d8f";mmCtx.lineWidth=2.4;
    mmCtx.beginPath();mmCtx.arc(x,y,5,0,TAU);mmCtx.fill();mmCtx.stroke();}
}
function fmtTime(s){return Math.floor(s/60)+":"+String(Math.floor(s%60)).padStart(2,"0");}
function updateHUD(){
  const theme=THEMES[meta.selectedMap];
  $("mapText").textContent=theme.name.toUpperCase();
  const lapDist=clamp(player.s/trackLen,0,1);
  $("goalText").textContent="LAP "+Math.min(state.lap,state.totalLaps)+"/"+state.totalLaps+" • "+fmtTime(state.time);
  $("goalBar").style.width=(((Math.min(state.lap,state.totalLaps)-1)+lapDist)/state.totalLaps*100)+"%";
  state.position=positionNow();
  $("dashText").innerHTML=state.raceMode==="trial"?"⏱":("P"+state.position+"<span> / 8</span>");
  $("distanceText").textContent=Math.round(player.speed*3.6)+" km/h";
  const combo=$("comboText");
  if(state.combo>1){combo.textContent="🔥 COMBO ×"+state.combo;combo.classList.remove("hidden");}
  else combo.classList.add("hidden");
  $("scoreText").textContent=Math.floor(state.score).toLocaleString();
  $("runCoins").textContent=state.runCoins;
  $("speedText").textContent=(state.raceMode==="ufo"?"🛸 UFO in "+Math.ceil(state.ufoTimer)+"s • ":
    state.raceMode==="balloon"?"🎈 "+player.balloons+" balloons • ":"")+
    (state.item?ITEM_LABEL[state.item]+" [E]":"No item — grab a 🎁 box");
  $("powerMagnet").textContent=state.item?ITEM_LABEL[state.item]:"🎁 Item";
  $("powerMagnet").classList.toggle("on",!!state.item);
  $("powerShield").classList.toggle("on",state.shield>0);
  $("powerJet").textContent=state.driftTier?"💨 Drift "+"●".repeat(state.driftTier):"💨 Drift";
  $("powerJet").classList.toggle("on",player.drifting);
  $("powerDouble").classList.toggle("on",state.boost>0||state.star>0);
}
function finishRace(completed){
  if(state.finished)return;state.finished=true;state.mode="over";
  const pos=positionNow(),finalScore=Math.floor(state.score)+(completed?(9-pos)*300:0);
  meta.bestScore=Math.max(meta.bestScore,finalScore);
  if(completed&&pos<=3&&meta.selectedMap+1<meta.unlockedMaps+1)
    meta.unlockedMaps=Math.min(THEMES.length,Math.max(meta.unlockedMaps,meta.selectedMap+2));
  saveMeta();sfx.level();stopMusic();
  if(playerKart)burst(playerKart.position.clone().setY(3),0xffc93c,60,10,9,1.2);
  const standings=[{name:"You",total:player.total,you:true},
    ...rivals.filter(r=>!r.eliminated).map(r=>({name:r.def.name,total:r.total}))]
    .sort((a,b)=>b.total-a.total);
  const medals=["🥇","🥈","🥉"];
  $("overEyebrow").textContent=completed?"FINISH!":"RACE OVER";
  $("overTitle").textContent=!completed?"So close!":pos===1?"🏆 CHAMPION!":pos<=3?"Podium finish!":"P"+pos+" — rematch?";
  $("finalStats").innerHTML=
    `<div class="podium">${standings.slice(0,3).map((s,i)=>
      `<div class="podium-slot p${i+1}"><span>${medals[i]}</span><b>${s.name}</b></div>`).join("")}</div>
     <div class="stat-grid">
     <div><span>Position</span><b>P${pos}/8</b></div>
     <div><span>Score</span><b>${finalScore.toLocaleString()}</b></div>
     <div><span>Coins</span><b>◉ ${state.runCoins}</b></div>
     <div><span>Time</span><b>${fmtTime(state.time)}</b></div>
     <div><span>Near misses</span><b>${state.nearMiss}</b></div>
     <div><span>Best score</span><b>${meta.bestScore.toLocaleString()}</b></div></div>`;
  $("playerName").value=meta.playerName||"";
  $("nextMapBtn").classList.toggle("hidden",!(completed&&pos<=3&&meta.selectedMap<THEMES.length-1));
  $("reviveBtn").classList.remove("hidden");
  showScreen("overScreen");$("hud").classList.add("hidden");$("minimap").classList.add("hidden");
  $("touchControls").classList.add("hidden");$("pauseBtn").classList.add("hidden");
}
function pauseGame(on){
  if(on&&state.mode==="playing"){state.mode="paused";showScreen("pauseScreen");}
  else if(!on&&state.mode==="paused"){state.mode="playing";showScreen(null);}
}
function showScreen(id){
  for(const s of["menuScreen","pauseScreen","overScreen"])
    $(s).classList.toggle("hidden",s!==id);
  if(id!=="menuScreen")$("drawer").classList.add("hidden");
}
function toMenu(){
  state.mode="menu";stopMusic();buildTrack(meta.selectedMap);spawnHero();
  showScreen("menuScreen");$("hud").classList.add("hidden");$("minimap").classList.add("hidden");
  $("touchControls").classList.add("hidden");$("pauseBtn").classList.add("hidden");
  refreshMenu();if(settings.music)startMusic();
}
function refreshMenu(){
  const drv=DRIVERS[meta.garage.driver],theme=THEMES[meta.selectedMap];
  $("driverName").textContent=drv.emoji+" "+drv.name;
  $("trackName").textContent=theme.name;
  $("stageLine").textContent=theme.desc+" • Unlocked "+meta.unlockedMaps+"/"+THEMES.length+" tracks";
  $("bestLine").textContent=meta.bestScore?"Best score: "+meta.bestScore.toLocaleString()+" • "+drv.emoji+" "+drv.name:"Your first race sets the record.";
  $("coinCount").textContent=meta.coins.toLocaleString();
  $("soundBtn").textContent="Sound: "+(settings.music?"On":"Off");
}

/* ---------- drawers ---------- */
function openDrawer(title,html){$("drawerTitle").textContent=title;$("drawerBody").innerHTML=html;
  $("drawer").classList.remove("hidden");}
function openTracks(){
  openDrawer("🏁 Tracks",`<div class="card-grid">${THEMES.map((t,i)=>`
    <button class="pick-card ${i===meta.selectedMap?"sel":""}" data-track="${i}" ${i>=meta.unlockedMaps?"disabled":""}>
    <b>${t.name}</b><small>${i>=meta.unlockedMaps?"🔒 Finish top 3 to unlock":t.desc}</small></button>`).join("")}</div>`);
  document.querySelectorAll("[data-track]").forEach(b=>b.onclick=()=>{
    meta.selectedMap=+b.dataset.track;saveMeta();buildTrack(meta.selectedMap);spawnHero();refreshMenu();openTracks();});
}
function openGarage(){
  const owned=meta.garage.owned;
  const row=(label,items,key)=>`<h3>${label}</h3><div class="card-grid">${items.map((it,i)=>`
    <button class="pick-card ${meta.garage[key]===i?"sel":""}" data-g="${key}:${i}">
    <b>${it.name}</b><small>${owned.includes(it.id)?(meta.garage[key]===i?"Selected":"Owned"):"◉ "+it.cost}</small></button>`).join("")}</div>`;
  openDrawer("🛠 Garage",`<p class="drawer-note">Coins: ◉ ${meta.coins.toLocaleString()}</p>
    <h3>Driver</h3><div class="card-grid">${DRIVERS.map((d,i)=>`
    <button class="pick-card ${meta.garage.driver===i?"sel":""}" data-driver="${i}"><b>${d.emoji} ${d.name}</b></button>`).join("")}</div>
    ${row("Kart body",BODIES,"body")}${row("Wheels",WHEELS,"wheels")}`);
  document.querySelectorAll("[data-driver]").forEach(b=>b.onclick=()=>{
    meta.garage.driver=+b.dataset.driver;saveMeta();spawnHero();refreshMenu();openGarage();});
  document.querySelectorAll("[data-g]").forEach(b=>b.onclick=()=>{
    const [key,idx]=b.dataset.g.split(":");const items=key==="body"?BODIES:WHEELS;const it=items[+idx];
    if(owned.includes(it.id))meta.garage[key]=+idx;
    else if(meta.coins>=it.cost){meta.coins-=it.cost;owned.push(it.id);meta.garage[key]=+idx;sfx.level();}
    else{toast("Not enough coins!");return;}
    saveMeta();spawnHero();refreshMenu();openGarage();});
}
async function openLeaderboard(){
  openDrawer("🏆 Leaderboard",`<p class="drawer-note">Loading…</p>`);
  const data=await api("leaderboard");
  if(!data||!data.leaderboard){openDrawer("🏆 Leaderboard",
    `<p class="drawer-note">Offline mode — leaderboard needs the full-stack server (PLAY-GAME.bat). Your best score: <b>${meta.bestScore.toLocaleString()}</b></p>`);return;}
  openDrawer("🏆 Leaderboard",`<ol class="board">${data.leaderboard.slice(0,10).map(e=>
    `<li><b>${e.name}</b><span>${(+e.score).toLocaleString()}</span></li>`).join("")||"<li>No scores yet — be first!</li>"}</ol>`);
}
function openSettings(){
  openDrawer("⚙ Settings",`<div class="settings-list">
    <label>Quality <select id="setQuality">
      ${["auto","high","medium","low"].map(q=>`<option ${settings.quality===q?"selected":""}>${q}</option>`).join("")}</select></label>
    <label>Steering sensitivity <input id="setSensitivity" type="range" min="0.6" max="1.6" step="0.1" value="${settings.sensitivity}"></label>
    <label class="check"><input id="setShake" type="checkbox" ${settings.shake?"checked":""}> Camera shake</label>
    <label class="check"><input id="setParticles" type="checkbox" ${settings.particles?"checked":""}> Particles</label>
    <label class="check"><input id="setMusic" type="checkbox" ${settings.music?"checked":""}> Music & sound</label></div>`);
  $("setQuality").onchange=e=>{settings.quality=e.target.value;saveSettings();applyQuality();};
  $("setSensitivity").oninput=e=>{settings.sensitivity=+e.target.value;saveSettings();};
  $("setShake").onchange=e=>{settings.shake=e.target.checked;saveSettings();};
  $("setParticles").onchange=e=>{settings.particles=e.target.checked;saveSettings();};
  $("setMusic").onchange=e=>{settings.music=e.target.checked;saveSettings();refreshMenu();
    settings.music?startMusic():stopMusic();};
}
function applyQuality(){
  if(settings.quality!=="auto")
    qualityLevel=settings.quality==="high"?2:settings.quality==="medium"?1:0;
  sunLight.castShadow=qualityLevel>0; // low tier: blob shadows only
  sunLight.shadow.mapSize.set(1024,1024);
  if(sunLight.shadow.map){sunLight.shadow.map.dispose();sunLight.shadow.map=null;}
  resize();
}

/* ---------- wire UI ---------- */
$("playBtn").onclick=()=>startRace("gp");
$("balloonBtn").onclick=()=>startRace("balloon");
$("ufoBtn").onclick=()=>startRace("ufo");
$("trialBtn").onclick=()=>startRace("trial");
$("mapsBtn").onclick=openTracks;$("shopBtn").onclick=openGarage;
$("leaderBtn").onclick=openLeaderboard;$("settingsBtn").onclick=openSettings;
$("missionsBtn").onclick=()=>openDrawer("🎯 Missions",`<ul class="board">
  <li><b>Drift master</b><span>Land 5 mini-turbos</span></li>
  <li><b>Coin hunter</b><span>Collect 50 coins in a race</span></li>
  <li><b>Near miss</b><span>Pass 5 rivals close</span></li>
  <li><b>Podium</b><span>Finish top 3 to unlock tracks</span></li></ul>`);
$("howBtn").onclick=()=>openDrawer("🎮 How to Play",`<p class="drawer-note">
  <b>W</b> gas • <b>S</b> brake • <b>A/D</b> steer • <b>Space</b> hold while steering = drift
  (sparks blue → orange → purple, release for mini-turbo) • <b>E</b> use item • <b>H</b> horn • <b>P</b> pause.<br><br>
  Hold <b>W</b> exactly when countdown hits <b>2</b> for a Rocket Start. Tail a rival to slipstream.
  Item boxes give missiles, bananas, shields, mushrooms and stars — racers at the back get stronger items.
  Finish top 3 to unlock the next track!</p>`);
$("drawerClose").onclick=()=>$("drawer").classList.add("hidden");
$("soundBtn").onclick=()=>{settings.music=!settings.music;saveSettings();refreshMenu();
  settings.music?startMusic():stopMusic();};
$("pauseBtn").onclick=()=>pauseGame(true);
$("resumeBtn").onclick=()=>pauseGame(false);
$("restartBtn").onclick=()=>startRace(state.raceMode);
$("quitBtn").onclick=toMenu;
$("againBtn").onclick=()=>startRace(state.raceMode);
$("menuBtn").onclick=toMenu;
$("nextMapBtn").onclick=()=>{meta.selectedMap=Math.min(THEMES.length-1,meta.selectedMap+1);
  saveMeta();buildTrack(meta.selectedMap);startRace("gp");};
$("reviveBtn").onclick=()=>{showScreen(null);$("hud").classList.add("hidden");
  toast("📸 Photo mode — press P or tap Menu when done",2600);
  const b=document.createElement("button");b.textContent="Main Menu";b.className="primary-btn photo-exit";
  b.onclick=()=>{b.remove();toMenu();};stage.appendChild(b);};
const submitBtnEl=$("submitBtn");
if(submitBtnEl)submitBtnEl.onclick=async()=>{
  const name=($("playerName").value||"Driver").slice(0,24);
  meta.playerName=name;saveMeta();$("submitStatus").textContent="Submitting…";
  const res=await api("leaderboard",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({name,score:Math.floor(state.score),distance:Math.round(player.total),
      map:THEMES[meta.selectedMap].name,coins:state.runCoins})});
  $("submitStatus").textContent=res?"✅ Score submitted!":"Offline — score saved on this device.";};
function cycleDriver(d){meta.garage.driver=(meta.garage.driver+d+DRIVERS.length)%DRIVERS.length;
  saveMeta();spawnHero();refreshMenu();}
function cycleTrack(d){let n=meta.selectedMap;
  do{n=(n+d+THEMES.length)%THEMES.length;}while(n>=meta.unlockedMaps);
  meta.selectedMap=n;saveMeta();buildTrack(n);spawnHero();refreshMenu();}
$("driverPrev").onclick=()=>cycleDriver(-1);$("driverNext").onclick=()=>cycleDriver(1);
$("trackPrev").onclick=()=>cycleTrack(-1);$("trackNext").onclick=()=>cycleTrack(1);

/* ---------- main loop ---------- */
let lastT=performance.now(),fpsEma=34,qualityTimer=0,hudTimer=0,mmTimer=0,frameCount=0,upStreak=0;
function frame(now){
  requestAnimationFrame(frame);
  const rawDt=(now-lastT)/1000;let dt=clamp(rawDt,0,0.1);lastT=now;
  if(rawDt>0)fpsEma=fpsEma*0.9+(1/Math.max(rawDt,0.001))*0.1;
  const t=now/1000;state.menuT=t;
  /* auto quality */
  if(settings.quality==="auto"){qualityTimer+=dt;
    if(qualityTimer>0.6){qualityTimer=0; // drop fast (<=1.2s to low), climb slow
      if(fpsEma<16&&qualityLevel>0){qualityLevel=0;upStreak=0;applyQuality();}
      else if(fpsEma<30&&qualityLevel>0){qualityLevel--;upStreak=0;applyQuality();}
      else if(fpsEma>55&&qualityLevel<2){if(++upStreak>=6){upStreak=0;qualityLevel++;applyQuality();}}
      else upStreak=0;}}
  if(state.mode==="countdown"){
    const prev=Math.ceil(state.countdown);state.countdown-=dt;
    const cur=Math.ceil(state.countdown);
    if(cur!==prev&&cur>0){announce(String(cur));sfx.count();}
    if(state.countdown<=0){state.mode="playing";announce("GO! 🏁",800);sfx.go();
      if(keys.w||keys.arrowup){state.boost=1.5;floatText("🚀 ROCKET START!","#53f5ff");}
      burst(playerKart.position.clone().setY(2.5),0xffc93c,36,8,7,0.9);}
    placeAll(dt,t);hudTimer+=dt;if(hudTimer>0.12){hudTimer=0;updateHUD();}
  }else if(state.mode==="playing"){
    state.time+=dt;
    if(state.comboTimer>0){state.comboTimer-=dt;if(state.comboTimer<=0)state.combo=1;}
    updatePlayer(dt);updateRivals(dt);placeAll(dt,t);
    hudTimer+=dt;if(hudTimer>0.1){hudTimer=0;updateHUD();}
  }else if(state.mode==="over"||state.mode==="paused"){
    placeAll(dt,t,true);
  }
  /* ambient animation */
  for(const c of (window.__cloudData||[])){c.x+=c.speed*dt;if(c.x>520)c.x=-520;}
  frameCount++;
  if(sunLight.castShadow&&frameCount%2===0)renderer.shadowMap.needsUpdate=true;
  if(frameCount%2===0)updatePickupMeshes(t,frameCount%12===0);
  updateParticles(dt);
  updateCamera(dt,t);
  if(frameCount%15===0)$("fpsText").textContent=Math.round(fpsEma)+" FPS";
  if(state.mode==="playing"||state.mode==="countdown"){
    mmTimer+=dt;if(mmTimer>0.28){mmTimer=0;drawMinimap();}}
  renderer.render(scene,camera);
}
function placeAll(dt,t,idle=false){
  if(playerKart)placeKart(playerKart,player.s,player.x,player.steer,
    idle?0:player.speed,dt,t*9,player.spinOut,player.drifting);
  for(const r of rivals){if(r.eliminated)continue;
    r.kart.visible=r.total>player.total-10; // never huge in the camera
    if(!r.kart.visible)continue;
    placeKart(r.kart,r.s,r.x,clamp((r.lane-r.x)*0.14,-1,1),idle?0:r.speed,dt,t*9+r.ph,r.spinOut,false);}
}

/* ---------- boot ---------- */
async function boot(){
  resize();applyQuality();
  const fill=$("loadingFill"),pct=$("loadingPct"),label=$("loadingStage");
  const steps=[
    ["Building the curved track…",()=>buildTrack(meta.selectedMap)],
    ["Inflating the karts…",()=>spawnHero()],
    ["Painting "+THEMES[meta.selectedMap].name+"…",()=>{}],
    ["Checking the cup standings…",async()=>{
      const h=await api("health");
      $("serverStatus").textContent=h?"Server online • Leaderboard + saves active":"Offline mode • Progress saved on this device";}],
    ["Ready, set…",()=>refreshMenu()]];
  for(let i=0;i<steps.length;i++){label.textContent=steps[i][0];
    try{await steps[i][1]();}catch(e){console.error(e);}
    const target=Math.round((i+1)/steps.length*100);
    fill.style.width=target+"%";pct.textContent=target+"%";
    await new Promise(r=>setTimeout(r,90));}
  label.textContent="Ready!";
  const enter=$("enterBtn");enter.classList.remove("hidden");
  let entered=false;
  const go=()=>{if(entered||state.mode!=="loading")return;entered=true;
    $("loadingScreen").classList.add("hidden");state.mode="menu";
    showScreen("menuScreen");refreshMenu();ensureAudio();if(settings.music)startMusic();};
  enter.onclick=go;setTimeout(go,2600);
  requestAnimationFrame(frame);
}
/* failsafe: loading must never stick */
setTimeout(()=>{try{const e=$("enterBtn");
  if(e&&state.mode==="loading"){e.classList.remove("hidden");
    $("loadingFill").style.width="100%";$("loadingPct").textContent="100%";}}catch{}},6000);
window.__kc={state,player,renderer,scene,get quality(){return qualityLevel;},get rivals(){return rivals;},startRace,trackLen:()=>trackLen};
boot();
