// Puzzle modal UIs — one widget per puzzle type.
import { isPipesSolved } from '../../shared/pipeLogic.js';
import { sfx } from './audio.js';

const modal = () => document.getElementById('modal');
const el = {
  title: () => document.getElementById('modal-title'),
  body: () => document.getElementById('modal-body'),
  controls: () => document.getElementById('modal-controls'),
  msg: () => document.getElementById('modal-msg'),
};

let current = null; // { puzzle, ctx, closeTimer }

export function isModalOpen() {
  return !!current;
}

export function closeModal(force = false) {
  if (!current) return;
  if (current.locked && !force) return; // e.g. mid-sequence playback
  clearTimeout(current.closeTimer);
  current = null;
  modal().classList.add('hidden');
  document.dispatchEvent(new CustomEvent('modal-close'));
}

function show(title, bodyHTML, controlsEl) {
  el.title().textContent = title;
  el.body().innerHTML = bodyHTML;
  el.controls().replaceChildren(...(controlsEl || []));
  el.msg().textContent = '';
  el.msg().className = '';
  modal().classList.remove('hidden');
}

function msg(text, ok = false) {
  const m = el.msg();
  m.textContent = text;
  m.className = ok ? 'ok' : '';
}

function btn(label, cls = 'action-btn', onClick) {
  const b = document.createElement('button');
  b.className = cls;
  b.textContent = label;
  b.addEventListener('click', () => {
    // run the action FIRST so a sound hiccup can never swallow it
    try {
      onClick(b);
    } finally {
      try {
        sfx.click();
      } catch {}
    }
  });
  return b;
}

// ── entry point ─────────────────────────────────────────────────────────
export function openPuzzle(puzzle, ctx) {
  current = { puzzle, ctx };
  const solved = ctx.solvedIds.includes(puzzle.id);

  if (solved && puzzle.type !== 'note') {
    // already solved — show a small confirmation
    show(puzzle.title, escapeHtml(puzzle.text || '') + '\n\n✅ Solved.', [btn('Close', 'btn ghost', () => closeModal(true))]);
    return;
  }

  switch (puzzle.type) {
    case 'note':
      return openNote(puzzle, ctx, solved);
    case 'decoy':
      return openDecoy(puzzle, ctx);
    case 'item':
      return openItem(puzzle, ctx);
    case 'use':
      return openUse(puzzle, ctx);
    case 'riddle':
      return openTextAnswer(puzzle, ctx, 'Answer');
    case 'cipher':
      return openCipher(puzzle, ctx);
    case 'keypad':
      return openKeypad(puzzle, ctx);
    case 'switches':
      return openSwitches(puzzle, ctx);
    case 'sequence':
      return openSequence(puzzle, ctx);
    case 'dials':
      return openDials(puzzle, ctx);
    case 'order':
      return openOrder(puzzle, ctx);
    case 'pipes':
      return openPipes(puzzle, ctx);
    default:
      show(puzzle.title, escapeHtml(puzzle.text || ''), []);
  }
}

// handles server responses for the currently open puzzle
export function onSolveResult(msg) {
  if (!current) return;
  if (msg.id && current.puzzle.id && msg.id !== current.puzzle.id) return;
  if (msg.ok) {
    sfx.solved();
    msg_ok('✅ Solved!');
    current.locked = false;
    current.closeTimer = setTimeout(() => closeModal(true), 900);
  } else {
    sfx.bad();
    msg(msg.msg || 'Not quite…');
    current.onFail?.();
  }
}

function msg_ok(t) {
  msg(t, true);
}

// ── widgets ─────────────────────────────────────────────────────────────
function openNote(puzzle, ctx, solved) {
  if (solved) {
    show(puzzle.title, escapeHtml(puzzle.text || '') + '\n\n✅ Read.', [btn('Close', 'btn ghost', () => closeModal(true))]);
    return;
  }
  show(puzzle.title, escapeHtml(puzzle.text || ''), [
    btn('📝 Memorize', 'action-btn', (b) => {
      b.disabled = true;
      ctx.sendSolve(puzzle.id, '');
    }),
  ]);
}

