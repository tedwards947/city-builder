// One muted headless Chrome tab over the DevTools protocol (scripts/smoke/harness.mjs starts it).
import { launch as _l, serve, sleep } from '../smoke/harness.mjs';
export { serve, sleep };
export async function open(port, { width=1440, height=900, dpr=1.5 }={}) {
  const info = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json();
  const ws = new WebSocket(info.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
  let id=0; const w=new Map(), errors=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id){const p=w.get(m.id);w.delete(m.id);m.error?p[1](new Error(m.error.message)):p[0](m.result)} else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description)};
  const send=(method,params={})=>new Promise((r,j)=>{w.set(++id,[r,j]);ws.send(JSON.stringify({id,method,params}))});
  for(const d of ['Page','Runtime','DOM'])await send(d+'.enable');
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false});
  const js=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text); return r.result.value};
  return {send,js,errors};
}
export const launch=_l;
