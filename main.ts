// Rubik's Cube solver for make.fun rubiks-cube-solver-01.
// Kociemba two-phase algorithm with an improvement search: phase-1 solutions
// are enumerated in order of increasing length, each completed optimally in
// phase 2, keeping the shortest total found within a fixed node budget
// (deterministic: the budget counts search nodes, never the clock).
// Several cube orientations (rotations and the inverse cube) are tried and
// the best solution overall is kept.
import fs from 'node:fs';
import path from 'node:path';

const FACES = 'URFDLB';
// Corners URF UFL ULB UBR DFR DLF DBL DRB; edges UR UF UL UB DR DF DL DB FR FL BL BR.
const BASIC = [
  { cp: [3,0,1,2,4,5,6,7], co: [0,0,0,0,0,0,0,0], ep: [3,0,1,2,4,5,6,7,8,9,10,11], eo: [0,0,0,0,0,0,0,0,0,0,0,0] },
  { cp: [4,1,2,0,7,5,6,3], co: [2,0,0,1,1,0,0,2], ep: [8,1,2,3,11,5,6,7,4,9,10,0], eo: [0,0,0,0,0,0,0,0,0,0,0,0] },
  { cp: [1,5,2,3,0,4,6,7], co: [1,2,0,0,2,1,0,0], ep: [0,9,2,3,4,8,6,7,1,5,10,11], eo: [0,1,0,0,0,1,0,0,1,1,0,0] },
  { cp: [0,1,2,3,5,6,7,4], co: [0,0,0,0,0,0,0,0], ep: [0,1,2,3,5,6,7,4,8,9,10,11], eo: [0,0,0,0,0,0,0,0,0,0,0,0] },
  { cp: [0,2,6,3,4,1,5,7], co: [0,1,2,0,0,2,1,0], ep: [0,1,10,3,4,5,9,7,8,2,6,11], eo: [0,0,0,0,0,0,0,0,0,0,0,0] },
  { cp: [0,1,3,7,4,5,2,6], co: [0,0,1,2,0,0,2,1], ep: [0,1,2,11,4,5,6,10,8,9,3,7], eo: [0,0,0,1,0,0,0,1,0,0,1,1] },
];
const CORNER_FACELET = [[8,9,20],[6,18,38],[0,36,47],[2,45,11],[29,26,15],[27,44,24],[33,53,42],[35,17,51]];
const EDGE_FACELET = [[5,10],[7,19],[3,37],[1,46],[32,16],[28,25],[30,43],[34,52],[23,12],[21,41],[50,39],[48,14]];
const CORNER_COLOR = ['URF','UFL','ULB','UBR','DFR','DLF','DBL','DRB'];
const EDGE_COLOR = ['UR','UF','UL','UB','DR','DF','DL','DB','FR','FL','BL','BR'];

type Cubie = { cp: number[]; co: number[]; ep: number[]; eo: number[] };
function solvedCubie(): Cubie { return { cp:[0,1,2,3,4,5,6,7], co:[0,0,0,0,0,0,0,0], ep:[0,1,2,3,4,5,6,7,8,9,10,11], eo:[0,0,0,0,0,0,0,0,0,0,0,0] }; }
function applyFace(c: Cubie, face: number): void {
  const b = BASIC[face];
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { const f = b.cp[i]; cp[i] = c.cp[f]; co[i] = (c.co[f] + b.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const f = b.ep[i]; ep[i] = c.ep[f]; eo[i] = (c.eo[f] + b.eo[i]) % 2; }
  c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
}
function applyMove(c: Cubie, m: number): void { const f = (m / 3) | 0; for (let k = 0; k <= m % 3; k++) applyFace(c, f); }
function clone(c: Cubie): Cubie { return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() }; }
function isSolved(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}
function fromFacelets(s: string): Cubie | null {
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = solvedCubie();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const a = s[CORNER_FACELET[i][ori]], b1 = s[CORNER_FACELET[i][(ori + 1) % 3]], b2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex(cc => cc[0] === a && cc[1] === b1 && cc[2] === b2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j); c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex(ec => ec[0] === a && ec[1] === b); let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex(ec => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j); c.ep[i] = j; c.eo[i] = o;
  }
  return c;
}
function toFacelets(c: Cubie): string {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}
function inverseCubie(c: Cubie): Cubie {
  const inv = solvedCubie();
  for (let i = 0; i < 8; i++) { inv.cp[c.cp[i]] = i; inv.co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[c.ep[i]] = i; inv.eo[c.ep[i]] = c.eo[i]; }
  return inv;
}

