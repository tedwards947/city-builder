// The drive-in cinema, 3×3 (51 m square): the owner's pick, a 1950s one in a garden (2026-12-29). The screen stands at the
// back and faces us, the cars face it, and the way in is on the near side. Metres from the north-west corner.
// The trees down both sides are the game's own painted ones, put in by build.mjs.
import { G, paint, PLAIN } from '../fair/clay.js';
import { car, LOOKS } from './cars.js';
import { q } from '../games/parts.js';
const CR='#e4dbc7',RED='#c04a40',TEAL='#3f9a97',GOLD='#d9a93a',PINK='#e58c93',INK='#2e3a44',TREE=['#4f8a3c','#5b9743','#447a38'];
/** What comes and goes: the film on the screen, and the cars with their people in three lots (the first is there all day). */
export const FILM=5,CARS=[6,7,8];
/** The film, on a panel w×h with its bottom at y: a rocket over hills. */
const film=(g,x,y,z,w,h)=>{const X=u=>x-w/2+u*w,Y=v=>y+v*h,Q=(a,b,c,d,col,o=.02)=>g.quad([X(a),Y(b),z+o],[X(c),Y(b),z+o],[X(c),Y(d),z+o],[X(a),Y(d),z+o],col),D=(u,v,r,col,o=.05)=>{for(let i=0;i<20;i++){const p=i/20*6.2832,s=(i+1)/20*6.2832;g.tri([X(u),Y(v),z+o],[X(u)+r*Math.cos(p),Y(v)+r*Math.sin(p),z+o],[X(u)+r*Math.cos(s),Y(v)+r*Math.sin(s),z+o],col)}},T=(p,col,o)=>g.tri(...p.map(([u,v])=>[X(u),Y(v),z+o]),col);
  const sky=['#3b4f8f','#2f3f78','#273464','#1f2a52'];sky.forEach((c,i)=>Q(0,i/4,1,(i+1)/4,c));
  D(.8,.74,1.5,'#f4e6b8');for(const[u,v]of[[.1,.8],[.24,.62],[.36,.86],[.6,.9],[.9,.4],[.68,.5]])D(u,v,.18,'#fff');T([[0,0],[.45,0],[.2,.3]],'#7c4f8c',.08);T([[.3,0],[1,0],[.7,.26]],'#5f3d74',.09);Q(.42,.32,.5,.7,'#f3efe4',.12);T([[.42,.7],[.5,.7],[.46,.88]],'#d8483e',.12);T([[.37,.3],[.42,.32],[.42,.48]],'#d8483e',.12);T([[.55,.3],[.5,.32],[.5,.48]],'#d8483e',.12);T([[.42,.32],[.5,.32],[.46,.1]],'#f6b73c',.12);D(.46,.58,.42,'#4f8fc0',.15)};
