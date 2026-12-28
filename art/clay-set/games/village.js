// The Herculean Games' athletes' village, 8×6 (the owner's pick K, 2026-12-25): six stepped blocks of flats either side of
// a colonnaded walk, down to a round of steps with a fountain.
// `games` the athletes' homes: banners, flags, tents and a bronze fire bowl over the fountain; `home` what the city keeps: a neighborhood with roof gardens,
// shops, a playground and a market; `empty` built and waiting for its Games: nothing hung or pitched, and a plain fountain for the fire bowl. Metres from the plot's north-west corner.
import { G, paint, CROWD_A, CROWD_B } from '../fair/clay.js';
import { M, M2, CR, GOLD, RED, BLU, GR, PAVE, RIM } from './calm.js';
import { q, arch, wreath, cypress, pave } from './parts.js';

/** Where things stand, for the parts the game draws moving (src/render/clay/villageArt.ts). */
export const PLACE={walk:{x0:63,x1:73,z0:8,z1:72},paths:[27.5,51.5],fountain:{x:68,z:84,r:5},fire:{x:68,z:84,y:9.1,r:3.3},flags:[9,15.5,22,28.5,35,101,107.5,114,120.5,127],flagZ:82,flagH:9};
const WALL=['#dcd0b8','#d2bd98','#c9cabf'],PANE='#5b7487',TEAL='#3b807c',ORG='#cf7f3f',LAWN='#6aa64a',SHIRTS=['#d8483e','#3f78c4','#f2c53d','#f4f0e6','#5aa35a','#8e5aa8','#e98a3a'],SKIN=['#e8b993','#8c5f42','#c99069'];
const W=50,BAYS=12,B=W/BAYS,F=3;

/** Somebody on a terrace, seen over its parapet. */
const neighbour=(g,x,y,z)=>{const t=g.tag;g.tag=g.rnd()<.6?CROWD_A:CROWD_B;g.box(x,z,.85,.6,1.5,SHIRTS[g.rnd()*7|0],{y});g.ball(x,y+1.9,z,.42,SKIN[g.rnd()*3|0],{n:6,m:4});g.tag=t};
/** One block: six floors, each set back 1.7 m from the one below, so every flat has a terrace on its neighbour's roof. */
const block=(g,x,z,home,i,empty)=>{const c=WALL[i%3],back=z-6.5,team=[RED,BLU,GOLD,TEAL,'#7d5a94',ORG];
  for(let k=0;k<6;k++){const d=13-k*1.75,y=k*F,front=back+d,X=j=>x-W/2+B*(j+.5);
    g.box(x,back+d/2,W,d,F,c,{y,top:home&&k<5?'#8f9c72':PAVE});
    for(let j=0;j<BAYS;j++){const px=X(j);
      if(k==0){if(home){q(g,px,.25,front+.05,B*.8,2.3,j%4==3?'#6d6256':'#56707f');const a=[RED,TEAL,GOLD,BLU,ORG][(j+i*2)%5];if(j%4!=3)g.quad([px-B*.44,2.7,front],[px+B*.44,2.7,front],[px+B*.44,2.1,front+1.3],[px-B*.44,2.1,front+1.3],a)}else arch(g,px,.1,front+.05,B*.62,2.6,'#6d6256')}
      else{q(g,px,y+.15,front+.05,2.5,2.25,CR);q(g,px,y+.15,front+.08,2.1,2.05,PANE);q(g,px,y+.15,front+.1,.16,2.05,CR);
        if(home&&(j*5+k*3+i)%7<2){const a=[ORG,TEAL,RED][(j+k)%3];g.quad([px-1.6,y+2.7,front],[px+1.6,y+2.7,front],[px+1.6,y+2.2,front+1.1],[px-1.6,y+2.2,front+1.1],a)}}
      // walls between the terraces, two flats to a wall
      if(k&&j%2==0)g.box(x-W/2+B*j+(j?0:.15),front+.75,.3,1.5,2.2,c,{y})}
    if(k<5){const e=front-.18;g.box(x,e,W,.36,.85,c,{y:y+F,top:M2});
      if(home)for(let j=0;j<BAYS*2;j++){const px=x-W/2+B/2*(j+.5),r=(j*7+k*5+i*3)%9;if(r>6)continue;g.ball(px,y+F+1.05,e,.62,r==2?'#c9637c':r==5?'#d3a24a':['#4f8a45','#5f9c45','#6fa652'][r%3],{n:6,m:4,sy:.8})}
      else if(!empty)for(let j=1;j<BAYS;j+=3)if((j+k*2+i)%4<2){const px=X(j)+B/2;q(g,px,y+F-2.2,front+.12,2.5,3.05,team[(j+k+i)%6]);q(g,px,y+F-1.1,front+.14,2.5,.75,CR)}
      for(let j=0;j<BAYS;j++)if(g.rnd()<(home?.1:.3))neighbour(g,X(j)+(g.rnd()-.5)*2,y+F,front-1)}
    else{g.box(x,back+d-.15,W,.3,.6,c,{y:y+F,top:M2});g.box(x,back+.15,W,.3,.6,c,{y:y+F,top:M2})}}
  // the roof: stair heads; then gardens and pergolas, or panels on the bare roof
  const y=6*F;for(const s of[-1,1])g.box(x+s*15,back+1.6,5,2.4,2,c,{y,top:M2});
  if(home){g.box(x,back+2.1,22,3,.25,LAWN,{y});for(let k=0;k<6;k++)g.ball(x-9+k*3.6,y+.9,back+1.6,.95,'#4f8a45',{n:7,m:4});for(const s of[-1,1])for(let k=0;k<5;k++)g.box(x+s*22+(k-2)*.9,back+2.1,.25,2.8,.2,'#a5805a',{y:y+2})}
  else for(let k=0;k<6;k++)g.box(x-9+k*3.6,back+2.1,2.6,2,.3,'#4a6076',{y:y+.3})};
