# Same city, tick for tick (sim-equiv)

Use this whenever the scheduler or a system's steps change. It proves that the results don't depend on how a tick is cut into frames.

**Run it:**

```
scripts/sim-equiv/run.sh NEW_CHECKOUT REF_CHECKOUT TAG SAVE DAYS [FAIR] [TARGET_SYSTEM]
```

For example, checkouts of the branch under test and of main side by side, each with its own `node_modules`:

```
scripts/sim-equiv/run.sh ../city-new ../city-main golden cities/golden-1.citysave.json 120
```

It prints one line: `IDENTICAL`, or the first tick that differs and the fields that differ at the end. Files go to `$EQ_OUT` (default `/tmp/equiv`).

## What it does

**The new checkout:**
- The city runs at 3× through `Scheduler.update`, with uneven frames of 4–54 ms. Half of them are `gentle`, as in a drag, where that exists.
- Edits are made while a tick is unfinished, nearly always while a system is part done:
  - a bulldoze of a random home every 9 days, undone 3 days later;
  - a save and load through the save file at days 50 and 95, with fresh systems and a fresh scheduler, as on a load.
- Each edit is logged with its tick and the system it landed before.

**The reference checkout:**
- The same city runs tick by tick, one system at a time.
- Each logged edit is made at the same tick and system boundary, and each save and load after the same tick.

**The check:** after every tick, the whole world (the saved snapshot and every layer, the derived ones included) is hashed and compared.

## Options

- **`FAIR=true`:** places a fairground by a road, bids for the county fair and starts it, so an event runs.
- **`TARGET_SYSTEM`** (a class name, such as `LotMergeSystem`): edits and saves happen only while that system is part done. They come densely: a bulldoze every 2 days, undone the next, and a save and load every 10 days. A plan that finds no such moment within 3 days is skipped and counted.

## Controls worth running

- **Both checkouts the same:** it must print IDENTICAL.
- **One edit moved:** edit one entry's `k` in `TAG-events.json` and run only the reference half. The hashes must split at that tick.

## It depends on

The scheduler's internals: `next`, `steps`, `systems`, `lastTime`, `_begin()`, `_run(budget, oneSystem)`. If they're renamed, change the harness to match.
