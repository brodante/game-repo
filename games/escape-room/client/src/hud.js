// HUD: toasts, hint banner, fragments, inventory, chat, banners.
import { sfx } from './audio.js';

const $ = (id) => document.getElementById(id);

export const hud = {
  init({ onChatSend }) {
    $('hint-close').addEventListener('click', () => $('hint-banner').classList.add('hidden'));
    const input = $('chat-input');
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const v = input.value.trim();
        if (v) onChatSend(v);
        input.value = '';
        $('chat-input-wrap').classList.add('hidden');
        document.getElementById('game-canvas').focus();
        this._chatOpen = false;
        document.dispatchEvent(new CustomEvent('chat-close'));
      } else if (e.key === 'Escape') {
        input.value = '';
        $('chat-input-wrap').classList.add('hidden');
        this._chatOpen = false;
        document.dispatchEvent(new CustomEvent('chat-close'));
      }
    });
  },

  show() {
    $('hud').classList.remove('hidden');
  },
  hide() {
    $('hud').classList.add('hidden');
  },

  setStage(stage, theme, stageIndex) {
    $('hud-stage').textContent = `${stage.name}`;
    const diff = $('hud-diff');
    diff.textContent = stage.difficulty;
    diff.className = 'chip ' + stage.difficulty;
    $('hud-brief').textContent = stage.brief || '';
    this.setThemeAccent(theme);
    this.setProgress(stage, []);
    this.setFragments(stage, []);
    this.setInventory([]);
  },

  setThemeAccent(theme) {
    const hues = { hospital: '#4fd1c5', office: '#90cdf4', lab: '#68d391', cafe: '#f687b3' };
    document.documentElement.style.setProperty('--accent', hues[theme.id] || '#4fd1c5');
  },

  setProgress(stage, solvedIds) {
    const req = stage.puzzles.filter((p) => p.required);
    const done = req.filter((p) => solvedIds.includes(p.id)).length;
    $('hud-seals').textContent = `${done}/${req.length}`;
  },

  setFragments(stage, frags) {
    const box = $('fragments');
    box.replaceChildren();
    if (stage.exit.type !== 'code') return;
    for (let s = 1; s <= stage.exit.slots; s++) {
      const f = frags.find((x) => x.slot === s);
      const d = document.createElement('div');
      d.className = 'frag' + (f ? '' : ' miss');
      d.innerHTML = `<span class="slot">D${s}</span><span class="val">${f ? f.value : '?'}</span>`;
      box.append(d);
    }
  },

  setInventory(items) {
    const box = $('inventory');
    box.replaceChildren();
    for (const it of items) {
      const d = document.createElement('div');
      d.className = 'inv';
      d.innerHTML = `<span>${it.icon}</span> ${escapeHtml(it.name)}`;
      box.append(d);
    }
  },

  toast(text, cls = '', ttl = 4200) {
    const stack = $('toast-stack');
    const t = document.createElement('div');
    t.className = 'toast ' + cls;
    t.innerHTML = text;
    stack.append(t);
    while (stack.children.length > 5) stack.firstChild.remove();
    setTimeout(() => {
      t.classList.add('fade');
      setTimeout(() => t.remove(), 600);
    }, ttl);
  },

  hint({ title, text, from, by }) {
    const b = $('hint-banner');
    $('hint-kind').textContent = from === 'auto' ? 'AUTO-HINT' : `HINT${by ? ' · from ' + escapeHtml(by) : ''}`;
    $('hint-title').textContent = title || '';
    $('hint-text').textContent = text || '';
    b.classList.remove('hidden');
    sfx.hint();
    this.toast(`💡 Hint for <b>${escapeHtml(title || '')}</b>`, 'hint', 6000);
    clearTimeout(this._hintTimer);
    this._hintTimer = setTimeout(() => b.classList.add('hidden'), 16000);
  },

  showExitBanner(text) {
    const e = $('exit-banner');
    e.textContent = text;
    e.classList.remove('hidden');
    setTimeout(() => e.classList.add('hidden'), 6000);
  },

  chat({ from, color, text }) {
    const log = $('chat-log');
    const m = document.createElement('div');
    m.className = 'msg';
    m.innerHTML = `<b style="color:${color || '#4fd1c5'}">${escapeHtml(from)}:</b> ${escapeHtml(text)}`;
    log.append(m);
    while (log.children.length > 8) log.firstChild.remove();
    setTimeout(() => m.remove(), 14000);
  },

  system(text) {
    const log = $('chat-log');
    const m = document.createElement('div');
    m.className = 'msg';
    m.style.color = '#f6c453';
    m.textContent = text;
    log.append(m);
    while (log.children.length > 8) log.firstChild.remove();
    setTimeout(() => m.remove(), 8000);
  },

  openChat() {
    if (this._chatOpen) return false;
    this._chatOpen = true;
    $('chat-input-wrap').classList.remove('hidden');
    $('chat-input').focus();
    return true;
  },
  chatOpen() {
    return !!this._chatOpen;
  },
  setCode(code) {
    $('hud-code').textContent = code;
  },
};

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
