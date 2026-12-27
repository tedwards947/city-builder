// npm run marathon:tune -- --save <path> [options]
//
// The marathon on a saved city (src/balance/marathonRun.ts): a whole race per route and set of fixes, with each
// wave's medal, spectators in, residents held up and traffic crossing. Changes nothing in the game or the save.
//
// Options:
//   --save <path>        a .citysave.json (repeat, or a comma list, for several cities)
//   --route all          short | medium | long | all (default all)
//   --fixes <sets>       sets of fixes split by ';', each a comma list (default "none;widen;line;widen,line,line2"):
//                          none          nothing
//                          widen         every street within 3 tiles of the course widened to an avenue
//                          line          a subway line across the course (inside the loop and beyond it on each side)
//                          line2         a second line at right angles
//                          ring          a new avenue 2 tiles outside the course, all the way round
//                          half          the same on the half of the loop nearest the city's middle (a bypass)
//                          parallel      the nearest street outside the course alongside it widened to an avenue
//                          highway       every avenue within 3 tiles of the course raised to a highway
//                          open          a new avenue 2 tiles outside the course, on open land only (no home cleared)
//                          swapX@break   trial: wave 2 on the offered route of size X instead (swap: the next size)
//                          mN            N marshals (a trial, no tool yet) at the busiest crossings: crossing costs 6, not 24
//                          mNbad         N marshals bunched together by the busiest crossing
//                          mNwave@break  in the break, N marshals moved to the crossings wave 1 used most (after mN, or alone)
//                          name@break    the fix in the break between the waves instead of before the race
//   --medals <json>      medal limits to try, as sim/marathon.ts MARATHON.medals
//   --minpop N           let a city under the marathon's minimum bid (to try one near 50k)
//   --loadweight W       trial: prefer routes that carry more traffic (score − W per % of the city's road travel)
//   --wave2 S            trial: wave 2's spectators × S (as the fair's days grow)
//   --shutin K           trial: the route finder's shut-in and only-road judges × K (0: off)
//   --busy B             trial: route legs follow busy roads (a road's cost ÷ (1 + B × its load))
//   --finish F           share F of the places at the finish doors (MARATHON.finishShare)
//   --crowd X            places × X
//   --small S            places per resident, the crowd's ceiling (MARATHON.seatsShare; 1 for the fair's curve alone)
//   --norail             a rail-free copy of each city: every station and track removed before the race
//                          finish fixes: fwiden (streets within 8 tiles of the finish widened), fstation (a station
//                          within walking distance of the finish on a line of its own to the densest housing),
//                          fline (a station by the finish and 3 more in the densest housing round it, in a chain),
//                          archK (K 0–7: the arch dragged to the spot K/8 through the course's finish spots;
//                          archK@break moves it for wave 2). No arch fix: the default spot.
//   --draw <specs>       drawn routes instead of the offers (comma list, or all): sug-short, sug-medium, sug-long,
//                          station, paid0, paid1, paid2, plain (src/balance/marathonRun.ts drawCandidates); each
//                          city's candidates are listed first, with the time to join them
//   --jobs N             races at once (default: cores − 1, at most 6)
//   --out <file>         also write the results as JSON
//
// Example (engine, on the owner's city): npm run marathon:tune -- --save ~/Downloads/city.citysave.json

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { fork } from 'node:child_process';
import { cpus } from 'node:os';

const args = process.argv.slice(2);
const root = resolve(dirname(new URL(import.meta.url).pathname), '..');

if (args[0] === '--cands') {
  // A child: a city's drawn candidates.
  const job = JSON.parse(args[1]);
  const { createServer } = await import('vite');
  const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const mod = await server.ssrLoadModule('/src/balance/marathonRun.ts');
    process.send?.(mod.drawCandidatesOf(readFileSync(job.save, 'utf8'), job.noRail));
  } catch (e) {
    process.send?.({ error: String(e?.stack ?? e) });
  } finally {
    await server.close();
    process.exit(0);
  }
}

