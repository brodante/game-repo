// Menu & lobby screens, escape menu, settings, victory screen.
import { THEMES } from '../../shared/index.js';
import { getSettings, saveSetting } from './settings.js';
import { sfx, refreshVolume } from './audio.js';

const $ = (id) => document.getElementById(id);
let selectedTheme = THEMES[0].id;
let handlers = {};

export const menu = {
  init(h) {
    handlers = h;

    // main menu
    $('btn-create').addEventListener('click', () => {
      sfx.ui();
      show('screen-create');
    });
    $('btn-join').addEventListener('click', () => {
      sfx.ui();
      show('screen-join');
    });
    $('btn-howto').addEventListener('click', () => {
      sfx.ui();
      show('screen-howto');
    });
    document.querySelectorAll('[data-back]').forEach((b) =>
      b.addEventListener('click', () => {
        sfx.ui();
        show('screen-menu');
      })
    );

    // create
    renderThemes();
    $('create-go').addEventListener('click', () => {
      const name = $('create-name').value.trim();
      if (!name) return flash($('create-name'));
      sfx.ui();
      handlers.onCreate({
        name,
        themeId: selectedTheme,
        password: $('create-pass').value.trim(),
      });
    });

    // join
    $('join-go').addEventListener('click', () => {
      const name = $('join-name').value.trim();
      const code = $('join-code').value.trim();
      if (!name || !code) return flash($(name ? 'join-code' : 'join-name'));
      sfx.ui();
      handlers.onJoin({ name, code, password: $('join-pass').value.trim() });
    });

    // lobby
    $('lobby-code').addEventListener('click', () => copy($('lobby-code').textContent, 'Room code copied!'));
    $('lobby-start').addEventListener('click', () => {
      sfx.ui();
      handlers.onStart();
    });
    $('lobby-leave').addEventListener('click', () => handlers.onLeave());
    $('lobby-settings').addEventListener('click', () => {
      this.showEscape(this._room, this._self);
      toggleSettingsIn($('esc-settings-box'), true);
    });

    // escape menu
    $('esc-resume').addEventListener('click', () => {
      sfx.ui();
      handlers.onResume();
    });
    $('esc-hint').addEventListener('click', () => {
      sfx.ui();
      handlers.onHint();
    });
    $('esc-settings').addEventListener('click', () => {
      sfx.ui();
      toggleSettingsIn($('esc-settings-box'), $('esc-settings-box').classList.contains('hidden'));
    });
    $('esc-players').addEventListener('click', () => {
      sfx.ui();
      toggleSettingsIn($('esc-players-box'), $('esc-players-box').classList.contains('hidden'));
    });
    $('esc-leave').addEventListener('click', () => handlers.onLeave());

    // victory
    $('vic-again').addEventListener('click', () => handlers.onRestart());
    $('vic-leave').addEventListener('click', () => handlers.onLeave());

    // settings controls
    initSettings();

    // remember names
    try {
      const n = localStorage.getItem('locked-in-name');
      if (n) {
        $('create-name').value = n;
        $('join-name').value = n;
      }
    } catch {}
    ['create-name', 'join-name'].forEach((id) =>
      $(id).addEventListener('change', () => {
        try {
          localStorage.setItem('locked-in-name', $(id).value.trim());
        } catch {}
      })
    );
  },

  show,
  showError(where, msg) {
    if (where === 'join') $('join-error').textContent = msg;
    else globalToast(msg, 'bad');
  },

  updateLobby(room, selfId) {
    this._room = room;
    this._self = selfId;
    $('lobby-theme').textContent = THEMES.find((t) => t.id === room.themeId)?.name || 'Room';
    $('lobby-code').textContent = room.code;
    $('lobby-passnote').textContent = room.hasPassword ? '🔒 password protected' : '🔓 open room — anyone with the code can join';
    $('lobby-count').textContent = `${room.players.length}/${room.maxPlayers}`;
    const list = $('lobby-players');
    list.replaceChildren();
    for (const p of room.players) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="dot" style="background:${p.color};color:${p.color}"></span> ${escape(p.name)}${
        p.id === room.hostId ? '<span class="host-tag">HOST</span>' : ''
      }${p.id === selfId ? ' <span style="color:var(--muted);font-size:12px">(you)</span>' : ''}`;
      list.append(li);
    }
    const isHost = room.hostId === selfId;
    $('lobby-start').style.display = isHost ? '' : 'none';
    $('lobby-wait').classList.toggle('show', !isHost);
  },

  showEscape(room, selfId) {
    const isHost = room && room.hostId === selfId;
    const hintBtn = $('esc-hint');
    hintBtn.disabled = !isHost;
    hintBtn.title = isHost ? 'Pop a hint on everyone\'s screen' : 'Only the host can send hints';
    const list = $('esc-player-list');
    if (list && room) {
      list.replaceChildren();
      for (const p of room.players) {
        const li = document.createElement('li');
        li.innerHTML = `<span class="dot" style="background:${p.color};color:${p.color}"></span> ${escape(p.name)}${
          p.id === room.hostId ? '<span class="host-tag">HOST</span>' : ''
        }`;
        list.append(li);
      }
    }
    show('screen-escape');
  },

  hideEscape() {
    $('screen-escape').classList.remove('active');
    $('esc-settings-box').classList.add('hidden');
    $('esc-players-box').classList.add('hidden');
  },

  showVictory(stats, room, selfId) {
    const theme = THEMES.find((t) => t.id === stats.themeId);
    const mins = Math.floor(stats.durationMs / 60000);
    const secs = Math.floor((stats.durationMs % 60000) / 1000);
    $('vic-stats').innerHTML = `
      <div class="vic-stat"><span>Room escaped</span><b>${escape(theme?.name || '')}</b></div>
      <div class="vic-stat"><span>Time</span><b>${mins}m ${secs}s</b></div>
      <div class="vic-stat"><span>Puzzles solved</span><b>${stats.solvedTotal}</b></div>
      <div class="vic-stat"><span>Hints used</span><b>${stats.hintsUsed} (auto: ${stats.autoHints})</b></div>
      <div class="vic-stat"><span>Escapees</span><b>${escape(stats.players.join(', '))}</b></div>`;
    $('vic-again').style.display = room && room.hostId === selfId ? '' : 'none';
    show('screen-victory');
  },
};

function renderThemes() {
  const box = $('theme-cards');
  box.replaceChildren();
  for (const t of THEMES) {
    const b = document.createElement('button');
    b.className = 'theme-card' + (t.id === selectedTheme ? ' selected' : '');
    b.innerHTML = `
      <div class="icon">${t.icon}</div>
      <div class="name">${escape(t.name)}</div>
      <div class="diff">⭐ ${escape(t.difficulty)}</div>
      <div class="stages">${t.stages.length} stages · ${t.stages[0].puzzles.filter((p) => p.required).length}–${Math.max(...t.stages.map((s) => s.puzzles.filter((p) => p.required).length))} puzzles each</div>
      <div class="blurb">${escape(t.blurb)}</div>`;
    b.addEventListener('click', () => {
      selectedTheme = t.id;
      sfx.click();
      renderThemes();
    });
    box.append(b);
  }
}

function initSettings() {
  const s = getSettings();
  const sens = $('set-sens');
  const inv = $('set-invert');
  const fov = $('set-fov');
  const vol = $('set-vol');
  sens.value = s.sens;
  inv.checked = s.invert;
  fov.value = s.fov;
  vol.value = s.vol;
  const label = () => {
    $('set-sens-v').textContent = Number(sens.value).toFixed(1);
    $('set-fov-v').textContent = fov.value + '°';
    $('set-vol-v').textContent = Math.round(vol.value * 100) + '%';
  };
  label();
  sens.addEventListener('input', () => {
    saveSetting('sens', Number(sens.value));
    label();
  });
  inv.addEventListener('change', () => saveSetting('invert', inv.checked));
  fov.addEventListener('input', () => {
    saveSetting('fov', Number(fov.value));
    label();
    document.dispatchEvent(new CustomEvent('fov-change'));
  });
  vol.addEventListener('input', () => {
    saveSetting('vol', Number(vol.value));
    label();
    refreshVolume();
  });
}

function toggleSettingsIn(el, show_) {
  el.classList.toggle('hidden', !show_);
}

export function show(id) {
  const target = $(id);
  // Overlays (escape menu, victory) sit ON TOP of the current screen —
  // showing one must never deactivate the game screen underneath (that
  // hides the canvas and leaves a black hole with no way to recover).
  if (target.classList.contains('overlay')) {
    target.classList.add('active');
    return;
  }
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  document.querySelectorAll('.overlay').forEach((o) => o.classList.remove('active'));
  target.classList.add('active');
}

function flash(input) {
  input.style.borderColor = '#f56565';
  setTimeout(() => (input.style.borderColor = ''), 700);
}

function copy(text, okMsg) {
  navigator.clipboard?.writeText(text).then(
    () => globalToast(okMsg, 'ok'),
    () => globalToast('Copy failed — code: ' + text, 'bad')
  );
}

export function globalToast(text, cls = '') {
  const box = $('toast-global');
  const t = document.createElement('div');
  t.className = 'toast ' + cls;
  t.textContent = text;
  box.append(t);
  setTimeout(() => {
    t.classList.add('fade');
    setTimeout(() => t.remove(), 500);
  }, 3000);
}

function escape(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
