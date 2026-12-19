// Multi-theme playthrough + protocol edge cases.
import WebSocket from 'ws';
import { getTheme, fragmentsFor, requiredPuzzles, exitReady } from '../shared/index.js';

const URL = `ws://localhost:${process.env.PORT || 3000}`;
let failures = 0;
const log = (...a) => console.log('[t]', ...a);
const fail = (m) => { failures++; console.log('  ✗ FAIL:', m); };

function playTheme(themeId) {
  return new Promise((resolve) => {
    const ws = new WebSocket(URL);
    let state, stage, wrongSent = false, timer, guard = 0;
    const send = (m) => ws.send(JSON.stringify(m));
    const answerFor = (p) => {
      switch (p.type) {
        case 'keypad': return p.code;
        case 'riddle': return p.answers[0];
        case 'cipher': return p.answer;
        case 'sequence': return p.pattern.join(',');
        case 'switches': return p.answer;
        case 'dials': return String(p.answer);
        case 'order': return p.answer.join('|');
        case 'pipes': return JSON.stringify({ cells: p.grid.cells });
        default: return '';
      }
    };

    const pass = () => {
      if (++guard > 400) { fail(themeId + ': guard tripped'); cleanup(); return; }
      const left = requiredPuzzles(stage).filter((p) => !state.solved.includes(p.id));
      if (left.length) return left.forEach((p) => send({ t: 'solve', id: p.id, answer: answerFor(p) }));
      if (!exitReady(stage, state.solved)) return fail(themeId + ' stage not ready');
      if (!wrongSent) { wrongSent = true; return send({ t: 'solveExit', answer: '999' }); }
      const code = fragmentsFor(stage, state.solved).map((f) => f.value).join('');
      send({ t: 'solveExit', answer: code });
    };
    const onStage = (m) => {
      state = m.state; stage = getTheme(state.themeId).stages[state.stageIndex]; wrongSent = false;
      clearInterval(timer);
      timer = setInterval(pass, 320);
      pass();
    };
    const cleanup = () => { clearInterval(timer); ws.close(); };
    ws.on('open', () => send({ t: 'create', name: 'T', themeId }));
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.t === 'created') send({ t: 'start' });
      else if (m.t === 'game' || m.t === 'stage') onStage(m);
      else if (m.t === 'solved') { state = m.state; pass(); }
      else if (m.t === 'exitFail') pass();
      else if (m.t === 'exitOpen') send({ t: 'reachedExit' });
      else if (m.t === 'victory') {
        const th = getTheme(themeId);
        const total = th.stages.reduce((n, s) => n + requiredPuzzles(s).length, 0);
        if (m.stats.solvedTotal === total) log(`✓ ${themeId}: ${th.stages.length} stages, ${total} puzzles, victory`);
        else fail(`${themeId}: solved ${m.stats.solvedTotal} != ${total}`);
        cleanup(); resolve();
      } else if (m.t === 'error') { fail(themeId + ': ' + m.msg); cleanup(); resolve(); }
      else if (m.t === 'solveFail' && !m.decoy) log(`  note: ${m.id} ${m.msg}`);
    });
    setTimeout(() => { fail(themeId + ': timeout'); cleanup(); resolve(); }, 80000);
  });
}

function expectFail(label, msgs) {
  return new Promise((resolve) => {
    const ws = new WebSocket(URL);
    const send = (m) => ws.send(JSON.stringify(m));
    ws.on('open', () => send(msgs[0]));
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.t === msgs[1]) { log(`✓ ${label}`); ws.close(); resolve(); }
      else if (m.t === 'error' && msgs[1] === 'error') { log(`✓ ${label} — "${m.msg}"`); ws.close(); resolve(); }
    });
    setTimeout(() => { fail(label + ': no response'); ws.close(); resolve(); }, 8000);
  });
}

// 1) protocol edge cases
await expectFail('wrong password rejected', [{ t: 'join', code: 'NOPE99', name: 'X', password: '' }, 'error']);
await expectFail('bad theme rejected', [{ t: 'create', name: 'X', themeId: 'castle' }, 'error']);

// 2) password room: wrong then right
await new Promise((resolve) => {
  const host = new WebSocket(URL);
  let code = null;
  host.on('open', () => host.send(JSON.stringify({ t: 'create', name: 'H', themeId: 'cafe', password: 'secret' })));
  host.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.t === 'created') {
      code = m.room.code;
      const g = new WebSocket(URL);
      g.on('open', () => g.send(JSON.stringify({ t: 'join', code, name: 'G', password: 'wrong' })));
      g.on('message', (r2) => {
        const m2 = JSON.parse(r2.toString());
        if (m2.t === 'error') {
          log('✓ wrong room password rejected —', m2.msg);
          const g2 = new WebSocket(URL);
          g2.on('open', () => g2.send(JSON.stringify({ t: 'join', code, name: 'G', password: 'secret' })));
          g2.on('message', (r3) => {
            const m3 = JSON.parse(r3.toString());
            if (m3.t === 'joined') { log('✓ correct room password accepted'); g2.close(); host.close(); resolve(); }
          });
        }
      });
    }
  });
  setTimeout(resolve, 8000);
});

// 3) hint flow: host starts, host sends hint → hint broadcast; non-host hint → error
await new Promise((resolve) => {
  const ws = new WebSocket(URL);
  const send = (m) => ws.send(JSON.stringify(m));
  let gotHint = false, guest = null;
  ws.on('open', () => send({ t: 'create', name: 'Host', themeId: 'lab' }));
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.t === 'created') {
      guest = new WebSocket(URL);
      guest.on('open', () => guest.send(JSON.stringify({ t: 'join', code: m.room.code, name: 'Mate' })));
      guest.on('message', (r2) => {
        const m2 = JSON.parse(r2.toString());
        if (m2.t === 'joined') {
          // guest tries to hint → should error
          guest.send(JSON.stringify({ t: 'hint' }));
          setTimeout(() => { send({ t: 'hint' }); }, 400);
        } else if (m2.t === 'error') log('✓ non-host hint rejected —', m2.msg);
      });
      send({ t: 'start' });
    }
    if (m.t === 'hint') {
      gotHint = true;
      log(`✓ hint broadcast (${m.from}) "${m.title}": ${m.text}`);
      // decoy test on stage l1: incinerator keypad must never solve
      send({ t: 'solve', id: 'l1_incinerator', answer: '6666' });
      setTimeout(() => { ws.close(); guest?.close(); resolve(); }, 600);
    }
    if (m.t === 'solveFail') {
      log(`✓ decoy keypad fail (${m.id}): ${m.msg}`);
      if (!gotHint) { /* ignore */ }
    }
  });
  setTimeout(() => { if (!gotHint) fail('hint never arrived'); ws.close(); resolve(); }, 10000);
});

// 4) playthroughs
for (const id of ['cafe', 'office', 'lab']) await playTheme(id);

console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL EDGE TESTS PASSED');
process.exit(failures ? 1 : 0);
