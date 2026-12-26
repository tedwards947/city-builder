// Parts the Herculean Games' buildings share: marble arches, laurel wreaths, banners, cypresses, paving.
export const M='#f3eddf',M2='#ddd4c1',CR='#f8f2e2',GOLD='#e3b23c',RED='#c8453c',BLU='#3f78c4',GR='#6cb14e';
/** A panel facing the viewer. */
export const q=(g,x,y,z,w,h,c)=>g.quad([x-w/2,y,z],[x+w/2,y,z],[x+w/2,y+h,z],[x-w/2,y+h,z],c);
export const arch=(g,x,y,z,w,h,c)=>{const r=w/2;q(g,x,y,z,w,h-r,c);for(let i=0;i<8;i++){const a=Math.PI*i/8,b=Math.PI*(i+1)/8;g.tri([x,y+h-r,z],[x+r*Math.cos(a),y+h-r+r*Math.sin(a),z],[x+r*Math.cos(b),y+h-r+r*Math.sin(b),z],c)}};
export const wreath=(g,x,y,z,R,c='#3d8a47')=>{for(const s of[-1,1])for(let i=0;i<9;i++){const a=-Math.PI/2+s*(.18+i*.29),px=x+R*Math.cos(a),py=y+R*Math.sin(a),t=a+s*1.1;for(const o of[-.5,.5]){const u=t+o*s,l=R*.42;g.tri([px-Math.sin(u)*l*.22,py+Math.cos(u)*l*.22,z],[px+Math.sin(u)*l*.22,py-Math.cos(u)*l*.22,z],[px+Math.cos(u)*l,py+Math.sin(u)*l,z],i%2?c:'#5aa85c')}}};
export const banner=(g,x,z,c,h=8,mark=true)=>{g.tube([x,0,z],[x,h,z],.16,CR);g.quad([x+.1,h,z],[x+2,h,z],[x+2,h-4.6,z],[x+.1,h-4.6,z],c);if(mark)wreath(g,x+1.05,h-2.1,z+.06,.62,GOLD)};
export const cypress=(g,x,z,s=1)=>g.lathe(x,z,[[.4*s,0],[1.5*s,1.6*s],[1.3*s,5*s],[0,10*s]],9,(i)=>i%2?'#3f7a3c':'#478543');
export const pave=(p,x,y,w,h,c='#dcd4c3')=>{p.rect(x,y,w,h,c);p.x.strokeStyle='rgba(120,105,80,.20)';p.x.lineWidth=.18;for(let i=0;i<=w;i+=3){p.x.beginPath();p.x.moveTo(x+i,y);p.x.lineTo(x+i,y+h);p.x.stroke()}for(let i=0;i<=h;i+=3){p.x.beginPath();p.x.moveTo(x,y+i);p.x.lineTo(x+w,y+i);p.x.stroke()}};