/** The cars by row (north to south) and bay: 1 there all day, 2 and 3 come for the film, 0 left empty. */
const BAYS=['323312023','212323132','303213323','123332312'].map(r=>[...r].map(Number));
/** The trees: x, z (the foot), size, and whether in blossom. */
export const TREES=[[4,6.5,1.05],[3.8,14.5,.95],[4.1,22.5,1.05],[3.8,30.5,1,1],[4.1,38.5,1.05],[3.9,46.5,1,1],[47,6.5,1.05],[47.2,14.5,1,1],[46.9,22.5,1.05],[47.2,30.5,.95],[46.9,38.5,1.05]];
export function driveIn(){const g=new G,p=paint(3,3,'#6aa64a');g.front=1;
  const LOT='#74787f';p.rect(6,12,39,31.5,LOT);p.rect(35,43,7,8,LOT);p.rect(7,43,6.4,8,LOT);
  for(const z of[17,24,31,38]){for(let i=0;i<=9;i++)p.line([[25.5+(i-4.5)*3.15,z-2.6],[25.5+(i-4.5)*3.15,z+2.3]],'#dcd9cc',.18);p.rect(9.6,z+2.55,31.8,1.5,'#6aa64a');for(let i=0;i<16;i++)g.box(10.7+i*1.97,z+3.3,1.9,.9,.8,TREE[i%3]);for(let i=0;i<8;i++)g.ball(11.7+i*3.94,1.0,z+3.3,.52,i%2?'#e58c93':'#f0cf6a',{n:7,m:4});for(let i=0;i<8;i++)g.cyl(25.5+(i-3.5)*3.15,z-2.5,.13,1.3,'#d9d5c8',{n:5,top:RED})}
  // the screen tower
  const x=25.5,z=6;g.box(x,z,29,1.6,13.2,TEAL,{top:'#58b3af'});for(const s of[-1,1]){g.box(x+s*15.6,z-.1,2.2,2,14.6,CR);g.box(x+s*17.5,z-.2,1.6,1.8,11.6,RED);g.box(x+s*18.9,z-.3,1.1,1.6,8.4,CR)}
  // its crown: five fins, tallest in the middle, over two steps edged with bulbs
  g.box(x,z-.1,20,1.7,1.1,CR,{y:13.2});g.box(x,z-.1,12,1.7,1,TEAL,{y:14.3,top:'#58b3af'});[[0,4.6,RED],[-1.9,3.3,CR],[1.9,3.3,CR],[-3.7,2.1,RED],[3.7,2.1,RED]].forEach(([a,h,c])=>g.box(x+a,z+.2,.95,2.3,h,c,{y:15.1}));
  for(let i=0;i<15;i++)g.ball(x-9.4+i*1.343,13.75,z+.95,.3,'#ffe9a8',{n:6,m:4});for(const s of[-1,1])for(let i=0;i<7;i++)g.ball(x+s*15.6,2.6+i*1.75,z+1.05,.32,'#ffe9a8',{n:6,m:4});
  q(g,x,2.4,z+.85,26.6,10,'#d9d4c4');g.tag=FILM;film(g,x,2.6,z+1,26.2,9.6);g.tag=PLAIN;for(let i=0;i<9;i++){const a=x-13.1+i*2.911;if(i%2)g.quad([x-1.2+i*.27,2.6,z+.9],[x-1.2+(i+1)*.27,2.6,z+.9],[a+2.911,12.2,z+.9],[a,12.2,z+.9],'#cfe0d8')}
  for(let i=0;i<14;i++)g.bush(6+i*3,9.6,.85,i%4==1?'#d8838f':TREE[i%3]);
  // the snack bar, striped, with a round end
  g.box(21,46,11,4.6,3.2,CR,{top:'#d4cbb8'});g.cyl(26.5,46,2.3,3.2,CR,{n:16,top:'#d4cbb8'});g.box(21,46,11.6,5.4,.5,RED,{y:3.2});g.cyl(26.8,46,2.7,.5,RED,{y:3.2,n:16});g.box(20.6,46,8,3,.4,TEAL,{y:3.7});for(let i=0;i<20;i++)for(let j=0;j<2;j++)p.rect(14+i,48.8+j,1,1,(i+j)%2?'#c9bfa9':'#a8584f');q(g,21,.9,48.34,10,1.5,'#4d6673');for(let i=0;i<10;i++){q(g,16.4+i,0,48.36,.5,.8,i%2?RED:CR);const a=15.6+i*1.1;g.quad([a,3.1,48.4],[a+1.1,3.1,48.4],[a+1.1,2.3,50],[a,2.3,50],i%2?CR:RED)}g.gable(21,46,3.6,2,1.4,.9,CR,PINK,{y:4.1,eave:.2});
  for(const a of[31.2,33.4]){g.cyl(a,47.2,.7,.9,CR,{n:10,top:TEAL})}
  // the road sign: a board edged with bulbs, a film camera on it, and the arrow in
  g.box(44.4,47.4,.8,.8,8,CR);g.box(47.4,47.4,.8,.8,8,TEAL);g.box(45.9,47.5,6.8,.7,4.2,RED,{y:6});q(g,45.9,6.5,47.9,6,3.2,'#f1e7d2');g.box(45.6,47.95,2.3,.12,1.5,INK,{y:7});g.tri([46.75,7.75,48],[48,8.5,48],[48,7,48],INK);for(const a of[45,46.2])g.tube([a,9,47.9],[a,9,48.02],.56,INK,12);for(let i=0;i<8;i++)for(const y of[6.15,10.05])g.ball(42.9+i*.857,y,47.95,.22,'#ffe9a8',{n:5,m:3});
  g.tri([41.4,5.9,47.9],[41.4,2.7,47.9],[38.6,4.3,47.9],GOLD);g.quad([41.3,4.95,47.9],[47.4,4.95,47.9],[47.4,3.65,47.9],[41.3,3.65,47.9],GOLD);
  g.s=11;BAYS.forEach((r,k)=>r.forEach((n,i)=>{if(!n)return;g.tag=CARS[n-1];car(g,(i*5+k*3)%LOOKS.length,25.5+(i-4)*3.15,17+k*7,-Math.PI/2)}));
  [[[23,49.5],[32.4,48.4]],[[18,49.6],[30.4,48],[20,49.9]],[[24.6,49.9],[33.6,48.6],[28.6,49]]].forEach((l,k)=>{g.tag=CARS[k];for(const[a,b]of l)g.person(a,b)});g.tag=PLAIN;
  p.rect(0,51-.7,51,.7,'#567d3e');return[g,p]}
