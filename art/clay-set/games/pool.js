// The Herculean Games' aquatics center, 5×4 (the owner's pick D, 2026-12-25): an open court of pools in a colonnade.
// `race` the Games: eight lanes, a stand full of people, a diving pool; `public` what the city keeps: loungers and umbrellas.
// Metres from the plot's north-west corner.
import { G, paint, CROWD_A, CROWD_B } from '../fair/clay.js';
import { q, arch, wreath, banner, cypress, pave } from './parts.js';

/** Where things stand, for the parts the game draws moving (src/render/clay/poolArt.ts). `tower`: the diving boards' tips. */
export const PLACE={race:{x:10,z:25,w:50,d:18.4,lanes:8},dive:{x:62.5,z:25,w:12.5,d:17},tower:{x:71.6,z:30,y:[3.6,6.8,10]}};
// Its own quieter stone, roofs and water (the owner: a bit too bright beside the rest of the map, above all zoomed out).
const M='#ddd4c1',M2='#bfb49d',CR='#e4dbc7',GOLD='#cfa23c',RED='#b8483f',BLU='#41699f',GR='#5f9c45',PAVE='#bdb4a2',RIM='#d5cdbb',TER='#a8674a',TER2='#9c5e43',DK='#4b5560',W1='#2b6482',W2='#468ba8',SHIRTS=['#d8483e','#3f78c4','#f2c53d','#f4f0e6','#5aa35a','#8e5aa8','#e98a3a'],SKIN=['#e8b993','#8c5f42','#c99069'];

const col=(g,x,z,h,r=.7,y=0)=>{g.box(x,z,r*2.7,r*2.7,.5,M,{y});g.cyl(x,z,r,h-1.2,M,{y:y+.5,r1:r*.86,n:10});g.box(x,z,r*2.8,r*2.8,.7,M,{y:y+h-.7})};
const colsX=(g,x0,x1,z,n,h,r)=>{for(let i=0;i<n;i++)col(g,x0+(x1-x0)*i/(n-1),z,h,r)};
/** A tiled walk roof with a ridge, along x or z. */
const roof=(g,x,z,w,d,y)=>g.gable(x,z,Math.max(w,d),Math.min(w,d),.5,1.3,M,[TER,TER2],{y,eave:.4,end:TER,stripes:Math.round(Math.max(w,d)/1.1),rot:d>w?Math.PI/2:0});
const statue=(g,x,z,h=3)=>{g.box(x,z,2,2,h*.8,M);g.cyl(x,z,.6,2.3,GOLD,{y:h*.8,r1:.45,n:8});g.ball(x,h*.8+2.8,z,.5,GOLD);g.box(x,z+.3,1.7,.5,.4,GOLD,{y:h*.8+1.6})};
/** Water in a marble rim: deeper blue under the near edge's shade, tiles showing through. */
const basin=(p,{x,z,w,d},shallow)=>{const c=p.x;p.rect(x-1.5,z-1.5,w+3,d+3,RIM);p.rect(x-.35,z-.35,w+.7,d+.7,'#a3b2b3');const f=c.createLinearGradient(x,0,x+w,0);f.addColorStop(0,shallow?'#74afbd':W2);f.addColorStop(1,shallow?'#468ba8':W2);p.rect(x,z,w,d,f);
  c.strokeStyle='rgba(255,255,255,.10)';c.lineWidth=.14;for(let i=1.6;i<w;i+=1.6){c.beginPath();c.moveTo(x+i,z);c.lineTo(x+i,z+d);c.stroke()}for(let i=1.6;i<d;i+=1.6){c.beginPath();c.moveTo(x,z+i);c.lineTo(x+w,z+i);c.stroke()}p.rect(x,z,w,.9,W1)};
const lanes=(g,p)=>{const{x,z,w,d,lanes:n}=PLACE.race,L=d/n;for(let i=0;i<n;i++){p.line([[x+2.5,z+L*(i+.5)],[x+w-2.5,z+L*(i+.5)]],'rgba(24,84,140,.38)',.45);g.box(x-.9,z+L*(i+.5),1.1,1.2,.8,CR,{top:'#e8e2d2'});g.box(x-.9,z+L*(i+.5),1.12,.5,.82,BLU)}
  for(let i=1;i<n;i++){for(let k=0;k<w;k+=1){p.rect(x+k,z+L*i-.17,.62,.34,i%2?'#bf5a4e':'#e6dfcf')}}for(const e of[5,w-5])for(let i=0;i<n;i++)p.rect(x+e-.12,z+L*i+.4,.24,L-.8,'rgba(255,255,255,.16)')};
/** The stand behind the pool: six steps with people on them. */
const stand=(g)=>{const x=35,w=48,z=22.2;for(let i=0;i<6;i++){const zz=z-(i*1.55+.75),h=.9+i*.95;g.box(x,zz,w,1.55,h,i%2?M:M2);for(const s of[-12,0,12])g.box(x+s,zz+.1,1.2,1.5,h+.02,'#aca18a');
  const t=g.tag;for(let k=0;k<w/1.2;k++){const px=x-w/2+k*1.2+.6;if([-12,0,12].some(s=>Math.abs(px-x-s)<1)||g.rnd()>.8)continue;g.tag=g.rnd()<.6?CROWD_A:CROWD_B;g.box(px,zz,.85,.75,1.05,SHIRTS[g.rnd()*7|0],{y:h});g.ball(px,h+1.42,zz,.4,SKIN[g.rnd()*3|0],{n:6,m:4})}g.tag=t}
  g.box(x,z-9.7,w,.4,7.4,M)};
