import { Chess } from './chess.js';
import { LEVELS, think } from './engine.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const boardEl = $('board');
const face = $('face');
const speechEl = $('speech');
const STORE = 'schachroboter-v1';
const FILES = 'abcdefgh';
const START = { p: 8, n: 2, b: 2, r: 2, q: 1 };

let game = new Chess();
let settings = { level: 2, player: 'w' };
let viewFlipped = false;
let selected = null;
let targets = [];
let hint = null;
let busy = false;
let token = 0;
let lastEvalRobot = null;
let squares = {};
let press = null;
let resultShown = false;

const robotColor = () => (settings.player === 'w' ? 'b' : 'w');
const level = () => LEVELS[settings.level];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Roboter im Hintergrund ----------
let worker = null;
let reqId = 0;
const pending = new Map();
try {
  worker = new Worker(new URL('./robot-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => { const cb = pending.get(e.data.id); pending.delete(e.data.id); cb?.(e.data.result); };
  worker.onerror = () => { worker = null; for (const cb of pending.values()) cb(null); pending.clear(); };
} catch { worker = null; }

function robotThink(opts) {
  const fen = game.fen();
  const history = [...game._positionCount].map(([h, c]) => [h.toString(16), c]);
  if (!worker) return sleep(30).then(() => think(fen, history, opts));
  return new Promise((resolve) => {
    const id = ++reqId;
    pending.set(id, (r) => resolve(r ?? think(fen, history, opts)));
    worker.postMessage({ id, type: 'think', fen, history, opts });
  });
}

// ---------- Sprüche ----------
const LINES = {
  greetW: ['Hallo! Ich bin {n}. Du hast Weiß, du fängst an.', 'Systeme bereit. Dein erster Zug, bitte.'],
  greetB: ['Ich bin {n} und spiele Weiß. Ich fange an.', 'Ich habe Weiß. Achtung, hier komme ich.'],
  blunder: ['Danke für das Geschenk!', 'Oh, das nehme ich gern.', 'Hm. War das wirklich so geplant?'],
  mistake: ['Das hilft mir weiter.', 'Interessant. Da sehe ich eine Chance.', 'Kleiner Fehler, große Freude.'],
  great: ['Moment … das hab ich nicht kommen sehen.', 'Starker Zug. Meine Lüfter drehen hoch.', 'Autsch. Gut gespielt.'],
  check: ['Schach!', 'Schach. Wohin jetzt mit dem König?', 'Schach! Pass auf.'],
  capture: ['Die nehme ich mit.', 'Gehört jetzt mir.', 'Eingesammelt.'],
  castle: ['Erst mal den König in Sicherheit bringen.', 'Rochade. Sicher ist sicher.'],
  winning: ['Läuft gut für mich.', 'Meine Berechnungen sehen rosig aus.', 'Ich fühle mich sehr gut gerade.'],
  losing: ['Das sieht nicht gut aus für mich.', 'Ich rechne und rechne … und mag das Ergebnis nicht.', 'Okay, du machst das gut.'],
  neutral: ['Dein Zug.', 'Mal sehen, was du daraus machst.', 'Ich bin bereit.', 'Hmm.', 'Weiter geht’s.'],
  mated: ['Schachmatt. Gutes Spiel! Revanche?', 'Schachmatt. Ich habe gewonnen. Nochmal?'],
  lost: ['Schachmatt … Systemfehler. Glückwunsch, du hast gewonnen!', 'Ich bin geschlagen. Respekt!'],
  draw: ['Remis. Fair geteilt.', 'Unentschieden. Gutes Spiel.'],
  hint: ['Eigentlich verrate ich das nicht … aber probier {m}.', 'Psst: {m} sieht gut aus.', 'Ich würde {m} spielen.'],
  undo: ['Zug zurück. Ich hab nichts gesehen.', 'Okay, nochmal von vorn.'],
};
const line = (k, vars = {}) => pick(LINES[k]).replace('{n}', level().name).replace('{m}', vars.m || '');

let typing = 0;
async function say(text, mood) {
  if (mood) face.dataset.mood = mood;
  const my = ++typing;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { speechEl.textContent = text; return; }
  speechEl.textContent = '';
  const caret = document.createElement('span');
  caret.className = 'caret';
  const txt = document.createTextNode('');
  speechEl.append(txt, caret);
  for (let i = 1; i <= text.length; i++) {
    if (my !== typing) return;
    txt.data = text.slice(0, i);
    await sleep(18);
  }
  setTimeout(() => { if (my === typing) caret.remove(); }, 900);
}

// Deutsche Figurenbuchstaben: K, D, T, L, S
const deSan = (san) => san.replace(/[QRBN]/g, (c) => ({ Q: 'D', R: 'T', B: 'L', N: 'S' }[c]));

// ---------- Ton ----------
let actx = null;
function tone(freq, start = 0, dur = 0.08, type = 'triangle', vol = 0.12) {
  try {
    actx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const o = actx.createOscillator(); const g = actx.createGain(); const t = actx.currentTime + start;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch {}
}
function soundFor(move) {
  if (game.isCheck()) { tone(880, 0, 0.1, 'square', 0.05); tone(660, 0.09, 0.12, 'square', 0.05); }
  else if (move.captured) { tone(180, 0, 0.12, 'triangle', 0.18); tone(120, 0.02, 0.1, 'sine', 0.12); }
  else tone(300, 0, 0.06, 'triangle', 0.14);
}

// ---------- Layout ----------
function measure() {
  const wide = window.innerWidth >= 900;
  const byW = (Math.min(window.innerWidth, 1120) - 28 - 16 - (wide ? 420 : 0)) / 8;
  const byH = (window.innerHeight - (wide ? 140 : 400)) / 8;
  const sq = Math.max(34, Math.min(88, Math.floor(Math.min(byW, byH))));
  root.style.setProperty('--sq', sq + 'px');
}

// ---------- Brett ----------
const bottom = () => (viewFlipped ? robotColor() : settings.player);
const pieceSvg = (color, type, cls = 'piece') =>
  `<svg class="${cls}" viewBox="0 0 40 40" aria-hidden="true"><use href="assets/pieces.svg#${color}${type}"/></svg>`;

function buildBoard() {
  boardEl.innerHTML = '';
  squares = {};
  const whiteBottom = bottom() === 'w';
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const file = whiteBottom ? col : 7 - col;
      const rank = whiteBottom ? 8 - row : row + 1;
      const sq = FILES[file] + rank;
      const el = document.createElement('div');
      el.className = 'sq' + ((file + rank) % 2 === 0 ? ' dark' : '');
      el.dataset.sq = sq;
      el.setAttribute('role', 'gridcell');
      let coords = '';
      if (row === 7) coords += `<span class="coord file">${FILES[file]}</span>`;
      if (col === 0) coords += `<span class="coord rank">${rank}</span>`;
      el.innerHTML = coords;
      boardEl.appendChild(el);
      squares[sq] = el;
    }
  }
  render();
}

function render() {
  const hist = game.history({ verbose: true });
  const last = hist[hist.length - 1];
  const inCheck = game.isCheck();
  const turn = game.turn();
  for (const [sq, el] of Object.entries(squares)) {
    const p = game.get(sq);
    const key = p ? p.color + p.type : '';
    if (el.dataset.p !== key) {
      el.querySelector('.piece')?.remove();
      if (p) el.insertAdjacentHTML('beforeend', pieceSvg(p.color, p.type));
      el.dataset.p = key;
    }
    el.classList.toggle('last', !!last && (last.from === sq || last.to === sq));
    el.classList.toggle('sel', selected === sq);
    el.classList.toggle('check', inCheck && p?.type === 'k' && p.color === turn);
    el.classList.toggle('target', targets.includes(sq));
    el.classList.toggle('occ', targets.includes(sq) && !!p);
    el.classList.toggle('hint', !!hint && (hint.from === sq || hint.to === sq));
    el.setAttribute('aria-label', sq + (p ? ' ' + ({ w: 'weiß', b: 'schwarz' }[p.color]) + ' ' + ({ k: 'König', q: 'Dame', r: 'Turm', b: 'Läufer', n: 'Springer', p: 'Bauer' }[p.type]) : ''));
  }
  renderCaptured();
  renderMoves();
  $('undoBtn').disabled = game.history().length < (settings.player === 'w' ? 1 : 2);
  $('hintBtn').disabled = busy || game.isGameOver() || game.turn() !== settings.player;
}

function renderCaptured() {
  const count = { w: {}, b: {} };
  for (const row of game.board()) for (const p of row) if (p) count[p.color][p.type] = (count[p.color][p.type] || 0) + 1;
  const val = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  let mat = { w: 0, b: 0 };
  for (const c of ['w', 'b']) for (const t in val) mat[c] += (count[c][t] || 0) * val[t];
  const strip = (byColor) => {
    const victim = byColor === 'w' ? 'b' : 'w';
    let html = '';
    for (const t of ['q', 'r', 'b', 'n', 'p']) {
      const missing = Math.max(0, START[t] - (count[victim][t] || 0));
      for (let i = 0; i < missing; i++) html += pieceSvg(victim, t, '');
    }
    const diff = mat[byColor] - mat[victim];
    if (diff > 0) html += `<span class="diff">+${diff}</span>`;
    return html;
  };
  const b = bottom();
  $('capBottom').innerHTML = strip(b);
  $('capTop').innerHTML = strip(b === 'w' ? 'b' : 'w');
}

function renderMoves() {
  const list = $('moves');
  const hist = game.history();
  if (!hist.length) { list.innerHTML = '<li class="empty">Noch keine Züge</li>'; return; }
  let html = '';
  for (let i = 0; i < hist.length; i += 2) {
    html += `<li><span class="no">${i / 2 + 1}.</span><span class="mv">${deSan(hist[i])}</span>${hist[i + 1] ? `<span class="mv">${deSan(hist[i + 1])}</span>` : ''}</li>`;
  }
  list.innerHTML = html;
  list.scrollTop = list.scrollHeight;
}

function setEval(whiteCp, label) {
  const mate = Math.abs(whiteCp) > 90000;
  const share = mate ? (whiteCp > 0 ? 100 : 0) : 50 + 50 * Math.tanh(whiteCp / 600);
  $('evalFill').style.width = share + '%';
  const mine = settings.player === 'w' ? whiteCp : -whiteCp;
  let text;
  if (mate) {
    // Wertung kommt von vor dem Roboterzug: Rest-Halbzüge = Mattdistanz − 1
    const n = Math.max(1, Math.ceil((100000 - Math.abs(whiteCp) - 1) / 2));
    text = mine > 0 ? `Du hast Matt in ${n}` : `Roboter: Matt in ${n}`;
  } else if (Math.abs(mine) < 40) text = 'Ausgeglichen';
  else text = (mine > 0 ? 'Du stehst besser ' : 'Roboter steht besser ') + (Math.abs(mine) / 100).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  $('evalText').textContent = label || text;
}

// ---------- Eingabe ----------
function select(sq) {
  selected = sq;
  targets = sq ? game.moves({ square: sq, verbose: true }).map((m) => m.to) : [];
  render();
}

function canPlay() {
  return !busy && !resultShown && !game.isGameOver() && game.turn() === settings.player;
}

boardEl.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('.sq');
  if (!el || !canPlay()) return;
  const sq = el.dataset.sq;
  const p = game.get(sq);
  if (selected && targets.includes(sq)) { tryMove(selected, sq, true); return; }
  if (p && p.color === settings.player) {
    const wasSelected = selected === sq;
    select(sq);
    press = { sq, x: e.clientX, y: e.clientY, id: e.pointerId, dragging: false, wasSelected, el: null };
    boardEl.setPointerCapture(e.pointerId);
    e.preventDefault();
  } else {
    select(null);
  }
});

