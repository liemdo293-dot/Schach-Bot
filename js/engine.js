// Schach-Roboter – eigene Engine
// Regeln und Zuggenerierung kommen aus chess.js, die "Intelligenz" ist hier:
// Alpha-Beta-Suche mit iterativer Vertiefung, Ruhesuche (Quiescence),
// Transpositionstabelle, Zugsortierung und eine Bewertung aus Material
// und Figurenfeld-Tabellen.
import { Chess } from './chess.js';

const VAL = { p: 100, n: 320, b: 335, r: 500, q: 920, k: 0 };
const MATE = 100000;

// Figurenfeld-Tabellen aus Sicht von Weiß, Index 0 = a8 … 63 = h1
const PST = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    60, 60, 60, 60, 60, 60, 60, 60,
    14, 16, 22, 32, 32, 22, 16, 14,
    6, 8, 12, 26, 26, 12, 8, 6,
    0, 0, 4, 22, 22, 4, 0, 0,
    5, -4, -8, 2, 2, -8, -4, 5,
    5, 10, 10, -22, -22, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 12, 15, 15, 12, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -35, -30, -30, -30, -30, -35, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 8, 0, 0, 0, 0, 8, -10,
    -20, -10, -12, -10, -10, -12, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 3, 7, 7, 5, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [ // Mittelspiel: König in Sicherheit
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    15, 15, 0, -5, -5, 0, 15, 15,
    20, 30, 12, 0, 0, 10, 32, 20,
  ],
  ke: [ // Endspiel: König aktiv in die Mitte
    -50, -40, -30, -20, -20, -30, -40, -50,
    -30, -20, -10, 0, 0, -10, -20, -30,
    -30, -10, 20, 30, 30, 20, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 30, 40, 40, 30, -10, -30,
    -30, -10, 20, 30, 30, 20, -10, -30,
    -30, -30, 0, 0, 0, 0, -30, -30,
    -50, -30, -30, -30, -30, -30, -30, -50,
  ],
};
const PHASE = { p: 0, n: 1, b: 1, r: 2, q: 4, k: 0 };

const sq64 = (s) => (s >> 4) * 8 + (s & 7);

// Bewertung aus Sicht von Weiß (positiv = Weiß besser), in Centipawns
export function evaluateWhite(game) {
  const board = game._board;
  let mg = 0, kingW = 0, kingB = 0, phase = 0;
  let bishopsW = 0, bishopsB = 0;
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) { s += 7; continue; }
    const pc = board[s];
    if (!pc) continue;
    const i = sq64(s);
    const t = pc.type;
    phase += PHASE[t];
    if (pc.color === 'w') {
      if (t === 'k') { kingW = i; continue; }
      if (t === 'b') bishopsW++;
      mg += VAL[t] + PST[t][i];
    } else {
      if (t === 'k') { kingB = i; continue; }
      if (t === 'b') bishopsB++;
      mg -= VAL[t] + PST[t][i ^ 56];
    }
  }
  // Königsstellung je nach Spielphase mischen
  const ph = Math.min(phase, 24);
  const kw = (PST.k[kingW] * ph + PST.ke[kingW] * (24 - ph)) / 24;
  const kb = (PST.k[kingB ^ 56] * ph + PST.ke[kingB ^ 56] * (24 - ph)) / 24;
  let score = mg + kw - kb;
  if (bishopsW >= 2) score += 30;
  if (bishopsB >= 2) score -= 30;
  return score;
}

function evaluate(game) {
  const s = evaluateWhite(game);
  return game._turn === 'w' ? s : -s;
}

// ---------- Suche ----------
class Timeout extends Error {}

