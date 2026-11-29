// npm run balance [-- options]
//
// Balance Lab: plays scripted personas on the real sim for each PC variant and
// city, grades the targets in src/balance/targets.ts, and writes one JSON
// report to balance-results/latest.json (the previous one is kept as
// previous.json and used for trends).
//
// Cities: a fresh 128×128 town every run (seeds 7, 11, 23, graded as one: --fresh-seeds); the owner's testcity1 if it is on
// this machine (cities/testcity1.citysave.json or ~/Downloads/
// testcity1.citysave.json; never commit it); the owner's golden-1
// (cities/golden-1.citysave.json, 35k residents: committed with the owner's OK, #392,
// so the nightly has it; in the standard suite since 2026-11-20); the owner's smallercity
// (cities/smallercity.citysave.json, 12.7k residents, committed with the owner's OK, #443); every cities/gen-*.citysave.json
// (generated cities); and any --city <file>. In the svc and taxdebt suites each saved city runs on three random sequences
// (seed offsets 0, 1, 2; graded as one like the fresh map: --save-seeds, 0 for one run).
//
// Six suites: "pc" grades the PC targets per PC variant; "svc" the services targets per
// school / hospital capacity preset; "econ" grades the
// economy targets per economy preset (the Planner on the city's own money); "trade" the
// seaport and goods targets per trade preset, on saved cities only; "taxdebt" the debt and
// tax-level targets per preset; "airport" the airport targets under the shipped numbers (the
// airport built on each saved city, 60 days against a twin without it); "rail" the rail targets
// under the shipped numbers (a suburb joined to each saved city by a long street and one line,
// 180 days against a street-only twin; a real-money Planner's bank on fresh maps); "landscape"
// the landscaping targets under the shipped numbers (tree, green-vibe and water probes on each
// saved city; a tree-belt probe on a made-up map, graded on fresh maps); "lots" the 2×2 merged-lot
// targets under the shipped numbers (3 seeds × 360 days of merging on each saved city, its own merged
// lots undone first, and a capacity probe; saved cities up to 40k residents, --lots-max-pop to change).
// "stadium" the stadium targets under the shipped numbers (the stadium beside the homes on each saved
// city, three events as is against a twin, with avenues within 10 tiles, and prepared); "leisure"
// the steady-attraction targets (museum and parks against twins, the leisure need, tourism); "connections"
// the outside-connection targets (highway points and a rail point joined on copies of each saved city); "capstones"
// each capstone alone against the small buildings it replaces (saved cities of about 20k or more).
// Cities above 20k residents only run the econ, lots, stadium and leisure suites (--pc-max-pop to change; it applies to svc too).
//
// Options:
//   --suite pc|econ|svc|trade|taxdebt|airport|rail|landscape|lots|stadium|leisure|connections|capstones  one suite only (default all thirteen)
//   --variants Off,A,B,C,D,T which PC number sets (default Off, the shipped numbers, only: PC is watched, not tuned)
//   --presets shipped,...    which economy presets (default: shipped = Tight, original, recommended, generous)
//   --svc-presets shipped,.. which services capacity presets (src/balance/services.ts; default all)
//   --trade-presets shipped,.. which seaport / goods presets (src/balance/trade.ts; default all)
//   --taxdebt-presets shipped,.. which debt-drain / tax-level presets (src/balance/taxdebt.ts; default all)
//   --pc-max-pop 20000       saved cities above this skip the PC and services suites
//   --lots-max-pop 40000     saved cities above this skip the 2×2 lots suite
//   --personas planner,...   which personas (default all)
//   --days-fresh 300         game days on fresh cities
//   --days-save 150          game days on saved cities
//   --quick                  PC variant B and preset recommended, fresh city only, 120 days: a fast check
//   --no-saves               fresh city only
//   --no-fresh               saved cities only (no fresh 128×128 town)
//   --jobs N                 run one child process per suite × city, N at a time, and merge their
//                            reports (default: one less than the machine's cores; --jobs 1 = one process)
//   --previous <file>        the report to compare against (default: the --out file as it was)
//   --city <file>            add a saved city (repeatable)
//   --out <file>             where to write (default balance-results/latest.json)
//   --summary-md <file>      also write a short markdown summary (e.g. a CI job summary)
//   --tuned <file>           grade this auto-tuner result as PC variant 'T' (default T: src/balance/tunedT.ts)
//
// Exit code is 0 whatever the targets say: the lab reports, it doesn't gate.

import { createServer } from 'vite';
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, basename, dirname, resolve } from 'node:path';
import { execSync, spawn } from 'node:child_process';
import { availableParallelism, tmpdir } from 'node:os';