// ---- coordinates ----
const Cnk: number[][] = [];
for (let n = 0; n <= 12; n++) { Cnk.push([]); for (let k = 0; k <= 12; k++) Cnk[n].push(k === 0 || k === n ? 1 : (k > n ? 0 : 0)); }
for (let n = 1; n <= 12; n++) for (let k = 1; k < n; k++) Cnk[n][k] = Cnk[n - 1][k - 1] + Cnk[n - 1][k];
function twistCoord(co: number[]): number { let v = 0; for (let i = 6; i >= 0; i--) v = v * 3 + co[i]; return v; }
function flipCoord(eo: number[]): number { let v = 0; for (let i = 10; i >= 0; i--) v = v * 2 + eo[i]; return v; }
function sliceCoord(ep: number[]): number {
  let v = 0, k = 0;
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) { v += Cnk[i][k + 1]; k++; }
  return v;
}
const POPCOUNT = new Uint8Array(4096);
for (let i = 1; i < 4096; i++) POPCOUNT[i] = POPCOUNT[i >> 1] + (i & 1);
function permCoord(p: number[]): number {
  let v = 0, seen = 0;
  for (let i = 0; i < p.length; i++) { const x = p[i]; const cnt = x - POPCOUNT[seen & ((1 << x) - 1)]; v = v * (p.length - i) + cnt; seen |= 1 << x; }
  return v;
}
function unperm(v: number, n: number): number[] {
  const p = new Array(n); const used = new Array(n).fill(false);
  const fact = [1,1,2,6,24,120,720,5040,40320];
  for (let i = 0; i < n; i++) { let idx = Math.floor(v / fact[n - 1 - i]); v %= fact[n - 1 - i]; let j = 0; while (true) { if (!used[j]) { if (idx === 0) break; idx--; } j++; } p[i] = j; used[j] = true; }
  return p;
}
const SLICE_GOAL = 494;