function openDecoy(puzzle, ctx) {
  show(puzzle.title, escapeHtml(puzzle.text || ''), [
    btn('🤔 Interesting…', 'btn ghost', () => {
      ctx.sendSolve(puzzle.id, '__inspect__');
      msg('Noted. Probably nothing useful.');
    }),
  ]);
}

function openItem(puzzle, ctx) {
  const r = puzzle.reward?.item;
  show(puzzle.title, escapeHtml(puzzle.text || ''), [
    btn(`✋ Take ${r ? r.icon + ' ' + r.name : 'it'}`, 'action-btn', (b) => {
      b.disabled = true;
      ctx.sendSolve(puzzle.id, '');
    }),
  ]);
}

function openUse(puzzle, ctx) {
  const need = puzzle.requires || [];
  const missing = need.filter((id) => !ctx.inventory.some((i) => i.id === id));
  const names = need.map((id) => {
    const it = ctx.inventory.find((i) => i.id === id);
    return it ? `${it.icon} ${it.name}` : id.replace(/_/g, ' ');
  });
  const b = btn(missing.length ? `🔒 Need: ${missing.map((m) => m.replace(/_/g, ' ')).join(', ')}` : `🔧 Use ${names.join(' + ')}`, 'action-btn', (bb) => {
    bb.disabled = true;
    ctx.sendSolve(puzzle.id, '');
  });
  if (missing.length) b.disabled = true;
  const hintLine = document.createElement('div');
  hintLine.className = 'item-need';
  hintLine.textContent = missing.length ? `Missing: ${names.join(', ')}` : `Ready: ${names.join(' + ')}`;
  show(puzzle.title, escapeHtml(puzzle.text || ''), [hintLine, b]);
}

function openTextAnswer(puzzle, ctx) {
  const row = document.createElement('div');
  row.className = 'answer-row';
  const input = document.createElement('input');
  input.placeholder = 'Type your answer…';
  input.autocomplete = 'off';
  const submit = btn('Submit →', 'action-btn', () => {
    if (!input.value.trim()) return;
    ctx.sendSolve(puzzle.id, input.value);
  });
  row.append(input, submit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submit.click();
    e.stopPropagation();
  });
  show(puzzle.title, escapeHtml(puzzle.text || ''), [row]);
  setTimeout(() => input.focus(), 50);
}

function openCipher(puzzle, ctx) {
  const decoder = document.createElement('div');
  decoder.className = 'item-need';
  decoder.style.cssText = 'background:#0a0f18;border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:10px;font-family:var(--mono);color:var(--gold);margin-bottom:4px';
  decoder.textContent = Object.entries(puzzle.map || {})
    .map(([k, v]) => `${k}=${v}`)
    .join('  ·  ');
  openTextAnswer(
    { ...puzzle, text: (puzzle.text || '') + '\n' },
    ctx
  );
  el.body().prepend(decoder);
}

function openKeypad(puzzle, ctx) {
  let entry = '';
  const disp = document.createElement('div');
  disp.className = 'keypad-display';
  disp.textContent = '––––';
  const grid = document.createElement('div');
  grid.className = 'keypad-grid';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'];
  for (const k of keys) {
    const b = document.createElement('button');
    if (k === 'del') {
      b.textContent = '⌫';
      b.className = 'del';
    } else if (k === 'ok') {
      b.textContent = 'ENTER';
      b.className = 'ok';
      b.style.gridColumn = 'span 1';
    } else b.textContent = k;
    b.addEventListener('click', () => {
      sfx.click();
      if (k === 'del') entry = entry.slice(0, -1);
      else if (k === 'ok') {
        if (entry.length) ctx.sendSolve(puzzle.id, entry);
        return;
      } else if (entry.length < 10) entry += k;
      disp.classList.remove('err');
      disp.textContent = entry || '––––';
    });
    grid.append(b);
  }
  current.onFail = () => {
    disp.classList.add('err');
    setTimeout(() => {
      entry = '';
      disp.textContent = '––––';
    }, 500);
  };
  show(puzzle.title, escapeHtml(puzzle.text || ''), [disp, grid]);
}

