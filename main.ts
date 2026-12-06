// Rubik's Cube solver: Kociemba two-phase algorithm, implemented from scratch.
// Reads <input>/<id>/cube.txt (54 facelets, faces U R F D L B) and writes
// <output>/<id>/solution.txt (space-separated moves, half-turn metric).
// Fully deterministic: search budgets are node counts, never wall-clock based.
import { readdirSync, readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB'; // face index 0..5
const SOLVED = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';

// Corner positions URF UFL ULB UBR DFR DLF DBL DRB; facelet indices (0-based
// into the 54-char string), U/D facelet first. Edge positions
// UR UF UL UB DR DF DL DB FR FL BL BR; primary facelet first.
const CORNER_FACELETS = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const CORNER_COLORS = [
  'URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB',
];
const EDGE_FACELETS = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const EDGE_COLORS = [
  'UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR',
];

// ---------- geometry: derive facelet permutations for the 6 quarter turns --
// Each facelet gets a 3D position and an outward normal. A face turn rotates
// the layer touching that face by -90 degrees seen from outside the cube.
function faceletGeom(face, r, c) {
  switch (face) {
    case 0: return [[c - 1, 1, r - 1], [0, 1, 0]];    // U
    case 1: return [[1, 1 - r, 1 - c], [1, 0, 0]];    // R
    case 2: return [[c - 1, 1 - r, 1], [0, 0, 1]];    // F
    case 3: return [[c - 1, -1, 1 - r], [0, -1, 0]];  // D
    case 4: return [[-1, 1 - r, c - 1], [-1, 0, 0]];  // L
    default: return [[1 - c, 1 - r, -1], [0, 0, -1]]; // B
  }
}
const GEOM = [];
const GEOM_INDEX = new Map();
for (let f = 0; f < 6; f++) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const g = faceletGeom(f, r, c);
      GEOM.push(g);
      GEOM_INDEX.set(g[0].join(',') + '|' + g[1].join(','), f * 9 + r * 3 + c);
    }
  }
}
const ROT = [
  (v) => [-v[2], v[1], v[0]],   // U: (x,z) -> (-z,x)
  (v) => [v[0], v[2], -v[1]],   // R: (y,z) -> (z,-y)
  (v) => [v[1], -v[0], v[2]],   // F: (x,y) -> (y,-x)
  (v) => [v[2], v[1], -v[0]],   // D
  (v) => [v[0], -v[2], v[1]],   // L
  (v) => [-v[1], v[0], v[2]],   // B
];
const LAYER_AXIS = [1, 0, 2, 1, 0, 2];
const LAYER_SIGN = [1, 1, 1, -1, -1, -1];
// FACE_PERM[f][dest] = src : after turning face f, facelet dest shows old src.
const FACE_PERM = [];
for (let f = 0; f < 6; f++) {
  const perm = new Array(54);
  for (let i = 0; i < 54; i++) {
    const [pos, nrm] = GEOM[i];
    let p2 = pos, n2 = nrm;
    if (pos[LAYER_AXIS[f]] === LAYER_SIGN[f]) { p2 = ROT[f](pos); n2 = ROT[f](nrm); }
    perm[GEOM_INDEX.get(p2.join(',') + '|' + n2.join(','))] = i;
  }
  FACE_PERM.push(perm);
}
function applyFaceletPerm(s, perm) {
  let out = '';
  for (let i = 0; i < 54; i++) out += s[perm[i]];
  return out;
}

// ---------- cubie representation --------------------------------------------
function faceletsToCubie(s) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    const f = CORNER_FACELETS[i];
    const cols = [s[f[0]], s[f[1]], s[f[2]]];
    const set = cols.slice().sort().join('');
    let cubie = -1;
    for (let j = 0; j < 8; j++) {
      if (CORNER_COLORS[j].split('').sort().join('') === set) { cubie = j; break; }
    }
    cp[i] = cubie;
    co[i] = cols.findIndex((ch) => ch === 'U' || ch === 'D');
  }
  for (let i = 0; i < 12; i++) {
    const f = EDGE_FACELETS[i];
    const cols = [s[f[0]], s[f[1]]];
    const set = cols.slice().sort().join('');
    let cubie = -1;
    for (let j = 0; j < 12; j++) {
      if (EDGE_COLORS[j].split('').sort().join('') === set) { cubie = j; break; }
    }
    ep[i] = cubie;
    eo[i] = cols[0] === EDGE_COLORS[cubie][0] ? 0 : 1;
  }
  return { cp, co, ep, eo };
}
function identityCubie() {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: new Array(12).fill(0),
  };
}
function applyMove(state, m) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    cp[i] = state.cp[m.cp[i]];
    co[i] = (state.co[m.cp[i]] + m.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[i] = state.ep[m.ep[i]];
    eo[i] = (state.eo[m.ep[i]] + m.eo[i]) % 2;
  }
  return { cp, co, ep, eo };
}
// 18 moves: index = face*3 + power, power 0 = CW quarter, 1 = half, 2 = CCW.
const MOVES = [];
for (let f = 0; f < 6; f++) {
  const quarter = faceletsToCubie(applyFaceletPerm(SOLVED, FACE_PERM[f]));
  const half = applyMove(quarter, quarter);
  const ccw = applyMove(half, quarter);
  MOVES.push(quarter, half, ccw);
}
const MOVE_NAME = [];
for (let f = 0; f < 6; f++) for (const suf of ['', '2', "'"]) MOVE_NAME.push(FACES[f] + suf);

