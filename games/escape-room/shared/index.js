// Shared game data — imported by both server (validation, hints) and client (content).
import { hospital } from './content/hospital.js';
import { office } from './content/office.js';
import { lab } from './content/lab.js';
import { cafe } from './content/cafe.js';
import * as pipesLogic from './pipeLogic.js';

export const THEMES = [hospital, office, lab, cafe];

export function getTheme(id) {
  return THEMES.find((t) => t.id === id) || null;
}

export function getStage(themeId, stageIndex) {
  const theme = getTheme(themeId);
  if (!theme) return null;
  return theme.stages[stageIndex] || null;
}

export function allPuzzles(stage) {
  return stage.puzzles || [];
}

export function requiredPuzzles(stage) {
  return allPuzzles(stage).filter((p) => p.required);
}

export function findPuzzle(stage, id) {
  return allPuzzles(stage).find((p) => p.id === id) || null;
}

// ── answer normalization & checking ─────────────────────────────────────
export function normalize(str) {
  return String(str ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

// Does a submitted answer satisfy a puzzle? Only input-style puzzles call this.
export function checkAnswer(puzzle, answer) {
  const a = String(answer ?? '').trim();
  switch (puzzle.type) {
    case 'keypad': {
      if (puzzle.decoy) return false;
      return a === String(puzzle.code);
    }
    case 'riddle': {
      const n = normalize(a);
      if (!n) return false;
      return (puzzle.answers || []).some((x) => normalize(x) === n);
    }
    case 'cipher': {
      const n = normalize(a);
      if (!n) return false;
      return normalize(puzzle.answer) === n;
    }
    case 'sequence': {
      // answer arrives as comma-joined indexes, e.g. "0,2,1,3"
      const given = a.split(',').map((s) => parseInt(s, 10));
      return (
        given.length === puzzle.pattern.length &&
        given.every((v, i) => v === puzzle.pattern[i])
      );
    }
    case 'switches': {
      return a === puzzle.answer;
    }
    case 'dials': {
      // answer arrives as wheel values joined by '-'
      return a === String(puzzle.answer);
    }
    case 'order': {
      const given = a.split('|');
      const want = (puzzle.answer || []).join('|');
      return given.join('|') === want;
    }
    case 'pipes': {
      // answer is JSON: { cells: [{t, r}, ...] } — layout must match, then connectivity must hold
      try {
        const sub = JSON.parse(String(answer));
        const base = puzzle.grid;
        if (!base || !sub?.cells || sub.cells.length !== base.cells.length) return false;
        const same = sub.cells.every((c, i) => c.t === base.cells[i].t && [0, 1, 2, 3].includes(c.r));
        if (!same) return false;
        const { isPipesSolved } = pipesLogic;
        return isPipesSolved({ w: base.w, h: base.h, cells: sub.cells, inlet: base.inlet, outlet: base.outlet });
      } catch {
        return false;
      }
    }
    default:
      return false;
  }
}

// Puzzles that resolve without an input (inspect / pickup / use / note).
export function isInstantPuzzle(puzzle) {
  return ['note', 'item', 'use', 'decoy'].includes(puzzle.type);
}

// Does this puzzle need something in the team inventory?
export function missingItems(puzzle, inventory) {
  if (puzzle.type !== 'use' || !puzzle.requires) return [];
  return puzzle.requires.filter((id) => !inventory.some((i) => i.id === id));
}

// ── exit logic ──────────────────────────────────────────────────────────
export function fragmentsFor(stage, solvedIds) {
  const frags = [];
  for (const p of allPuzzles(stage)) {
    if (p.reward?.fragment && solvedIds.includes(p.id)) {
      frags.push(p.reward.fragment);
    }
  }
  frags.sort((a, b) => a.slot - b.slot);
  return frags;
}

export function exitReady(stage, solvedIds) {
  return requiredPuzzles(stage).every((p) => solvedIds.includes(p.id));
}

export function checkExit(stage, solvedIds, inventory, answer) {
  if (!exitReady(stage, solvedIds)) return { ok: false, msg: 'The panel is dark — seals still active.' };
  const exit = stage.exit;
  if (exit.key && !inventory.some((i) => i.id === exit.key)) {
    return { ok: false, msg: `Something is missing: ${exit.key.replace(/_/g, ' ')}.` };
  }
  if (exit.type === 'items') {
    const missing = (exit.items || []).filter((id) => !inventory.some((i) => i.id === id));
    if (missing.length) return { ok: false, msg: `Missing: ${missing.join(', ')}.` };
    return { ok: true };
  }
  // code exit
  const frags = fragmentsFor(stage, solvedIds);
  const code = frags.map((f) => f.value).join('');
  if (String(answer ?? '').trim() === code) return { ok: true };
  return { ok: false, msg: 'The panel rejects it. The digits are wrong — or out of order.' };
}

// ── validation used by server on 'solve' messages ───────────────────────
export function validateSolve(stage, puzzle, inventory, answer) {
  if (!puzzle) return { ok: false, msg: 'Nothing happens.' };
  if (puzzle.type === 'use') {
    const missing = missingItems(puzzle, inventory);
    if (missing.length) {
      return { ok: false, msg: `You need: ${missing.map((m) => m.replace(/_/g, ' ')).join(', ')}.` };
    }
    return { ok: true };
  }
  if (puzzle.type === 'keypad' && puzzle.decoy) {
    return { ok: false, decoy: true, msg: pick(puzzle.decoyMsgs) || 'Nothing happens.' };
  }
  if (puzzle.type === 'decoy') {
    return { ok: true, decoy: true }; // decoys "resolve" so they don't retrigger, but grant nothing
  }
  if (isInstantPuzzle(puzzle)) return { ok: true };
  if (!checkAnswer(puzzle, answer)) {
    if (puzzle.type === 'keypad') {
      return { ok: false, msg: pick(puzzle.failMsgs) || 'Wrong code.' };
    }
    return { ok: false, msg: 'That\'s not it.' };
  }
  return { ok: true };
}

function pick(arr) {
  if (!arr || !arr.length) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}
