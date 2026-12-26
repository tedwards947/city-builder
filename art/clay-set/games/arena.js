// The Herculean Games' arena, 4×4 (the owner's pick G, 2026-12-25): a ring of marble arches with a striped awning.
// `sport` the court laid for the Games. What the city keeps, in its own awning: `concert`, `theatre`, `match` (the court
// again; its people are `sport`'s) and `quiet`, with nothing on. Metres from the plot's north-west corner.
import { G, paint, CROWD_A, CROWD_B } from '../fair/clay.js';
import { M, M2, CR, GOLD, RED, BLU, GR, PAVE } from './calm.js';
import { q, arch, wreath, banner, cypress, pave } from './parts.js';

/** Where things stand, for the parts the game draws moving (src/render/clay/arenaArt.ts). `eye`: the awning's opening. */
export const PLACE={x:34,z:31,eye:{r:19.5,y:18.6},court:{x:34,z:28.5,w:23,d:12.5,y:.65},stage:{x:34,z:21,w:19,d:6.5,y:1.9},screen:{z:18.2,y:3.4,w:12,h:5.6},rig:{y:10.6,z:23,w:20}};
const X=PLACE.x,Z=PLACE.z,R=29,SHIRTS=['#d8483e','#3f78c4','#f2c53d','#f4f0e6','#5aa35a','#8e5aa8','#e98a3a'];

/** The wall: three tiers of arches, a cornice over each. Only the side that faces the viewer has them. */
const wall=(g)=>{const n=36,th=6;g.lathe(X,Z,[[R,0],[R,18]],48,M);
  for(let t=0;t<3;t++)for(let i=0;i<n;i++){const a=Math.PI*2*(i+.5)/n;if(Math.sin(a)<-.15)continue;g.at(X+R*Math.cos(a),Z+R*Math.sin(a),a-Math.PI/2,()=>{const w=2*Math.PI*R/n;arch(g,0,t*th+.7,.08,w*.56,th*.72,t==1?'#6d6256':'#574e46');g.box(-w/2,.1,w*.17,.5,th-.5,M,{y:t*th})})}
  for(let t=1;t<=3;t++)g.lathe(X,Z,[[R,t*th-.5],[R+.6,t*th-.5],[R+.6,t*th],[R,t*th]],48,CR)};
/** Nine rings of seats down to the floor, and the people on them; `front`: a stage stands at the far side, so nobody sits behind it. */
const bowl=(g,stage)=>{g.lathe(X,Z,[[R+.6,18],[R-1.4,18]],48,CR);for(let i=0;i<9;i++)g.lathe(X,Z,[[R-1.4-i*1.45,17-i*1.8],[R-2.85-i*1.45,17-i*1.8],[R-2.85-i*1.45,15.2-i*1.8]],48,(k,j)=>k%6==0?M2:j?M2:M);
  g.cyl(X,Z,16,.3,stage?'#8d8578':'#bfae89',{n:32});
  const t=g.tag;for(let k=1;k<=8;k++){const r=R-2.1-k*1.45,n=Math.floor(2*Math.PI*r/1.25);for(let i=0;i<n;i++){if(g.rnd()>.8)continue;const a=(i+.5)/n*Math.PI*2+g.rnd()*.02;if(stage&&k>3&&Math.sin(a)<-.72)continue;g.tag=g.rnd()<.6?CROWD_A:CROWD_B;
    const px=X+r*Math.cos(a),pz=Z+r*Math.sin(a),y=17-k*1.8;g.box(px,pz,.85,.75,1.05,SHIRTS[g.rnd()*7|0],{y});g.ball(px,y+1.42,pz,.4,['#e8b993','#8c5f42','#c99069'][g.rnd()*3|0],{n:6,m:4})}}g.tag=t};
const awning=(g,c1,c2)=>{const{r,y}=PLACE.eye;for(let i=0;i<24;i++){const a=i*Math.PI/12,b=a+Math.PI/12,P=(r,y,t)=>[X+r*Math.cos(t),y,Z+r*Math.sin(t)];g.quad(P(R,21,a),P(R,21,b),P(r,y,b),P(r,y,a),i%2?c1:c2);g.tube(P(R+.4,15,a),P(R+.4,22.5,a),.18,'#b98d58',5)}};
const court=(g)=>{const{x,z,w,d}=PLACE.court,L=.05,o={y:.62};g.box(x,z,w,d,.3,'#b98550',{y:.3});
  for(const s of[-1,1]){g.box(x+s*(w/2-3.2),z,5.6,4.4,L,BLU,{y:.6});g.box(x+s*(w/2-.15),z,.3,d,L,'#fff',o);g.box(x,z+s*(d/2-.15),w,.3,L,'#fff',o);
    // the hoop: a post behind the line, the board and its ring
    g.box(x+s*(w/2+1),z,.5,.5,5.2,'#4b5560',{y:.3});g.box(x+s*(w/2+.2),z,.3,3,2.1,'#fff',{y:4.6});g.lathe(x+s*(w/2-.7),z,[[.62,4.9],[.8,4.9],[.8,5.1],[.62,5.1]],10,'#e2602c')}
  g.box(x,z,.3,d,L,'#fff',o);g.lathe(x,z,[[1.7,.68],[1.95,.68]],20,'#fff')};