function openSwitches(puzzle, ctx) {
  const n = puzzle.switches;
  const state = new Array(n).fill(false);
  const row = document.createElement('div');
  row.className = 'switch-row';
  const update = () => state.map((v) => (v ? '1' : '0')).join('');
  for (let i = 0; i < n; i++) {
    const wrap = document.createElement('div');
    wrap.className = 'sw';
    const label = document.createElement('span');
    label.textContent = `S${i + 1}`;
    const b = document.createElement('button');
    b.addEventListener('click', () => {
      sfx.click();
      state[i] = !state[i];
      b.classList.toggle('on', state[i]);
    });
    wrap.append(b, label);
    row.append(wrap);
  }
  const submit = btn('⚡ Apply pattern', 'action-btn', () => ctx.sendSolve(puzzle.id, update()));
  show(puzzle.title, escapeHtml(puzzle.text || ''), [row, submit]);
}

const PAD_COLORS = ['#e53e3e', '#3182ce', '#38a169', '#d69e2e'];

function openSequence(puzzle, ctx) {
  const n = puzzle.buttons;
  const labels = puzzle.buttonLabels || Array.from({ length: n }, (_, i) => String(i + 1));
  const pads = [];
  const row = document.createElement('div');
  row.className = 'seq-pads';
  const status = document.createElement('div');
  status.className = 'seq-status';
  status.textContent = 'watch the sequence…';
  let input = [];
  let accepting = false;

  const light = (i, ms = 380) => {
    pads[i].classList.add('lit');
    setTimeout(() => pads[i].classList.remove('lit'), ms);
  };

  const playback = () => {
    accepting = false;
    input = [];
    status.textContent = '👀 watch the sequence…';
    puzzle.pattern.forEach((idx, k) => setTimeout(() => light(idx, 340), 450 + k * 520));
    setTimeout(() => {
      accepting = true;
      status.textContent = '👉 repeat it!';
    }, 450 + puzzle.pattern.length * 520 + 150);
  };

  for (let i = 0; i < n; i++) {
    const b = document.createElement('button');
    b.className = 'seq-pad';
    b.style.background = PAD_COLORS[i % PAD_COLORS.length];
    b.style.color = PAD_COLORS[i % PAD_COLORS.length];
    b.textContent = labels[i];
    b.addEventListener('click', () => {
      if (!accepting) return;
      sfx.click();
      light(i, 180);
      input.push(i);
      const k = input.length - 1;
      if (input[k] !== puzzle.pattern[k]) {
        status.textContent = '❌ wrong — replaying…';
        accepting = false;
        sfx.bad();
        setTimeout(playback, 900);
        return;
      }
      if (input.length === puzzle.pattern.length) {
        accepting = false;
        status.textContent = '✓ submitting…';
        ctx.sendSolve(puzzle.id, input.join(','));
      }
    });
    pads.push(b);
    row.append(b);
  }
  current.onFail = () => setTimeout(playback, 800);
  show(puzzle.title, escapeHtml(puzzle.text || ''), [row, status]);
  playback();
}

function openDials(puzzle, ctx) {
  const wheels = puzzle.symbols;
  const count = puzzle.wheels;
  const vals = new Array(count).fill(0);
  const row = document.createElement('div');
  row.className = 'dial-row';
  const cells = [];
  for (let i = 0; i < count; i++) {
    const d = document.createElement('div');
    d.className = 'dial';
    const up = document.createElement('button');
    up.className = 'up';
    up.textContent = '▲';
    const wheel = document.createElement('div');
    wheel.className = 'wheel';
    wheel.textContent = wheels[0];
    const down = document.createElement('button');
    down.className = 'down';
    down.textContent = '▼';
    const lab = document.createElement('label');
    lab.textContent = String.fromCharCode(65 + i);
    const step = (dir) => {
      sfx.click();
      vals[i] = (vals[i] + dir + wheels.length) % wheels.length;
      wheel.textContent = wheels[vals[i]];
    };
    up.addEventListener('click', () => step(1));
    down.addEventListener('click', () => step(-1));
    d.append(up, wheel, down, lab);
    cells.push(wheel);
    row.append(d);
  }
  const submit = btn('🔧 Lock dials', 'action-btn', () => ctx.sendSolve(puzzle.id, vals.map((v) => wheels[v]).join('-')));
  current.onFail = () => cells.forEach((c) => (c.style.color = '#f56565'));
  show(puzzle.title, escapeHtml(puzzle.text || ''), [row, submit]);
}

