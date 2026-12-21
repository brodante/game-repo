// LOCKED IN — client entry point. Wires menu, network, 3D world and game loop.
import * as THREE from 'three';
import { Net } from './net.js';
import { Controls } from './controls.js';
import { World } from './world.js';
import { Roster } from './players.js';
import { hud } from './hud.js';
import { menu, show as showScreen, globalToast } from './menu.js';
import * as Puzzles from './puzzles.js';
import { sfx, startAmbient, stopAmbient } from './audio.js';
import { getSettings } from './settings.js';
import { THEMES, getTheme, requiredPuzzles } from '../../shared/index.js';

// ── app state ───────────────────────────────────────────────────────────
const net = new Net();
let room = null;
let selfId = null;
let state = null; // latest game state
let stage = null; // current stage definition
let theme = null;

// three.js
const canvas = document.getElementById('game-canvas');
let renderer = null;
let camera = null;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0b0e14');
scene.fog = new THREE.Fog('#0b0e14', 18, 46);
const clock = new THREE.Clock();
const controls = new Controls({} , canvas); // temporary — real camera set up below
const world = new World(scene);
const roster = new Roster(scene);
const raycaster = new THREE.Raycaster();
raycaster.far = 2.8;

let inGame = false;
let exitOpen = false;
let sentReached = false;
let hoverTarget = null; // {kind:'puzzle'|'exit', id}
let moveAcc = 0;
let lastSent = { p: [0, 0, 0], yaw: 0 };
let escGuardUntil = 0;
const resumeHint = document.createElement('div');

function initRenderer() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  resize();
  camera = new THREE.PerspectiveCamera(getSettings().fov, innerWidth / innerHeight, 0.08, 120);
  // rebind controls to the real camera
  controls.camera = camera;
  window.addEventListener('resize', resize);
  document.addEventListener('fov-change', () => {
    camera.fov = getSettings().fov;
    camera.updateProjectionMatrix();
  });
  scene.add(new THREE.HemisphereLight('#dfe7f3', '#2c3138', 0.22));
}

