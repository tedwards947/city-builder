// Prints whether the Chrome on port CDP (9444) draws with the graphics card: node scripts/perf/gpu.mjs
import { connect } from './cdp.mjs';
const c = await connect(+(process.env.CDP ?? 9444));
await c.send('Page.enable'); await c.send('Page.navigate', { url: 'chrome://gpu' }); await c.sleep(4000);
const t = await c.ev(`(document.querySelector('info-view')?.shadowRoot?.textContent ?? document.body.innerText)`);
for (const k of ['Canvas:', 'Compositing:', 'Rasterization:', 'GL_RENDERER', 'ANGLE', 'Skia Backend', 'WebGL:']) { const i = t.indexOf(k); if (i >= 0) console.log(t.slice(i, i + 110).replace(/\s+/g, ' ')); }
process.exit(0);
