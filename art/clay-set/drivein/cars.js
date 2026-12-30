// Old cars for the drive-in and its yearly cruise (the owner's pick, 2026-12-29). Made-up shapes and colours: no real makes.
// Metres, nose along +x, wheels on y = 0. About 5 m long and 2.3 m wide: as broad as the game's own cars.
import { G } from '../fair/clay.js';
const CH='#dfe2e2',GL='#33424f',TY='#26272a',WH='#f0eadb';
/** A body from cross sections [x, half width, bottom, top, half width at the top]. */
const loft=(g,S,side,top=side)=>{for(let i=0;i+1<S.length;i++){const[a,aw,a0,a1,at]=S[i],[b,bw,b0,b1,bt]=S[i+1],am=a0+(a1-a0)*.72,bm=b0+(b1-b0)*.72;
  for(const s of[-1,1]){g.quad([a,a0,s*aw],[b,b0,s*bw],[b,bm,s*bw],[a,am,s*aw],side);g.quad([a,am,s*aw],[b,bm,s*bw],[b,b1,s*bt],[a,a1,s*at],top)}
  g.quad([a,a1,-at],[b,b1,-bt],[b,b1,bt],[a,a1,at],top)}
  for(const[k,[x,w,y0,y1,t]]of[[0,S[0]],[1,S.at(-1)]]){g.quad([x,y0,-w],[x,y0,w],[x,y1,t],[x,y1,-t],side)}};
