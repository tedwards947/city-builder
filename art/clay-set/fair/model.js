// The county fair's fairground, 6×6 (the owner's pick B, "country show", 2026-12-25): two barns and a show ring.
// `ready` the site before the fair, `open` a fair day, `park` between fairs. Metres from the plot's north-west corner.
import { G, paint, PLAIN, SHADOW, CABINS } from './clay.js';
/** Where the wheel stands: x, z, radius (metres). src/render/clay/fairArt.ts turns it at the same place. */
export const WHEEL=[84,24,10.5];

const RED='#d8483e',CR='#f8f2e2',BLU='#3f78c4',YEL='#f2c53d',GRN='#4d9a58',ORG='#e98a3a',PUR='#8e5aa8',GRASS='#6cb14e',DIRT='#c2a678';
const edgeTrees=(g,list)=>list.forEach(([x,z,s])=>g.tree(x,z,s||1));
const gate=(g,x,z,w,c1,c2)=>{for(const s of[-1,1]){g.box(x+s*w/2,z,2,2,8,c1);g.lathe(x+s*w/2,z,[[1.7,8],[0,11]],4,c2,{a0:.785,a1:7.068})}g.box(x,z,w,1,2.6,c2,{y:5.6,front:CR});for(let i=0;i<7;i++)g.box(x-w/2+2+(w-4)*i/6,z+.6,1,.2,1.1,[RED,BLU,YEL][i%3],{y:6.3})};
const crane=(g,x,z,tx,tz,h)=>{g.box(x,z,7,3,1.6,YEL,{y:.7});g.box(x-2,z,2.5,2.6,2.2,CR,{y:2.3});g.tube([x+1,2.4,z],[tx,h,tz],.5,YEL,6);g.tube([tx,h,tz],[tx,h-7,tz],.1,'#444',4)};
const horse=(g,x,z,r,c)=>g.at(x,z,r,()=>{g.box(0,0,2.4,.8,1,c,{y:1.1});for(const a of[-.9,.9])for(const b of[-.25,.25])g.box(a,b,.25,.25,1.1,c);g.box(1.4,0,.6,.5,1.3,c,{y:1.7});g.box(1.8,0,.9,.4,.5,c,{y:2.6})});
const bales=(g,x,z)=>{for(const[a,b,y]of[[0,0,0],[2.2,0,0],[4.4,0,0],[1.1,0,1.1],[3.3,0,1.1]])g.box(x+a,z+b,2,1.2,1.05,'#e2bf55',{y,top:'#ecd070'})};
const bench=(g,l)=>l.forEach(([x,z,r])=>g.bench(x,z,r||0));
/** Flower beds in tidy rows, one colour a bed. */
const flowers=(g,p,x,y,w)=>['#e85d75','#f6d24a','#f4f0e6','#b777d6','#f08a3c'].forEach((c,i)=>{p.rect(x,y+i*5,w,3.2,'#7a5637');for(let k=0;k<w/1.25-1;k++)g.bush(x+1.2+k*1.25,y+1.7+i*5,.6,c)});
const wheel=(g,part)=>g.wheelStand(...WHEEL,part,{leg:GRN,hub:YEL});
/** The slab's front edge, as thin as the other lots' (0.041 tile: src/__tests__/spriteLips.test.ts). */
const lip=p=>p.rect(0,102-.041*17,102,1,'#7a5a3c');
/** Standing seams down a barn's metal roof, and a vent on its ridge. */
const seams=(g,x,z,w,d)=>{const h=6.5,rh=6,e=.7,k=rh*e/(d/2);for(let i=0;i<=10;i++){const q=z-w/2-e+(w+2*e)*i/10;for(const s of[-1,1])g.tube([x+s*(d/2+e),h-k+.05,q],[x,h+rh+.05,q],.13,'#88827d',4)}g.box(x,z,2.4,2.4,2.2,CR,{y:h+rh-1});g.gable(x,z,2.6,2.4,.2,1.4,CR,'#6e6a68',{y:h+rh+1.2,rot:Math.PI/2,eave:.3})};
function edges(g){for(const z of[8,42,70])for(const x of[4,98])g.tree(x,z+g.rnd()*4,.85);for(const x of[30,72])g.tree(x,4,.8);for(const[x,z]of[[4,24],[98,24],[4,56],[98,56],[4,98],[98,98],[28,99]])g.tree(x,z,.7)}
const barn=(g,x,z,w,d)=>{g.gable(x,z,w,d,6.5,6,'#b5423a','#6e6a68',{rot:Math.PI/2,eave:.7});seams(g,x,z,w,d);g.box(x,z+w/2+.1,4.6,.3,5,CR);g.box(x,z+w/2+.2,3.9,.3,4.4,'#7c2d28');g.box(x,z+w/2+.1,2,.3,1.8,CR,{y:7.6});for(const s of[-1,1])g.box(x+s*d*.33,z+w/2+.1,1.6,.3,1.8,CR,{y:2.4})};
const ring=(g,p,surf)=>{p.rect(30,46,42,30,surf);g.fence([[30,46],[72,46],[72,76],[30,76],[30,46]],CR,1.5)};
const tractor=(g,x,z,c)=>{g.box(x,z,3.4,1.6,1.4,c,{y:1});g.box(x-.9,z,1.5,1.7,1.7,c,{y:2.2,front:'#3c4a55'});for(const s of[-1,1]){g.tube([x-1,1,z+s*1.2-.3],[x-1,1,z+s*1.2+.3],1.05,'#2b2b2d',12);g.tube([x+1.4,.65,z+s*1-.2],[x+1.4,.65,z+s*1+.2],.65,'#2b2b2d',10)}};
export const FAIR={
ready(){const g=new G,p=paint(6,6,GRASS);base(p,DIRT);barn(g,20,17,20,16);g.box(44,17,18,16,.4,'#b9b2a4');for(let i=0;i<5;i++){const z=9+i*4;for(const x of[36,52])g.tube([x,0,z],[x,6.5,z],.3,'#d2a66c');g.tube([36,6.5,z],[44,12.5,z],.3,'#d2a66c');g.tube([52,6.5,z],[44,12.5,z],.3,'#d2a66c')}p.rect(30,46,42,30,'#b99b6c');g.fence([[30,76],[30,46],[72,46]],CR,1.5);wheel(g,'back');g.wheelTurn(...WHEEL,{frac:.5,bare:1});wheel(g,'front');crane(g,69,27,78,20,22);for(let i=0;i<6;i++)for(const z of[88,95])g.tube([62+i*5,0,z],[62+i*5,4,z],.2,CR);g.truck(50,60,0,GRN);g.truck(16,50,Math.PI/2,RED);bales(g,12,72);bales(g,18,76);g.crates(80,64);g.crates(36,88);gate(g,51,97,12,'#8a5a34','#b5423a');edges(g);lip(p);return[g,p]},
open(){const g=new G,p=paint(6,6,GRASS);base(p);barn(g,20,17,20,16);barn(g,44,17,20,16);ring(g,p,'#cda873');wheel(g,'back');g.tag=SHADOW;g.wheelTurn(...WHEEL);wheel(g,'front');g.tag=PLAIN;for(const[x,z,r,c]of[[40,56,.2,'#7a4b2e'],[50,66,3,'#e9e4da'],[60,55,.6,'#3a2a22'],[62,68,2.6,'#a8703f']]){horse(g,x,z,r,c)}for(const x of[45,56])for(const z of[52,71]){g.box(x,z,.4,.4,1.8,RED);g.box(x+4,z,.4,.4,1.8,RED);g.box(x+2,z,4,.2,.4,CR,{y:1.1})}
  g.gable(80,91,26,11,3.4,4,CR,[CR,GRN],{stripes:13,eave:.6});for(let i=0;i<4;i++)g.stall(84,44+i*9,[RED,YEL,GRN,ORG][i],CR,-Math.PI/2);for(let i=0;i<3;i++)g.stall(17,46+i*9,[ORG,GRN,RED][i],CR,Math.PI/2);g.tent(16,90,7,4,6,RED,CR,14);['#3f8f4a',RED,BLU,'#3f8f4a',YEL].forEach((c,i)=>tractor(g,27+i*3.6,90,c));bales(g,60,30);bales(g,8,76);g.tent(65,20,6,3.4,5,BLU,CR,12);for(let i=0;i<3;i++)g.stall(93,46+i*9,[BLU,ORG,PUR][i],CR,Math.PI/2);for(let i=0;i<3;i++)g.stall(8,46+i*9,[RED,BLU,YEL][i],CR,-Math.PI/2);g.crowd(88.5,55,4,26,16);g.crowd(12.5,55,4,26,16);g.crowd(65,30,18,4,12);bales(g,30,30);for(let i=0;i<9;i++)g.ball(66+i%3*1.5,.7,31+(i/3|0)*1.4,.8,'#e8862e',{n:8,m:5});
  g.crowd(51,43,46,3,44);g.crowd(51,79,46,3,44);g.crowd(27,61,3,28,24);g.crowd(75,61,3,30,24);g.crowd(51,90,6,20,16);g.crowd(40,37,70,5,34);gate(g,51,97,12,'#8a5a34','#b5423a');g.bunting([30,40],[51,40],6);g.bunting([51,40],[72,40],6);edges(g);lip(p);return[g,p]},
park(){const g=new G,p=paint(6,6,GRASS);base(p);barn(g,20,17,20,16);barn(g,44,17,20,16);p.rect(30,46,42,30,'#5fa546');p.mow(30,46,42,30,8,1);p.line([[33,49],[69,49],[69,73],[33,73],[33,49]],'#fff',.4);p.line([[51,49],[51,73]],'#fff',.4);p.x.beginPath();p.x.arc(51,61,4,0,7);p.x.stroke();for(const s of[-1,1]){const x=51+s*18.5;g.tube([x,0,58],[x,2.6,58],.15,'#fff');g.tube([x,0,64],[x,2.6,64],.15,'#fff');g.tube([x,2.6,58],[x,2.6,64],.15,'#fff')}
  for(let i=0;i<4;i++)for(let j=0;j<4;j++)g.tree(66+i*8.5,9+j*7.5,.62,j%2?'#7cb353':'#69a548');for(let i=0;i<4;i++)for(let j=0;j<3;j++){p.rect(64+i*8.6,84+j*5,7,3.4,'#7a5637');for(let k=0;k<5;k++)g.bush(65+i*8.6+k*1.3,85.7+j*5,.5,['#6fae4a','#4f8f3a','#8fbf4f'][(i+j)%3])}flowers(g,p,10,46,10);bench(g,[[40,79],[60,79],[40,43],[60,43]]);edgeTrees(g,[[10,92,1.2],[22,88],[34,93,1.1],[84,46],[92,56,1.1],[84,66],[90,76],[8,78]]);edges(g);lip(p);return[g,p]}};
function base(p,c){p.path([[7,36],[95,36]],7,c);p.path([[24,36],[24,81],[78,81],[78,36]],6,c);p.path([[51,102],[51,81]],8,c)}
/** One wheel cabin of each colour, side by side 36 px apart (at 101 px a tile), each hung 3 m in, 6 m up and 6 m down the plot. */
export const cabins=()=>{const g=new G;CABINS.forEach((c,i)=>g.cabin(3+i*36/101*17,6,6,c));return g};
/** The wheel's front legs and hub on their own (the game draws them over the turning rim). */
export const wheelFront=()=>{const g=new G;wheel(g,'front');return g};