boardEl.addEventListener('pointermove', (e) => {
  if (!press || e.pointerId !== press.id) return;
  if (!press.dragging && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) {
    press.dragging = true;
    const p = game.get(press.sq);
    const wrap = document.createElement('div');
    wrap.innerHTML = pieceSvg(p.color, p.type, 'drag-piece');
    press.el = wrap.firstElementChild;
    document.body.appendChild(press.el);
    squares[press.sq].classList.add('lift');
  }
  if (press.dragging) {
    const r = press.el.getBoundingClientRect();
    press.el.style.transform = `translate(${e.clientX - r.width / 2}px, ${e.clientY - r.height / 2 - (e.pointerType === 'touch' ? 24 : 0)}px)`;
    const over = document.elementFromPoint(e.clientX, e.clientY - (e.pointerType === 'touch' ? 24 : 0))?.closest('.sq');
    for (const s of Object.values(squares)) s.classList.toggle('over', s === over && targets.includes(s.dataset.sq));
  }
});

function endPress(e) {
  if (!press || e.pointerId !== press.id) return;
  const pr = press;
  press = null;
  for (const s of Object.values(squares)) s.classList.remove('over');
  if (pr.dragging) {
    pr.el.remove();
    squares[pr.sq].classList.remove('lift');
    const over = e.type === 'pointerup' ? document.elementFromPoint(e.clientX, e.clientY - (e.pointerType === 'touch' ? 24 : 0))?.closest('.sq') : null;
    if (over && targets.includes(over.dataset.sq)) tryMove(pr.sq, over.dataset.sq, false);
  } else if (pr.wasSelected) {
    select(null);
  }
}
boardEl.addEventListener('pointerup', endPress);
boardEl.addEventListener('pointercancel', endPress);

