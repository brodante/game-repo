// LOCKED IN — game server.
// HTTP (static build) + WebSocket (rooms, authoritative puzzle state, hints).
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  getTheme,
  getStage,
  findPuzzle,
  requiredPuzzles,
  validateSolve,
  checkExit,
  exitReady,
  fragmentsFor,
} from '../shared/index.js';

const ROOT = fileURLToPath(new URL('../client/dist/', import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const MAX_PLAYERS = 12;
const AUTO_HINT_AFTER_MS = 5 * 60 * 1000; // 5 minutes without progress → auto hint
const AUTO_HINT_REPEAT_MS = 4 * 60 * 1000; // then at most one every 4 minutes
const EXIT_ADVANCE_DELAY_MS = 15 * 1000; // grace period after first player exits

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

// ── static file server ──────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  try {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    }
    let path = decodeURIComponent((req.url || '/').split('?')[0]);
    if (path === '/') path = '/index.html';
    const safe = normalize(path).replace(/^(\.\.[/\\])+/, '');
    let file = join(ROOT, safe);
    if (!file.startsWith(ROOT)) throw new Error('forbidden');
    try {
      const s = await stat(file);
      if (s.isDirectory()) file = join(file, 'index.html');
    } catch {
      file = join(ROOT, 'index.html'); // SPA fallback
    }
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) {
    res.writeHead(500);
    res.end('server error');
  }
});

// ── rooms ───────────────────────────────────────────────────────────────
const rooms = new Map(); // code → room
const COLORS = ['#e53e3e', '#3182ce', '#38a169', '#d69e2e', '#805ad5', '#d53f8c', '#dd6b20', '#319795', '#667eea', '#b794f4', '#f56565', '#4299e1'];

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  do {
    c = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms.has(c));
  return c;
}
const clean = (s, n = 16) => String(s || '').replace(/[<>&"']/g, '').trim().slice(0, n);

function roomState(room) {
  return {
    code: room.code,
    status: room.status,
    hostId: room.hostId,
    themeId: room.themeId,
    stageIndex: room.stageIndex,
    hasPassword: !!room.password,
    maxPlayers: MAX_PLAYERS,
    players: [...room.players.values()].map(pubPlayer),
    createdAt: room.createdAt,
  };
}
function pubPlayer(p) {
  return { id: p.id, name: p.name, color: p.color, x: p.x, y: p.y, z: p.z, yaw: p.yaw };
}
function gameState(room) {
  const stage = getStage(room.themeId, room.stageIndex);
  return {
    themeId: room.themeId,
    stageIndex: room.stageIndex,
    solved: room.solved,
    inventory: room.inventory,
    exitOpen: room.exitOpen,
    fragments: fragmentsFor(stage, room.solved),
    exitReady: exitReady(stage, room.solved),
    stageStartedAt: room.stageStartedAt,
    players: [...room.players.values()].map(pubPlayer),
    stats: {
      hintsUsed: room.hintsUsed,
      autoHints: room.autoHints,
      solvedTotal: room.solvedTotal,
      startedAt: room.startedAt,
    },
  };
}
function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}
function broadcast(room, msg, exceptId) {
  const raw = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (p.id === exceptId) continue;
    if (p.ws.readyState === 1) p.ws.send(raw);
  }
}
function broadcastAll(room, msg) {
  broadcast(room, msg);
}

function nextHost(room) {
  const first = room.players.values().next().value;
  room.hostId = first ? first.id : null;
  broadcastAll(room, { t: 'host', hostId: room.hostId });
}

function nextHint(room) {
  const stage = getStage(room.themeId, room.stageIndex);
  const pending = requiredPuzzles(stage).filter((p) => !room.solved.includes(p.id));
  if (!pending.length) return null;
  const p = pending[0];
  const second = room.hintedTwice?.has(p.id);
  const text = second && p.hint2 ? p.hint2 : p.hint || p.hint2 || 'Look closer.';
  if (!second && p.hint2) (room.hintedTwice ||= new Set()).add(p.id);
  return { title: p.title, text };
}

// ── game flow ───────────────────────────────────────────────────────────
function startGame(room) {
  room.status = 'playing';
  room.themeId = room.themeId || 'hospital';
  room.stageIndex = 0;
  room.solved = [];
  room.inventory = [];
  room.exitOpen = false;
  room.wasReady = false;
  room.solvedTotal = 0;
  room.hintsUsed = 0;
  room.autoHints = 0;
  room.hintedTwice = new Set();
  room.startedAt = Date.now();
  room.lastSolveAt = Date.now();
  room.lastHintAt = 0;
  room.reached = new Set();
  spawnPlayers(room);
  broadcastAll(room, { t: 'game', state: gameState(room) });
}