// ---- move & pruning tables ----
const twistMove = new Int32Array(2187 * 18);
const flipMove = new Int32Array(2048 * 18);
const sliceMove = new Int32Array(495 * 18);
const cornerMove = new Int32Array(40320 * 18);
const udEdgeMove = new Int32Array(40320 * 18);
const slicePermMove = new Int32Array(24 * 18);
const MOVE_CUBIES: Cubie[] = [];
const _scp = new Array(8), _sco = new Array(8), _sep = new Array(12), _seo = new Array(12);
function composeInto(c: Cubie, mv: Cubie, out: Cubie): void {
  for (let i = 0; i < 8; i++) { const f = mv.cp[i]; out.cp[i] = c.cp[f]; out.co[i] = (c.co[f] + mv.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const f = mv.ep[i]; out.ep[i] = c.ep[f]; out.eo[i] = (c.eo[f] + mv.eo[i]) % 2; }
}
function buildMoveTables(): void {
  for (let m = 0; m < 18; m++) { const mc = solvedCubie(); applyMove(mc, m); MOVE_CUBIES.push(mc); }
  const scratch: Cubie = { cp: _scp, co: _sco, ep: _sep, eo: _seo };
  for (let t = 0; t < 2187; t++) {
    const c = solvedCubie(); let v = t, sum = 0;
    for (let i = 0; i < 7; i++) { c.co[i] = v % 3; sum += c.co[i]; v = (v / 3) | 0; }
    c.co[7] = (3 - (sum % 3)) % 3;
    for (let m = 0; m < 18; m++) { composeInto(c, MOVE_CUBIES[m], scratch); twistMove[t * 18 + m] = twistCoord(scratch.co); }
  }
  for (let t = 0; t < 2048; t++) {
    const c = solvedCubie(); let sum = 0;
    for (let i = 0; i < 11; i++) { c.eo[i] = (t >> i) & 1; sum += c.eo[i]; }
    c.eo[11] = sum % 2;
    for (let m = 0; m < 18; m++) { composeInto(c, MOVE_CUBIES[m], scratch); flipMove[t * 18 + m] = flipCoord(scratch.eo); }
  }
  for (let s = 0; s < 495; s++) {
    const pos: number[] = [];
    for (let p0 = 0; p0 < 12; p0++) for (let p1 = p0 + 1; p1 < 12; p1++) for (let p2 = p1 + 1; p2 < 12; p2++) for (let p3 = p2 + 1; p3 < 12; p3++)
      if (Cnk[p0][1] + Cnk[p1][2] + Cnk[p2][3] + Cnk[p3][4] === s) pos.push(p0, p1, p2, p3);
    const c = solvedCubie(); const rest = [0,1,2,3,4,5,6,7]; let ri = 0, si = 0;
    for (let i = 0; i < 12; i++) c.ep[i] = pos.includes(i) ? 8 + (si++) : rest[ri++];
    for (let m = 0; m < 18; m++) { composeInto(c, MOVE_CUBIES[m], scratch); sliceMove[s * 18 + m] = sliceCoord(scratch.ep); }
  }
  for (let p = 0; p < 40320; p++) {
    const c = solvedCubie(); c.cp = unperm(p, 8);
    for (let m = 0; m < 18; m++) { composeInto(c, MOVE_CUBIES[m], scratch); cornerMove[p * 18 + m] = permCoord(scratch.cp); }
  }
  for (let p = 0; p < 40320; p++) {
    const c = solvedCubie(); const u = unperm(p, 8); for (let i = 0; i < 8; i++) c.ep[i] = u[i];
    for (let m = 0; m < 18; m++) { composeInto(c, MOVE_CUBIES[m], scratch); udEdgeMove[p * 18 + m] = permCoord(scratch.ep.slice(0, 8)); }
  }
  for (let p = 0; p < 24; p++) {
    const c = solvedCubie(); const u = unperm(p, 4); for (let i = 0; i < 4; i++) c.ep[8 + i] = u[i] + 8;
    for (let m = 0; m < 18; m++) { composeInto(c, MOVE_CUBIES[m], scratch); slicePermMove[p * 18 + m] = permCoord(scratch.ep.slice(8).map(x => x - 8)); }
  }
}
function bfsPrune(size: number, goal: number, moves: number[], step: (state: number, m: number) => number): Uint8Array {
  const dist = new Uint8Array(size).fill(255);
  const q = new Int32Array(size); let qh = 0, qt = 0;
  dist[goal] = 0; q[qt++] = goal;
  while (qh < qt) {
    const s = q[qh++]; const d = dist[s] + 1;
    for (const m of moves) { const ns = step(s, m); if (dist[ns] === 255) { dist[ns] = d; q[qt++] = ns; } }
  }
  return dist;
}
const ALL_MOVES = Array.from({ length: 18 }, (_, i) => i);
const P2_MOVES = [0,1,2,9,10,11,4,7,13,16]; // U U2 U' D D2 D' R2 F2 L2 B2
const MOVES_BY_PREV: number[][] = [];
for (let pf = 0; pf < 7; pf++) {
  const list: number[] = [];
  for (let m = 0; m < 18; m++) {
    if (pf === 6) { list.push(m); continue; }
    const f = (m / 3) | 0;
    if (f === pf) continue;
    if (f % 3 === pf % 3 && f < pf) continue;
    list.push(m);
  }
  MOVES_BY_PREV.push(list);
}
const P2_BY_PREV: number[][] = [];
for (let pf = 0; pf < 7; pf++) {
  const list: number[] = [];
  for (const m of P2_MOVES) {
    if (pf === 6) { list.push(m); continue; }
    const f = (m / 3) | 0;
    if (f === pf) continue;
    if (f % 3 === pf % 3 && f < pf) continue;
    list.push(m);
  }
  P2_BY_PREV.push(list);
}
let pruneTS: Uint8Array, pruneFS: Uint8Array, pruneTF: Uint8Array, pruneCS: Uint8Array, pruneES: Uint8Array, cornerDist: Uint8Array;
function bfsPair(sizeA: number, sizeB: number, goal: number, moves: number[], tabA: Int32Array, tabB: Int32Array): Uint8Array {
  const size = sizeA * sizeB;
  const dist = new Uint8Array(size).fill(255);
  const q = new Int32Array(size); let qh = 0, qt = 0;
  dist[goal] = 0; q[qt++] = goal;
  while (qh < qt) {
    const s = q[qh++]; const d = dist[s] + 1;
    const a = (s / sizeB) | 0, b = s % sizeB;
    const aBase = a * 18, bBase = b * 18;
    for (const m of moves) {
      const ns = tabA[aBase + m] * sizeB + tabB[bBase + m];
      if (dist[ns] === 255) { dist[ns] = d; q[qt++] = ns; }
    }
  }
  return dist;
}
function buildPruneTables(): void {
  pruneTS = bfsPair(2187, 495, SLICE_GOAL, ALL_MOVES, twistMove, sliceMove);
  pruneFS = bfsPair(2048, 495, SLICE_GOAL, ALL_MOVES, flipMove, sliceMove);
  pruneTF = bfsPair(2187, 2048, 0, ALL_MOVES, twistMove, flipMove);
  pruneCS = bfsPair(40320, 24, 0, P2_MOVES, cornerMove, slicePermMove);
  pruneES = bfsPair(40320, 24, 0, P2_MOVES, udEdgeMove, slicePermMove);
  cornerDist = bfsPrune(40320, 0, ALL_MOVES, (s, m) => cornerMove[s * 18 + m]);
}

// ---- search ----
let nodes = 0;
let nodeCap = 0;
let best: number[] | null = null;
let bestLen = 1000;
const axisOf = (face: number) => face % 3; // U/D=0 R/L=1 F/B=2
function moveOk(m: number, prev: number): boolean {
  if (prev < 0) return true;
  const f = (m / 3) | 0, pf = (prev / 3) | 0;
  if (f === pf) return false;
  if (axisOf(f) === axisOf(pf) && f < pf) return false;
  return true;
}
const p2bufM = new Int32Array(10), p2bufH = new Int32Array(10);
const p1bufM = new Int32Array(18 * 24), p1bufH = new Int32Array(18 * 24);
const epGoal = new Int32Array(12), epTmp = new Int32Array(12);
const p2bufsM: Int32Array[] = [], p2bufsH: Int32Array[] = [];
for (let i = 0; i < 64; i++) { p2bufsM.push(new Int32Array(10)); p2bufsH.push(new Int32Array(10)); }
let p2Best: number[] | null = null;
function dfs2(cp: number, ep: number, sp: number, depthLeft: number, prev: number, path: number[]): void {
  if (cp === 0 && ep === 0 && sp === 0) {
    if (!p2Best || path.length < p2Best.length) p2Best = path.slice();
    return;
  }
  if (depthLeft === 0) return;
  const h = Math.max(pruneCS[cp * 24 + sp], pruneES[ep * 24 + sp]);
  if (h > depthLeft) return;
  if (p2Best && path.length + h >= p2Best.length) return;
  const bufM = p2bufsM[path.length], bufH = p2bufsH[path.length];
  let cnt = 0;
  for (const m of P2_BY_PREV[prev < 0 ? 6 : (prev / 3) | 0]) {
    const cp2 = cornerMove[cp * 18 + m], ep2 = udEdgeMove[ep * 18 + m], sp2 = slicePermMove[sp * 18 + m];
    const h2 = Math.max(pruneCS[cp2 * 24 + sp2], pruneES[ep2 * 24 + sp2]);
    if (h2 > depthLeft - 1) continue;
    if (p2Best && path.length + 1 + h2 >= p2Best.length) continue;
    let j = cnt++;
    while (j > 0 && bufH[j - 1] > h2) { bufM[j] = bufM[j - 1]; bufH[j] = bufH[j - 1]; j--; }
    bufM[j] = m; bufH[j] = h2;
  }
  for (let oi = 0; oi < cnt; oi++) {
    const m = bufM[oi];
    nodes++;
    path.push(m);
    dfs2(cornerMove[cp * 18 + m], udEdgeMove[ep * 18 + m], slicePermMove[sp * 18 + m], depthLeft - 1, m, path);
    path.pop();
    if (nodes > nodeCap) return;
    if (p2Best && p2Best.length === h) return;
  }
}
function simplifyMoves(ms: number[]): number[] {
  const a = ms.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i + 1 < a.length; i++) {
      const f1 = (a[i] / 3) | 0, f2 = (a[i + 1] / 3) | 0;
      if (f1 === f2) {
        const total = ((a[i] % 3) + 1 + (a[i + 1] % 3) + 1) % 4;
        if (total === 0) a.splice(i, 2); else a.splice(i, 2, f1 * 3 + (total - 1));
        changed = true; break;
      }
      if (i + 2 < a.length) {
        const f3 = (a[i + 2] / 3) | 0;
        if (axisOf(f1) === axisOf(f2) && f1 === f3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; changed = true; break; }
      }
    }
  }
  return a;
}
function solvePhase2Coords(cp: number, ep: number, sp: number, cap: number): number[] | null {
  const h = Math.max(pruneCS[cp * 24 + sp], pruneES[ep * 24 + sp]);
  if (h > cap) return null;
  p2Best = null;
  dfs2(cp, ep, sp, Math.min(cap, 20), -1, []);
  return p2Best;
}
function dfs1(cube: Cubie, tw: number, fl: number, sl: number, cp: number, depthLeft: number, prev: number, path: number[]): void {
  if (tw === 0 && fl === 0 && sl === SLICE_GOAL && depthLeft === 0) {
    const cap = bestLen - path.length - 1;
    if (cap >= 0) {
      // edge permutation at this G1 state, composed from the path without allocations
      for (let i = 0; i < 12; i++) epGoal[i] = cube.ep[i];
      for (const m of path) { const mv = MOVE_CUBIES[m]; for (let i = 0; i < 12; i++) epTmp[i] = epGoal[mv.ep[i]]; for (let i = 0; i < 12; i++) epGoal[i] = epTmp[i]; }
      let spv = 0, seenSp = 0;
      for (let i = 0; i < 4; i++) { const x = epGoal[8 + i] - 8; spv = spv * (4 - i) + (x - POPCOUNT[seenSp & ((1 << x) - 1)]); seenSp |= 1 << x; }
      const p2 = solvePhase2Coords(cp, permCoord(epGoal.slice(0, 8)), spv, cap);
      if (p2) { const total = simplifyMoves(path.concat(p2)); if (total.length < bestLen) { bestLen = total.length; best = total; } }
    }
    return;
  }
  if (depthLeft === 0) return;
  if (tw === 0 && fl === 0 && sl === SLICE_GOAL) return;
  const h = Math.max(pruneTS[tw * 495 + sl], pruneFS[fl * 495 + sl], pruneTF[tw * 2048 + fl]);
  if (h > depthLeft) return;
  if (path.length + Math.max(h, cornerDist[cp]) >= bestLen) return;
  const off = path.length * 18;
  let cnt = 0;
  for (const m of MOVES_BY_PREV[prev < 0 ? 6 : (prev / 3) | 0]) {
    const tw2 = twistMove[tw * 18 + m], fl2 = flipMove[fl * 18 + m], sl2 = sliceMove[sl * 18 + m];
    const h2 = Math.max(pruneTS[tw2 * 495 + sl2], pruneFS[fl2 * 495 + sl2]);
    if (h2 > depthLeft - 1) continue;
    let j = cnt++;
    while (j > 0 && p1bufH[off + j - 1] > h2) { p1bufM[off + j] = p1bufM[off + j - 1]; p1bufH[off + j] = p1bufH[off + j - 1]; j--; }
    p1bufM[off + j] = m; p1bufH[off + j] = h2;
  }
  for (let oi = 0; oi < cnt; oi++) { const m = p1bufM[off + oi];
    nodes++;
    path.push(m);
    dfs1(cube, twistMove[tw * 18 + m], flipMove[fl * 18 + m], sliceMove[sl * 18 + m], cornerMove[cp * 18 + m], depthLeft - 1, m, path);
    path.pop();
    if (nodes > nodeCap) return;
  }
}
function solveVariant(cube: Cubie, cap: number): void {
  nodeCap = nodes + cap;
  const tw = twistCoord(cube.co), fl = flipCoord(cube.eo), sl = sliceCoord(cube.ep);
  const h0 = Math.max(pruneTS[tw * 495 + sl], pruneFS[fl * 495 + sl], pruneTF[tw * 2048 + fl]);
  for (let d = h0; d < bestLen && d <= 20; d++) {
    dfs1(cube, tw, fl, sl, permCoord(cube.cp), d, -1, []);
    if (nodes > nodeCap) break;
  }
}
// ---- rotations (facelet level) ----
// facelet index -> [pos, normal]
const FACELET_GEO: { pos: number[]; nrm: number[] }[] = [];
{
  const defs: { face: number; pos: (r: number, c: number) => number[]; nrm: number[] }[] = [
    { face: 0, pos: (r, c) => [c - 1, 1, r - 1], nrm: [0, 1, 0] },
    { face: 1, pos: (r, c) => [1, 1 - r, 1 - c], nrm: [1, 0, 0] },
    { face: 2, pos: (r, c) => [c - 1, 1 - r, 1], nrm: [0, 0, 1] },
    { face: 3, pos: (r, c) => [c - 1, -1, 1 - r], nrm: [0, -1, 0] },
    { face: 4, pos: (r, c) => [-1, 1 - r, c - 1], nrm: [-1, 0, 0] },
    { face: 5, pos: (r, c) => [1 - c, 1 - r, -1], nrm: [0, 0, -1] },
  ];
  for (const d of defs) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) FACELET_GEO[d.face * 9 + r * 3 + c] = { pos: d.pos(r, c), nrm: d.nrm };
}
const GEO_INDEX = new Map<string, number>();
FACELET_GEO.forEach((g, i) => GEO_INDEX.set(g.pos.join(',') + '|' + g.nrm.join(','), i));
type Rot = (v: number[]) => number[];
const ROT_ID: Rot = v => v.slice();
// All 24 rotations of the cube as signed permutation matrices with det +1.
const ROTATIONS: { rot: Rot; invRot: Rot }[] = [];
{
  const perms = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  const permSign = (p: number[]) => { let s = 1; for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (p[i] > p[j]) s = -s; return s; };
  for (const p of perms) for (let mask = 0; mask < 8; mask++) {
    const sg = [0, 1, 2].map(i => (mask >> i) & 1 ? -1 : 1);
    if (permSign(p) * sg[0] * sg[1] * sg[2] !== 1) continue;
    const rot: Rot = v => [sg[0] * v[p[0]], sg[1] * v[p[1]], sg[2] * v[p[2]]];
    const invRot: Rot = v => { const o = [0, 0, 0]; for (let i = 0; i < 3; i++) o[p[i]] = sg[i] * v[i]; return o; };
    ROTATIONS.push({ rot, invRot });
  }
  // identity first
  ROTATIONS.sort((a, b) => (a.rot([1,2,3]).join() === '1,2,3' ? -1 : b.rot([1,2,3]).join() === '1,2,3' ? 1 : 0));
}
function rotateFacelets(s: string, rot: Rot): string {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) {
    const g = FACELET_GEO[i];
    const j = GEO_INDEX.get(rot(g.pos).join(',') + '|' + rot(g.nrm).join(','))!;
    out[j] = s[i];
  }
  // Rename colours so each centre again names its own face.
  const rename = new Map<string, string>();
  for (let f = 0; f < 6; f++) rename.set(out[f * 9 + 4], FACES[f]);
  return out.map(ch => rename.get(ch)).join('');
}
function faceAfterRot(face: number, rot: Rot): number {
  const nrms = [[0,1,0],[1,0,0],[0,0,1],[0,-1,0],[-1,0,0],[0,0,-1]];
  const n = rot(nrms[face]);
  return nrms.findIndex(x => x[0] === n[0] && x[1] === n[1] && x[2] === n[2]);
}
function invertMoves(ms: number[]): number[] { return ms.slice().reverse().map(m => ((m / 3) | 0) * 3 + (2 - (m % 3))); }