// Tastatur: Pfeile bewegen den Fokus, Enter wählt/zieht
let kbdSq = null;
boardEl.tabIndex = 0;
boardEl.addEventListener('keydown', (e) => {
  const dirs = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  kbdSq ??= settings.player === 'w' ? 'e2' : 'e7';
  if (dirs[e.key]) {
    e.preventDefault();
    const flip = bottom() === 'w' ? 1 : -1;
    const f = Math.max(0, Math.min(7, FILES.indexOf(kbdSq[0]) + dirs[e.key][0] * flip));
    const r = Math.max(1, Math.min(8, Number(kbdSq[1]) + dirs[e.key][1] * flip));
    kbdSq = FILES[f] + r;
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (!canPlay()) return;
    if (selected && targets.includes(kbdSq)) tryMove(selected, kbdSq, true);
    else if (game.get(kbdSq)?.color === settings.player) select(kbdSq);
  } else if (e.key === 'Escape') select(null);
  for (const s of Object.values(squares)) s.classList.toggle('over', s.dataset.sq === kbdSq);
});
boardEl.addEventListener('blur', () => { for (const s of Object.values(squares)) s.classList.remove('over'); });

function choosePromotion(color) {
  return new Promise((resolve) => {
    const box = $('promo');
    const row = $('promoRow');
    row.innerHTML = '';
    for (const [t, label] of [['q', 'Dame'], ['r', 'Turm'], ['b', 'Läufer'], ['n', 'Springer']]) {
      const b = document.createElement('button');
      b.setAttribute('aria-label', label);
      b.innerHTML = pieceSvg(color, t, '');
      b.onclick = () => { box.hidden = true; resolve(t); };
      row.appendChild(b);
    }
    box.hidden = false;
    row.firstElementChild.focus();
  });
}