function openOrder(puzzle, ctx) {
  const items = [...puzzle.items];
  // shuffle display
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  const picked = [];
  const pool = document.createElement('div');
  pool.className = 'order-items';
  const slots = document.createElement('div');
  slots.className = 'order-slots';

  const render = () => {
    slots.replaceChildren();
    if (!picked.length) {
      const ph = document.createElement('span');
      ph.style.cssText = 'color:var(--muted);font-size:13px;padding:4px 8px';
      ph.textContent = 'click items to place them in order →';
      slots.append(ph);
    }
    picked.forEach((id, idx) => {
      const it = puzzle.items.find((x) => x.id === id);
      const s = document.createElement('button');
      s.className = 'order-slot';
      s.textContent = `${idx + 1}. ${it.label}`;
      s.title = 'click to remove';
      s.addEventListener('click', () => {
        picked.splice(idx, 1);
        sfx.click();
        render();
      });
      slots.append(s);
    });
    pool.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('picked', picked.includes(b.dataset.id));
    });
  };

  for (const it of items) {
    const b = document.createElement('button');
    b.textContent = it.label;
    b.dataset.id = it.id;
    b.addEventListener('click', () => {
      if (picked.includes(it.id)) return;
      sfx.click();
      picked.push(it.id);
      render();
      if (picked.length === puzzle.items.length) {
        // auto submit when full
        setTimeout(() => ctx.sendSolve(puzzle.id, picked.join('|')), 250);
      }
    });
    pool.append(b);
  }
  current.onFail = () => {
    picked.length = 0;
    render();
  };
  show(puzzle.title, escapeHtml(puzzle.text || ''), [slots, pool]);
  render();
}

function openPipes(puzzle, ctx) {
  const base = puzzle.grid;
  const cells = base.cells.map((c) => ({ t: c.t, r: Math.floor(Math.random() * 4) }));
  // ensure it actually starts scrambled
  if (cells.every((c, i) => c.r === base.cells[i].r)) cells[0].r = (cells[0].r + 1) % 4;

  const wrap = document.createElement('div');
  wrap.className = 'pipe-grid';
  wrap.style.gridTemplateColumns = `repeat(${base.w}, 58px)`;
  const status = document.createElement('div');
  status.className = 'pipe-status';
  status.textContent = 'rotate segments — connect inlet to outlet';

  const SVG = {
    straight: '<line x1="50" y1="4" x2="50" y2="96" stroke="#8fa3b8" stroke-width="14" stroke-linecap="round"/>',
    corner: '<path d="M50 4 A46 46 0 0 1 96 50" fill="none" stroke="#8fa3b8" stroke-width="14" stroke-linecap="round"/>',
  };

  const cellEls = [];
  cells.forEach((c, i) => {
    const d = document.createElement('div');
    d.className = 'pipe-cell';
    const x = i % base.w;
    const y = Math.floor(i / base.w);
    if (base.inlet.x === x && base.inlet.y === y) d.classList.add('inlet');
    if (base.outlet.x === x && base.outlet.y === y) d.classList.add('outlet');
    d.innerHTML = `<svg viewBox="0 0 100 100">${SVG[c.t]}</svg>`;
    const svg = d.querySelector('svg');
    const paint = () => (svg.style.transform = `rotate(${c.r * 90}deg)`);
    paint();
    d.addEventListener('click', () => {
      if (current?.locked) return;
      sfx.click();
      c.r = (c.r + 1) % 4;
      paint();
      if (isPipesSolved({ w: base.w, h: base.h, cells, inlet: base.inlet, outlet: base.outlet })) {
        status.textContent = '✓ flow connected!';
        status.classList.add('ok');
        current.locked = true;
        ctx.sendSolve(puzzle.id, JSON.stringify({ cells }));
      } else {
        status.textContent = 'rotate segments — connect inlet to outlet';
        status.classList.remove('ok');
      }
    });
    cellEls.push(d);
    wrap.append(d);
  });
  current.onFail = () => {
    current.locked = false;
    status.textContent = '✗ leaks detected — keep adjusting';
    status.classList.remove('ok');
  };
  show(puzzle.title, escapeHtml(puzzle.text || ''), [wrap, status]);
}