if (args[0] === '--one') {
  // A child: one race, its result on stdout as one JSON line.
  const job = JSON.parse(args[1]);
  const { createServer } = await import('vite');
  const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  try {
    const mod = await server.ssrLoadModule('/src/balance/marathonRun.ts');
    const r = mod.runMarathon(readFileSync(job.save, 'utf8'), { route: job.route, points: job.points, fixes: job.fixes, medals: job.medals, minPopulation: job.minPopulation, loadWeight: job.loadWeight, wave2: job.wave2, shutInWeight: job.shutInWeight, busy: job.busy, finish: job.finish, crowd: job.crowd, small: job.small, noRail: job.noRail });
    process.send?.({ ...job, result: r });
  } catch (e) {
    process.send?.({ ...job, result: { error: String(e?.stack ?? e) } });
  } finally {
    await server.close();
    process.exit(0);
  }
}

const all = (name) => args.flatMap((a, k) => (a === name ? [args[k + 1]] : [])).filter(Boolean);
const opt = (name, def) => all(name)[0] ?? def;
const saves = all('--save').flatMap((s) => s.split(',')).map((s) => resolve(s.replace(/^~/, process.env.HOME ?? '~')));
if (saves.length === 0) { console.error('marathon:tune needs --save <path to a .citysave.json>'); process.exit(1); }
const routes = opt('--route', 'all') === 'all' ? ['short', 'medium', 'long'] : opt('--route').split(',');
const fixSets = opt('--fixes', 'none;widen;line;widen,line,line2').split(';').map((s) => s.split(',').filter((f) => f && f !== 'none'));
const medals = opt('--medals') ? JSON.parse(opt('--medals')) : undefined;
const minPopulation = opt('--minpop') ? Number(opt('--minpop')) : undefined;
const loadWeight = opt('--loadweight') ? Number(opt('--loadweight')) : undefined;
const wave2 = opt('--wave2') ? Number(opt('--wave2')) : undefined;
const shutInWeight = opt('--shutin') !== undefined ? Number(opt('--shutin')) : undefined;
const busy = opt('--busy') !== undefined ? Number(opt('--busy')) : undefined;
const finish = opt('--finish') !== undefined ? Number(opt('--finish')) : undefined;
const crowd = opt('--crowd') !== undefined ? Number(opt('--crowd')) : undefined;
const small = opt('--small') !== undefined ? Number(opt('--small')) : undefined;
const noRail = args.includes('--norail');
const jobsAtOnce = Math.max(1, Number(opt('--jobs', Math.min(6, Math.max(1, cpus().length - 1)))));

