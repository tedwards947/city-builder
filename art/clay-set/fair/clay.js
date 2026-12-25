// A small clay renderer for code-drawn buildings (WebGL2, run in headless Chrome by build.mjs).
// Models are in metres (docs/SCALE.md: 17 m a tile): x east, z south, y up. A height is drawn at 0.68 of a ground
// length (SCALE.md: 0.04 tile a metre), and the image is squashed by `aspect` (PLOT_ASPECT) as every clay sprite is.
// About a hundred shadowed lights are averaged: a soft sun from the upper left and an even sky.
//
// Every triangle has a tag: PLAIN; GROUND (the painted ground); SHADOW (casts a shadow but is not drawn: the wheel,
// which the game draws turning); CROWD_A and CROWD_B (people, rendered apart so the game can switch them off).
export const PLAIN = 0, GROUND = 1, SHADOW = 2, CROWD_A = 3, CROWD_B = 4;
const TILE=17,K=0.68;
export const CABINS=['#d8483e','#f2c53d','#3f78c4','#5aa35a','#e98a3a'],RIM='#f4f0e6';
export class G{
  constructor(){this.p=[];this.n=[];this.c=[];this.t=[];this.st=[[1,0,0,0,0]];this.s=7;this.tag=PLAIN}
  rnd(){let t=this.s=(this.s+0x6D2B79F5)|0;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}
  at(x,z,rot,f,y=0){const [c,s,ox,oz,oy]=this.st.at(-1),C=Math.cos(rot),S=Math.sin(rot);this.st.push([c*C-s*S,s*C+c*S,ox+c*x-s*z,oz+s*x+c*z,oy+y]);f();this.st.pop()}
  v(a){const [c,s,ox,oz,oy]=this.st.at(-1);return[ox+c*a[0]-s*a[2],a[1]+oy,oz+s*a[0]+c*a[2]]}
  tri(a,b,c,col,na,nb,nc){const A=this.v(a),B=this.v(b),C=this.v(c),[k,s]=this.st.at(-1);const R=n=>[k*n[0]-s*n[2],n[1],s*n[0]+k*n[2]];let f;
    if(!na){const u=B.map((v,i)=>v-A[i]),w=C.map((v,i)=>v-A[i]);f=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];const l=Math.hypot(...f)||1;f=f.map(v=>v/l)}
    const q=hex(col);for(const [P,N] of [[A,na],[B,nb],[C,nc]]){this.p.push(...P);this.n.push(...(N?R(N):f));this.c.push(...q);this.t.push(this.tag)}}
  quad(a,b,c,d,col){this.tri(a,b,c,col);this.tri(a,c,d,col)}
  ground(w,d){const col='#ffffff',P=[[0,0,0],[w,0,0],[w,0,d],[0,0,0],[w,0,d],[0,0,d]];for(const p of P){this.p.push(...p);this.n.push(0,1,0);this.c.push(1,1,1);this.t.push(1)}}
  box(x,z,w,d,h,col,o={}){const y=o.y||0,top=o.top||col,X=w/2,Z=d/2,Y=y+h;this.at(x,z,o.rot||0,()=>{
    this.quad([-X,Y,-Z],[X,Y,-Z],[X,Y,Z],[-X,Y,Z],top);this.quad([-X,y,Z],[X,y,Z],[X,Y,Z],[-X,Y,Z],o.front||col);this.quad([-X,y,-Z],[X,y,-Z],[X,Y,-Z],[-X,Y,-Z],col);
    this.quad([X,y,-Z],[X,y,Z],[X,Y,Z],[X,Y,-Z],col);this.quad([-X,y,-Z],[-X,y,Z],[-X,Y,Z],[-X,Y,-Z],col)})}
  // profile [[r,y],...] turned about the vertical; col a colour or (i,j)=>colour
  lathe(x,z,prof,n,col,o={}){const f=typeof col=='function'?col:()=>col,sx=o.sx||1,sz=o.sz||1,a0=o.a0||0,a1=o.a1??Math.PI*2;this.at(x,z,o.rot||0,()=>{for(let i=0;i<n;i++){const a=a0+(a1-a0)*i/n,b=a0+(a1-a0)*(i+1)/n;for(let j=0;j+1<prof.length;j++){const[r0,y0]=prof[j],[r1,y1]=prof[j+1],dr=r1-r0,dy=y1-y0,l=Math.hypot(dr,dy)||1;
      const N=t=>[Math.cos(t)*dy/l,-dr/l,Math.sin(t)*dy/l],P=(r,y,t)=>[r*Math.cos(t)*sx,y,r*Math.sin(t)*sz],na=N(a),nb=N(b),c=f(i,j);
      if(r0>1e-6)this.tri(P(r0,y0,a),P(r0,y0,b),P(r1,y1,b),c,na,nb,nb);if(r1>1e-6)this.tri(P(r0,y0,a),P(r1,y1,b),P(r1,y1,a),c,na,nb,na);else if(r0<=1e-6);}}})}
  cyl(x,z,r,h,col,o={}){const y=o.y||0;this.lathe(x,z,[[r,y],[o.r1??r,y+h]],o.n||12,col,o);if((o.r1??r)>0)this.lathe(x,z,[[o.r1??r,y+h],[0,y+h]],o.n||12,o.top||(typeof col=='string'?col:'#ddd'),o)}
  ball(x,y,z,r,col,o={}){const m=o.m||6,pr=[];for(let j=0;j<=m;j++){const a=(o.half?0:-Math.PI/2)+(o.half?Math.PI/2:Math.PI)*j/m;pr.push([r*Math.cos(a),y+(o.sy||1)*r*Math.sin(a)])}pr[m][0]=0;this.lathe(x,z,pr,o.n||10,col,o)}
  tube(a,b,r,col,n=6){const d=b.map((v,i)=>v-a[i]),l=Math.hypot(...d)||1,u=d.map(v=>v/l),h=Math.abs(u[1])>.9?[1,0,0]:[0,1,0];let e=[u[1]*h[2]-u[2]*h[1],u[2]*h[0]-u[0]*h[2],u[0]*h[1]-u[1]*h[0]];const m=Math.hypot(...e);e=e.map(v=>v/m);const g=[u[1]*e[2]-u[2]*e[1],u[2]*e[0]-u[0]*e[2],u[0]*e[1]-u[1]*e[0]];
    for(let i=0;i<n;i++){const N=t=>e.map((v,k)=>v*Math.cos(t)+g[k]*Math.sin(t)),p=N(i/n*6.2832),q=N((i+1)/n*6.2832),P=(o,k)=>o.map((v,j)=>v+k[j]*r);this.tri(P(a,p),P(a,q),P(b,q),col,p,q,q);this.tri(P(a,p),P(b,q),P(b,p),col,p,q,p)}}
  gable(x,z,w,d,h,rh,wall,roof,o={}){const y=o.y||0,e=o.eave??.5;this.box(x,z,w,d,h,wall,{rot:o.rot||0,y});this.at(x,z,o.rot||0,()=>{const X=w/2,Z=d/2,Y=y+h;for(const s of[-1,1]){this.tri([s*X,Y,-Z],[s*X,Y,Z],[s*X,Y+rh,0],o.end||wall)}
    const n=o.stripes||1;for(let i=0;i<n;i++){const c=Array.isArray(roof)?roof[i%roof.length]:roof,x0=-X-e+(w+2*e)*i/n,x1=-X-e+(w+2*e)*(i+1)/n,k=rh*e/Z;for(const s of[-1,1])this.quad([x0,Y-k,s*(Z+e)],[x1,Y-k,s*(Z+e)],[x1,Y+rh,0],[x0,Y+rh,0],c)}})}
  tent(x,z,r,hw,hr,A,B,n=12){const f=i=>i%2?A:B;this.lathe(x,z,[[r,0],[r,hw]],n,f);this.lathe(x,z,[[r*1.08,hw-.4],[r*.62,hw+hr*.24],[r*.3,hw+hr*.55],[.12*r,hw+hr*.86],[0,hw+hr]],n*1,f);this.tube([x,hw+hr,z],[x,hw+hr+3,z],.15,'#d8d2c0');this.quad([x,hw+hr+3,z],[x+2.4,hw+hr+2.4,z],[x+2.4,hw+hr+1.6,z],[x,hw+hr+1.4,z],A)}
  stall(x,z,A,B='#f6f1e4',rot=0,w=5){this.at(x,z,rot,()=>{this.box(0,-.2,w-.4,2.6,2.2,'#b58a5c',{top:'#8a6a48'});for(const s of[-1,1])this.box(s*(w/2-.2),1.6,.25,.25,2.6,'#e8e0cc');const n=6;for(let i=0;i<n;i++){const a=-w/2+w*i/n,b=a+w/n;this.quad([a,4.2,-1.6],[b,4.2,-1.6],[b,2.7,2.2],[a,2.7,2.2],i%2?A:B);this.quad([a,2.7,2.2],[b,2.7,2.2],[b,2.1,2.2],[a,2.1,2.2],i%2?A:B)}})}
  tree(x,z,s=1,col){const g=col||['#4f8a3c','#5b9743','#447a38','#66a04a'][this.rnd()*4|0];this.cyl(x,z,.45*s,3*s,'#6b4f38',{n:6});const L=(q,k)=>{const a=hex(q);return '#'+a.map(v=>Math.max(0,Math.min(255,Math.round(255*Math.pow(v,1/2.2)*k))).toString(16).padStart(2,'0')).join('')};
    for(let i=0;i<9;i++){const a=i*2.4+this.rnd(),r=(i?1.9:0)*s*(.6+.5*this.rnd());this.ball(x+Math.cos(a)*r,(4.6+(i%3)*1.5+this.rnd())*s,z+Math.sin(a)*r,(1.7+.6*this.rnd())*s,L(g,.88+.24*this.rnd()),{n:8,m:5})}}
  bush(x,z,s=1,c='#5b9743'){this.ball(x,.6*s,z,1.1*s,c,{n:8,m:4})}
  person(x,z,col){const c=col||['#d8483e','#3f78c4','#f2c53d','#f4f0e6','#5aa35a','#8e5aa8','#e98a3a','#38405a'][this.rnd()*8|0];this.cyl(x,z,.5,1.7,c,{n:6});this.ball(x,2.15,z,.42,['#e8b993','#8c5f42','#c99069'][this.rnd()*3|0],{n:6,m:4})}
  crowd(x,z,w,d,n){const s=this.s,t=this.tag;this.s=this.cs??41;for(let i=0;i<n;i++){this.tag=i%5<3?CROWD_A:CROWD_B;this.person(x+(this.rnd()-.5)*w,z+(this.rnd()-.5)*d)}this.cs=this.s;this.s=s;this.tag=t}
  bunting(a,b,h){const n=Math.max(4,Math.hypot(b[0]-a[0],b[1]-a[1])/1.6|0),C=['#d8483e','#f2c53d','#3f78c4','#f6f1e4'];let q=null;for(const e of[a,b])this.tube([e[0],0,e[1]],[e[0],h,e[1]],.14,'#e8e0cc');for(let i=0;i<=n;i++){const t=i/n,p=[a[0]+(b[0]-a[0])*t,h-4*t*(1-t)*1.2,a[1]+(b[1]-a[1])*t];if(q)this.tri(q,p,[(q[0]+p[0])/2,(q[1]+p[1])/2-1.3,(q[2]+p[2])/2+.2],C[i%4]);q=p}}
  fence(pts,col='#efe9da',h=1.4){for(let k=0;k+1<pts.length;k++){const a=pts[k],b=pts[k+1],n=Math.max(1,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/3));for(let i=0;i<=n;i++)this.box(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n,.3,.3,h,col);for(const y of[h*.5,h])this.tube([a[0],y,a[1]],[b[0],y,b[1]],.13,col,4)}}
  /** The Ferris wheel's standing parts: `part` 'back' (rear legs, platform) or 'front' (front legs and hub, over the turning rim). */
  wheelStand(x,z,R,part,o={}){const y=R/K+3,s=part=='front'?1:-1;for(const q of[-1,1])this.tube([x+q*R*.55,0,z+s*2.4],[x,y,z+s*1.2],.55,o.leg,8);
    if(part=='front')this.tube([x,y,z-1],[x,y,z+1.8],1.3,o.hub,12);else this.box(x,z+1,R*.9,7,.7,'#a98d6a')}
  /** The turning parts, as they stand at one moment (only to throw their shadow, or half built: `frac`). */
  wheelTurn(x,z,R,o={}){const y=R/K+3,f=o.frac??1,n=20;for(const s of[-.8,.8])for(let i=0;i<n*f;i++){const a=-Math.PI/2+i/n*6.2832,b=a+6.2832/n,P=(t,r)=>[x+r*Math.cos(t),y+r/K*Math.sin(t),z+s];this.tube(P(a,R),P(b,R),.36,RIM);this.tube(P(a,R*.72),P(b,R*.72),.2,RIM);this.tube([x,y,z+s],P(a,R),.2,RIM,5)}
    if(!o.bare)for(let i=0;i<n;i++){const a=i/n*6.2832;this.cabin(x+R*Math.cos(a),y+R/K*Math.sin(a),z,CABINS[i%5])}}
  cabin(x,y,z,c){this.tube([x,y,z-.8],[x,y,z+.8],.18,'#777');this.box(x,z,2.6,1.7,1.9,c,{y:y-3});this.lathe(x,z,[[1.7,y-.4],[0,y+.5]],6,c)}
  truck(x,z,rot,col){this.at(x,z,rot,()=>{this.box(-1.2,0,6.4,2.5,2.8,col,{y:.7});this.box(3.4,0,2.2,2.4,2,'#f4f0e6',{y:.6});this.box(3.9,0,1.3,2.1,.8,'#4a5a68',{y:1.7});for(const a of[-3,3])for(const s of[-1,1])this.at(a,s*1.1,0,()=>this.tube([0,.6,-.2],[0,.6,.2],.6,'#2c2c2e',8))})}
  crates(x,z){for(let i=0;i<5;i++)this.box(x+(i%3)*1.9,z+(i/3|0)*1.8,1.5,1.4,1.3,['#b98d58','#a87c4a','#c89c66'][i%3],{rot:this.rnd()*.4});this.box(x+.9,z+.6,1.4,1.4,1.3,'#b98d58',{y:1.3,rot:.3})}
  bench(x,z,rot=0){this.box(x,z,2.4,.8,.7,'#8a6a48',{rot})}
}
export function hex(h){if(h.length==4)h='#'+[...h.slice(1)].map(c=>c+c).join('');const n=parseInt(h.slice(1),16);return[n>>16&255,n>>8&255,n&255].map(v=>Math.pow(v/255,2.2))}
let gl,cv;const PR={};
function prog(v,f){const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){const o=gl.createShader(t);gl.shaderSource(o,'#version 300 es\nprecision highp float;precision highp sampler2DShadow;'+s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o));gl.attachShader(p,o)}for(const[i,n]of['p','n','c','t'].entries())gl.bindAttribLocation(p,i,n);gl.linkProgram(p);return p}
/**
 * Renders a footprint w×d tiles at `T` px a tile, with `mx` px beside it, `mb` px below and the image `Hp` px high.
 * `tags`: which of the model's triangles to use. Returns a 2D canvas.
 */