async function animateMove(from, to) {
  const a = squares[from]?.getBoundingClientRect();
  const b = squares[to]?.getBoundingClientRect();
  const p = game.get(from);
  if (!a || !b || !p || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = pieceSvg(p.color, p.type, 'fly-piece');
  const el = wrap.firstElementChild;
  el.style.width = a.width + 'px';
  el.style.height = a.height + 'px';
  el.style.transform = `translate(${a.left}px, ${a.top}px)`;
  document.body.appendChild(el);
  squares[from].classList.add('lift');
  void el.getBoundingClientRect();
  el.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
  el.style.transform = `translate(${b.left}px, ${b.top}px)`;
  await sleep(270);
  squares[from].classList.remove('lift');
  el.remove();
}

async function tryMove(from, to, animate) {
  const options = game.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!options.length) return;
  busy = true;
  let promotion;
  if (options[0].promotion) promotion = await choosePromotion(settings.player);
  if (animate) await animateMove(from, to);
  const move = game.move({ from, to, promotion });
  selected = null; targets = []; hint = null;
  soundFor(move);
  render();
  save();
  busy = false;
  if (game.isGameOver()) { finish(); return; }
  robotTurn();
}

// ---------- Roboter am Zug ----------
async function robotTurn() {
  if (game.isGameOver() || game.turn() !== robotColor()) return;
  busy = true;
  render();
  const my = ++token;
  face.dataset.mood = 'think';
  const t0 = Date.now();
  const res = await robotThink({ maxDepth: level().maxDepth, timeMs: level().timeMs, noise: level().noise });
  if (my !== token) return;
  await sleep(Math.max(0, 500 - (Date.now() - t0)));
  if (my !== token || !res) { busy = false; render(); return; }

  // Reaktion auf den Zug des Spielers
  let reaction = null;
  if (lastEvalRobot !== null && Math.abs(lastEvalRobot) < 90000 && Math.abs(res.best) < 90000) {
    const delta = res.best - lastEvalRobot;
    if (delta >= 250) reaction = ['blunder', 'happy'];
    else if (delta >= 120) reaction = ['mistake', 'smug'];
    else if (delta <= -120) reaction = ['great', 'shock'];
  }

  await animateMove(res.from, res.to);
  if (my !== token) return;
  const move = game.move({ from: res.from, to: res.to, promotion: res.promotion });
  soundFor(move);
  lastEvalRobot = res.score;
  setEval(robotColor() === 'w' ? res.score : -res.score);
  busy = false;
  render();
  save();

  if (game.isGameOver()) { finish(); return; }

  if (reaction) say(line(reaction[0]), reaction[1]);
  else if (game.isCheck()) say(line('check'), 'smug');
  else if (res.score > 300) say(line('winning'), 'smug');
  else if (res.score < -300) say(line('losing'), 'worried');
  else if (move.captured && Math.random() < 0.6) say(line('capture'), 'happy');
  else if (move.san.startsWith('O-O')) say(line('castle'), 'idle');
  else if (Math.random() < 0.5) say(line('neutral'), 'idle');
  else face.dataset.mood = 'idle';
}