const TOTAL_BUDGET = 5500000;
type Variant = { rot: Rot; invRot: Rot; inv: boolean };
function runVariant(facelets: string, v: Variant, cap: number): boolean {
  const rotStr = rotateFacelets(facelets, v.rot);
  let cubie = fromFacelets(rotStr)!;
  if (v.inv) cubie = inverseCubie(cubie);
  const beforeBest = bestLen;
  const savedBest = best;
  solveVariant(cubie, Math.max(cap, 0));
  if (best && bestLen < beforeBest) {
    // best holds moves for the variant cube; map back to the original frame.
    let ms = best.slice();
    if (v.inv) ms = invertMoves(ms);
    ms = ms.map(m => faceAfterRot((m / 3) | 0, v.invRot) * 3 + (m % 3));
    best = ms;
    return true;
  }
  best = savedBest;
  return false;
}
function variantH0(cube: Cubie): number {
  const tw = twistCoord(cube.co), fl = flipCoord(cube.eo), sl = sliceCoord(cube.ep);
  return Math.max(pruneTS[tw * 495 + sl], pruneFS[fl * 495 + sl], pruneTF[tw * 2048 + fl], cornerDist[permCoord(cube.cp)]);
}
function solveCube(facelets: string): number[] {
  const base = fromFacelets(facelets);
  if (!base) return [];
  if (isSolved(base)) return [];
  best = null; bestLen = 1000; nodes = 0;
  const rotX = ROTATIONS.find(r => r.rot([0, 1, 0]).join() === '0,0,1')!;
  const rotZ = ROTATIONS.find(r => r.rot([0, 1, 0]).join() === '-1,0,0')!;
  const rotId = ROTATIONS[0];
  const variants: Variant[] = [
    { rot: rotId.rot, invRot: rotId.invRot, inv: false }, { rot: rotId.rot, invRot: rotId.invRot, inv: true },
    { rot: rotX.rot, invRot: rotX.invRot, inv: false }, { rot: rotZ.rot, invRot: rotZ.invRot, inv: false },
    { rot: rotX.rot, invRot: rotX.invRot, inv: true }, { rot: rotZ.rot, invRot: rotZ.invRot, inv: true },
  ];
  const scored = variants.map(v => {
    const rotStr = rotateFacelets(facelets, v.rot);
    let cubie = fromFacelets(rotStr)!;
    if (v.inv) cubie = inverseCubie(cubie);
    return { v, h0: variantH0(cubie) };
  }).sort((a, b) => a.h0 - b.h0);
  const globalLB = Math.min(...scored.map(s => s.h0));
  for (let vi = 0; vi < scored.length; vi++) {
    const cap = Math.floor((TOTAL_BUDGET - nodes) / (scored.length - vi));
    runVariant(facelets, scored[vi].v, cap);
    if (bestLen <= globalLB) break;
  }
  return best ?? [];
}
function moveName(m: number): string { return FACES[(m / 3) | 0] + ['', '2', "'"][m % 3]; }

buildMoveTables();
buildPruneTables();
const inDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const ids = fs.readdirSync(inDir).sort();
for (const id of ids) {
  const inFile = path.join(inDir, id, 'cube.txt');
  if (!fs.existsSync(inFile)) continue;
  const facelets = fs.readFileSync(inFile, 'utf8').trim();
  let sol: number[] = [];
  try { sol = solveCube(facelets); } catch { sol = []; }
  // safety: verify, fall back to a plain first-solution search if needed
  const check = fromFacelets(facelets);
  if (check) {
    const t = clone(check);
    for (const m of sol) applyMove(t, m);
    if (!isSolved(t)) {
      best = null; bestLen = 1000; nodes = 0;
      solveVariant(check, TOTAL_BUDGET);
      sol = best ?? [];
    }
  }
  const dir = path.join(outDir, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'solution.txt'), sol.map(moveName).join(' ') + '\n');
}