// ── exit door UI ────────────────────────────────────────────────────────
export function openExit(stage, ctx) {
  current = { puzzle: { id: '__exit__' }, ctx };
  const exit = stage.exit;
  const solved = ctx.solvedIds;
  const req = stage.puzzles.filter((p) => p.required);
  const allSolved = req.every((p) => solved.includes(p.id));
  const frags = ctx.fragments || [];

  const list = document.createElement('div');
  list.style.cssText = 'display:flex;flex-direction:column;gap:6px;margin-bottom:12px';
  for (const p of req) {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;align-items:center;font-size:13.5px;background:#0d1220;border:1px solid rgba(255,255,255,.08);border-radius:8px;padding:6px 10px';
    const ok = solved.includes(p.id);
    row.innerHTML = `<span>${ok ? '✅' : '⬜'}</span><span style="color:${ok ? '#9ae6b4' : '#8b96ab'}">${escapeHtml(p.title)}</span>`;
    list.append(row);
  }

  const controls = [];
  if (!allSolved) {
    const line = document.createElement('div');
    line.className = 'item-need';
    line.textContent = `🔒 ${req.filter((p) => solved.includes(p.id)).length}/${req.length} seals broken — the panel is dark.`;
    controls.push(line);
  } else if (exit.type === 'items') {
    const missing = (exit.items || []).filter((id) => !ctx.inventory.some((i) => i.id === id));
    const b = btn(missing.length ? `🔒 Missing: ${missing.join(', ')}` : '🔓 Open the exit!', 'action-btn', () => ctx.requestExit(''));
    if (missing.length) b.disabled = true;
    controls.push(b);
  } else {
    // code (+ optional key)
    const needKey = exit.key && !ctx.inventory.some((i) => i.id === exit.key);
    const fragRow = document.createElement('div');
    fragRow.style.cssText = 'display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin-bottom:8px';
    for (let s = 1; s <= exit.slots; s++) {
      const f = frags.find((x) => x.slot === s);
      const d = document.createElement('div');
      d.className = 'frag' + (f ? '' : ' miss');
      d.innerHTML = `<span class="slot">DIGIT ${s}</span><span class="val">${f ? f.value : '?'}</span>`;
      fragRow.append(d);
    }
    controls.push(fragRow);
    if (needKey) {
      const line = document.createElement('div');
      line.className = 'item-need';
      line.textContent = `🔒 This door also needs: ${exit.key.replace(/_/g, ' ')}`;
      controls.push(line);
    }
    // mini keypad
    let entry = '';
    const disp = document.createElement('div');
    disp.className = 'keypad-display';
    disp.textContent = '·'.repeat(exit.slots);
    const grid = document.createElement('div');
    grid.className = 'keypad-grid';
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok']) {
      const b = document.createElement('button');
      b.textContent = k === 'del' ? '⌫' : k === 'ok' ? 'ENTER' : k;
      if (k === 'del') b.className = 'del';
      if (k === 'ok') b.className = 'ok';
      b.addEventListener('click', () => {
        sfx.click();
        if (k === 'del') entry = entry.slice(0, -1);
        else if (k === 'ok') {
          if (entry.length) ctx.requestExit(entry);
          return;
        } else if (entry.length < 8) entry += k;
        disp.classList.remove('err');
        disp.textContent = entry || '·'.repeat(exit.slots);
      });
      grid.append(b);
    }
    current.onFail = () => {
      disp.classList.add('err');
      setTimeout(() => {
        entry = '';
        disp.textContent = '·'.repeat(exit.slots);
      }, 600);
    };
    controls.push(disp, grid);
  }

  show(`${exit.label} — EXIT`, list, controls);
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