export function render(g,ground,w,d,{T=101,mx=26,mb=6,Hp,aspect=.905,tags=[PLAIN,GROUND,SHADOW]}){
  g=pick(g,tags);const ky=T*aspect,Wp=w*T+2*mx,m=mx/T,up=(Hp-mb)/ky-d,vw=Wp/T,vh=Hp/ky;if(!gl){cv=document.createElement('canvas');gl=cv.getContext('webgl2',{alpha:true,premultipliedAlpha:true,preserveDrawingBuffer:true});if(!gl.getExtension('EXT_color_buffer_float')||!gl.getExtension('EXT_float_blend'))throw Error('no float');
    PR.d=prog('uniform mat4 L;in vec3 p;void main(){gl_Position=L*vec4(p,1.);}','void main(){}');
    PR.s=prog(`uniform mat4 L;uniform vec4 V;uniform vec2 J;uniform vec3 S;in vec3 p;in vec3 n;in vec3 c;in float t;out vec3 N,C,Q;out vec2 U;out float I;
      void main(){N=n;C=c;I=t;U=p.xz/S.xy;Q=p;gl_Position=vec4((p.x/17.+V.z)*V.x-1.+J.x,1.-(p.z/17.-p.y/17.*${K}+V.w)*V.y+J.y,-(p.y+${K}*p.z)/400.,1.);}`,
      `uniform mat4 L;uniform sampler2DShadow Z;uniform sampler2D A;uniform vec3 D,E;in vec3 N,C,Q;in vec2 U;in float I;out vec4 o;
      void main(){if(I>1.5&&I<2.5)discard;vec3 n=normalize(N);vec3 e=normalize(vec3(0.,1.,${K}));if(dot(n,e)<0.)n=-n;float k=dot(n,D);vec3 a=C;if(I>.5&&I<1.5)a=pow(texture(A,U).rgb,vec3(2.2));float s=0.;if(k>0.){vec4 q=L*vec4(Q+n*.22,1.);vec3 r=q.xyz*.5+.5;r.z-=.0006;s=k*texture(Z,r);}o=vec4(a*E*s,1.);}`)}
  cv.width=Wp;cv.height=Hp;const n=g.p.length/3,vao=gl.createVertexArray();gl.bindVertexArray(vao);[[g.p,3],[g.n,3],[g.c,3],[g.t,1]].forEach(([a,s],i)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(a),gl.STATIC_DRAW);gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,s,gl.FLOAT,false,0,0)});
  const gt=gl.createTexture();gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,gt);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,ground);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  const SZ=4096,zt=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,zt);gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT32F,SZ,SZ);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);const zf=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,zf);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,zt,0);gl.drawBuffers([gl.NONE]);
  const mk=()=>{const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);const c=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,c);gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA32F,Wp,Hp);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,c);const z=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,z);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT32F,Wp,Hp);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,z);return f};
  const one=mk(),acc=new Float64Array(Wp*Hp*4),buf=new Float32Array(Wp*Hp*4);
  // lights: a soft sun from the upper left, and a cosine sky
  const Lt=[],gA=2.39996;const NS=28,NK=68;for(let i=0;i<NS;i++){const r=.09*Math.sqrt((i+.5)/NS),a=i*gA;const v=[-.62+r*Math.cos(a),1,.22+r*Math.sin(a)],l=Math.hypot(...v);Lt.push([v.map(q=>q/l),[1.04,1.0,.9].map(q=>q*.80/NS)])}
  for(let i=0;i<NK;i++){const y=1-(i+.5)/NK*.97,r=Math.sqrt(1-y*y),a=i*gA;Lt.push([[r*Math.cos(a),y,r*Math.sin(a)],[.84,.95,1.12].map(q=>q*.72/NK)])}
  if(g.front){for(let i=0;i<NS;i++){const v=Lt[i][0];const u=[v[0]*.85,v[1],v[2]+.38],l=Math.hypot(...u);Lt[i][0]=u.map(q=>q/l)}for(let i=0;i<14;i++){const a=(i/13-.5)*1.5,v=[Math.sin(a)*.9,.45+.2*(i%3),Math.cos(a)],l=Math.hypot(...v);Lt.push([v.map(q=>q/l),[.022,.0215,.0205]])}}
  const cx=w*TILE/2,cz=d*TILE/2,R=Math.hypot(w,d)*TILE/2+up*TILE*.8;gl.enable(gl.DEPTH_TEST);
  Lt.forEach(([D,E],li)=>{const f=D,h=Math.abs(f[1])>.95?[1,0,0]:[0,1,0];let r=[h[1]*f[2]-h[2]*f[1],h[2]*f[0]-h[0]*f[2],h[0]*f[1]-h[1]*f[0]];const l=Math.hypot(...r);r=r.map(v=>v/l);const u=[f[1]*r[2]-f[2]*r[1],f[2]*r[0]-f[0]*r[2],f[0]*r[1]-f[1]*r[0]],c=[cx,0,cz],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    const M=[r[0]/R,u[0]/R,-f[0]/R/1.5,0,r[1]/R,u[1]/R,-f[1]/R/1.5,0,r[2]/R,u[2]/R,-f[2]/R/1.5,0,-dot(r,c)/R,-dot(u,c)/R,dot(f,c)/R/1.5,1];
    gl.bindFramebuffer(gl.FRAMEBUFFER,zf);gl.viewport(0,0,SZ,SZ);gl.clear(gl.DEPTH_BUFFER_BIT);gl.useProgram(PR.d);gl.uniformMatrix4fv(gl.getUniformLocation(PR.d,'L'),false,M);gl.drawArrays(gl.TRIANGLES,0,n);
    gl.bindFramebuffer(gl.FRAMEBUFFER,one);gl.viewport(0,0,Wp,Hp);if(li%4==0){gl.clearColor(0,0,0,0);}
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);const P=PR.s,U=q=>gl.getUniformLocation(P,q);gl.useProgram(P);gl.uniformMatrix4fv(U('L'),false,M);gl.uniform4f(U('V'),2/vw,2/vh,m,up);const j=[(li*.754877)%1-.5,(li*.569840)%1-.5];gl.uniform2f(U('J'),j[0]*2/Wp,j[1]*2/Hp);gl.uniform3f(U('S'),w*TILE,d*TILE,0);gl.uniform3f(U('D'),...D);gl.uniform3f(U('E'),...E);gl.uniform1i(U('Z'),0);gl.uniform1i(U('A'),1);gl.drawArrays(gl.TRIANGLES,0,n);
    gl.readPixels(0,0,Wp,Hp,gl.RGBA,gl.FLOAT,buf);for(let i=0;i<buf.length;i++)acc[i]+=buf[i]});
  const o=document.createElement('canvas');o.width=Wp;o.height=Hp;const x=o.getContext('2d'),im=x.createImageData(Wp,Hp),NL=Lt.length;for(let y=0;y<Hp;y++)for(let X=0;X<Wp;X++){const s=((Hp-1-y)*Wp+X)*4,t=(y*Wp+X)*4,al=acc[s+3]/NL;if(!al)continue;for(let k=0;k<3;k++)im.data[t+k]=255*Math.pow(Math.min(1,acc[s+k]/al),1/2.2);im.data[t+3]=255*al}x.putImageData(im,0,0);return o}