const args = process.argv.slice(2);
const opt = (name) => { const k = args.indexOf(name); return k >= 0 ? args[k + 1] : undefined; };
const quick = args.includes('--quick');
const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
const out = resolve(opt('--out') ?? join(root, 'balance-results', 'latest.json'));

const saves = [];
if (!quick && !args.includes('--no-saves')) {
  for (const p of [join(root, 'cities', 'testcity1.citysave.json'), join(homedir(), 'Downloads', 'testcity1.citysave.json')]) {
    if (existsSync(p)) { saves.push({ id: 'testcity1', path: p }); break; }
  }
  const golden1 = join(root, 'cities', 'golden-1.citysave.json');
  if (existsSync(golden1)) saves.push({ id: 'golden-1', path: golden1 });
  // The owner's mid-game city (12.7k residents, rail, beach park; PR #443, owner 2026-11-20).
  const smaller = join(root, 'cities', 'smallercity.citysave.json');
  if (existsSync(smaller)) saves.push({ id: 'smallercity', path: smaller });
  const dir = join(root, 'cities');
  if (existsSync(dir)) for (const f of readdirSync(dir).sort()) if (/^gen-.*\.citysave\.json$/.test(f)) saves.push({ id: f.replace('.citysave.json', ''), path: join(dir, f) });
}
args.forEach((a, k) => { if (a === '--city' && !saves.some((s) => resolve(s.path) === resolve(args[k + 1]))) saves.push({ id: basename(args[k + 1]).replace('.citysave.json', ''), path: args[k + 1] }); });

// The fresh map is blank land, so its seed only changes the random sequence: it is run on a few seeds and each
// target graded on most of them passing (lab.ts combineFreshSeeds; ENGINEER 3, 2026-11-27). --fresh-seeds 7 for one.
const freshSeeds = (opt('--fresh-seeds') ?? '7,11,23').split(',').map(Number).filter(Number.isFinite);
const fresh = args.includes('--no-fresh') ? [] : freshSeeds.map((seed) => ({ id: `fresh-128@s${seed}`, kind: 'fresh', size: 128, seed }));
const cities = [...fresh, ...saves.map((s) => ({ id: s.id, kind: 'save', text: readFileSync(s.path, 'utf8') }))];
const list = (s) => (s ? s.split(',').map((x) => x.trim()).filter(Boolean) : undefined);
const previousPath = opt('--previous') ?? out;
const previous = existsSync(previousPath) ? JSON.parse(readFileSync(previousPath, 'utf8')) : null;
const ALL_SUITES = ['pc', 'econ', 'svc', 'trade', 'taxdebt', 'airport', 'rail', 'landscape', 'lots', 'stadium', 'leisure', 'connections', 'capstones'];
const jobs = Math.max(1, Number(opt('--jobs') ?? Math.max(1, availableParallelism() - 1)));
const tuned = opt('--tuned') ? JSON.parse(readFileSync(opt('--tuned'), 'utf8')) : null;
const variants = quick ? ['B'] : list(opt('--variants')) ?? ['Off'];
if (tuned && !variants.includes('T')) variants.push('T');

let gitSha = null;
try { gitSha = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim(); } catch { /* not a git checkout */ }

/** Options passed on to every child, as given (all but the ones the parent sets per job). */
const PASS = ['--save-seeds', '--variants', '--presets', '--svc-presets', '--trade-presets', '--taxdebt-presets', '--pc-max-pop', '--lots-max-pop', '--personas', '--days-fresh', '--days-save', '--tuned'];

/** One child per suite × city, `jobs` at a time; their reports. Log lines are tagged with the job. */
async function runChildren() {
  const suites = opt('--suite') ? [opt('--suite')] : ALL_SUITES;
  const passOn = PASS.flatMap((k) => (opt(k) !== undefined ? [k, opt(k)] : []));
  if (quick) passOn.push('--quick');
  const dir = join(tmpdir(), `balance-${process.pid}`);
  mkdirSync(dir, { recursive: true });
  const todo = [];
  for (const suite of suites) {
    for (const f of fresh) todo.push({ tag: `${suite}/${f.id}`, args: ['--suite', suite, '--no-saves', '--fresh-seeds', String(f.seed), '--no-combine'] });
    for (const sv of saves) todo.push({ tag: `${suite}/${sv.id}`, args: ['--suite', suite, '--no-saves', '--no-fresh', '--city', sv.path] });
  }
  console.log(`${todo.length} jobs (${suites.length} suites × ${fresh.length + saves.length} cities), ${jobs} at a time`);
  const reports = [];
  let next = 0;
  const one = async () => {
    while (next < todo.length) {
      const job = todo[next++], file = join(dir, `${todo.indexOf(job)}.json`);
      const childArgs = [join(root, 'scripts', 'balance.mjs'), ...job.args, ...passOn, '--jobs', '1', '--out', file, '--previous', previousPath];
      const code = await new Promise((done) => {
        const c = spawn(process.execPath, childArgs, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
        let buf = '';
        const line = (chunk) => { buf += chunk; let k; while ((k = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, k); buf = buf.slice(k + 1); if (l && !/^written |^pc best:| pass \d+  fail \d+  n\/a \d+$/.test(l)) console.log(l); } };
        c.stdout.on('data', line);
        c.stderr.on('data', (d) => process.stderr.write(`[${job.tag}] ${d}`));
        c.on('close', done);
      });
      if (code !== 0 || !existsSync(file)) { console.error(`[${job.tag}] failed (exit ${code})`); continue; }
      reports.push(JSON.parse(readFileSync(file, 'utf8')));
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, todo.length) }, one));
  return reports;
}

