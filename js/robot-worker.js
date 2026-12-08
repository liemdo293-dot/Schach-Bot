// Der Roboter denkt im Hintergrund, damit die Oberfläche flüssig bleibt.
import { think, evaluateWhite } from './engine.js';
import { Chess } from './chess.js';

self.onmessage = (e) => {
  const { id, type, fen, history, opts } = e.data;
  if (type === 'think') {
    self.postMessage({ id, result: think(fen, history, opts) });
  } else if (type === 'eval') {
    // Kurze Einschätzung der Stellung aus Sicht von Weiß
    const r = think(fen, history, { maxDepth: 4, timeMs: 350, noise: 0 });
    const g = new Chess(fen);
    const white = r ? (g.turn() === 'w' ? r.best : -r.best) : (g.isCheckmate() ? (g.turn() === 'w' ? -1e5 : 1e5) : 0);
    self.postMessage({ id, result: { white, static: evaluateWhite(g) } });
  }
};
