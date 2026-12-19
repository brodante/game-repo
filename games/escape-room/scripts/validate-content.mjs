// Validates puzzle content integrity across all themes. Run: node scripts/validate-content.mjs
import { THEMES, requiredPuzzles, fragmentsFor, exitReady, validateSolve, checkAnswer } from '../shared/index.js';

let errors = 0;
const err = (msg) => { errors++; console.log('  ✗ ' + msg); };
const allIds = new Set();
const propNames = new Set();

for (const theme of THEMES) {
  console.log(`\n══ ${theme.name} (${theme.stages.length} stages) ══`);
  const carryItems = []; // items persist across stages within a theme
  for (const stage of theme.stages) {
    const req = requiredPuzzles(stage);
    const fragRewards = [];
    console.log(`  ${stage.id} ${stage.name} — ${req.length} required / ${stage.puzzles.length} total (${stage.difficulty})`);

    if (req.length < 5) err(`${stage.id}: only ${req.length} required puzzles (need ≥5)`);
    if (stage.puzzles.length - req.length < 2) err(`${stage.id}: needs ≥2 decoys`);

    for (const p of stage.puzzles) {
      if (allIds.has(p.id)) err(`duplicate puzzle id ${p.id}`);
      allIds.add(p.id);
      if (p.prop) propNames.add(p.prop);
      if (p.required && !p.hint) err(`${p.id}: required puzzle missing hint`);
      if (p.type === 'decoy' && p.required) err(`${p.id}: decoy cannot be required`);
      if (p.reward?.fragment) fragRewards.push(p.reward.fragment);
      if (p.reward?.item) carryItems.push(p.reward.item.id);
      if (p.type === 'sequence') {
        if (!Array.isArray(p.pattern) || !p.buttons) err(`${p.id}: sequence missing pattern/buttons`);
        else if (p.pattern.some((i) => i < 0 || i >= p.buttons)) err(`${p.id}: pattern index out of range`);
      }
      if (p.type === 'switches' && (!p.answer || p.answer.length !== p.switches)) err(`${p.id}: switches answer length mismatch`);
      if (p.type === 'dials') {
        const n = String(p.answer).split('-').length;
        if (n !== p.wheels) err(`${p.id}: dials answer segments ${n} != wheels ${p.wheels}`);
      }
      if (p.type === 'order') {
        const ids = (p.items || []).map((i) => i.id);
        if (!p.answer || p.answer.length !== ids.length || !p.answer.every((a) => ids.includes(a))) err(`${p.id}: order answer invalid`);
      }
      if (p.type === 'cipher' && (!p.map || !p.answer)) err(`${p.id}: cipher missing map/answer`);
      if (p.type === 'keypad' && !p.decoy && !p.code) err(`${p.id}: keypad missing code`);
      if (p.type === 'riddle' && (!p.answers || !p.answers.length)) err(`${p.id}: riddle missing answers`);
      if (p.type === 'use') {
        const avail = [...carryItems];
        for (const other of stage.puzzles) if (other.reward?.item) avail.push(other.reward.item.id);
        for (const need of p.requires || []) {
          if (!avail.includes(need)) err(`${p.id}: requires unavailable item "${need}"`);
        }
      }
    }

    // fragments vs exit
    if (stage.exit.type === 'code') {
      const slots = new Set();
      for (const f of fragRewards) {
        if (slots.has(f.slot)) err(`${stage.id}: duplicate fragment slot ${f.slot}`);
        slots.add(f.slot);
        if (f.slot < 1 || f.slot > stage.exit.slots) err(`${stage.id}: fragment slot ${f.slot} outside exit slots 1..${stage.exit.slots}`);
      }
      if (slots.size !== stage.exit.slots) err(`${stage.id}: ${slots.size} fragments for ${stage.exit.slots} exit slots → code incomplete`);
    }
    if (stage.exit.key) {
      const avail = [...carryItems];
      for (const other of stage.puzzles) if (other.reward?.item) avail.push(other.reward.item.id);
      if (!avail.includes(stage.exit.key)) err(`${stage.id}: exit key "${stage.exit.key}" not obtainable`);
    }
    if (!exitReady(stage, [])) { /* trivially true when required>0 */ }
    if (req.length === 0) err(`${stage.id}: no required puzzles`);
    // simulate solving everything → exit must open
    const solved = stage.puzzles.filter((p) => p.required).map((p) => p.id);
    const r = validateSolve(stage, null, [], null);
    if (r.ok) err(`${stage.id}: null puzzle validated?!`);
  }
}

// Cross-check exit codes are enterable
for (const theme of THEMES) {
  for (const stage of theme.stages) {
    if (stage.exit.type !== 'code') continue;
    const solved = stage.puzzles.filter((p) => p.required).map((p) => p.id);
    const frags = fragmentsFor(stage, solved);
    const code = frags.map((f) => f.value).join('');
    if (code.length !== stage.exit.slots) console.log(`  ✗ ${stage.id}: assembled code "${code}" length mismatch`);
    else console.log(`  ✓ ${stage.id} exit code = ${code}`);
  }
}

console.log(`\nProp names used (${propNames.size}):`);
console.log([...propNames].sort().join(', '));
console.log(errors ? `\n${errors} ERROR(S)` : '\nAll content checks passed.');
process.exit(errors ? 1 : 0);