// ---------- Tipp ----------
$('hintBtn').addEventListener('click', async () => {
  if (!canPlay()) return;
  busy = true;
  render();
  face.dataset.mood = 'think';
  const my = ++token;
  const res = await robotThink({ maxDepth: 8, timeMs: 1200, noise: 0 });
  if (my !== token) return;
  busy = false;
  if (!res) { render(); return; }
  hint = { from: res.from, to: res.to };
  select(null);
  const san = new Chess(game.fen()).move({ from: res.from, to: res.to, promotion: res.promotion }).san;
  say(line('hint', { m: deSan(san) }), 'smug');
});

// ---------- Zurück ----------
$('undoBtn').addEventListener('click', () => {
  token++; // laufendes Nachdenken verwerfen
  busy = false;
  const n = game.history().length;
  if (!n) return;
  if (game.turn() !== settings.player) game.undo();
  else if (n >= 2) { game.undo(); game.undo(); }
  else return;
  lastEvalRobot = null;
  selected = null; targets = []; hint = null;
  hideResult();
  render();
  save();
  say(line('undo'), 'idle');
  if (game.turn() === robotColor()) robotTurn();
});

$('flipBtn').addEventListener('click', () => { viewFlipped = !viewFlipped; buildBoard(); });

// ---------- Partie-Ende ----------
function finish() {
  let title, sub, mood, text;
  if (game.isCheckmate()) {
    const robotWon = game.turn() === settings.player;
    title = robotWon ? `${level().name} gewinnt` : 'Du gewinnst!';
    sub = robotWon ? 'Schachmatt. Probier’s gleich nochmal.' : `Schachmatt gegen ${level().name} (${level().desc}).`;
    mood = robotWon ? 'win' : 'dead';
    text = line(robotWon ? 'mated' : 'lost');
    setEval(robotWon === (robotColor() === 'w') ? 100000 : -100000, 'Schachmatt');
  } else {
    title = 'Remis';
    sub = game.isStalemate() ? 'Patt: Wer am Zug ist, hat keinen Zug mehr.'
      : game.isThreefoldRepetition() ? 'Dreimal dieselbe Stellung.'
      : game.isInsufficientMaterial() ? 'Zu wenig Material für ein Matt.'
      : '50 Züge ohne Schlagen oder Bauernzug.';
    mood = 'idle';
    text = line('draw');
    setEval(0, 'Remis');
  }
  $('resultTitle').textContent = title;
  $('resultSub').textContent = sub;
  $('result').hidden = false;
  resultShown = true;
  say(text, mood);
  render();
}
function hideResult() { $('result').hidden = true; resultShown = false; }
$('resultView').addEventListener('click', hideResult);
$('resultNew').addEventListener('click', openSheet);

