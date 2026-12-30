#!/bin/bash
# Same city, tick for tick, on two checkouts: the one under test driven through the scheduler with uneven frames and
# edits mid-tick, the other replayed tick by tick with the same edits where they landed. See README.md.
#
#   scripts/sim-equiv/run.sh NEW_CHECKOUT REF_CHECKOUT TAG SAVE DAYS [FAIR=false] [TARGET_SYSTEM]
#
# Each checkout needs its node_modules. Prints one line: identical, or the first tick and the fields that differ.
set -u
here=$(cd "$(dirname "$0")" && pwd)
new=$1; ref=$2; tag=$3; save=$4; days=$5; fair=${6:-false}; target=${7:-}
out=${EQ_OUT:-/tmp/equiv}; mkdir -p "$out"
for c in "$new" "$ref"; do cp "$here/equiv.test.ts.txt" "$c/src/__tests__/zzequiv.test.ts"; done
cfg() { echo "{\"mode\":\"$1\",\"save\":\"$save\",\"days\":$days,\"tag\":\"$tag\",\"fair\":$fair${target:+,\"target\":\"$target\"}}"; }
(cd "$new" && EQ_OUT="$out" EQ="$(cfg new)" npx vitest run src/__tests__/zzequiv.test.ts > "$out/$tag-new.log" 2>&1) || echo "the new run failed: $out/$tag-new.log"
(cd "$ref" && EQ_OUT="$out" EQ="$(cfg ref)" npx vitest run src/__tests__/zzequiv.test.ts > "$out/$tag-ref.log" 2>&1) || echo "the ref run failed: $out/$tag-ref.log"
for c in "$new" "$ref"; do rm -f "$c/src/__tests__/zzequiv.test.ts"; done
node -e "
const a = require('$out/$tag-new.json'), b = require('$out/$tag-ref.json');
let k = 0; while (k < a.hashes.length && a.hashes[k] === b.hashes[k]) k++;
const fd = Object.keys(a.fields).filter((f) => a.fields[f] !== b.fields[f]);
const during = {}; for (const e of a.events) if (e.during) during[e.during] = (during[e.during] || 0) + 1;
console.log('$tag:', k === a.hashes.length ? 'IDENTICAL' : 'DIFFER from tick ' + (k + 1) + ' of the run', '| ticks', a.hashes.length,
  '| fields differing at the end:', fd.length ? fd.join(', ') : 'none', '| edits and saves', a.events.length, '(part-way through:', JSON.stringify(during), ')',
  '| skipped plans', a.missed ?? 0, '| lot merges', a.merges ?? '-');
"
