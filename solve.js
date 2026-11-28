// A faster drop-in for makefun-diff 1.0.0: run({ old, new }) returns exactly the same patch string, by the same rule.
//
// The edit script is the reference's, step for step. The lines both texts share at the start are kept, then those they
// share at the end of what is left; between them Myers's greedy search runs from the first lines: for d = 0, 1, ... and
// each diagonal k = x - y from -d to d in steps of 2, the furthest point a path of d edits reaches on k is one old line
// past the furthest (d - 1) point of diagonal k - 1 (a deletion) or one new line past that of k + 1 (an insertion),
// whichever lies further into the old text and the deletion when both reach the same point, no move past the end of
// either text, no edge pruning, then every line equal in both texts is kept as far as it can. The first path to reach
// the ends of both texts is the script.
//
// Only how that is computed differs. A text's lines are cut once into ints and a table from each int to its line, so
// equal lines compare as ints and a last line without "\n" can never pass for one with it. The search keeps a single
// frontier of the furthest old position per diagonal, plus one packed copy of it per level, so the script is read back
// by the textbook walk from the level that reached both ends instead of walking a chain of path components. The patch
// is then written as the reference writes it.

/** The patch's first word. */
const FORMAT = 'makefun-diff/1';

/** The kept lines a hunk shows before and after each change run. */
const CONTEXT = 3;

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

const KEEP_OP = '=';
const DEL_OP = '-';
const INS_OP = '+';

/** A text's lines as ints, and the line each int stands for. The last line, when it has no "\n", carries "\u0000". */
function cut(text, ids, texts) {
  const out = [];
  let start = 0;
  for (;;) {
    const nl = text.indexOf('\n', start);
    if (nl < 0) break;
    const line = text.substring(start, nl);
    let id = ids.get(line);
    if (id === undefined) {
      id = texts.length;
      ids.set(line, id);
      texts.push(line);
    }
    out.push(id);
    start = nl + 1;
  }
  if (start < text.length) {
    const line = `${text.substring(start)}\u0000`;
    let id = ids.get(line);
    if (id === undefined) {
      id = texts.length;
      ids.set(line, id);
      texts.push(line);
    }
    out.push(id);
  }
  return Int32Array.from(out);
}

/**
 * The runs of the edit script of a into b, as kinds and counts in order. A frontier entry is the old line a path has
 * reached on one diagonal k (the index of the last old line it took, -1 for none); from there every line equal in both
 * is kept as far as it can. Level d holds the diagonals k = 2i - d for i in 0..d, its entries at index i.
 */
