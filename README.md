# Diff Speed Entry

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/savior-store/diff-speed-entry/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/savior-store/diff-speed-entry/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A fast, dependency-free reuse of makefun-diff 1.0.0.

`solve.js` is an ES module exposing `run({ old, new })`, which returns the exact
patch string makefun-diff 1.0.0 produces for the same pair of texts.

## How it is fast

1. **Line interning.** Both texts are cut into lines once and every line is
   turned into a small integer id, so the O(ND) search compares integers
   instead of strings. A last line without a newline is interned with a
   sentinel so it can never match a terminated line.
2. **Common prefix and suffix stripped** before the search starts, so the
   Myers frontier only ever grows over the part that actually changed.
3. **Flat typed-array frontier.** The search keeps one `Int32Array` frontier
   and a growing `Int32Array` of every level's positions, written as
   `2 * (line + 1) + isDeletion`. There are no objects, no garbage, and the
   back-walk to recover the edit script is a pure array read.
4. **The same tie-break as makefun-diff** — farthest into the old text wins,
   and a deletion wins a tie — so the script is not merely as short, it is
   identical.

`main.ts` reads `/input/cases.json`, answers every case, and writes
`/output/answers.json`. It turns V8's incremental marking off before importing
`solve.js`, as the house baseline does.

## Layout

- `main.ts` — the container entry point (node 22, `--experimental-strip-types`).
- `solve.js` — the whole implementation, dependency free.

## Local run

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out \
  node --experimental-strip-types main.ts
```

On the practice set it reproduces all four reference answers byte for byte in
about 1.7 s of CPU time, against 6.1 s for makefun-diff 1.0.0.

## Licence

MIT — see `LICENSE`.
