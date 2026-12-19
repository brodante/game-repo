// End-to-end smoke test: a bot creates a room, starts, and solves every puzzle
// in the Hospital theme stage by stage until victory. Run: npm run smoke
// (requires the server running on PORT, default 3000)
import WebSocket from 'ws';
import { getTheme, fragmentsFor, requiredPuzzles, exitReady } from '../shared/index.js';

const URL = `ws://localhost:${process.env.PORT || 3000}`;
const ws = new WebSocket(URL);
let room = null;
let state = null;
let stage = null;
let done = false;
let wrongSent = false;
const log = (...a) => console.log('[smoke]', ...a);

function send(m) {
  ws.send(JSON.stringify(m));
}

function answerFor(p) {
  switch (p.type) {
    case 'keypad':
      return p.code;
    case 'riddle':
      return p.answers[0];
    case 'cipher':
      return p.answer;
    case 'sequence':
      return p.pattern.join(',');
    case 'switches':
      return p.answer;
    case 'dials':
      return String(p.answer);
    case 'order':
      return p.answer.join('|');
    case 'pipes':
      return JSON.stringify({ cells: p.grid.cells });
    default:
      return '';
  }
}

function solvePass() {
  const solvedNow = new Set(state.solved);
  const left = requiredPuzzles(stage).filter((p) => !solvedNow.has(p.id));
  if (left.length) {
    for (const p of left) send({ t: 'solve', id: p.id, answer: answerFor(p) });
    return;
  }
  // all solved — try exit
  if (!exitReady(stage, state.solved)) {
    log('FAIL: exitReady false despite all solved');
    return fail();
  }
  if (!wrongSent) {
    wrongSent = true;
    log('sending deliberately wrong exit code (expect rejection)');
    send({ t: 'solveExit', answer: '00000000' });
    return;
  }
  const code = fragmentsFor(stage, state.solved).map((f) => f.value).join('');
  log(`sending exit code ${code}${stage.exit.key ? ' (+' + stage.exit.key + ')' : ''}`);
  send({ t: 'solveExit', answer: code });
}

function onStageMsg(m) {
  state = m.state;
  themeCache = getTheme(state.themeId);
  stage = themeCache.stages[state.stageIndex];
  wrongSent = false;
  log(`stage ${state.stageIndex + 1}: ${stage.name} — ${requiredPuzzles(stage).length} required`);
  // staggered passes so `use` chains pick up items from earlier solves
  let n = 0;
  const iv = setInterval(() => {
    solvePass();
    if (++n > 10) clearInterval(iv);
    if (state.exitOpen || (stage && wrongSent && state.solved && !requiredPuzzles(stage).some((p) => !state.solved.includes(p.id)) && n > 3)) {
      // keep going until stage changes; stage handler clears via new interval — harmless duplicates guarded server-side
    }
  }, 300);
  solvePass();
}
let themeCache = null;

function fail() {
  done = true;
  console.log('SMOKE TEST FAILED');
  process.exit(1);
}

ws.on('open', () => {
  log('connected, creating room');
  send({ t: 'create', name: 'SmokeBot', themeId: 'hospital' });
});

ws.on('message', (raw) => {
  const m = JSON.parse(raw.toString());
  switch (m.t) {
    case 'created':
      room = m.room;
      log('room', room.code, 'you', m.you);
      send({ t: 'start' });
      break;
    case 'game':
    case 'stage':
      onStageMsg(m);
      break;
    case 'solved':
      state = m.state;
      solvePass();
      break;
    case 'solveFail':
      log('solveFail (ok if chained use not ready yet):', m.id, '—', m.msg);
      break;
    case 'exitFail':
      log('exitFail (expected for wrong code):', m.msg);
      solvePass(); // now send the real code
      break;
    case 'exitOpen':
      log('exit open ✓');
      send({ t: 'reachedExit' });
      break;
    case 'hint':
      log('hint:', m.from, m.title, '→', m.text);
      break;
    case 'victory':
      log('VICTORY 🎉', JSON.stringify(m.stats));
      if (m.stats.solvedTotal < 30) {
        log('FAIL: too few puzzles solved:', m.stats.solvedTotal);
        return fail();
      }
      done = true;
      console.log('SMOKE TEST PASSED');
      process.exit(0);
      break;
    case 'error':
      log('server error:', m.msg);
      fail();
      break;
    default:
      break;
  }
});

ws.on('error', (e) => {
  console.error('ws error', e.message);
  fail();
});

setTimeout(() => {
  if (!done) {
    log(
      'TIMEOUT — last state:',
      state && { stage: state.stageIndex, solved: state.solved?.length, exitOpen: state.exitOpen }
    );
    fail();
  }
}, 90_000);
