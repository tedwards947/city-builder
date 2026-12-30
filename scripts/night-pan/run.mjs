// Panning over a city at night: what a frame costs, and which lights are missing. Compare two checkouts with ROOT.
//   node scripts/night-pan/run.mjs pan <city.json> 1.5 0.75 3      per zoom: 15 and 45 px a frame, by day and at night
//   node scripts/night-pan/run.mjs drag <city.json> 1.5 40 30 out.png   a quick drag (zoom, px a frame, frames)
// <city.json> is an absolute path.   ROOT=<checkout>  the code measured (needs node_modules); default this one.   STEPS=[15] SECS=[0,645]  fewer cases (0 day, 645 night)
// DPR=1.5  map pixels per CSS pixel (the game uses 1.5 on a Retina Mac).   ISO=1  the lights alone, flushed before and after (lightsAll)
// NOOP=1  with ISO: the lights draw nothing. That is the floor: subtract it, the flush alone shows spikes of 6 to 8 ms.
// Numbers are [median, 95%, 99%, worst] ms. Every frame waits for the graphics card: compare runs, they are not frame rates.
import { launch, serve, open, sleep } from './cdp.mjs';
import { createServer } from 'vite';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT=process.env.ROOT??fileURLToPath(new URL('../..',import.meta.url)).replace(/\/$/,''), [mode,city,...a]=process.argv.slice(2);
const server=await createServer({root:ROOT,configFile:ROOT+'/vite.config.ts',logLevel:'error',server:{port:0,hmr:false,watch:null,fs:{strict:false}}}); await server.listen();
const url=`http://localhost:${server.httpServer.address().port}`;
const b=await launch();
try{
 const p=await open(b.port);
 await p.send('Page.navigate',{url:url+'/bench/frame.html?x'}); await sleep(300);
 await p.send('Page.navigate',{url:url+'/LICENSE'}); await sleep(500);
 await p.js(`(async()=>{
  document.documentElement.innerHTML='<body style="margin:0;background:#111"></body>';
  const [{Camera},{CanvasRenderer},{setClayLoadListener},{Scheduler},{createSystems},{loadBenchCity},D,PP,FL]=await Promise.all(['/src/render/Camera.ts','/src/render/CanvasRenderer.ts','/src/render/clay/ClaySprites.ts','/src/sim/Scheduler.ts','/src/sim/createSystems.ts','/src/bench/city.ts','/src/render/daylight.ts','/src/sim/people.ts','/src/render/clay/feelLook.ts'].map(u=>import(u)));
  const {world,label}=loadBenchCity(await (await fetch('/@fs${city}')).text());
  const s=new Scheduler(world,createSystems().systems); PP.settlePeople(world);{const M=PP.peopleMap(world),N=PP.FEELS.indexOf('nightlife');for(let q=0;q<M.feel.length;q++)if(false&&(${process.env.ALL?1:0}||Math.hypot((q%M.cols+.5)*M.size-(world.index.x0+world.index.x1)/2,(Math.floor(q/M.cols)+.5)*M.size-(world.index.y0+world.index.y1)/2)<18)){M.feel[q]=N;M.strength[q]=255}}FL.updateFeelLooks(world,()=>{});for(let k=0;k<20;k++)s.tick();
  const c=document.createElement('canvas');c.width=1440*${process.env.DPR||1.5};c.height=900*${process.env.DPR||1.5};c.style.cssText='width:1440px;height:900px';document.body.append(c);
  const r=new CanvasRenderer(c);r.ctx.setTransform(c.width/1440,0,0,c.width/1440,0,0);const cam=new Camera(1440,900);
  await new Promise(d=>{let t=setTimeout(d,3000);setClayLoadListener(()=>{clearTimeout(t);t=setTimeout(d,1000)})});setClayLoadListener(null);
  D.enableDaylight(true);const tiny=document.createElement('canvas');tiny.width=tiny.height=1;const tc=tiny.getContext('2d');
  let clock=1000;
  const T=window.T={FL,PP,world,r,cam,D,label,s,opt:{},render(){clock+=16;r.render(world,cam,{now:clock,...T.opt})},frame(){const t=performance.now();T.render();const cpu=performance.now()-t;tc.drawImage(c,0,0,1,1);tc.getImageData(0,0,1,1);return [cpu,performance.now()-t]},
   view(x,y,z){cam.zoom=z;cam.centerOnTile(x,y)},centre(z){const i=world.index;T.view((i.x0+i.x1)>>1,(i.y0+i.y1)>>1,z)},
   async settle(n=120){for(let k=0;k<n;k++){T.frame();if(k%20==0)await new Promise(r=>setTimeout(r,0))}}};
  const med=(v,q=.5)=>[...v].sort((a,b)=>a-b)[Math.floor(v.length*q)];
  // Panning into places not yet seen: the same path by day and at night, each with a renderer of its own and nothing cached.
  T.pan=async(z,step,sec)=>{const DPR=c.width/1440,R0=T.r;c.width=c.width;const r=new CanvasRenderer(c);r.ctx.setTransform(DPR,0,0,DPR,0,0);T.r=r;
   const go=()=>{clock+=16;r.render(world,cam,{now:clock})};D.holdDaylight(sec);const i=world.index,W=i.x1-i.x0,H=i.y1-i.y0;
   const span=Math.min(H*.7,step*110/16/z),y0=(i.y0+i.y1)/2-span/2,x=(i.x0+i.x1)/2-W*.12;T.view(x,y0,z);
   for(let k=0;k<150;k++){go();if(k%10==0){tc.drawImage(c,0,0,1,1);tc.getImageData(0,0,1,1);await new Promise(r=>setTimeout(r,0))}}
   const N=r.nightLights,part={lights:[],list:[],win:[],soft:[]};let cur=0,canv=0,canvPx=0;const was=N.draw;const why={},seen=new WeakSet(),dirty=new WeakMap();let F=0;const P=CanvasRenderingContext2D.prototype,DI=P.drawImage;
   if(${process.env.WHY?1:0}){for(const m of ['fillRect','clearRect','fill']){const o=P[m];P[m]=function(...q){dirty.set(this.canvas,F);return o.apply(this,q)}}
   P.drawImage=function(im,...q){if(this.canvas!==c)dirty.set(this.canvas,F);if(!inside)return DI.call(this,im,...q);const t=performance.now();DI.call(this,im,...q);const d=performance.now()-t;
    const kind=(this.canvas===c?'screen':this.canvas.width===64*6+2||this.canvas.width===64*4+2?'->soft':'->sheet')+' from '+(im.width)+(seen.has(im)?dirty.get(im)===F?' dirty':' old':' FIRST');seen.add(im);const w=why[kind]??=[0,0,0];w[0]++;w[1]+=d;w[2]=Math.max(w[2],d)}}
   let inside=false;const iso=[];N.draw=function(...a){F++;const fl=()=>{tc.drawImage(c,0,0,1,1);tc.getImageData(0,0,1,1)};if(${process.env.ISO?1:0})fl();inside=true;const t=performance.now();if(!${process.env.NOOP?1:0})was.apply(this,a);cur=performance.now()-t;inside=false;if(${process.env.ISO?1:0}){fl();iso.push(performance.now()-t)}};
   const ce=document.createElement.bind(document);document.createElement=(n)=>{if(n==='canvas')canv++;return ce(n)};
   const cpu=[],tot=[],li=[],heap=[];const n=Math.round(span*16*z/step);
   for(let k=0;k<n;k++){T.view(x,y0+(k+1)*step/16/z,z);cur=0;const h0=performance.memory.usedJSHeapSize;const t=performance.now();go();const a=performance.now()-t;tc.drawImage(c,0,0,1,1);tc.getImageData(0,0,1,1);cpu.push(a);tot.push(performance.now()-t);li.push(cur);heap.push(performance.memory.usedJSHeapSize-h0);await new Promise(r=>requestAnimationFrame(r))}
   document.createElement=ce;const f=x=>+x.toFixed(1);const st=v=>[f(med(v)),f(med(v,.95)),f(med(v,.99)),f(Math.max(...v))];let mb=0;if(N.shown)for(const q of [N.shown,N.next])if(q)for(const x of q.sheets.values())mb+=x.canvas.width**2*4e-6;for(const x of N.soft.values())mb+=x.canvas.width**2*4e-6;
   P.drawImage=DI;const g=heap.filter(x=>x>0);const res={zoom:z,step,night:sec>0,n,frameCpu:st(cpu),frameAll:st(tot),lights:st(li),lightsAll:iso.length?st(iso.slice(-n)):0,over16:tot.filter(x=>x>16.7).length,newCanvases:canv,lightsMB:f(mb),heapKBperFrame:f(med(g)/1024),gcDrops:heap.filter(x=>x<-1e6).length,why:Object.entries(why).sort((a,b)=>b[1][1]-a[1][1]).slice(0,9).map(([k,v])=>k+': n'+v[0]+' sum '+f(v[1])+' max '+f(v[2]))};
   N.sleep();r.structures.clear?.();r.chunks.clear?.();T.r=R0;return res};
 })()`);
 console.log(await p.js('T.label'), await p.js(`(()=>{const g=document.createElement('canvas').getContext('webgl');const e=g.getExtension('WEBGL_debug_renderer_info');return g.getParameter(e.UNMASKED_RENDERER_WEBGL)})()`));
 if(mode==='pan') for(const z of a) for(const step of JSON.parse(process.env.STEPS??'[15,45]')) for(const sec of JSON.parse(process.env.SECS??'[0,645]')) console.log(JSON.stringify(await p.js(`T.pan(${z},${step},${sec})`)));
 else if(mode==='drag'){const [z,step,frames,out]=a;await p.js(`(async()=>{T.centre(${z});T.D.holdDaylight(645);await T.settle(150)})()`);
  const r=await p.js(`(async()=>{const c=T.r.ctx.canvas,i=T.world.index,x=(i.x0+i.x1)/2,y=(i.y0+i.y1)/2,Z=${z};const shots=[],miss=[];const N=T.r.nightLights;const grab=()=>{const k=document.createElement('canvas');k.width=1080;k.height=675;k.getContext('2d').drawImage(c,0,0,1080,675);return k};
   const holes=()=>{const b=T.cam.visibleTileBounds(T.world.grid),cols=T.world.grid.chunkCols;let h=0,n=0;for(let cy=b.y0>>4;cy<=b.y1>>4;cy++)for(let cx=b.x0>>4;cx<=Math.min(cols-1,b.x1>>4);cx++){n++;const id=cy*cols+cx,q=N.shown,s=q.sheets.get(((cy/q.n)|0)*4096+((cx/q.n)|0));if(!s?.parts.has(id))h++}return h+'/'+n};
   for(let k=1;k<=${frames}+40;k++){const m=Math.min(k,${frames});T.view(x-m*${step}*.6/16/Z,y+m*${step}/16/Z,Z);T.render();miss.push(holes());if(k===${frames}||k===${frames}+4||k===${frames}+12||k===${frames}+40)shots.push(grab());await new Promise(r=>requestAnimationFrame(r))}
   const o=document.createElement('canvas');o.width=2160;o.height=1350;const g=o.getContext('2d');shots.forEach((s,i)=>g.drawImage(s,(i&1)*1080,(i>>1)*675));return {miss:miss.join(' '),png:o.toDataURL('image/png').slice(22)}})()`);console.log('chunks in view without lights, frame by frame:',r.miss);writeFileSync(out,Buffer.from(r.png,'base64'))}
 if(p.errors.length)console.log('ERRORS',p.errors.slice(0,3));
}finally{await b.close();await server.close();process.exit(0)}