// ---------- coordinates -------------------------------------------------------
const CNK = [];
for (let n = 0; n < 13; n++) {
  CNK.push(new Array(13).fill(0));
  CNK[n][0] = 1;
  for (let k = 1; k <= n; k++) CNK[n][k] = CNK[n - 1][k - 1] + CNK[n - 1][k];
}
function twistOf(st) {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + st.co[i];
  return t;
}
function flipOf(st) {
  let t = 0;
  for (let i = 0; i < 11; i++) t = t * 2 + st.eo[i];
  return t;
}
function sliceOf(st) {
  // Combination rank of the positions holding slice cubies (8..11).
  let rank = 0, seen = 0;
  for (let i = 0; i < 12; i++) {
    if (st.ep[i] >= 8) { rank += CNK[i][seen + 1]; seen++; }
  }
  return rank;
}
function permRank(p) {
  let rank = 0;
  for (let i = 0; i < p.length; i++) {
    let smaller = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) smaller++;
    rank = rank * (p.length - i) + smaller;
  }
  return rank;
}
function cornerPermOf(st) { return permRank(st.cp); }
function edgePermOf(st) { return permRank(st.ep.slice(0, 8)); }
function slicePermOf(st) { return permRank(st.ep.slice(8).map((v) => v - 8)); }
const GOAL_SLICE = sliceOf(identityCubie());

function cubieFromTwist(t) {
  const st = identityCubie();
  let sum = 0;
  for (let i = 6; i >= 0; i--) { st.co[i] = t % 3; sum += st.co[i]; t = (t / 3) | 0; }
  st.co[7] = (3 - (sum % 3)) % 3;
  return st;
}
function cubieFromFlip(t) {
  const st = identityCubie();
  let sum = 0;
  for (let i = 10; i >= 0; i--) { st.eo[i] = t % 2; sum += st.eo[i]; t = (t / 2) | 0; }
  st.eo[11] = sum % 2;
  return st;
}
function cubieFromSlice(rank) {
  const st = identityCubie();
  const pos = [];
  let r = rank;
  for (let k = 4; k >= 1; k--) {
    let i = k - 1;
    while (CNK[i + 1][k] <= r) i++;
    pos.push(i);
    r -= CNK[i][k];
  }
  pos.reverse();
  const isSlicePos = new Array(12).fill(false);
  pos.forEach((p) => { isSlicePos[p] = true; });
  let ud = 0, sl = 8;
  for (let i = 0; i < 12; i++) st.ep[i] = isSlicePos[i] ? sl++ : ud++;
  return st;
}
function unrankPerm(rank, n) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  const p = new Array(n);
  for (let i = 0; i < n; i++) {
    let f = 1;
    for (let k = 2; k <= n - 1 - i; k++) f *= k;
    const idx = (rank / f) | 0;
    rank -= idx * f;
    p[i] = avail.splice(idx, 1)[0];
  }
  return p;
}
function cubieFromCornerPerm(r) {
  const st = identityCubie();
  st.cp = unrankPerm(r, 8);
  return st;
}
function cubieFromEdgePerm(r) {
  const st = identityCubie();
  const p = unrankPerm(r, 8);
  for (let i = 0; i < 8; i++) st.ep[i] = p[i];
  return st;
}
function cubieFromSlicePerm(r) {
  const st = identityCubie();
  const p = unrankPerm(r, 4);
  for (let i = 0; i < 4; i++) st.ep[8 + i] = 8 + p[i];
  return st;
}