const wheel=(g,x,z,r=.42,white=true)=>{const s=Math.sign(z);g.tube([x,r,z-.16],[x,r,z+.16],r,TY,12);if(s)g.tube([x,r,z+s*.13],[x,r,z+s*.19],r*.66,white?WH:'#8b8f94',10)};
const four=(g,f,b,w,r,white)=>{for(const s of[-1,1]){wheel(g,f,s*w,r,white);wheel(g,b,s*w,r,white)}};
const bumpers=(g,f,b,w)=>{g.box(f,0,.22,w*2,.26,CH,{y:.34});g.box(b,0,.22,w*2,.26,CH,{y:.34})};
const lamps=(g,x,z,y,c='#fff6d0')=>{for(const s of[-1,1])g.ball(x,y,s*z,.2,c,{n:7,m:4})};
const glass=(g,x0,x1,w,y0,y1,roof,o=.42)=>{loft(g,[[x0,w,y0,y0+.05,w],[x0+o,w,y0,y1,w*.86],[x1-o*1.25,w,y0,y1,w*.86],[x1,w,y0,y0+.05,w]],GL);loft(g,[[x0+o*.75,w*.86,y1-.04,y1+.1,w*.8],[x1-o*1.1,w*.86,y1-.04,y1+.1,w*.8]],roof)};
const head=(g,x,z,y,c,hair)=>{g.ball(x,y,z,.34,c,{n:7,m:4});g.ball(x-.06,y+.1,z,.35,hair,{n:7,m:3,half:1})};
export const CARS={
  /** Long and low, two-tone, tail fins past the boot with red lights. */
  fins(g,c='#4fb0ad',c2=WH){loft(g,[[-2.5,1.0,.4,.92,.9],[-2.1,1.14,.32,1.0,1.02],[1.9,1.14,.32,1.0,1.0],[2.5,1.02,.4,.86,.9]],c);
    g.box(-.1,0,4.2,2.33,.2,c2,{y:.62});four(g,1.55,-1.5,1.04,.4);glass(g,-1.35,1.0,.98,.98,1.5,c2,.5);
    for(const s of[-1,1]){const z=s*1.02,k=.13;for(const q of[-k,k])g.tri([-.6,1,z+q],[-3.05,1.62,z+q],[-2.6,.7,z+q],c);g.quad([-.6,1,z-k],[-.6,1,z+k],[-3.05,1.62,z+k],[-3.05,1.62,z-k],c2);g.quad([-3.05,1.62,z-k],[-3.05,1.62,z+k],[-2.6,.7,z+k],[-2.6,.7,z-k],'#d3352c');g.ball(-2.95,1.35,z,.2,'#e8392e',{n:6,m:4})}
    bumpers(g,2.58,-2.62,1.02);lamps(g,2.45,.78,.76)},
  /** A wagon with a timber body, a long pale roof and a surfboard on it. */
  woodie(g,c='#35614c'){const W='#b9824a',D='#7c4f29';loft(g,[[.5,1.0,.35,1.12,.86],[1.7,.98,.35,1.08,.8],[2.45,.86,.4,.92,.66]],c);
    g.box(-1.0,0,3.1,2.16,.85,W,{y:.36});for(const x of[-2.5,-1.55,-.6,.42])g.box(x,0,.17,2.24,.86,D,{y:.36});for(const y of[.4,1.12])g.box(-1.0,0,3.1,2.22,.12,D,{y});
    g.box(-.95,0,2.9,1.96,.56,GL,{y:1.2});for(const x of[-2.35,-1.4,-.5])g.box(x,0,.14,2.0,.56,D,{y:1.2});g.box(-1.0,0,3.3,2.1,.14,'#efe3c6',{y:1.76});
    loft(g,[[-2.7,.1,1.96,2.04,.08],[-2.1,.34,1.96,2.06,.3],[.1,.36,1.96,2.06,.32],[.85,.06,1.96,2.04,.04]],'#f0b83c');g.box(-.95,0,3.2,.12,.05,'#c8453c',{y:2.05});
    four(g,1.6,-1.7,1.0,.42);bumpers(g,2.55,-2.72,.95);lamps(g,2.4,.72,.86)},
  /** Open wheels, huge at the back, a chrome engine in the open, a bright body and flames down a long nose. */
  rod(g,c='#f07a22',c2=WH){const Y='#ffd84f';loft(g,[[-2.1,.74,.42,1.05,.62],[-1.6,.94,.4,1.22,.84],[.1,.9,.4,1.16,.78]],c);loft(g,[[.1,.64,.42,.98,.56],[2.1,.5,.45,.86,.44]],c);
    for(const s of[-1,1]){g.tri([2.1,.9,s*.46],[-.3,1.25,s*.8],[.5,1.06,s*.12],Y);g.box(2.12,0,.14,.9,.44,CH,{y:.44})}
    g.box(.85,0,1,.8,.55,'#cfd4d6',{y:.88});for(const s of[-1,1])for(let k=0;k<3;k++)g.tube([.55+k*.3,1.2,s*.36],[.35+k*.3,.8,s*1.02],.09,'#eef0f0',5);g.box(.85,0,.5,.5,.3,'#2f3338',{y:1.42});
    glass(g,-1.55,.15,.78,1.14,1.62,c2,.26);for(const s of[-1,1]){g.tube([-1.35,.66,s*.92],[-1.35,.66,s*1.5],.66,TY,14);g.tube([-1.35,.66,s*1.48],[-1.35,.66,s*1.54],.4,WH,12);g.tube([1.75,.4,s*.84],[1.75,.4,s*1.12],.4,TY,12);g.tube([1.75,.4,s*1.1],[1.75,.4,s*1.15],.24,WH,10)}
    g.tube([1.75,.4,-.86],[1.75,.4,.86],.08,CH,5);lamps(g,2.0,.62,.9)},
  /** A round-nosed pickup with fat wings and a timber bed. */
  pickup(g,c='#c65b43'){const W='#b58450';loft(g,[[.1,.72,.4,1.16,.6],[1.6,.66,.4,1.1,.5],[2.35,.5,.42,.92,.36]],c);for(const s of[-1,1]){g.ball(1.55,.5,s*.86,.58,c,{n:10,m:5,sx:1.25,sz:.62,sy:.9});g.ball(-1.6,.5,s*.98,.58,c,{n:10,m:5,sx:1.2,sz:.46,sy:.9})}
    loft(g,[[-.85,.92,.4,1.25,.86],[.35,.92,.4,1.25,.84]],c);glass(g,-.8,.5,.84,1.24,1.72,c,.22);
    g.box(-1.75,0,1.8,1.84,.4,W,{y:.45,top:'#c99b62'});for(const z of[-.55,-.18,.18,.55])g.box(-1.75,z,1.8,.07,.03,'#8a6038',{y:.85});for(const s of[-1,1])g.box(-1.75,s*.92,1.85,.14,.72,c,{y:.45});g.box(-2.62,0,.14,1.9,.7,c,{y:.45});
    four(g,1.55,-1.6,.98,.43);bumpers(g,2.48,-2.78,.88);lamps(g,2.1,.8,.92)},
  /** Its roof down: pale seats, two people, a red body with a white flash. */
  open(g,c='#cc3f3a'){loft(g,[[-2.5,.98,.4,.95,.86],[-2.1,1.12,.32,1.04,1.0],[1.8,1.12,.32,1.02,.98],[2.5,.98,.4,.86,.84]],c);for(const s of[-1,1])g.box(-.3,s*1.13,3.4,.06,.18,WH,{y:.66});
    g.box(-.45,0,2.3,1.72,.05,'#6d2a26',{y:1.02});g.box(-.35,0,.5,1.6,.34,'#f3e6cc',{y:1.02});g.box(-1.35,0,.5,1.6,.36,'#f3e6cc',{y:1.02});g.box(-1.85,0,.5,1.8,.28,WH,{y:1.02});g.quad([.75,1.02,-.95],[.75,1.02,.95],[.45,1.5,.84],[.45,1.5,-.84],'#a9c6cf');g.tube([.45,1.5,-.86],[.45,1.5,.86],.05,CH,5);
    head(g,-.2,.42,1.72,'#e8b993','#5b3a24');head(g,-.2,-.42,1.72,'#8c5f42','#26211f');four(g,1.5,-1.5,1.03,.4);bumpers(g,2.58,-2.58,1.0);lamps(g,2.42,.76,.78)},
  /** An older one: a narrow pale body between four fat bright wings, joined by running boards; a trunk on the back. */
  round(g,c='#f3e6c4',c2='#cf3b32'){loft(g,[[.2,.66,.4,1.2,.54],[1.6,.54,.4,1.1,.4],[2.2,.42,.42,1.0,.3]],c);loft(g,[[-1.9,.72,.42,1.1,.6],[-1.5,.82,.4,1.24,.72],[.4,.82,.4,1.26,.74]],c);g.box(2.24,0,.12,.72,.62,CH,{y:.42});
    for(const s of[-1,1]){g.ball(1.55,.5,s*.92,.66,c2,{n:12,m:5,sx:1.35,sz:.62,sy:.9});g.ball(-1.45,.5,s*.96,.66,c2,{n:12,m:5,sx:1.35,sz:.58,sy:.9});g.box(.05,s*1.0,2.0,.4,.14,c2,{y:.36})}
    loft(g,[[-1.6,.7,1.2,1.26,.66],[-1.3,.7,1.2,1.74,.62],[.15,.7,1.2,1.74,.62],[.42,.7,1.2,1.26,.66]],GL);g.box(-.6,0,1.75,1.36,.14,c2,{y:1.72});g.box(-2.2,0,.55,1.1,.6,'#8a5a34',{y:.62});
    four(g,1.55,-1.5,1.12,.44);bumpers(g,2.6,-2.62,.8);lamps(g,2.1,.62,1.08,'#fff2b8')},
  /** The lowrider: long, wide and hardly off the ground, candy paint with a paler flash, gold pinstripes, whitewalls. */
  low(g,c='#c4207c',c2='#f3a6d0'){const Au='#f1c75a';loft(g,[[-3.0,1.04,.2,.78,.96],[-2.6,1.2,.16,.84,1.1],[2.3,1.2,.16,.82,1.08],[2.95,1.08,.22,.7,.98]],c);
    for(const s of[-1,1]){g.box(-.1,s*1.21,4.9,.05,.2,c2,{y:.42});g.box(1.75,s*.62,1.9,.1,.03,Au,{y:.83});g.box(-2.2,s*.62,1.1,.1,.03,Au,{y:.84})}g.box(1.75,0,1.7,.62,.04,c2,{y:.83});g.box(-2.25,0,.9,.62,.04,c2,{y:.84});
    glass(g,-1.65,.85,1.04,.82,1.26,WH,.5);for(const s of[-1,1]){wheel(g,1.8,s*1.12,.4);wheel(g,-1.75,s*1.12,.4)}bumpers(g,3.05,-3.1,1.08);lamps(g,2.92,.8,.6);for(const s of[-1,1])g.ball(-3.02,.62,s*.8,.17,'#e8392e',{n:6,m:4})},
};
/** What drives about: each shape in two or three paints. */
export const LOOKS=[['fins','#19b5b0','#fff6e2'],['open','#e0362f'],['rod','#f07a22','#fff6e2'],['woodie','#2f7a55'],['fins','#f2719a','#fff6e2'],['round','#f6e8c2','#d23a30'],['pickup','#e9b92c'],['open','#3f93dc'],['fins','#f4c430','#fff6e2'],['round','#fff3da','#2f79c2'],['woodie','#b8392f'],['pickup','#35a88a'],['rod','#7a48c0','#fff6e2']];
export const car=(g,k,x,z,rot)=>{const[n,...c]=LOOKS[k%LOOKS.length];g.at(x,z,rot,()=>CARS[n](g,...c))};
/** The cruise's atlas: cells CELL tiles wide, 16 headings a row, clockwise from east. */
export const HEADS=16,CELL=.625,LIFTS=8,LIFT=32,ROWS=LOOKS.length+2;
/** A row for each look; the lowrider level, all headings; then its nose coming up in LIFTS steps to LIFT degrees, heading east
 *  and then west (it hops nowhere else). It tips about its back wheels, which stay down. */
