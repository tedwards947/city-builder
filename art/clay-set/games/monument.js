// The Herculean Games' monument, 2×2 (the owner's pick M, 2026-12-25): a small domed temple only a host city can have,
// its dome gold, silver or bronze to match the city's result. Metres from the plot's north-west corner.
import { G, paint } from '../fair/clay.js';
import { M, M2, CR, GR, PAVE } from './calm.js';
import { q, arch, wreath, cypress, pave } from './parts.js';

/** The dome, for the glint the game draws on it (src/render/clay/monumentArt.ts): its middle, and how far it reaches. */
export const PLACE={dome:{x:17,z:13.5,y:12.8,r:8.9,h:7.6}};
/** Dome, ribs and the lighter trim. */
const METAL={gold:['#c08f35','#d9ae55','#e6c67c'],silver:['#8d9aa7','#b0bbc6','#cad2da'],bronze:['#965a36','#b57548','#cb9164']};
const DARK='#4d463f',LEAF='#5c8a45';

/** One of the two athletes by the steps, in the dome's metal: `runner`, or somebody holding a wreath up. */
const athlete=(g,x,z,[a,b],runner)=>{g.box(x,z,2.5,2.3,.5,M2);g.box(x,z,2,1.8,2,M,{y:.5});g.box(x,z,2.4,2.2,.3,M2,{y:2.5});const y=2.8,t=(p,c,r=.24)=>g.tube(p.map((v,i)=>i==0?x+v:i==1?y+v:z+v),c.map((v,i)=>i==0?x+v:i==1?y+v:z+v),r,a,6);
  if(runner){t([-.95,.35,0],[-.1,1.5,0]);t([.75,0,0],[.6,.9,0]);t([.6,.9,0],[-.1,1.5,0]);t([-.1,1.5,0],[.25,2.8,0],.42);t([.2,2.6,0],[1,2.1,.1],.18);t([1,2.1,.1],[1.3,2.7,.1],.18);t([.2,2.6,0],[-.7,2.1,0],.18);g.ball(x+.42,y+3.4,z,.44,b,{n:8,m:5})}
  else{t([-.3,0,0],[-.15,1.5,0]);t([.4,0,0],[.15,1.5,0]);t([0,1.4,0],[0,2.8,0],.44);for(const s of[-1,1])t([s*.35,2.6,0],[s*.55,3.9,0],.18);g.ball(x,y+3.3,z,.44,b,{n:8,m:5});for(let i=0;i<10;i++){const u=i*Math.PI/5,v=u+Math.PI/5;t([.62*Math.cos(u),4.45+.5*Math.sin(u),0],[.62*Math.cos(v),4.45+.5*Math.sin(v),0],.14)}}};
const make=(k)=>()=>{const g=new G,p=paint(2,2,GR),x=17,z=13.5,m=METAL[k],[a,b,c]=m;g.front=1;pave(p,1,1,32,32,PAVE);p.disc(x,z,13.4,'#c9bfac');
  // the drum on its two steps, with a row of blind arches and a cornice
  g.cyl(x,z,12.8,.5,M2,{n:44});g.cyl(x,z,12,.5,M,{n:44,y:.5});g.lathe(x,z,[[10.6,1],[10.6,9.4]],44,M);g.lathe(x,z,[[10.65,5.9],[11,5.9],[11,6.5],[10.65,6.5]],44,CR);g.lathe(x,z,[[10.6,9.3],[11.3,9.3],[11.3,10.1],[9.9,10.1],[9.9,11.4],[10.2,11.4],[10.2,11.9]],44,CR);
  for(let i=0;i<24;i++){const t=Math.PI*2*(i+.5)/24;if(Math.sin(t)<-.1)continue;g.at(x+10.6*Math.cos(t),z+10.6*Math.sin(t),t-Math.PI/2,()=>{arch(g,0,1.5,.08,1.5,3.6,'#a99f8d');arch(g,0,6.9,.08,1.1,1.8,'#a99f8d')})}
  // stepped rings of metal, the ribbed dome, and the ring and ball on top
  g.lathe(x,z,[[10.2,11.4],[10.2,12],[9.6,12],[9.6,12.6],[8.9,12.6],[8.9,12.8]],44,(i,j)=>j%2?b:a);
  const pr=[],D=PLACE.dome;for(let j=0;j<=9;j++){const t=j/9*1.38;pr.push([D.r*Math.cos(t),D.y+D.h*Math.sin(t)])}g.lathe(x,z,pr,48,i=>i%4==0?b:a);
  for(const j of[2,4,6])g.lathe(x,z,[[pr[j][0]+.1,pr[j][1]],[pr[j][0]+.02,pr[j][1]+.35]],48,b);
  g.lathe(x,z,[[1.8,20.1],[1.8,20.8],[1.2,20.8]],18,c);g.cyl(x,z,1.9,.4,a,{y:20,n:18,top:a});g.cyl(x,z,.6,.9,b,{y:20.4,n:10});g.ball(x,21.9,z,.95,c,{n:12,m:8});
  // the porch: steps, six columns, and the pediment with its wreath
  g.box(x,24.4,16,6,8,M);arch(g,x,1.4,27.45,3.4,6,DARK);for(const s of[-1,1])arch(g,x+s*5.4,2.4,27.45,1.7,3.8,'#a99f8d');
  for(let i=0;i<4;i++)g.box(x,26.8,21.5-i*1.5,11.6-i*1.4,.35,i%2?M:M2,{y:i*.35});
  for(let i=0;i<6;i++){const X=x-6.75+i*2.7;g.box(X,29,1.75,1.75,.4,M,{y:1.3});g.cyl(X,29,.7,5.7,M,{y:1.7,r1:.58,n:12});g.box(X,29,1.8,1.8,.6,M,{y:7.3})}
  g.box(x,26.8,17,6.4,1.4,M,{y:7.9});g.gable(x,26.8,6.4,17,.1,4.2,M,[a,a],{rot:Math.PI/2,stripes:1,y:9.3,eave:.5,end:M});q(g,x,8.25,30.05,14.6,.6,b);wreath(g,x,10.9,30.12,1.05,k=='gold'?'#a87a1e':k=='silver'?'#71808f':'#7a4426');
  athlete(g,4.3,28.4,m,true);athlete(g,29.7,28.4,m,false);
  // clipped hedges with flowers, and cypresses
  for(const s of[-1,1]){g.box(x+s*13.6,22.6,3.2,5.4,.8,LEAF);for(let i=0;i<7;i++)g.ball(x+s*13.6+(i%2-.5)*1.5,1.05,20.6+i*.68,.42,['#c9637c','#e4dbc7','#cfa23c'][i%3],{n:6,m:4});for(const w of[3.4,9.5])cypress(g,x+s*14.6,w,.66)}
  g.crowd(x,32.3,24,1.4,11);g.crowd(x,30.9,10,.6,3);return[g,p]};
export const MODEL={gold:make('gold'),silver:make('silver'),bronze:make('bronze')};   // silver's and bronze's people are gold's