export function think(fen, history, { maxDepth = 6, timeMs = 1000, noise = 0 } = {}) {
  const game = new Chess(fen);
  // Bisherige Stellungen merken, damit der Roboter Wiederholungen erkennt
  // history: [[hashHex, anzahl], …] aus der laufenden Partie
  for (const [h, c] of history || []) game._positionCount.set(BigInt('0x' + h), c);

  const tt = new Map();
  const killers = [];
  const start = Date.now();
  let nodes = 0;

  const key = (m) => m.from * 128 + m.to + (m.promotion ? 1 : 0);

  function order(moves, ttMove, ply) {
    const k = killers[ply] || [];
    for (const m of moves) {
      let s = 0;
      if (ttMove !== undefined && key(m) === ttMove) s = 1e6;
      else if (m.captured) s = 1e5 + VAL[m.captured] * 10 - VAL[m.piece];
      else if (m.promotion) s = 9e4 + VAL[m.promotion];
      else if (k[0] === key(m)) s = 8e4;
      else if (k[1] === key(m)) s = 7e4;
      m._s = s;
    }
    moves.sort((a, b) => b._s - a._s);
  }

  function quiesce(alpha, beta, ply) {
    if ((++nodes & 2047) === 0 && Date.now() - start > timeMs) throw new Timeout();
    const stand = evaluate(game);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (ply > 24) return alpha;
    const moves = game._moves().filter((m) => m.captured || m.promotion);
    order(moves, undefined, ply);
    for (const m of moves) {
      // Delta-Pruning: hoffnungslose Schlagzüge überspringen
      if (!m.promotion && stand + VAL[m.captured] + 200 < alpha) continue;
      game._makeMove(m);
      const sc = -quiesce(-beta, -alpha, ply + 1);
      game._undoMove();
      if (sc >= beta) return beta;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }

  function search(depth, alpha, beta, ply) {
    if ((++nodes & 2047) === 0 && Date.now() - start > timeMs) throw new Timeout();
    if (ply > 0) {
      if ((game._positionCount.get(game._hash) ?? 0) > 0) return 0; // Wiederholung
      if (game._halfMoves >= 100) return 0;
    }
    const inCheck = game._isKingAttacked(game._turn);
    if (inCheck) depth++; // Schach verlängert die Suche
    if (depth <= 0) return quiesce(alpha, beta, ply);

    const h = game._hash;
    const entry = tt.get(h);
    if (entry && entry.depth >= depth && ply > 0) {
      if (entry.flag === 0) return entry.score;
      if (entry.flag === 1 && entry.score >= beta) return entry.score;
      if (entry.flag === 2 && entry.score <= alpha) return entry.score;
    }

    const moves = game._moves();
    if (moves.length === 0) return inCheck ? -MATE + ply : 0;
    order(moves, entry?.move, ply);

    const a0 = alpha;
    let best = -Infinity, bestMove;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      game._makeMove(m);
      let sc;
      // Späte, ruhige Züge erst flach prüfen (Late Move Reduction)
      if (i >= 4 && depth >= 3 && !m.captured && !m.promotion && !inCheck) {
        sc = -search(depth - 2, -alpha - 1, -alpha, ply + 1);
        if (sc > alpha) sc = -search(depth - 1, -beta, -alpha, ply + 1);
      } else {
        sc = -search(depth - 1, -beta, -alpha, ply + 1);
      }
      game._undoMove();
      if (sc > best) { best = sc; bestMove = key(m); }
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) {
        if (!m.captured) {
          const k = killers[ply] || (killers[ply] = []);
          if (k[0] !== key(m)) { k[1] = k[0]; k[0] = key(m); }
        }
        break;
      }
    }
    if (tt.size > 400000) tt.clear();
    tt.set(h, { depth, score: best, flag: best <= a0 ? 2 : best >= beta ? 1 : 0, move: bestMove });
    return best;
  }

  // Wurzel: alle Züge mit Wertung, damit Schwächestufen "Fehler" machen können
  const rootMoves = game._moves();
  if (rootMoves.length === 0) return null;
  let scored = rootMoves.map((m) => ({ m, score: 0 }));
  let reached = 0;

  for (let depth = 1; depth <= maxDepth; depth++) {
    try {
      const results = [];
      let alpha = -Infinity;
      // bester Zug der letzten Iteration zuerst
      for (const { m } of scored) {
        game._makeMove(m);
        // volle Fenster, damit jeder Zug einen echten Wert bekommt (für noise nötig)
        const sc = noise > 0
          ? -search(depth - 1, -Infinity, Infinity, 1)
          : -search(depth - 1, -Infinity, -alpha, 1);
        game._undoMove();
        results.push({ m, score: sc });
        if (sc > alpha) alpha = sc;
      }
      results.sort((a, b) => b.score - a.score);
      scored = results;
      reached = depth;
      if (Math.abs(scored[0].score) > MATE - 100) break; // Matt gefunden
    } catch (e) {
      if (!(e instanceof Timeout)) throw e;
      // abgebrochene Iteration verwerfen
      while (game._history.length) game._undoMove();
      break;
    }
    if (Date.now() - start > timeMs * 0.55) break;
  }

  // Schwächere Stufen: Zufallsrauschen auf die Wertung
  let pick = scored[0];
  if (noise > 0) {
    const noisy = scored.map((x) => ({ ...x, n: x.score + (Math.random() * 2 - 1) * noise }));
    noisy.sort((a, b) => b.n - a.n);
    pick = noisy[0];
  }

  const m = pick.m;
  const algebraicSq = (s) => 'abcdefgh'[s & 7] + (8 - (s >> 4));
  return {
    from: algebraicSq(m.from),
    to: algebraicSq(m.to),
    promotion: m.promotion,
    score: pick.score,          // aus Sicht der Seite am Zug
    best: scored[0].score,
    depth: reached,
    nodes,
    ms: Date.now() - start,
  };
}

export const LEVELS = [
  { name: 'Rusti', desc: 'Anfänger', maxDepth: 1, timeMs: 400, noise: 220 },
  { name: 'Bolt', desc: 'Lernend', maxDepth: 2, timeMs: 700, noise: 70 },
  { name: 'Cortex', desc: 'Stark', maxDepth: 5, timeMs: 1200, noise: 0 },
  { name: 'Titan', desc: 'Meister', maxDepth: 12, timeMs: 3000, noise: 0 },
];
