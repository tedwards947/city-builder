// Browser smoke run: the same actions on the same saves, writing down what the player could see, so two builds of the
// game can be compared. Run by hand (not in CI):
//
//   node scripts/smoke/run.mjs --out /tmp/before --root ../some-main-checkout
//   node scripts/smoke/run.mjs --out /tmp/after
//   diff -r /tmp/before /tmp/after
//
// --jobs 4: pages at once. --port 5240: of the dev server (give two runs at once different ports).
// --root: the source tree to serve (default: this one). --only fair,marathon: some scenarios. A step that could not be
// done is written as MISSING and counted at the end: the run is then not proof of anything about that step.
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve, launch, openPage } from './harness.mjs';
import { SCENARIOS } from './scenarios.mjs';

const here = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i < 0 ? fallback : process.argv[i + 1]; };
const root = resolve(arg('root', here));
const out = resolve(arg('out', join(tmpdir(), 'concretta-smoke-out')));
const only = arg('only', null)?.split(',');
const port = Number(arg('port', 5240));
// Pages at once. Each has its own clock and storage, so they do not affect what each other does.
const jobs = Number(arg('jobs', 4));

mkdirSync(out, { recursive: true });
const server = await serve(root, port);
const chrome = await launch();
let failed = false, missing = 0, errors = 0;
// Stopped by hand: the browser and its profile go too.
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void chrome.close().finally(() => process.exit(1)));
try {
  const queue = SCENARIOS.filter((s) => !only || only.some((o) => s.name.startsWith(o)));
  const one = async (s) => {
    const started = Date.now();
    const page = await openPage(chrome.port, s.device);
    const log = [];
    try {
      // The saves come from this tree whichever one is served, so both runs load the same cities.
      await s.run(page, { url: server.url, log, repo: here });
    } catch (err) {
      failed = true;
      log.push('## FAILED ' + String(err.message ?? err).split('\n')[0]);
      console.error(s.name, err.message);
    } finally {
      for (const e of page.errors) log.push('PAGE ERROR ' + e);
      errors += page.errors.length;
      await page.close();
    }
    const lost = log.filter((l) => l.startsWith('MISSING')).length;
    missing += lost;
    writeFileSync(join(out, s.name + '.txt'), log.join('\n') + '\n');
    console.log(`${s.name}: ${log.filter((l) => l.startsWith('## ')).length} steps, ${lost} missing, ${((Date.now() - started) / 1000).toFixed(0)} s`);
  };
  await Promise.all(Array.from({ length: jobs }, async () => { for (let s = queue.shift(); s; s = queue.shift()) await one(s); }));
} finally {
  await chrome.close();
  await server.close();
}
console.log(`${failed ? 'FAILED' : 'done'}: ${missing} missing, ${errors} page errors; written to ${out}`);
process.exit(failed ? 1 : 0);