const tower=(g)=>{const{x,z,y}=PLACE.tower,X=77.4;for(const s of[-1.1,1.1])g.box(X+.9,z+s,.7,.7,11.4,CR);g.box(X-.9,z,.6,2.4,10,CR);y.forEach((h,i)=>{g.box((x+X+1.2)/2,z,X+1.2-x,1.3,.4,'#8f979e',{y:h-.4,top:'#e6dfcf'})});for(let k=0;k<12;k++)g.box(X+.9,z,.6,2,.18,'#b9b2a2',{y:.8*k+.4})};
const colonnade=(g)=>{for(const x of[4,81]){for(let i=0;i<11;i++)col(g,x,7+i*4.7,6.6);roof(g,x,30.5,3.8,53,6.6)}colsX(g,8,77,5.2,15,7.4,.7);roof(g,42.5,5.2,80,4,7.4);
  for(const s of[-1,1]){colsX(g,42.5+s*15.5,42.5+s*37.5,56.6,6,5.6,.62);roof(g,42.5+s*27,56.6,27,3.8,5.6)}};
/** The entrance: a temple front, low enough to leave the water in sight. */
const front=(g,games)=>{const x=42.5,y=1.2;g.box(x,56,24,5,6.6,M,{top:M2});for(let i=0;i<3;i++)g.box(x,60.2,27-i*1.6,8.4-i*1.6,.4,i%2?M:M2,{y:i*.4});for(let i=0;i<6;i++)col(g,x-10.4+i*4.16,62.2,6,.8,y);
  g.box(x,60,24,6,1.3,M,{y:y+6});g.gable(x,60,6,24,.1,3.6,M,[TER,TER2],{rot:Math.PI/2,stripes:7,y:y+7.3,eave:.5,end:M});q(g,x,y+6.3,63.06,22,.65,games?GOLD:'#5f9fb8');if(games)wreath(g,x,y+8.6,63.62,.9);for(const s of[-8,0,8])arch(g,x+s,y,58.56,3.6,5,DK)};
const lounger=(g,x,z,c)=>{g.box(x,z,1,2.6,.5,c);g.box(x,z-1.3,1,.8,1.1,c)};
const umbrella=(g,x,z,a)=>{g.tube([x,0,z],[x,3.4,z],.12,'#e8e0cc',5);g.lathe(x,z,[[2.1,2.7],[0,3.9]],8,i=>i%2?a:CR)};
const base=(games)=>{const g=new G,p=paint(5,4,GR);g.front=1;pave(p,1.5,1.5,82,65,PAVE);const{race,dive}=PLACE;
  basin(p,race,!games);basin(p,dive);colonnade(g);tower(g);front(g,games);
  statue(g,23,62.6);statue(g,62,62.6);for(const x of[7,13.5,71.5,78])cypress(g,x,62.6,.85);return[g,p]};
export const MODEL={
  race(){const[g,p]=base(true);lanes(g,p);stand(g);
    // the podium, the judges by the diving pool, people round the water
    for(const[a,h,c]of[[0,1.5,GOLD],[-2.2,1.1,'#cfd5da'],[2.2,.8,'#b9743f']])g.box(68.5+a,18,2.1,2,h,M,{top:c});
    for(let i=0;i<4;i++)g.box(20+i*2.6,48.4,2.3,1.1,1,BLU,{top:CR});
    g.crowd(35,49.6,44,2.4,26);g.crowd(70,46.6,12,3,9);g.crowd(70,12.5,14,5,14);g.crowd(42.5,65.2,30,1.8,26);
    for(const[x,c]of[[28,BLU],[33,GOLD],[50,GOLD],[55,BLU]])banner(g,x,65.6,c,7);return[g,p]},
  public(){const[g,p]=base(false);const{race}=PLACE;p.x.setLineDash([]);for(const k of[1/3,2/3])for(let i=0;i<race.w*.55;i+=1)p.rect(race.x+race.w*.45+i,race.z+race.d*k-.17,.62,.34,'#e6dfcf');
    // lawn, loungers and umbrellas where the stand was; a slide into the shallow end
    p.rect(9,9.5,53,12.5,'#6aa64a');let i=0;for(const z of[12.4,18])for(let x=12;x<60;x+=6){const c=[RED,'#2f8f8a',GOLD,BLU][i++%4];umbrella(g,x+1.6,z-1.2,c);for(const s of[0,3.2])lounger(g,x+s,z,CR);const t=g.tag;for(const s of[0,3.2]){if(g.rnd()>.62)continue;g.tag=g.rnd()<.6?CROWD_A:CROWD_B;g.box(x+s,z+.3,.7,1.7,.35,SHIRTS[g.rnd()*7|0],{y:.5});g.ball(x+s,1.2,z-1,.4,SKIN[g.rnd()*3|0],{n:6,m:4})}g.tag=t}
    g.box(8.2,46.6,2,2,4,'#cf7f3f');g.box(8.2,46.6,2.6,2.6,.3,CR,{y:4});for(const s of[-.9,.9])g.tube([9.2,4.6,46+s],[15.5,.7,40.6+s],.22,'#cf7f3f',6);g.quad([9.2,4.3,45.1],[9.2,4.3,46.9],[15.5,.4,41.5],[15.5,.4,39.7],'#dba45e');
    g.stall(68.5,14.5,RED,CR,0);g.stall(75,14.5,'#2f8f8a',CR,0);for(const x of[22,32,42,52])g.bench(x,49.4);
    g.crowd(35,48.6,46,3,18);g.crowd(70,46.6,12,3,7);g.crowd(71,19.5,14,4,14);g.crowd(42.5,65.2,26,1.8,14);
    for(const[x,c]of[[28,'#5f9fb8'],[55,'#5f9fb8']])banner(g,x,65.6,c,7,false);return[g,p]}};