export const atlas=()=>{const g=new G,at=(c,r)=>[(c+.5)*CELL*17,(r+.56)*CELL*17];LOOKS.forEach((_,r)=>{for(let h=0;h<HEADS;h++)car(g,r,...at(h,r),h/HEADS*Math.PI*2)});
  const t=new G;CARS.low(t);const low=(c,r,q,a)=>{const C=Math.cos(a),S=Math.sin(a),px=-1.75,py=.4,k=Math.cos(q),s=Math.sin(q),[ox,oz]=at(c,r);for(let i=0;i<t.p.length;i+=3){const x=t.p[i]-px,y=t.p[i+1]-py,X=px+x*C-y*S,Y=py+x*S+y*C,Z=t.p[i+2],nx=t.n[i]*C-t.n[i+1]*S,ny=t.n[i]*S+t.n[i+1]*C,nz=t.n[i+2];g.p.push(ox+k*X-s*Z,Y,oz+s*X+k*Z);g.n.push(k*nx-s*nz,ny,s*nx+k*nz);g.c.push(t.c[i],t.c[i+1],t.c[i+2])}g.t.push(...t.t)};
  for(let h=0;h<HEADS;h++)low(h,LOOKS.length,h/HEADS*Math.PI*2,0);for(let d=0;d<2;d++)for(let v=1;v<=LIFTS;v++)low(d*LIFTS+v-1,LOOKS.length+1,d*Math.PI,v/LIFTS*LIFT*Math.PI/180);return g};
