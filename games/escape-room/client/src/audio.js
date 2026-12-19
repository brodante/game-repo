// Tiny WebAudio SFX engine — zero assets, all synthesized.
import { getSettings } from './settings.js';

let ctx = null;
let master = null;
let ambientNodes = null;

function ensure() {
  if (ctx) return ctx;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain();
  master.gain.value = getSettings().vol;
  master.connect(ctx.destination);
  return ctx;
}

export function refreshVolume() {
  if (master) master.gain.value = getSettings().vol;
}

function tone(freq, dur, type = 'sine', gain = 0.18, delay = 0, slideTo = null) {
  const c = ensure();
  const t0 = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function noise(dur, gain = 0.1, delay = 0, freq = 900) {
  const c = ensure();
  const t0 = c.currentTime + delay;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f);
  f.connect(g);
  g.connect(master);
  src.start(t0);
}

export const sfx = {
  click() {
    tone(660, 0.06, 'square', 0.06);
  },
  hover() {
    tone(880, 0.04, 'sine', 0.03);
  },
  ok() {
    tone(523, 0.1, 'sine', 0.14);
    tone(659, 0.12, 'sine', 0.14, 0.09);
    tone(784, 0.2, 'sine', 0.16, 0.18);
  },
  solved() {
    tone(392, 0.1, 'triangle', 0.16);
    tone(523, 0.1, 'triangle', 0.16, 0.1);
    tone(659, 0.1, 'triangle', 0.16, 0.2);
    tone(1046, 0.34, 'triangle', 0.18, 0.3);
  },
  bad() {
    tone(220, 0.16, 'sawtooth', 0.1, 0, 130);
    tone(110, 0.2, 'square', 0.07, 0.05, 70);
  },
  hint() {
    tone(740, 0.14, 'sine', 0.14);
    tone(988, 0.24, 'sine', 0.14, 0.13);
  },
  pickup() {
    tone(500, 0.07, 'triangle', 0.12, 0, 900);
    tone(900, 0.1, 'triangle', 0.1, 0.06, 1300);
  },
  door() {
    noise(0.5, 0.16, 0, 500);
    tone(70, 0.5, 'sawtooth', 0.1, 0, 45);
    tone(320, 0.14, 'square', 0.05, 0.42);
  },
  ui() {
    tone(440, 0.05, 'sine', 0.07);
  },
  victory() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.4, 'triangle', 0.16, i * 0.14));
    noise(0.7, 0.07, 0.7, 2400);
  },
};

// ── ambient beds ────────────────────────────────────────────────────────
export function startAmbient(themeId) {
  stopAmbient();
  const c = ensure();
  const g = c.createGain();
  g.gain.value = 0.05;
  g.connect(master);

  const base = { hospital: 58, office: 62, lab: 50, cafe: 65 }[themeId] || 60;
  const o1 = c.createOscillator();
  o1.type = 'sine';
  o1.frequency.value = base;
  const o2 = c.createOscillator();
  o2.type = 'sine';
  o2.frequency.value = base * 1.007;
  const o3 = c.createOscillator();
  o3.type = 'triangle';
  o3.frequency.value = base * 2;
  const g3 = c.createGain();
  g3.gain.value = 0.12;
  o1.connect(g);
  o2.connect(g);
  o3.connect(g3);
  g3.connect(g);
  o1.start();
  o2.start();
  o3.start();

  // gentle noise wash (air flow)
  const len = c.sampleRate * 2;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = themeId === 'cafe' ? 500 : 300;
  f.Q.value = 0.6;
  const ng = c.createGain();
  ng.gain.value = themeId === 'lab' ? 0.035 : 0.02;
  src.connect(f);
  f.connect(ng);
  ng.connect(master);
  src.start();

  ambientNodes = { g, stop: () => [o1, o2, o3, src].forEach((n) => { try { n.stop(); } catch {} }) };
}

export function stopAmbient() {
  if (!ambientNodes) return;
  try {
    ambientNodes.stop();
    ambientNodes.g.disconnect();
  } catch {}
  ambientNodes = null;
}