// ---------- Neue Partie ----------
function buildLevels() {
  $('levels').innerHTML = LEVELS.map((l, i) => `
    <label><input type="radio" name="level" value="${i}" ${i === settings.level ? 'checked' : ''}>
      <span><b>${l.name}</b><small>${l.desc}</small>
      <span class="pips">${[0, 1, 2, 3].map((k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</span></span>
    </label>`).join('');
}
function openSheet() {
  buildLevels();
  const sheet = $('newSheet');
  if (typeof sheet.showModal === 'function') sheet.showModal(); else sheet.setAttribute('open', '');
}
$('newBtn').addEventListener('click', openSheet);
$('robotName').addEventListener('click', openSheet);
$('newSheet').addEventListener('close', () => {
  if ($('newSheet').returnValue !== 'start') return;
  const f = new FormData($('newForm'));
  let color = f.get('color');
  if (color === 'r') color = Math.random() < 0.5 ? 'w' : 'b';
  settings = { level: Number(f.get('level') ?? 2), player: color };
  newGame();
});

function newGame() {
  token++;
  busy = false;
  game = new Chess();
  lastEvalRobot = null;
  selected = null; targets = []; hint = null; viewFlipped = false;
  hideResult();
  updateRobotLabel();
  buildBoard();
  setEval(0);
  save();
  say(line(settings.player === 'w' ? 'greetW' : 'greetB'), 'happy');
  if (settings.player === 'b') setTimeout(robotTurn, 900);
}

function updateRobotLabel() {
  $('robotTitle').textContent = level().name;
  $('robotLevel').textContent = level().desc;
}

// ---------- Speichern ----------
function save() {
  try { localStorage.setItem(STORE, JSON.stringify({ pgn: game.pgn(), settings, lastEvalRobot })); } catch {}
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (!s) return false;
    settings = { level: s.settings?.level ?? 2, player: s.settings?.player === 'b' ? 'b' : 'w' };
    if (s.pgn) game.loadPgn(s.pgn);
    lastEvalRobot = s.lastEvalRobot ?? null;
    return true;
  } catch { game = new Chess(); return false; }
}

// ---------- Start ----------
measure();
window.addEventListener('resize', measure);
const resumed = load();
updateRobotLabel();
buildBoard();
setEval(lastEvalRobot === null ? 0 : (robotColor() === 'w' ? lastEvalRobot : -lastEvalRobot));
if (!resumed || game.history().length === 0) {
  say(line(settings.player === 'w' ? 'greetW' : 'greetB'), 'happy');
  if (settings.player === 'b') setTimeout(robotTurn, 900);
} else if (game.isGameOver()) {
  finish();
} else {
  say('Willkommen zurück. Wir spielen weiter.', 'happy');
  if (game.turn() === robotColor()) setTimeout(robotTurn, 600);
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
