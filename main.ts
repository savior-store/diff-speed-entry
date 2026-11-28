// diff-speed-01-run-20261126 - Optimized Myers O(ND) line diff
// Output must be byte-identical to makefun-diff 1.0.0

function tokenize(text: string): string[] {
  const parts = text.split('\n');
  const lines: string[] = [];
  const last = parts.length - 1;
  for (let i = 0; i < last; i++) lines.push(`${parts[i]}\n`);
  if (parts[last] !== '') lines.push(parts[last]);
  return lines;
}

const DELETE = -1;
const INSERT = 1;
const KEEP = 0;
const CONTEXT = 3;

// Myers O(ND) line diff - compatible with makefun-diff 1.0.0
function run(input: { old: string; new: string }): string {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }

  const a = tokenize(input.old);
  const b = tokenize(input.new);

  // Common prefix
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;

  // Common suffix
  let suffix = 0;
  while (suffix < a.length - prefix && suffix < b.length - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;

  // Middle sections to diff
  const oldTokens = a.slice(prefix, n - suffix);
  const newTokens = b.slice(prefix, m - suffix);

  // Myers O(ND) algorithm
  const runs: { kind: number; count: number }[] = [];
  if (prefix > 0) runs.push({ kind: 0, count: prefix });

  const runs_middle = myersDiff(oldTokens, newTokens);
  runs.push(...runs_middle);

  if (suffix > 0) runs.push({ kind: 0, count: suffix });

  // Build changes from runs
  const changes: { o: number; p: number; dels: number; ins: number }[] = [];
  let o = 0;
  let p = 0;

  for (const r of runs) {
    if (r.kind === 0) { // KEEP
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (!c || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === -1) { // DELETE
      c.dels += r.count;
      o += r.count;
    } else { // INSERT
      c.ins += r.count;
      p += r.count;
    }
  }

  // Build hunks
  const hunks: Array<{ o: number; p: number; dels: number; ins: number }[]> = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h?.[h.length - 1];
    if (prev && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  // Build output
  const out = [`makefun-diff/1 old=${a.length} new=${b.length} hunks=${hunks.length} deleted=${changes.reduce((s, c) => s + c.dels, 0)} inserted=${changes.reduce((s, c) => s + c.ins, 0)}\n`];

  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - Math.max(0, first.o - CONTEXT));
    const after = Math.min(CONTEXT, a.length - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;

    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);

    let at = Math.max(0, first.o - CONTEXT);
    for (const c of h) {
      while (at < c.o) { out.push(`=${a[at]}`); at++; }
      for (let i = 0; i < c.dels; i++) out.push(`-${a[c.o + i]}`);
      for (let i = 0; i < c.ins; i++) out.push(`+${b[c.p + i]}`);
      at = c.o + c.dels;
    }
    while (at < oldEnd) { out.push(`=${a[at]}`); at++; }
  }

  return out.join('');
}

function myersDiff(oldTokens: string[], newTokens: string[]): Array<{ kind: number; count: number }> {
  const N = oldTokens.length;
  const M = newTokens.length;

  if (N === 0 && M === 0) return [];
  if (N === 0) return [{ kind: INSERT, count: M }];
  if (M === 0) return [{ kind: DELETE, count: N }];

  // Myers O(ND) algorithm - greedy
  const maxD = N + M;
  const offset = M + 1;
  const V = new Array(2 * (N + M) + 3).fill(-1);

  // Reconstruct path by storing V arrays for each d
  const traces: number[][] = [];
  const Vd: number[] = new Array(2 * (N + M) + 3).fill(-1);

  for (let d = 0; d <= maxD; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && V[k - 1 + offset] < V[k + 1 + offset])) {
        x = V[k + 1 + offset]; // down (insertion)
      } else {
        x = V[k - 1 + offset] + 1; // right (deletion)
      }
      let y = x - k;

      // Snake
      while (x < N && y < M && oldTokens[x] === newTokens[y]) {
        x++;
        y++;
      }

      Vd[k + offset] = x;

      // Check if reached end
      if (x >= N && y >= M) {
        // Found solution, backtrace
        const runs: { kind: number; count: number }[] = [];
        let curK = k;
        let curD = d;
        let curX = x;
        let curY = y;

        while (curD > 0) {
          const prevK = curK;
          const prevD = curD - 1;
          let prevX: number;
          let prevKind: number;

          // Determine if we came from deletion (right) or insertion (down)
          if (curK === -curD || (curK !== curD && Vd[curK - 1 + offset] < Vd[curK + 1 + offset])) {
            // Came from below (down = insertion)
            prevX = Vd[curK + 1 + offset];
            prevKind = INSERT;
          } else {
            prevX = Vd[curK - 1 + offset] + 1;
            prevKind = DELETE;
          }

          const prevY = prevX - prevK;

          // Snake back
          while (curX > prevX && curY > prevY && oldTokens[curX - 1] === newTokens[curY - 1]) {
            curX--;
            curY--;
          }

          // Record changes
          if (prevKind === DELETE) {
            runs.push({ kind: DELETE, count: curX - prevX });
          } else if (prevKind === INSERT) {
            runs.push({ kind: INSERT, count: curY - prevY });
          }

          curX = prevX;
          curY = prevY;
          curK = prevK;
          curD = prevD;
        }

        runs.reverse();
        return runs;
      }
    }

    // Copy Vd to V for next iteration
    for (let i = 0; i < Vd.length; i++) V[i] = Vd[i];
  }

  // Should not reach here
  return [];
}