/** The covered walks either side of the middle: a row of columns and a flat stone roof. */
const colonnade=(g,x)=>{for(let i=0;i<13;i++){const z=8+i*5.35;g.box(x,z,1.7,1.7,.4,M);g.cyl(x,z,.55,5.2,M,{y:.4,r1:.48,n:9});g.box(x,z,1.7,1.7,.5,M,{y:5.6})}g.box(x,40.1,2.6,67,.9,M,{y:6.1,top:M2})};
const car=(g,x,z,c)=>{g.box(x,z,1.8,4.3,.85,c,{y:.3});g.box(x,z+.2,1.6,2.3,.65,'#46525e',{y:1.15,top:c})};
export const MODEL={games:()=>make(false),home:()=>make(true),empty:()=>make(false,true)};
function make(home,empty=false){const g=new G,p=paint(8,6,GR);g.front=1;
  pave(p,60,3,16,80,PAVE);for(const z of[24,48,72])pave(p,4,z,128,7,PAVE);for(const x of[45.5,84.5])pave(p,x,74,6,26.5,PAVE);p.disc(68,86,17.4,PAVE);p.rect(60,72,16,8,PAVE);
  let i=0;for(const z of[15,39,63])for(const x of[31,105])block(g,x,z,home,i++,empty);
  colonnade(g,59.4);colonnade(g,76.6);
  // the round of steps, open to the walk, and the fountain in it
  for(let k=0;k<5;k++)g.lathe(68,PLACE.fountain.z-1,[[17.6-k*1.8,0],[17.6-k*1.8,2.6-k*.5],[15.8-k*1.8,2.6-k*.5],[15.8-k*1.8,0]],32,k%2?M:M2,{a0:.12,a1:Math.PI-.12});
  const f=PLACE.fountain;g.cyl(f.x,f.z,f.r,.9,RIM,{n:26,top:'#468ba8'});g.lathe(f.x,f.z,[[f.r,.9],[f.r,1.15],[f.r-.7,1.15],[f.r-.7,.9]],26,CR);
  if(home||empty){g.cyl(f.x,f.z,.8,2.4,M,{y:.5,n:10});g.lathe(f.x,f.z,[[.4,2.7],[2,3.3],[2.1,3.6]],14,M2);g.cyl(f.x,f.z,1.9,.1,'#5f9fb8',{y:3.45,n:14})}
  // the Games' fire: a bronze bowl on a column standing in the water (the flames are drawn live)
  else{const b=PLACE.fire;g.cyl(b.x,b.z,1.7,.9,M,{y:.6,n:16});g.cyl(b.x,b.z,1.05,4.6,M,{y:1.5,r1:.85,n:14});g.cyl(b.x,b.z,1.5,.5,M,{y:6.1,n:16});g.lathe(b.x,b.z,[[.9,6.6],[2.5,7.5],[b.r,8.8],[b.r+.15,b.y],[b.r-.3,b.y]],24,'#a9713a');g.cyl(b.x,b.z,b.r-.3,.1,'#5a3820',{y:b.y-.25,n:24})}
  for(const x of[5,56.7,79.3,131])for(const z of[27.5,51.5])cypress(g,x,z,.62);
  if(home){
    for(const z of[27.5,51.5,76])for(const x of[11,19,27,35,43,88,96,104,112,120])g.tree(x+(z>70?2:0),z-1.6,.55);for(let k=0;k<5;k++)g.tree(68,13+k*13,.62);
    // left: the playground and lawn; right: parking and the market
    p.rect(10,84,18,12,'#cf9f62');g.box(14.5,88,2.4,2.4,2.8,RED);g.lathe(14.5,88,[[2.2,2.8],[0,4.6]],4,BLU,{a0:.785,a1:7.07});g.tube([15.6,2.6,88],[20,.3,88.6],.55,GOLD);for(const s of[-1,1])g.tube([23.5+s*1.8,0,92],[23.5,3.2,92],.12,TEAL);for(const s of[-1,1])g.tube([23.5+s*1.8,0,94.6],[23.5,3.2,94.6],.12,TEAL);g.tube([23.5,3.2,92],[23.5,3.2,94.6],.12,TEAL);g.box(12.6,93.4,3,.35,.3,BLU,{y:.7});
    for(const[x,z]of[[33,85],[40,83],[34,96],[41,95],[6,98],[6,84]])g.tree(x,z,.85);
    p.rect(95,82.5,34,6,'#7f8488');for(let k=0;k<=12;k++)p.line([[95+k*2.83,82.5],[95+k*2.83,88.5]],'#d9d9d2',.2);for(let k=0;k<12;k++)if(g.rnd()<.72)car(g,96.4+k*2.83,85.6,[RED,BLU,'#d9d8d2','#3a3d42',GOLD,TEAL][g.rnd()*6|0]);
    for(let k=0;k<5;k++)g.stall(98+k*6.4,95.5,[RED,TEAL,GOLD,BLU,ORG][k],CR,0);for(const x of[93,131])g.tree(x,97,.85);
    g.crowd(112,98.8,30,2,16);g.crowd(18,90,16,10,9);g.crowd(68,90,16,6,9);g.crowd(31,27.6,46,3,7);g.crowd(105,51.6,46,3,7);g.crowd(68,40,8,60,10)}
  else for(const x of PLACE.flags)g.tube([x,0,PLACE.flagZ],[x,PLACE.flagH,PLACE.flagZ],.13,CR);
  if(!home&&!empty){
    for(let k=0;k<5;k++){g.tent(10+k*7.6,93,3.2,2.4,3,[RED,BLU,RED,BLU,RED][k],CR,10);g.tent(96+k*7.6,93,3.2,2.4,3,[GOLD,BLU,GOLD,BLU,GOLD][k],CR,10)}
    for(const s of[-1,1])for(let k=0;k<3;k++){const x=68+s*4.4,z=18+k*22;g.tube([x,0,z],[x,6.4,z],.15,CR);g.quad([x,6.2,z],[x+1.9,6.2,z],[x+1.9,2.4,z],[x,2.4,z],[BLU,GOLD,RED][k]);wreath(g,x+.95,4.6,z+.06,.6,GOLD)}
    g.crowd(68,40,9,62,46);g.crowd(68,51.6,122,4.4,44);g.crowd(68,27.6,122,4.4,30);g.crowd(25,87.4,36,3,22);g.crowd(111,87.4,36,3,22);g.crowd(68,93,20,6,22)}
  return[g,p]}