function spawnPlayers(room) {
  const n = room.players.size;
  let i = 0;
  for (const p of room.players.values()) {
    p.x = (i - (n - 1) / 2) * 0.9;
    p.y = 0;
    p.z = 1.5;
    p.yaw = Math.PI; // face into the room, away from the north exit
    p.reachedExit = false;
    i++;
  }
  room.reached = new Set();
}

function startStage(room) {
  room.solved = [];
  room.exitOpen = false;
  room.wasReady = false;
  room.lastSolveAt = Date.now();
  room.hintedTwice = new Set();
  room.stageStartedAt = Date.now();
  room.reached = new Set();
  spawnPlayers(room);
  broadcastAll(room, { t: 'stage', state: gameState(room) });
}

function tryAdvance(room) {
  if (room.status !== 'playing') return;
  const theme = getTheme(room.themeId);
  if (room.stageIndex + 1 >= theme.stages.length) {
    room.status = 'won';
    broadcastAll(room, {
      t: 'victory',
      stats: {
        themeId: room.themeId,
        durationMs: Date.now() - room.startedAt,
        hintsUsed: room.hintsUsed,
        autoHints: room.autoHints,
        solvedTotal: room.solvedTotal,
        players: [...room.players.values()].map((p) => p.name),
      },
    });
  } else {
    room.stageIndex += 1;
    startStage(room);
  }
}

function checkAdvanceConditions(room) {
  if (room.status !== 'playing' || !room.exitOpen) return;
  const allIn = [...room.players.values()].every((p) => p.reachedExit);
  const anyIn = [...room.players.values()].some((p) => p.reachedExit);
  if (allIn || (anyIn && Date.now() - room.firstExitAt > EXIT_ADVANCE_DELAY_MS)) {
    clearTimeout(room.advanceTimer);
    tryAdvance(room);
  }
}