/** The model's triangles with these tags. */
function pick(g,tags){const o={p:[],n:[],c:[],t:[],front:g.front};for(let i=0;i<g.t.length;i++)if(tags.includes(g.t[i])){o.p.push(g.p[i*3],g.p[i*3+1],g.p[i*3+2]);o.n.push(g.n[i*3],g.n[i*3+1],g.n[i*3+2]);o.c.push(g.c[i*3],g.c[i*3+1],g.c[i*3+2]);o.t.push(g.t[i])}return o}
/** Ground painter in metres. */
export function paint(w,d,base='#7ab55c'){const c=document.createElement('canvas'),s=20;c.width=w*TILE*s;c.height=d*TILE*s;const x=c.getContext('2d');x.scale(s,s);x.fillStyle=base;x.fillRect(0,0,w*TILE,d*TILE);let q=9;const r=()=>(q=(q*16807)%2147483647)/2147483647;for(let i=0;i<w*d*160;i++){x.fillStyle=r()<.5?'rgba(40,80,20,.06)':'rgba(220,240,150,.07)';const a=.3+r()*.9;x.fillRect(r()*w*TILE,r()*d*TILE,a,a*.6)}
  const PA=[];const api={x,c,rect(a,b,W,H,col){x.fillStyle=col;x.fillRect(a,b,W,H)},path(pts,W,col='#d9c39a',edge='#b99f74'){PA.push([pts,W,col,edge]);x.lineCap='butt';x.lineJoin='miter';for(const k of[0,1])for(const[P,w,c,e]of PA){x.strokeStyle=k?c:e;x.lineWidth=k?w:w+.7;x.beginPath();P.forEach((p,i)=>i?x.lineTo(...p):x.moveTo(...p));x.stroke()}},disc(a,b,r1,col,r2=r1){x.fillStyle=col;x.beginPath();x.ellipse(a,b,r1,r2,0,0,7);x.fill()},mow(a,b,W,H,n,vert){for(let i=0;i<n;i++)if(i%2){x.fillStyle='rgba(255,255,200,.10)';vert?x.fillRect(a+W*i/n,b,W/n,H):x.fillRect(a,b+H*i/n,W,H/n)}},line(pts,col,W){x.strokeStyle=col;x.lineWidth=W;x.beginPath();pts.forEach((p,i)=>i?x.lineTo(...p):x.moveTo(...p));x.stroke()}};return api}