function editRuns(a, b) {
  const oldLen = a.length;
  const newLen = b.length;
  const maxEdit = oldLen + newLen;
  const offset = maxEdit + 1;
  // A diagonal no path of the level being searched reached.
  const UNREACHED = -2;
  const front = new Int32Array(2 * maxEdit + 3).fill(UNREACHED);
  // Every level's frontier, each entry packed as 2 * (line reached + 1) + (1 if its step was a deletion), level d's
  // from d * (d + 1) / 2 on: the whole script is read back from it.
  let marks = new Int32Array(1 << 16);

  let x0 = 0;
  while (x0 < oldLen && x0 < newLen && a[x0] === b[x0]) x0++;
  front[offset] = x0 - 1;
  marks[0] = 2 * x0;
  if (x0 >= oldLen && x0 >= newLen) return x0 > 0 ? { kinds: [KEEP], counts: [x0] } : { kinds: [], counts: [] };

  let endLevel = 0;
  let endIndex = 0;
  search: for (let d = 1; d <= maxEdit; d++) {
    const base = (d * (d + 1)) >> 1;
    if (base + d + 1 > marks.length) {
      let size = marks.length;
      while (size < base + d + 1) size *= 2;
      const grown = new Int32Array(size);
      grown.set(marks);
      marks = grown;
    }
    let fi = offset - d;
    for (let i = 0; i <= d; i++, fi += 2) {
      const k = fi - offset;
      const remove = fi - 1;
      const add = fi + 1;
      const rPos = front[remove];
      const aPos = front[add];
      // Level d - 1's diagonal k - 1 is read here and not again.
      front[remove] = UNREACHED;
      const canRemove = rPos >= -1 && rPos + 1 < oldLen;
      const canAdd = aPos >= -1 && aPos - k < newLen;
      if (!canRemove && !canAdd) {
        front[fi] = UNREACHED;
        continue;
      }
      // The candidate further into the old text, and the deletion when both reach the same point.
      const byDeletion = canRemove ? rPos + 1 : -2;
      const byInsertion = canAdd ? aPos : -2;
      const fromRemove = byDeletion >= byInsertion;
      let pos = fromRemove ? byDeletion : byInsertion;
      let other = pos - k;
      while (pos + 1 < oldLen && other + 1 < newLen && a[pos + 1] === b[other + 1]) {
        pos++;
        other++;
      }
      front[fi] = pos;
      marks[base + i] = 2 * (pos + 1) + (fromRemove ? 1 : 0);
      if (pos + 1 >= oldLen && other + 1 >= newLen) {
        endLevel = d;
        endIndex = i;
        break search;
      }
    }
  }
  if (endLevel === 0) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Walk the script back: a diagonal's step at level d came from index i - 1 (a deletion) or i (an insertion) of level
  // d - 1, and the moves past that parent are the lines it kept.
  const kinds = [];
  const counts = [];
  let index = endIndex;
  let code = marks[((endLevel * (endLevel + 1)) >> 1) + endIndex];
  let pos = (code >> 1) - 1;
  for (let d = endLevel; d > 0; d--) {
    const fromRemove = (code & 1) === 1;
    const parentBase = ((d - 1) * d) >> 1;
    const parentIndex = fromRemove ? index - 1 : index;
    const parentCode = parentIndex >= 0 && parentIndex < d ? marks[parentBase + parentIndex] : 0;
    const parent = (parentCode >> 1) - 1;
    const snake = pos - (fromRemove ? parent + 1 : parent);
    if (snake > 0) {
      kinds.push(KEEP);
      counts.push(snake);
    }
    kinds.push(fromRemove ? DELETE : INSERT);
    counts.push(1);
    pos = parent;
    index = parentIndex;
    code = parentCode;
  }
  if (pos + 1 > 0) {
    kinds.push(KEEP);
    counts.push(pos + 1);
  }
  kinds.reverse();
  counts.reverse();
  return { kinds, counts };
}

/** A line as the patch writes it: its op and the line, and "%" on a line of its own when the line had no "\n". */
function written(op, line) {
  return line.charCodeAt(line.length - 1) === 0 ? `${op}${line.slice(0, -1)}\n%\n` : `${op}${line}\n`;
}

/** make.fun's own patch of input.old into input.new. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const ids = new Map();
  const texts = [];
  const a = cut(input.old, ids, texts);
  const b = cut(input.new, ids, texts);
  const n = a.length;
  const m = b.length;

  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;

  const inner = editRuns(a.subarray(prefix, n - suffix), b.subarray(prefix, m - suffix));

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = prefix;
  let p = prefix;
  let deleted = 0;
  let inserted = 0;
  for (let i = 0; i < inner.kinds.length; i++) {
    const kind = inner.kinds[i];
    const count = inner.counts[i];
    if (kind === KEEP) {
      o += count;
      p += count;
      continue;
    }
    let c = changes.length > 0 ? changes[changes.length - 1] : undefined;
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (kind === DELETE) {
      c.dels += count;
      o += count;
      deleted += count;
    } else {
      c.ins += count;
      p += count;
      inserted += count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks.length > 0 ? hunks[hunks.length - 1] : undefined;
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let line = oldStart;
    for (const c of h) {
      for (; line < c.o; line++) out.push(written(KEEP_OP, texts[a[line]]));
      for (let i = 0; i < c.dels; i++) out.push(written(DEL_OP, texts[a[c.o + i]]));
      for (let i = 0; i < c.ins; i++) out.push(written(INS_OP, texts[b[c.p + i]]));
      line = c.o + c.dels;
    }
    for (; line < oldEnd; line++) out.push(written(KEEP_OP, texts[a[line]]));
  }
  return out.join('');
}