const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
try {
  const { runLab, mergeReports } = await server.ssrLoadModule('/src/balance/lab.ts');
  const t0 = Date.now();
  const report = jobs > 1 ? mergeReports(await runChildren(), previous) : runLab({
    suites: opt('--suite') ? [opt('--suite')] : undefined,
    variants,
    customVariants: tuned ? { T: { name: 'Tuned', desc: `Auto-tuner result from ${tuned.start} (${tuned.evals} evaluations, ${tuned.generatedAt}).`, values: tuned.best.values } } : undefined,
    econPresets: quick ? ['recommended'] : list(opt('--presets')),
    svcPresets: quick ? ['shipped'] : list(opt('--svc-presets')),
    tradePresets: quick ? ['shipped'] : list(opt('--trade-presets')),
    taxDebtPresets: quick ? ['shipped'] : list(opt('--taxdebt-presets')),
    pcMaxPopulation: opt('--pc-max-pop') ? Number(opt('--pc-max-pop')) : undefined,
    lotsMaxPopulation: opt('--lots-max-pop') ? Number(opt('--lots-max-pop')) : undefined,
    personas: list(opt('--personas')),
    daysFresh: Number(opt('--days-fresh') ?? (quick ? 120 : 300)),
    daysSave: Number(opt('--days-save') ?? 150),
    cities,
    previous,
    combineSeeds: !args.includes('--no-combine'),
    // Saved cities in the svc and taxdebt suites run on these seed offsets (lab.ts SEEDED_SAVE_SUITES); --save-seeds 0 for one run.
    saveSeeds: opt('--save-seeds') ? opt('--save-seeds').split(',').map(Number).filter(Number.isFinite) : undefined,
    log: (l) => console.log(l),
  });
  report.gitSha = gitSha;
  report.durationSec = Math.round((Date.now() - t0) / 1000);
  mkdirSync(dirname(out), { recursive: true });
  if (existsSync(out)) renameSync(out, join(dirname(out), 'previous.json'));
  writeFileSync(out, JSON.stringify(report, null, 1));
  console.log(`\nwritten ${out} (${report.durationSec}s)`);
  for (const [v, s] of Object.entries(report.summary)) console.log(`pc   ${v.padEnd(12)} pass ${s.pass}  fail ${s.fail}  n/a ${s.na}`);
  if (report.best) console.log(`pc best: ${[report.best.variant, ...report.best.tied].join(' = ')} (${report.best.pass}/${report.best.of})`);
  for (const [v, s] of Object.entries(report.econSummary)) console.log(`econ ${v.padEnd(12)} pass ${s.pass}  fail ${s.fail}  n/a ${s.na}`);
  for (const [v, s] of Object.entries(report.svcSummary ?? {})) console.log(`svc  ${v.padEnd(12)} pass ${s.pass}  fail ${s.fail}  n/a ${s.na}`);
  for (const [v, s] of Object.entries(report.tradeSummary ?? {})) console.log(`trade ${v.padEnd(11)} pass ${s.pass}  fail ${s.fail}  n/a ${s.na}`);
  for (const [v, s] of Object.entries(report.taxDebtSummary ?? {})) console.log(`taxdebt ${v.padEnd(9)} pass ${s.pass}  fail ${s.fail}  n/a ${s.na}`);
  for (const [v, s] of Object.entries(report.airportSummary ?? {})) console.log(`airport ${v.padEnd(9)} pass ${s.pass}  fail ${s.fail}  n/a ${s.na}`);
  for (const [v, s] of Object.entries(report.railSummary ?? {})) console.log(`rail    ${v.padEnd(9)} pass ${s.pass}  fail ${s.fail}  n/a ${s.na}`);
  for (const [v, s] of Object.entries(report.landscapeSummary ?? {})) console.log(`landscape ${v.padEnd(7)} pass ${s.pass}  fail ${s.fail}  n/a ${s.na}`);
  for (const [v, s] of Object.entries(report.lotsSummary ?? {})) console.log(`lots ${v.padEnd(7)} pass ${s.pass}  fail ${s.fail}  n/a ${s.na}`);
  for (const [v, s] of Object.entries(report.stadiumSummary ?? {})) console.log(`stadium ${v.padEnd(7)} pass ${s.pass}  fail ${s.fail}  n/a ${s.na}`);
  for (const [v, s] of Object.entries(report.leisureSummary ?? {})) console.log(`leisure ${v.padEnd(7)} pass ${s.pass}  fail ${s.fail}  n/a ${s.na}`);
  for (const [v, s] of Object.entries(report.connectionsSummary ?? {})) console.log(`connections ${v.padEnd(7)} pass ${s.pass}  fail ${s.fail}  n/a ${s.na}`);
  for (const [v, s] of Object.entries(report.capstonesSummary ?? {})) console.log(`capstones ${v.padEnd(7)} pass ${s.pass}  fail ${s.fail}  n/a ${s.na}`);
  if (report.econVerdict) console.log('\n' + report.econVerdict);
  if (opt('--summary-md')) writeFileSync(opt('--summary-md'), summaryMd(report));
} finally {
  await server.close();
}