const stage=(g)=>{const{x,z,w,d,y}=PLACE.stage,S=PLACE.screen,Q=PLACE.rig,DK='#3a3d46';g.box(x,z,w,d,y,DK,{top:'#6a5a4a'});
  g.box(x,S.z-.3,S.w+1.2,.5,S.h+1.2,DK,{y:S.y-.6});q(g,x,S.y,S.z+.02,S.w,S.h,'#27406e');
  for(const s of[-1,1]){for(const o of[-.5,.5])g.tube([x+s*Q.w/2+o,0,Q.z],[x+s*Q.w/2+o,Q.y+.8,Q.z],.16,'#c3c8cf',5);for(let k=0;k<7;k++)g.tube([x+s*Q.w/2-.5,k*1.6,Q.z],[x+s*Q.w/2+.5,k*1.6+.9,Q.z],.1,'#c3c8cf',4);
    g.box(x+s*7.8,z+1.6,2.2,1.6,3.6,'#26282e',{y});}
  for(const h of[0,.8])g.tube([x-Q.w/2,Q.y+h,Q.z],[x+Q.w/2,Q.y+h,Q.z],.16,'#c3c8cf',5);for(let k=0;k<7;k++)g.box(x-Q.w/2+1.6+k*(Q.w-3.2)/6,Q.z+.2,.8,.7,.9,'#26282e',{y:Q.y-.9});
  // drums and a keyboard
  for(const[a,b,r,c]of[[0,-1.2,1,RED],[-1.3,-.7,.65,CR],[1.3,-.7,.65,CR]])g.cyl(x+a,z+b,r,1.1,c,{y,n:12,top:CR});for(const s of[-1,1])g.cyl(x+s*2.1,z-1.3,.8,.12,GOLD,{y:y+2,n:10});g.box(x-5,z-.4,2.8,1,.35,'#26282e',{y:y+1.2,top:'#f4f0e6'});
  // the floor crowd, its backs to the viewer
  const t=g.tag;for(let r=0;r<9;r++)for(let i=0;i<20;i++){const px=X-14+i*1.45+(r%2)*.7+(g.rnd()-.5)*.5,pz=26.6+r*1.75+(g.rnd()-.5)*.6;if(Math.hypot(px-X,pz-Z)>13.6||g.rnd()>.82)continue;g.tag=(i*7+r*3)%5<3?CROWD_A:CROWD_B;g.person(px,pz)}g.tag=t};
