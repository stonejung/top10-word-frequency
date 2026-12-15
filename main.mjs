// Top-10 word frequency, fastest-solver entry. main.ts imports this file:
// the rules allow keeping the program in main.mjs behind a one-line main.ts,
// which also keeps Node's type-stripping off the bulk of the code.
//
// Input contract (from the bounty rules): lowercase words of a-z separated
// by spaces, tabs, LFs and CRs; nothing else occurs. Output: the ten most
// frequent words as "word count" lines, count descending, ties in ascending
// byte order; fewer than ten distinct words means all of them.
//
// Counting avoids allocating a string per word occurrence:
// - Words of up to 10 letters are encoded as one exact integer key in
//   base 27 (digits 1..26, leading 1), so distinct words never merge and
//   no hash collision can miscount: the table compares full keys.
// - Words up to 4 letters index a direct count array by that key.
// - Words of 5..10 letters go into a small open-addressing table keyed
//   by the same integer, hashed from the key itself.
// - Longer words (rare, up to thousands of letters) use a Map on the
//   sliced string, so they are compared in full too.
// Tie-breaking compares a padded form of the key (digits shifted to a
// fixed 10-digit width, zero padding), whose numeric order is exactly
// lexicographic byte order, prefix words first. Only the final ten
// keys are decoded back to strings.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const POW27 = [1, 27, 729, 19683, 531441, 14348907, 387420489, 10460353203, 282429536481, 7625597484987, 205891132094649];

function decode(key) {
  const chars = [];
  while (key > 1) {
    const d = key % 27;
    chars.push(96 + d);
    key = (key - d) / 27;
  }
  chars.reverse();
  return String.fromCharCode(...chars);
}

for (const name of readdirSync(inDir)) {
  if (!name.endsWith('.in')) continue;
  const buf = readFileSync(inDir + '/' + name);
  const n = buf.length;
  const direct = new Uint32Array(1062882);
  const touched = [];
  let cap = 16384;
  while (cap < n / 4 && cap < 524288) cap <<= 1;
  let mask = cap - 1;
  let keys = new Float64Array(cap);
  let cnts = new Uint32Array(cap);
  let slots = [];
  const long = new Map();
  let i = 0;
  while (i < n) {
    let d = buf[i] - 97;
    if (d < 0 || d > 25) { i++; continue; }
    const start = i;
    let key = 1;
    let len = 0;
    do {
      if (len < 10) key = key * 27 + d + 1;
      len++;
      i++;
      if (i >= n) break;
      d = buf[i] - 97;
    } while (d >= 0 && d <= 25);
    if (len <= 4) {
      // One read of the slot: first sight records the key for the
      // final scan, every sight stores the bumped count back.
      const prev = direct[key];
      if (prev === 0) touched.push(key);
      direct[key] = prev + 1;
    } else if (len <= 10) {
      const lo = key % 4294967296;
      let h = Math.imul((lo | 0) ^ ((key - lo) / 4294967296 | 0), 2654435761);
      h ^= h >>> 15;
      let s = h & mask;
      while (true) {
        const k = keys[s];
        if (k === key) { cnts[s]++; break; }
        if (k === 0) {
          if (slots.length >= cap * 0.7) {
            // Grow and rehash; distinct 5..10-letter words can outnumber
            // the initial table on very large inputs.
            const oldKeys = keys, oldCnts = cnts, oldSlots = slots;
            cap <<= 1;
            mask = cap - 1;
            keys = new Float64Array(cap);
            cnts = new Uint32Array(cap);
            slots = [];
            for (let t = 0; t < oldSlots.length; t++) {
              const ok = oldKeys[oldSlots[t]];
              const olo = ok % 4294967296;
              let oh = Math.imul((olo | 0) ^ ((ok - olo) / 4294967296 | 0), 2654435761);
              oh ^= oh >>> 15;
              let os = oh & mask;
              while (keys[os] !== 0) os = (os + 1) & mask;
              keys[os] = ok;
              cnts[os] = oldCnts[oldSlots[t]];
              slots.push(os);
            }
            s = h & mask;
            while (keys[s] !== 0) s = (s + 1) & mask;
          }
          keys[s] = key;
          cnts[s] = 1;
          slots.push(s);
          break;
        }
        s = (s + 1) & mask;
      }
    } else {
      const w = buf.toString('latin1', start, i);
      const p = long.get(w);
      long.set(w, p === undefined ? 1 : p + 1);
    }
  }
  // Best ten short words: count descending, padded key ascending.
  const bk = [], bc = [], bp = [];
  for (let t = 0; t < touched.length; t++) {
    const key = touched[t];
    const c = direct[key];
    if (bk.length === 10 && c < bc[9]) continue;
    let len = 4;
    if (key < 39366) len = key < 1458 ? (key < 54 ? 1 : 2) : 3;
    const pad = (key - POW27[len]) * POW27[10 - len];
    if (bk.length === 10 && c === bc[9] && pad > bp[9]) continue;
    let pos = bk.length < 10 ? bk.length : 9;
    while (pos > 0 && (bc[pos - 1] < c || (bc[pos - 1] === c && bp[pos - 1] > pad))) pos--;
    bk.splice(pos, 0, key); bc.splice(pos, 0, c); bp.splice(pos, 0, pad);
    if (bk.length > 10) { bk.length = 10; bc.length = 10; bp.length = 10; }
  }
  for (let t = 0; t < slots.length; t++) {
    // Cache the slot index: this scan runs once per distinct
    // 5..10-letter word, tens of thousands on the large tests.
    const s = slots[t];
    const key = keys[s];
    const c = cnts[s];
    if (bk.length === 10 && c < bc[9]) continue;
    let len = 10;
    if (key < 28697814) len = 5;
    else if (key < 774840978) len = 6;
    else if (key < 20920706406) len = 7;
    else if (key < 564859072962) len = 8;
    else if (key < 15251194969974) len = 9;
    const pad = (key - POW27[len]) * POW27[10 - len];
    if (bk.length === 10 && c === bc[9] && pad > bp[9]) continue;
    let pos = bk.length < 10 ? bk.length : 9;
    while (pos > 0 && (bc[pos - 1] < c || (bc[pos - 1] === c && bp[pos - 1] > pad))) pos--;
    bk.splice(pos, 0, key); bc.splice(pos, 0, c); bp.splice(pos, 0, pad);
    if (bk.length > 10) { bk.length = 10; bc.length = 10; bp.length = 10; }
  }
  const cand = [];
  for (let k = 0; k < bk.length; k++) cand.push([decode(bk[k]), bc[k]]);
  if (long.size > 0) {
    for (const [w, c] of long) cand.push([w, c]);
    cand.sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  }
  let out = '';
  const lim = Math.min(10, cand.length);
  for (let k = 0; k < lim; k++) out += cand[k][0] + ' ' + cand[k][1] + '\n';
  try {
    writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', out);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    mkdirSync(outDir, { recursive: true });
    writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', out);
  }
}