// ---------- move tables -------------------------------------------------------
// Phase 2 moves (global indices): U U2 U' D D2 D' R2 F2 L2 B2.
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16];
function buildMoveTable(size, fromCoord, toCoord, moveIdxs) {
  const table = new Int32Array(size * moveIdxs.length);
  for (let c = 0; c < size; c++) {
    const st = fromCoord(c);
    for (let k = 0; k < moveIdxs.length; k++) {
      table[c * moveIdxs.length + k] = toCoord(applyMove(st, MOVES[moveIdxs[k]]));
    }
  }
  return table;
}
const ALL18 = Array.from({ length: 18 }, (_, i) => i);
const twistMove = buildMoveTable(2187, cubieFromTwist, twistOf, ALL18);
const flipMove = buildMoveTable(2048, cubieFromFlip, flipOf, ALL18);
const sliceMove = buildMoveTable(495, cubieFromSlice, sliceOf, ALL18);
const cornerMove = buildMoveTable(40320, cubieFromCornerPerm, cornerPermOf, P2_MOVES);
const edgeMove = buildMoveTable(40320, cubieFromEdgePerm, edgePermOf, P2_MOVES);
const slicePermMove = buildMoveTable(24, cubieFromSlicePerm, slicePermOf, P2_MOVES);

// ---------- pruning tables (BFS) ----------------------------------------------
function bfsPrune(sizeA, sizeB, moveA, moveB, nMoves, goalA, goalB) {
  const table = new Int8Array(sizeA * sizeB).fill(-1);
  const queue = new Int32Array(sizeA * sizeB);
  let head = 0, tail = 0;
  const start = goalA * sizeB + goalB;
  table[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const cur = queue[head++];
    const a = (cur / sizeB) | 0, b = cur % sizeB;
    const d = table[cur] + 1;
    for (let k = 0; k < nMoves; k++) {
      const nxt = moveA[a * nMoves + k] * sizeB + moveB[b * nMoves + k];
      if (table[nxt] === -1) { table[nxt] = d; queue[tail++] = nxt; }
    }
  }
  return table;
}
const pruneTwistSlice = bfsPrune(2187, 495, twistMove, sliceMove, 18, 0, GOAL_SLICE);
const pruneFlipSlice = bfsPrune(2048, 495, flipMove, sliceMove, 18, 0, GOAL_SLICE);
const pruneCornerSlice = bfsPrune(40320, 24, cornerMove, slicePermMove, 10, 0, 0);
const pruneEdgeSlice = bfsPrune(40320, 24, edgeMove, slicePermMove, 10, 0, 0);

// ---------- phase 2 search ------------------------------------------------------
// Returns an array of global move indices, or null. nodeCap bounds the work.
function solvePhase2(corner, edge, slicePerm, maxDepth, prevFace, nodeCap) {
  const lb = Math.max(pruneCornerSlice[corner * 24 + slicePerm], pruneEdgeSlice[edge * 24 + slicePerm]);
  if (lb > maxDepth) return null;
  if (corner === 0 && edge === 0 && slicePerm === 0) return [];
  let nodes = 0;
  const path = [];
  function dfs(c, e, s, remaining, prev) {
    if (c === 0 && e === 0 && s === 0) return true;
    if (remaining === 0) return false;
    if (Math.max(pruneCornerSlice[c * 24 + s], pruneEdgeSlice[e * 24 + s]) > remaining) return false;
    if (++nodes > nodeCap) return false;
    // Try moves whose child lower bound is smallest first: finds solutions
    // much sooner, which tightens the improving bound for later attempts.
    const order = [];
    for (let k = 0; k < 10; k++) {
      const face = (P2_MOVES[k] / 3) | 0;
      if (prev >= 0 && face % 3 === prev % 3 && face <= prev) continue;
      const c2 = cornerMove[c * 10 + k], e2 = edgeMove[e * 10 + k], s2 = slicePermMove[s * 10 + k];
      const lb2 = Math.max(pruneCornerSlice[c2 * 24 + s2], pruneEdgeSlice[e2 * 24 + s2]);
      if (lb2 <= remaining - 1) order.push([lb2, k, c2, e2, s2, face]);
    }
    order.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [, k, c2, e2, s2, face] of order) {
      path.push(P2_MOVES[k]);
      if (dfs(c2, e2, s2, remaining - 1, face)) return true;
      path.pop();
      if (nodes > nodeCap) return false;
    }
    return false;
  }
  for (let depth = lb; depth <= maxDepth; depth++) {
    path.length = 0;
    if (dfs(corner, edge, slicePerm, depth, prevFace)) return path.slice();
    if (nodes > nodeCap) return null;
  }
  return null;
}