const jobs = [];
const draw = opt('--draw');
if (draw) {
  const want = draw === 'all' ? ['sug-short', 'sug-medium', 'sug-long', 'station', 'paid0', 'paid1', 'paid2', 'plain'] : draw.split(',');
  const lists = await Promise.all(saves.map((save) => new Promise((done) => {
    const child = fork(new URL(import.meta.url).pathname, ['--cands', JSON.stringify({ save, noRail })], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    let got = null;
    child.on('message', (m) => { got = m; });
    child.on('exit', () => done({ save, ...(got ?? { error: 'stopped' }) }));
  })));
  for (const l of lists) {
    console.log(`${basename(l.save)}: ${l.error ?? `${Math.round(l.pop)} residents, map context ${l.ctxMs} ms, joining as each point is added (ms): ${l.joinMs.join(' ')}`}`);
    for (const c of l.candidates ?? []) {
      console.log(`  ${c.spec.padEnd(11)} ${String(c.length).padStart(3)} tiles  scenery ${c.scenery.toFixed(2)}  load ${(100 * c.load).toFixed(1)}%  prize ×${c.prize.toFixed(2)}${c.ms !== undefined ? `  (suggest ${c.ms} ms)` : ''}`);
      if (want.includes(c.spec)) for (const fixes of fixSets) jobs.push({ save: l.save, route: c.spec, points: c.points, cand: c, fixes, medals, minPopulation, loadWeight, wave2, shutInWeight, busy, finish, crowd, small, noRail });
    }
  }
} else for (const save of saves) for (const route of routes) for (const fixes of fixSets) jobs.push({ save, route, fixes, medals, minPopulation, loadWeight, wave2, shutInWeight, busy, finish, crowd, small, noRail });

const results = [];
const pct = (x, d = 0) => (x === undefined ? '-' : (100 * x).toFixed(d) + '%');
const line = (j) => {
  const r = j.result;
  const city = basename(j.save).replace(/\.citysave\.json$/, '');
  const fixes = j.fixes.length ? j.fixes.join('+') : 'nothing';
  if (r.error) return `${city.padEnd(18)} ${j.route.padEnd(6)} ${fixes.padEnd(22)} ${r.error.split('\n')[0]}`;
  const waves = r.waves.map((w) => (w.medal ?? '-')[0]).join('');
  const held = r.waves.map((w) => pct(w.held, 1)).join('/'), cross = r.waves.map((w) => pct(w.cross)).join('/'), fill = r.waves.map((w) => pct(w.fill)).join('/');
  const jam = r.waves.map((w) => pct(w.jam)).join('/');
  const arch = (a) => (a ? `@${a.k}/${a.of} catch ${pct(a.catch)} st ${a.carrying}/${a.stations}${a.few ? ' FEW' : ''}` : '-');
  const cj = r.finish ? ` crowd-jam ${r.waves.map((w) => pct(w.crowdJam)).join('/')} walk ${r.waves.map((w) => pct(w.walk)).join('/')}${r.waves.some((w) => w.few) ? ' few:' + r.waves.map((w) => (w.few ? 'y' : 'n')).join('') : ''} arch ${r.waves.map((w) => arch(w.arch)).join(' | ')}` : '';
  const cost = Object.values(r.fixes ?? {}).reduce((s, f) => s + (f?.cost ?? 0), 0);
  const pcUsed = Object.values(r.fixes ?? {}).reduce((s, f) => s + (f?.pc ?? 0), 0);
  return `${city.padEnd(18)} ${j.route.padEnd(6)} ${fixes.padEnd(22)} ${String(r.medal).padEnd(6)}${r.prize !== undefined ? ` ×${r.prize.toFixed(2)}` : ''} [${waves}]  held ${held.padEnd(11)} crossing ${cross.padEnd(8)} jam ${jam.padEnd(8)}${cj} in ${fill.padEnd(8)} ◆${Math.round(r.pc)} (load ${pct(r.load, 1)}, ${r.tiles} tiles, fixes $${Math.round(cost).toLocaleString('en-US')} ◆${pcUsed} of $${Math.round(r.money).toLocaleString('en-US')}, ${Math.round(r.ms / 1000)} s)`;
};

console.log(`${jobs.length} races, ${jobsAtOnce} at once`);
if (jobs.length === 0) process.exit(0);
let next = 0;
await new Promise((done) => {
  let running = 0;
  const start = () => {
    while (running < jobsAtOnce && next < jobs.length) {
      const job = jobs[next++];
      running++;
      const child = fork(new URL(import.meta.url).pathname, ['--one', JSON.stringify(job)], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
      let got = false;
      child.on('message', (m) => { got = true; results.push(m); console.log(line(m)); });
      child.on('exit', () => { if (!got) { const m = { ...job, result: { error: 'the race process stopped' } }; results.push(m); console.log(line(m)); } running--; if (next >= jobs.length && running === 0) done(); else start(); });
    }
  };
  start();
});
const out = opt('--out');
if (out) { writeFileSync(resolve(out), JSON.stringify(results, null, 1)); console.log('wrote', resolve(out)); }