/** A short markdown summary: pass counts per PC variant and economy preset, newly failing targets, the economy verdict. */
function summaryMd(r) {
  const rows = (title, sum, best) => {
    const keys = Object.keys(sum);
    if (!keys.length) return '';
    let md = `### ${title}\n\n| | pass | fail | n/a |\n|---|---|---|---|\n`;
    for (const k of keys) md += `| ${k} | ${sum[k].pass} | ${sum[k].fail} | ${sum[k].na} |\n`;
    if (best) md += `\nBest: **${[best.variant, ...best.tied].join(' = ')}** (${best.pass}/${best.of} graded results).\n`;
    return md + '\n';
  };
  const broke = [], fixed = [];
  for (const t of r.targets) for (const [key, byCity] of Object.entries(t.results)) for (const [city, o] of Object.entries(byCity)) {
    if (o.trend === 'broke') broke.push(`\`${t.id}\` ${key} @ ${city}: ${JSON.stringify(o.prev)} → ${JSON.stringify(o.value)}`);
    if (o.trend === 'fixed') fixed.push(`\`${t.id}\` ${key} @ ${city}`);
  }
  let md = `## Balance Lab\n\n${r.cities.map(c => `${c.id} (${c.population.toLocaleString('en')})`).join(', ')}. ${r.durationSec}s${r.gitSha ? `, ${r.gitSha}` : ''}.\n\n`;
  md += rows('PC suite (per variant)', r.summary, r.best) + rows('Economy suite (per preset)', r.econSummary, r.econBest) + rows('Services suite (per capacity preset)', r.svcSummary ?? {}, r.svcBest) + rows('Trade suite (per seaport / goods preset)', r.tradeSummary ?? {}, r.tradeBest) + rows('Debt / tax suite (per preset)', r.taxDebtSummary ?? {}, r.taxDebtBest) + rows('Airport suite (shipped numbers)', r.airportSummary ?? {}, r.airportBest) + rows('Rail suite (shipped numbers)', r.railSummary ?? {}, r.railBest) + rows('Landscape suite (shipped numbers)', r.landscapeSummary ?? {}, r.landscapeBest) + rows('2×2 lots suite (shipped numbers)', r.lotsSummary ?? {}, r.lotsBest) + rows('Stadium suite (shipped numbers)', r.stadiumSummary ?? {}, r.stadiumBest) + rows('Leisure suite (shipped numbers)', r.leisureSummary ?? {}, r.leisureBest) + rows('Connections suite (shipped numbers)', r.connectionsSummary ?? {}, r.connectionsBest) + rows('Capstones suite (shipped numbers)', r.capstonesSummary ?? {}, r.capstonesBest);
  md += `### Since the last run\n\n${broke.length ? `Newly failing (${broke.length}):\n${broke.map(b => `- ${b}`).join('\n')}` : 'Nothing newly failing.'}${fixed.length ? `\n\nNewly passing (${fixed.length}): ${fixed.join(', ')}` : ''}\n`;
  if (r.econVerdict) md += `\n### Economy verdict\n\n${r.econVerdict.split('\n').map(l => `- ${l}`).join('\n')}\n`;
  return md;
}
