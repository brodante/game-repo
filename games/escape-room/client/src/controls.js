// Pointer-lock first-person controls: click to lock, then mouse-look (no drag).
// WASD movement with AABB collision against the world colliders.
import * as THREE from 'three';
import { getSettings } from './settings.js';

const PLAYER_RADIUS = 0.32;
const EYE_HEIGHT = 1.62;
const SPEED = 3.4;
const WALK = 1.7;

export class Controls {
  constructor(camera, dom) {
    this.camera = camera;
    this.dom = dom;
    this.enabled = false;
    this.locked = false;
    this.yaw = Math.PI;
    this.pitch = 0;
    this.vel = new THREE.Vector3();
    this.keys = new Set();
    this.colliders = [];
    this.onLockChange = null;
    this.onInteract = null; // E / click while locked
    this.onExit = null; // Esc pressed → unlock happens natively
    this._moved = false;

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.dom;
      this.onLockChange?.(this.locked);
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked || !this.enabled) return;
      const s = getSettings();
      const sens = 0.0021 * s.sens;
      this.yaw -= e.movementX * sens;
      this.pitch -= e.movementY * sens * (s.invert ? -1 : 1);
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));
      this._moved = true;
    });
    document.addEventListener('keydown', (e) => {
      if (!this.locked) return;
      if (e.code === 'KeyE') this.onInteract?.();
      this.keys.add(e.code);
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].includes(e.code)) e.preventDefault();
    });
    document.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    dom.addEventListener('mousedown', (e) => {
      if (this.locked && e.button === 0) this.onInteract?.();
    });
  }

  setEnabled(v) {
    this.enabled = v;
    if (!v) this.unlock();
  }

  lock() {
    if (!this.enabled || this.locked) return;
    try {
      const r = this.dom.requestPointerLock?.();
      // newer Chrome returns a promise; swallow rejections (cooldown,
      // non-rendered element) — pointerlockerror also fires and the
      // click-to-lock prompt handles recovery
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch {
      /* ignore */
    }
  }

  unlock() {
    if (this.locked) document.exitPointerLock?.();
  }

  setPose(x, y, z, yaw) {
    this.camera.position.set(x, y + EYE_HEIGHT, z);
    this.yaw = yaw ?? Math.PI;
    this.pitch = 0;
    this.vel.set(0, 0, 0);
  }

  get position() {
    return this.camera.position;
  }

  update(dt) {
    if (!this.enabled) return;
    // look
    const e = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(e);

    if (!this.locked) {
      this.vel.set(0, 0, 0);
      return;
    }

    // move
    const fwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const strafe = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? WALK : SPEED;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    // forward on XZ is (-sin, -cos) for yaw around Y (camera looks -Z at yaw 0)
    let dx = 0;
    let dz = 0;
    if (fwd || strafe) {
      dx = -sin * fwd + cos * strafe;
      dz = -cos * fwd - sin * strafe;
      const len = Math.hypot(dx, dz) || 1;
      dx = (dx / len) * speed;
      dz = (dz / len) * speed;
    }
    // light smoothing
    this.vel.x += (dx - this.vel.x) * Math.min(1, dt * 14);
    this.vel.z += (dz - this.vel.z) * Math.min(1, dt * 14);

    const p = this.camera.position;
    const nx = p.x + this.vel.x * dt;
    if (this._free(nx, p.z)) p.x = nx;
    else this.vel.x = 0;
    const nz = p.z + this.vel.z * dt;
    if (this._free(p.x, nz)) p.z = nz;
    else this.vel.z = 0;

    p.y = EYE_HEIGHT; // ground plane at 0
  }

  _free(x, z) {
    for (const c of this.colliders) {
      if (
        x + PLAYER_RADIUS > c.minX &&
        x - PLAYER_RADIUS < c.maxX &&
        z + PLAYER_RADIUS > c.minZ &&
        z - PLAYER_RADIUS < c.maxZ
      ) {
        return false;
      }
    }
    return true;
  }

  // distance to the exit doorway (world position), used for the exit trigger
  state() {
    const p = this.camera.position;
    return { p: [p.x, p.y - EYE_HEIGHT, p.z], yaw: this.yaw };
  }
}