// ---------- full solver ---------------------------------------------------------
function solveCube(facelets) {
  const start = faceletsToCubie(facelets);
  const twist0 = twistOf(start), flip0 = flipOf(start), slice0 = sliceOf(start);
  const lb1 = Math.max(pruneTwistSlice[twist0 * 495 + slice0], pruneFlipSlice[flip0 * 495 + slice0]);

  let best = null;         // full move list
  let bestTotal = Infinity;
  let p2Attempts = 0;
  const MAX_P2_ATTEMPTS = 800;
  const P2_NODE_CAP = 1200000;
  let p1Nodes = 0;
  const MAX_P1_NODES = 16000000;

  // Try one phase-1 solution: solve phase 2 optimally within the improving bound.
  function tryPhase1Solution(p1Moves) {
    p2Attempts++;
    let st = start;
    for (const m of p1Moves) st = applyMove(st, MOVES[m]);
    const c = cornerPermOf(st), e = edgePermOf(st), s = slicePermOf(st);
    const lb2 = Math.max(pruneCornerSlice[c * 24 + s], pruneEdgeSlice[e * 24 + s]);
    const bound = bestTotal - p1Moves.length - 1;
    if (lb2 > bound) return;
    const prevFace = p1Moves.length ? (p1Moves[p1Moves.length - 1] / 3) | 0 : -1;
    const p2 = solvePhase2(c, e, s, bound, prevFace, P2_NODE_CAP);
    if (p2 !== null) {
      bestTotal = p1Moves.length + p2.length;
      best = p1Moves.concat(p2);
    }
  }

  for (let d = lb1; d < bestTotal; d++) {
    // Collect phase-1 solutions of length d (capped), best phase-2 bound first.
    const found = [];
    const path = [];
    let collectDone = false;
    function dfs1(twist, flip, slice, remaining, prevFace) {
      if (collectDone) return;
      if (Math.max(pruneTwistSlice[twist * 495 + slice], pruneFlipSlice[flip * 495 + slice]) > remaining) return;
      if (remaining === 0) {
        if (twist === 0 && flip === 0 && slice === GOAL_SLICE) {
          let st = start;
          for (const m of path) st = applyMove(st, MOVES[m]);
          const lb2 = Math.max(
            pruneCornerSlice[cornerPermOf(st) * 24 + slicePermOf(st)],
            pruneEdgeSlice[edgePermOf(st) * 24 + slicePermOf(st)],
          );
          found.push({ moves: path.slice(), lb2 });
          if (found.length >= 1600) collectDone = true;
        }
        return;
      }
      if (++p1Nodes > MAX_P1_NODES) { collectDone = true; return; }
      for (let m = 0; m < 18; m++) {
        const face = (m / 3) | 0;
        if (prevFace >= 0 && face % 3 === prevFace % 3 && face <= prevFace) continue;
        path.push(m);
        dfs1(twistMove[twist * 18 + m], flipMove[flip * 18 + m], sliceMove[slice * 18 + m], remaining - 1, face);
        path.pop();
        if (collectDone) return;
      }
    }
    dfs1(twist0, flip0, slice0, d, -1);
    found.sort((a, b) => a.lb2 - b.lb2);
    for (const sol of found) {
      if (p2Attempts >= MAX_P2_ATTEMPTS) break;
      // Once at 19 moves the remaining upside is small; spend the budget
      // on cubes still stuck above 19 instead.
      if (bestTotal <= 19 && p2Attempts >= 200) break;
      if (d + sol.lb2 >= bestTotal) continue;
      tryPhase1Solution(sol.moves);
    }
    if (p2Attempts >= MAX_P2_ATTEMPTS || p1Nodes > MAX_P1_NODES) break;
    if (bestTotal <= 17) break;
    if (bestTotal <= 19 && p2Attempts >= 200) break;
  }
  return best;
}

// ---------- main ------------------------------------------------------------------
const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const ids = readdirSync(inputDir, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .sort();
for (const id of ids) {
  const cubePath = join(inputDir, id, 'cube.txt');
  if (!existsSync(cubePath)) continue;
  const facelets = readFileSync(cubePath, 'utf8').trim();
  const moves = solveCube(facelets);
  const outDir = join(outputDir, id);
  mkdirSync(outDir, { recursive: true });
  const text = moves && moves.length ? moves.map((m) => MOVE_NAME[m]).join(' ') + '\n' : '';
  writeFileSync(join(outDir, 'solution.txt'), text);
}