/** A play: a painted night sky, red curtains, a tower with a balcony, and rows of chairs before the stage. */
const theatre=(g)=>{const{x,z,w,d,y}=PLACE.stage,b=17.9,F=z+d/2,RD='#a5383a',RD2='#8c2c33';g.box(x,z,w,d,y,'#5b4030',{top:'#a87a4c'});for(let k=1;k<6;k++)g.box(x,z-d/2+k*d/6,w,.07,.03,'#8a6038',{y});
  g.box(x,b-.4,w,.5,9.2,'#4a3527',{y});q(g,x,y,b,w-1,8.6,'#2f4a78');q(g,x,y,b+.03,w-1,3.4,'#4b6a94');
  for(const[a,h,v]of[[-5,2.6,3],[-1,3.4,3.6],[4,2.9,3.4]])g.tri([x+a-v,y,b+.06],[x+a+v,y,b+.06],[x+a,y+h,b+.06],'#3d6150');
  for(let i=0;i<14;i++){const a=i*Math.PI/7,c=a+Math.PI/7;g.tri([x+1.6,y+5.3,b+.08],[x+1.6+1.05*Math.cos(a),y+5.3+1.05*Math.sin(a),b+.08],[x+1.6+1.05*Math.cos(c),y+5.3+1.05*Math.sin(c),b+.08],'#f6ecc4')}
  for(const[a,h]of[[-2.4,6.4],[-1,5],[3.4,6.6],[-.2,6.7],[3.6,4.6]])q(g,x+a,y+h,b+.08,.28,.28,'#f6ecc4');
  // the tower and its balcony, and a tree
  g.box(x-5,z-1.6,3.6,2,5.6,'#a79c8c',{y});for(const k of[-1.4,0,1.4])g.box(x-5+k,z-1.6,.8,2,.7,'#a79c8c',{y:y+5.6});arch(g,x-5,y+2.7,z-.57,1.5,2.3,'#4a3a34');g.box(x-5,z,3,1.2,.35,'#8d8272',{y:y+2.2});g.box(x-5,z+.55,3,.15,.8,'#8d8272',{y:y+2.5});arch(g,x-5,y+.05,z-.55,1.3,1.8,'#4a3a34');
  g.cyl(x+5.6,z-1.4,.35,2.4,'#6d4a30',{y});g.ball(x+5.6,y+3.5,z-1.4,1.7,'#4f8a45',{n:9,m:6});
  // curtains drawn to the sides, and the pelmet
  for(const s of[-1,1])for(let k=0;k<5;k++)g.cyl(x+s*(w/2-.4-k*.55),b+.75,.36,8.4,k%2?RD:RD2,{y,n:7});
  for(let k=0;k<12;k++){const px=x-w/2+w*(k+.5)/12;g.box(px,b+1.1,w/12,.3,1.5+.5*Math.abs(Math.sin(k*1.571+.785)),k%2?RD:RD2,{y:y+8})}g.box(x,b+1.15,w+.6,.6,.5,GOLD,{y:y+9.5});
  for(let k=0;k<11;k++)g.ball(x-w/2+1+k*(w-2)/10,y+.12,F-.25,.22,'#ffe39a',{n:6,m:4});
  const t=g.tag;for(let r=0;r<7;r++)for(let i=0;i<20;i++){const px=X-13.8+i*1.45,pz=27+r*1.95;if(Math.abs(px-X)<1.1||Math.hypot(px-X,pz-Z)>13.8)continue;g.tag=t;g.box(px,pz,1.05,.9,.7,'#8d3f3e',{y:.3});g.box(px,pz+.5,1.05,.2,1.55,'#8d3f3e',{y:.3});
    if(g.rnd()>.88)continue;g.tag=(i*7+r*3)%5<3?CROWD_A:CROWD_B;g.box(px,pz,.85,.7,1.35,SHIRTS[g.rnd()*7|0],{y:.9});g.ball(px,2.7,pz,.42,['#e8b993','#8c5f42','#c99069'][g.rnd()*3|0],{n:6,m:4})}g.tag=t};
/** Nothing on: swept boards, the mats rolled up, a few crates and a ladder. */
const quiet=(g)=>{g.cyl(X,Z,15.4,.12,'#a8875a',{y:.3,n:32});for(let k=-7;k<=7;k++){const l=Math.sqrt(15.2**2-(k*2)**2);g.box(X,Z+k*2,2*l,.08,.02,'#8f7048',{y:.42})}
  for(const[a,b,c]of[[-9,-7.5,BLU],[-9,-6,BLU],[-9,-6.8,RED]])g.tube([X+a-2.4,c==RED?2.2:.95,Z+b],[X+a+2.4,c==RED?2.2:.95,Z+b],.62,c,9);
  for(const[a,b,s]of[[7.6,-8,2],[10,-7.4,1.7]])g.box(X+a,Z+b,s,s,s,'#9b7650',{y:.4});g.box(X+7.8,Z-8,1.5,1.5,1.4,'#a98560',{y:2.4});
  for(const s of[-1,1]){g.tube([X+1.5+s*.6,.4,Z-7],[X+1.5+s*.4,6.4,Z-9],.13,'#d9c08a',5);g.tube([X+1.5+s*.6,.4,Z-10.6],[X+1.5+s*.4,6.4,Z-9],.1,'#b89a64',5)}for(let k=1;k<6;k++)g.tube([X+1,.4+k,Z-7-k/3],[X+2,.4+k,Z-7-k/3],.1,'#d9c08a',4)};
const yard=(g,games)=>{arch(g,X,0,Z+R+.75,8,7,'#3e3732');q(g,X,7.3,Z+R+.8,9,1.5,games?BLU:'#7d3f66');if(games)wreath(g,X,8.3,Z+R+.95,.9,GOLD);
  g.crowd(X,64.6,42,3.4,48);for(const x of[5,63])for(const z of[57,62.5])cypress(g,x,z,.85);for(const x of[5,63])cypress(g,x,6,.7);
  const c=games?[BLU,GOLD,RED,BLU]:['#7d3f66','#2f8f8a','#7d3f66','#2f8f8a'];[14,22,44,52].forEach((x,i)=>banner(g,x,65.4,c[i],8,games))};
const make=(on,games=false)=>()=>{const g=new G,p=paint(4,4,GR);g.front=1;pave(p,1.5,1.5,65,65,PAVE);wall(g);bowl(g,on==stage||on==theatre);on(g);awning(g,games?RED:'#3b807c',CR);yard(g,games);return[g,p]};
export const MODEL={sport:make(court,true),concert:make(stage),theatre:make(theatre),match:make(court),quiet:make(quiet)};