function resize() {
  if (!renderer) return;
  renderer.setSize(innerWidth, innerHeight);
  if (camera) {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
}

// ── HUD helpers ─────────────────────────────────────────────────────────
function puzzleCtx() {
  return {
    inventory: state?.inventory || [],
    solvedIds: state?.solved || [],
    fragments: state?.fragments || [],
    sendSolve: (id, answer) => net.send({ t: 'solve', id, answer }),
    requestExit: (answer) => net.send({ t: 'solveExit', answer }),
  };
}

function refreshHud() {
  if (!stage || !state) return;
  hud.setProgress(stage, state.solved);
  hud.setFragments(stage, state.fragments || []);
  hud.setInventory(state.inventory || []);
}

// ── stage loading ───────────────────────────────────────────────────────
function loadStage(gs) {
  state = gs;
  theme = getTheme(gs.themeId);
  stage = theme.stages[gs.stageIndex];
  world.build(stage);
  controls.colliders = world.colliders;
  exitOpen = !!gs.exitOpen;
  world.exit.setOpen(exitOpen);
  if (exitOpen) world.removeDoorCollider();
  sentReached = false;
  hoverTarget = null;

  hud.setStage(stage, theme, gs.stageIndex);
  if (room) hud.setCode(room.code);
  for (const id of gs.solved) world.setSolved(id);
  refreshHud();

  // players
  roster.clear();
  roster.setSelf(selfId);
  for (const p of gs.players) {
    if (p.id === selfId) {
      controls.setPose(p.x, p.y, p.z, p.yaw);
    } else {
      roster.upsert(p);
    }
  }

  const n = theme.stages.length;
  hud.toast(`📍 <b>Stage ${gs.stageIndex + 1}/${n}</b> — ${escapeHtml(stage.name)}`, '', 5000);
  hud.system(`Stage ${gs.stageIndex + 1}/${n}: ${stage.name}`);
  Puzzles.closeModal(true);
}

// ── interaction ─────────────────────────────────────────────────────────
function updateHover() {
  if (!inGame || !camera || !stage) return;
  const active = controls.locked && !Puzzles.isModalOpen();
  const cross = document.getElementById('crosshair');
  const prompt = document.getElementById('prompt');
  if (!active) {
    cross.classList.remove('on');
    prompt.classList.add('hidden');
    hoverTarget = null;
    return;
  }
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = raycaster.intersectObjects(world.raycastTargets, false);
  hoverTarget = null;
  let text = '';
  if (hits.length) {
    const obj = hits[0].object;
    const pid = obj.userData.puzzleId;
    if (pid) {
      const p = stage.puzzles.find((x) => x.id === pid);
      if (p) {
        hoverTarget = { kind: 'puzzle', id: pid };
        const solved = state.solved.includes(pid);
        text = `<b>E</b> ${escapeHtml(p.title)}${solved ? ' · ✅' : ''}`;
      }
    } else if (obj.userData.exitDoor) {
      hoverTarget = { kind: 'exit' };
      if (exitOpen) text = '🚶 <b>Walk through the door</b>';
      else {
        const req = requiredPuzzles(stage);
        const done = req.filter((p) => state.solved.includes(p.id)).length;
        text = exitReady()
          ? `<b>E</b> ${escapeHtml(stage.exit.label)}`
          : `<b>E</b> Exit — ${done}/${req.length} seals`;
      }
    }
  }
  if (hoverTarget) {
    cross.classList.add('on');
    prompt.innerHTML = text;
    prompt.classList.remove('hidden');
  } else {
    cross.classList.remove('on');
    prompt.classList.add('hidden');
  }
}

function exitReady() {
  return requiredPuzzles(stage).every((p) => state.solved.includes(p.id));
}

function interact() {
  if (!hoverTarget || Puzzles.isModalOpen()) return;
  if (hoverTarget.kind === 'puzzle') {
    const p = stage.puzzles.find((x) => x.id === hoverTarget.id);
    if (!p) return;
    controls.unlock(); // release the mouse BEFORE the modal shows so clicks land on it
    Puzzles.openPuzzle(p, puzzleCtx());
    sfx.ui();
  } else if (hoverTarget.kind === 'exit') {
    if (exitOpen) return; // just walk through
    controls.unlock();
    Puzzles.openExit(stage, puzzleCtx());
    sfx.ui();
  }
}

// ── network handlers ────────────────────────────────────────────────────
function wireNet() {
  net.on('created', (m) => {
    selfId = m.you;
    room = m.room;
    showScreen('screen-lobby');
    menu.updateLobby(room, selfId);
  });
  net.on('joined', (m) => {
    selfId = m.you;
    room = m.room;
    showScreen('screen-lobby');
    menu.updateLobby(room, selfId);
    if (m.state) enterGame(m.state); // rejoin mid-game
  });
  net.on('room', (m) => {
    room = m.room;
    if (document.getElementById('screen-lobby').classList.contains('active')) menu.updateLobby(room, selfId);
  });
  net.on('error', (m) => {
    const onJoin = document.getElementById('screen-join').classList.contains('active');
    if (onJoin) menu.showError('join', m.msg);
    else globalToast(m.msg, 'bad');
  });

  net.on('game', (m) => enterGame(m.state));
  net.on('stage', (m) => {
    if (!inGame) enterGame(m.state);
    else loadStage(m.state);
  });
  net.on('lobby', (m) => {
    room = m.room;
    exitGame();
    showScreen('screen-lobby');
    menu.updateLobby(room, selfId);
  });

  net.on('solved', (m) => {
    const first = !state.solved.includes(m.id);
    state = m.state;
    if (first) {
      world.setSolved(m.id);
      sfx.solved();
      const p = stage.puzzles.find((x) => x.id === m.id);
      hud.toast(`✅ <b>${escapeHtml(p?.title || m.id)}</b> solved by ${escapeHtml(m.by)}`, 'ok');
      if (m.reward?.item) hud.toast(`${m.reward.item.icon} Team found: <b>${escapeHtml(m.reward.item.name)}</b>`, 'ok');
      if (m.reward?.fragment) sfx.pickup();
    }
    refreshHud();
    if (Puzzles.isModalOpen()) Puzzles.onSolveResult({ ok: true, id: m.id });
  });
  net.on('solveFail', (m) => {
    if (Puzzles.isModalOpen()) Puzzles.onSolveResult({ ok: false, id: m.id, msg: m.msg });
    else globalToast(m.msg, 'bad');
    if (m.decoy) sfx.bad();
  });
  net.on('exitReady', (m) => {
    hud.showExitBanner(`🔓 All seals broken — ${m.label}`);
    hud.toast('🔓 <b>Exit panel is live!</b>', 'ok', 6000);
    sfx.door();
  });
  net.on('exitOpen', (m) => {
    exitOpen = true;
    world.exit.setOpen(true);
    world.removeDoorCollider();
    hud.toast('🚪 <b>The door is open — GO!</b>', 'ok', 8000);
    hud.showExitBanner('🚶 Get everyone through the door!');
    sfx.door();
  });
  net.on('playerExit', (m) => {
    if (m.remaining > 0) hud.toast(`🏃 Someone\'s through — waiting on <b>${m.remaining}</b> more`, '', 4000);
  });
  net.on('victory', (m) => {
    sfx.victory();
    stopAmbient();
    controls.setEnabled(false);
    controls.unlock();
    menu.showVictory(m.stats, room, selfId);
  });
  net.on('hint', (m) => hud.hint(m));
  net.on('chat', (m) => hud.chat(m));
  net.on('move', (m) => roster.move(m.id, m.p, m.yaw));
  net.on('playerJoin', (m) => {
    roster.upsert(m.player);
    if (m.room) room = m.room;
    hud.toast(`👋 <b>${escapeHtml(m.player.name)}</b> joined the room`, '');
    if (document.getElementById('screen-lobby').classList.contains('active')) menu.updateLobby(room, selfId);
    sfx.ui();
  });
  net.on('playerLeave', (m) => {
    roster.remove(m.id);
    if (m.room) room = m.room;
    hud.toast('👋 A player left', '');
    if (document.getElementById('screen-lobby').classList.contains('active')) menu.updateLobby(room, selfId);
  });
  net.on('host', (m) => {
    if (room) room.hostId = m.hostId;
    globalToast(m.hostId === selfId ? '👑 You are the host now' : 'New host appointed', 'ok');
  });
  net.on('__close', () => {
    if (inGame || room) globalToast('Disconnected from server', 'bad');
    hardExitToMenu();
  });
}

// ── screen flow ─────────────────────────────────────────────────────────
function enterGame(gs) {
  initRenderer();
  showScreen('screen-game');
  document.getElementById('screen-escape').classList.remove('active');
  document.getElementById('screen-victory').classList.remove('active');
  hud.show();
  inGame = true;
  controls.setEnabled(true);
  loadStage(gs);
  startAmbient(gs.themeId);
  sfx.ui();
  showResumeHint(true);
}

function exitGame() {
  inGame = false;
  controls.setEnabled(false);
  controls.unlock();
  hud.hide();
  world.dispose();
  roster.clear();
  stopAmbient();
  Puzzles.closeModal(true);
  showResumeHint(false);
  document.getElementById('screen-escape').classList.remove('active');
  document.getElementById('screen-victory').classList.remove('active');
  stage = null;
  state = null;
}

function hardExitToMenu() {
  exitGame();
  room = null;
  showScreen('screen-menu');
}

function showResumeHint(show) {
  resumeHint.classList.toggle('hidden', !show);
}

// ── pointer lock / input orchestration ──────────────────────────────────
function wireInput() {
  resumeHint.id = 'click-lock';
  resumeHint.innerHTML = '🖱️ <b>Click to lock mouse</b> — then just move it to look around';
  resumeHint.className = 'hidden';
  document.getElementById('hud').append(resumeHint);

  canvas.addEventListener('mousedown', () => {
    if (inGame && !Puzzles.isModalOpen() && !menuOpen()) controls.lock();
  });

  controls.onInteract = () => {
    if (!Puzzles.isModalOpen()) interact();
  };

  controls.onLockChange = (locked) => {
    if (locked) {
      showResumeHint(false);
      return;
    }
    if (!inGame) return;
    if (Puzzles.isModalOpen() || hud.chatOpen()) return;
    if (menuOpen()) return;
    // unlocked with no overlay → show pause menu
    // (guard against the browser's Escape keydown arriving right after the
    //  lock-loss event and instantly "resuming" what just opened)
    escGuardUntil = performance.now() + 500;
    menu.showEscape(room, selfId);
    showResumeHint(true);
  };

  document.addEventListener('keydown', (e) => {
    if (!inGame) return;
    if (e.key === 'Escape') {
      if (performance.now() < escGuardUntil) return; // swallow stray Esc right after lock loss
      if (Puzzles.isModalOpen()) {
        e.preventDefault();
        Puzzles.closeModal(true);
        controls.lock();
      } else if (hud.chatOpen()) {
        // input handles it
      } else if (menuOpen()) {
        resumeFromMenu();
      }
      return;
    }
    if (e.key === 'Enter' && controls.locked && !Puzzles.isModalOpen()) {
      e.preventDefault();
      if (hud.openChat()) controls.unlock();
    }
  });
  document.addEventListener('chat-close', () => {
    if (inGame && !Puzzles.isModalOpen() && !menuOpen()) controls.lock();
  });
  // a modal closed via its button leaves the mouse unlocked — offer the
  // click-to-lock prompt (pointerlockchange never fires in that case)
  document.addEventListener('modal-close', () => {
    if (inGame && !controls.locked && !Puzzles.isModalOpen() && !menuOpen() && !hud.chatOpen()) {
      showResumeHint(true);
    }
  });

  document.addEventListener('pointerlockerror', () => {
    if (inGame && !menuOpen() && !Puzzles.isModalOpen()) showResumeHint(true);
  });
}

function menuOpen() {
  return (
    document.getElementById('screen-escape').classList.contains('active') ||
    document.getElementById('screen-victory').classList.contains('active')
  );
}

function resumeFromMenu() {
  // defensively re-assert the game screen (older flow could hide it)
  document.getElementById('screen-game').classList.add('active');
  document.getElementById('screen-escape').classList.remove('active');
  document.getElementById('esc-settings-box').classList.add('hidden');
  document.getElementById('esc-players-box').classList.add('hidden');
  controls.lock();
  showResumeHint(false);
  setTimeout(() => {
    if (inGame && !controls.locked && !Puzzles.isModalOpen() && !menuOpen()) showResumeHint(true);
  }, 350);
}

// ── menu wiring ─────────────────────────────────────────────────────────
function wireMenu() {
  menu.init({
    onCreate: (opts) => net.send({ t: 'create', ...opts }),
    onJoin: (opts) => net.send({ t: 'join', ...opts }),
    onStart: () => net.send({ t: 'start' }),
    onLeave: () => {
      net.send({ t: 'leave' });
      hardExitToMenu();
    },
    onHint: () => net.send({ t: 'hint' }),
    onResume: () => resumeFromMenu(),
    onRestart: () => {
      net.send({ t: 'restart' });
      exitGame();
      showScreen('screen-lobby');
    },
  });

  document.getElementById('hud-code').addEventListener('click', () => {
    if (room) navigator.clipboard?.writeText(room.code).then(() => globalToast('Room code copied!', 'ok'));
  });
}

// ── main loop ───────────────────────────────────────────────────────────
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!inGame) return;

  controls.update(dt);
  world.exit?.update(dt);
  roster.update(dt);
  updateHover();

  // send position at ~12 Hz
  moveAcc += dt;
  if (moveAcc > 0.08 && controls.locked) {
    moveAcc = 0;
    const s = controls.state();
    const moved =
      Math.hypot(s.p[0] - lastSent.p[0], s.p[1] - lastSent.p[1], s.p[2] - lastSent.p[2]) > 0.001 ||
      Math.abs(s.yaw - lastSent.yaw) > 0.002;
    if (moved) {
      lastSent = s;
      net.send({ t: 'move', p: s.p, yaw: s.yaw });
    }
  }

  // exit trigger
  if (exitOpen && stage && !sentReached && world.exit) {
    const d = Math.hypot(camera.position.x - world.exit.pos.x, camera.position.z - world.exit.pos.z);
    if (d < 1.15) {
      sentReached = true;
      net.send({ t: 'reachedExit' });
      hud.toast('🚪 You\'re through! Waiting for the others…', 'ok');
    }
  }

  renderer.render(scene, camera);
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ── boot ────────────────────────────────────────────────────────────────
async function boot() {
  hud.init({ onChatSend: (v) => net.send({ t: 'chat', text: v }) });
  wireMenu();
  wireInput();
  wireNet();
  try {
    await net.connect();
  } catch {
    globalToast('Cannot reach the game server — refresh to retry', 'bad');
  }
  loop();
}
boot();