// ── websocket ───────────────────────────────────────────────────────────
const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  let player = null;
  let room = null;

  const err = (msg) => send(ws, { t: 'error', msg });

  ws.on('message', (raw) => {
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (typeof m !== 'object' || !m) return;

    switch (m.t) {
      // ── lobby ──
      case 'create': {
        if (room) return err('Already in a room.');
        const name = clean(m.name) || 'Player';
        const theme = getTheme(clean(m.themeId, 24));
        if (!theme) return err('Pick a valid room.');
        room = {
          code: makeCode(),
          password: m.password ? clean(m.password, 24) : '',
          hostId: null,
          status: 'lobby',
          themeId: theme.id,
          stageIndex: 0,
          players: new Map(),
          solved: [],
          inventory: [],
          exitOpen: false,
          createdAt: Date.now(),
          reached: new Set(),
        };
        rooms.set(room.code, room);
        joinRoom(m);
        send(ws, { t: 'created', room: roomState(room), you: player.id });
        break;
      }
      case 'join': {
        if (room) return err('Already in a room.');
        const code = clean(m.code, 8).toUpperCase();
        const target = rooms.get(code);
        if (!target) return err('Room not found. Check the code.');
        if (target.password && target.password !== clean(m.password, 24)) return err('Wrong password for this room.');
        if (target.players.size >= MAX_PLAYERS) return err('This room is full (12 players max).');
        if (target.status === 'won') return err('This game already finished.');
        room = target;
        joinRoom(m);
        send(ws, { t: 'joined', room: roomState(room), you: player.id, state: room.status === 'playing' || room.status === 'won' ? gameState(room) : null });
        broadcast(room, { t: 'room', room: roomState(room) }, player.id);
        break;
      }
      case 'leave':
        leave();
        break;

      // ── game ──
      case 'start': {
        if (!room || player.id !== room.hostId) return err('Only the host can start.');
        if (room.status !== 'lobby') return err('Game already running.');
        startGame(room);
        broadcast(room, { t: 'room', room: roomState(room) });
        break;
      }
      case 'restart': {
        if (!room || player.id !== room.hostId) return err('Only the host can restart.');
        room.status = 'lobby';
        room.stageIndex = 0;
        room.solved = [];
        room.inventory = [];
        room.exitOpen = false;
        broadcastAll(room, { t: 'lobby', room: roomState(room) });
        break;
      }
      case 'move': {
        if (!room || room.status === 'lobby') return;
        const [x, y, z] = Array.isArray(m.p) ? m.p : [];
        if (![x, y, z].every((v) => typeof v === 'number' && Number.isFinite(v))) return;
        player.x = x;
        player.y = y;
        player.z = z;
        if (typeof m.yaw === 'number') player.yaw = m.yaw;
        broadcast(room, { t: 'move', id: player.id, p: [x, y, z], yaw: player.yaw }, player.id);
        break;
      }
      case 'solve': {
        if (!room || room.status !== 'playing') return;
        const stage = getStage(room.themeId, room.stageIndex);
        const puzzle = findPuzzle(stage, String(m.id || ''));
        if (!puzzle) return send(ws, { t: 'solveFail', id: m.id, msg: 'Nothing happens.' });
        if (room.solved.includes(puzzle.id)) return;
        const res = validateSolve(stage, puzzle, room.inventory, String(m.answer ?? ''));
        if (!res.ok) {
          return send(ws, { t: 'solveFail', id: puzzle.id, msg: res.msg, decoy: !!res.decoy });
        }
        if (res.decoy && puzzle.type === 'keypad') {
          // decoy keypads never solve
          return send(ws, { t: 'solveFail', id: puzzle.id, msg: res.msg, decoy: true });
        }
        room.solved.push(puzzle.id);
        room.solvedTotal += 1;
        room.lastSolveAt = Date.now();
        let reward = null;
        if (puzzle.reward?.item && !room.inventory.some((i) => i.id === puzzle.reward.item.id)) {
          room.inventory.push(puzzle.reward.item);
          reward = { item: puzzle.reward.item };
        } else if (puzzle.reward?.fragment) {
          reward = { fragment: puzzle.reward.fragment };
        }
        const ready = exitReady(stage, room.solved);
        broadcastAll(room, {
          t: 'solved',
          id: puzzle.id,
          by: player.name,
          required: !!puzzle.required,
          reward,
          state: gameState(room),
        });
        if (ready && !room.wasReady) {
          room.wasReady = true;
          broadcastAll(room, { t: 'exitReady', label: stage.exit.label });
        }
        break;
      }
      case 'solveExit': {
        if (!room || room.status !== 'playing' || room.exitOpen) return;
        const stage = getStage(room.themeId, room.stageIndex);
        const res = checkExit(stage, room.solved, room.inventory, m.answer);
        if (!res.ok) return send(ws, { t: 'exitFail', msg: res.msg });
        room.exitOpen = true;
        room.firstExitAt = Date.now();
        room.lastSolveAt = Date.now();
        broadcastAll(room, { t: 'exitOpen', label: stage.exit.label });
        break;
      }
      case 'reachedExit': {
        if (!room || room.status !== 'playing' || !room.exitOpen) return;
        player.reachedExit = true;
        broadcastAll(room, { t: 'playerExit', id: player.id, remaining: [...room.players.values()].filter((p) => !p.reachedExit).length });
        checkAdvanceConditions(room);
        break;
      }

      // ── hints / chat ──
      case 'hint': {
        if (!room) return;
        if (room.status !== 'playing') return err('Start the game first.');
        if (player.id !== room.hostId) return err('Only the host can send hints.');
        const h = nextHint(room);
        if (!h) return err('No unsolved puzzles left — get to the exit!');
        room.hintsUsed += 1;
        room.lastHintAt = Date.now();
        broadcastAll(room, { t: 'hint', ...h, from: 'host', by: player.name });
        break;
      }
      case 'chat': {
        if (!room) return;
        const text = clean(m.text, 140);
        if (!text) return;
        broadcastAll(room, { t: 'chat', from: player.name, color: player.color, text });
        break;
      }
      default:
        break;
    }
  });

  function joinRoom(m) {
    const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const usedColors = new Set([...room.players.values()].map((p) => p.color));
    const color = COLORS.find((c) => !usedColors.has(c)) || COLORS[room.players.size % COLORS.length];
    player = {
      id,
      name: clean(m.name) || 'Player',
      color,
      x: 0,
      y: 0,
      z: 1.5,
      yaw: Math.PI,
      ws,
      reachedExit: false,
    };
    room.players.set(id, player);
    if (!room.hostId) room.hostId = id;
    ws.playerId = id;
    broadcast(room, { t: 'playerJoin', player: pubPlayer(player), room: roomState(room) }, id);
  }

  function leave() {
    if (!room) return;
    const wasHost = room.hostId === player?.id;
    room.players.delete(player.id);
    const empty = room.players.size === 0;
    if (empty) {
      clearTimeout(room.advanceTimer);
      rooms.delete(room.code);
    } else {
      if (wasHost) nextHost(room);
      broadcast(room, { t: 'playerLeave', id: player.id, room: roomState(room) });
    }
    room = null;
    player = null;
  }

  ws.on('close', leave);
  ws.on('error', () => {});
});

// ── auto hints: 5 min without progress, then every 4 min ────────────────
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.status !== 'playing' || room.exitOpen) continue;
    const stage = getStage(room.themeId, room.stageIndex);
    if (!stage) continue;
    const pending = requiredPuzzles(stage).filter((p) => !room.solved.includes(p.id));
    if (!pending.length) continue;
    if (now - room.lastSolveAt < AUTO_HINT_AFTER_MS) continue;
    if (now - room.lastHintAt < AUTO_HINT_REPEAT_MS) continue;
    const h = nextHint(room);
    if (!h) continue;
    room.autoHints += 1;
    room.lastHintAt = now;
    broadcastAll(room, { t: 'hint', ...h, from: 'auto', by: 'The room' });
  }
}, 30_000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[locked-in] server on http://0.0.0.0:${PORT} (ws same origin)`);
});
