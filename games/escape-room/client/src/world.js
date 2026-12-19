// World builder — turns a stage definition into a 3D room.
import * as THREE from 'three';
import { buildProp } from './props.js';

const WALL_T = 0.3;
const DOOR_W = 1.5;
const DOOR_H = 2.35;

// ── procedural textures (no asset files) ────────────────────────────────
const texCache = new Map();
function canvasTex(key, size, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

function floorMat(kind) {
  const key = 'floor:' + kind;
  let m = floorMat.cache?.get(key);
  if (m) return m;
  const mk = (tex, opts = {}) =>
    new THREE.MeshStandardMaterial({ map: tex, roughness: opts.rough ?? 0.9, metalness: opts.metal ?? 0, color: opts.tint ?? '#ffffff' });

  let tex;
  if (kind === 'tile' || kind === 'linoleum') {
    tex = canvasTex('tile:' + kind, 256, (ctx, s) => {
      ctx.fillStyle = kind === 'tile' ? '#cfd8d4' : '#c9d2d6';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(60,70,80,0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(0, 0, s, s);
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`;
        ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
      if (kind === 'linoleum') {
        ctx.fillStyle = 'rgba(80,110,120,0.14)';
        for (let x = 0; x < s; x += 32) ctx.fillRect(x, 0, 16, s);
      }
    });
    tex.repeat.set(6, 6);
    m = mk(tex, { rough: 0.55 });
  } else if (kind === 'carpet') {
    tex = canvasTex('carpet', 256, (ctx, s) => {
      ctx.fillStyle = '#5a6273';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 5000; i++) {
        const v = Math.random();
        ctx.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.07)';
        ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
    });
    tex.repeat.set(8, 8);
    m = mk(tex, { rough: 1 });
  } else if (kind === 'concrete') {
    tex = canvasTex('concrete', 256, (ctx, s) => {
      ctx.fillStyle = '#8f9599';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 40; i++) {
        ctx.strokeStyle = `rgba(40,45,50,${0.1 + Math.random() * 0.2})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        const x = Math.random() * s;
        const y = Math.random() * s;
        ctx.moveTo(x, y);
        ctx.lineTo(x + (Math.random() - 0.5) * 90, y + (Math.random() - 0.5) * 90);
        ctx.stroke();
      }
      for (let i = 0; i < 1500; i++) {
        ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`;
        ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
    });
    tex.repeat.set(5, 5);
    m = mk(tex, { rough: 0.95 });
  } else if (kind === 'hardwood' || kind === 'raised') {
    tex = canvasTex(kind, 256, (ctx, s) => {
      ctx.fillStyle = kind === 'hardwood' ? '#9a7550' : '#6b7280';
      ctx.fillRect(0, 0, s, s);
      const plank = kind === 'hardwood' ? 42 : 64;
      for (let y = 0; y < s; y += plank) {
        ctx.strokeStyle = 'rgba(30,25,20,0.5)';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, y, s, plank);
        if (kind === 'hardwood') {
          for (let i = 0; i < 4; i++) {
            ctx.fillStyle = `rgba(60,40,20,${0.08 + Math.random() * 0.12})`;
            ctx.fillRect(Math.random() * s, y + 3, 60 + Math.random() * 100, plank - 6);
          }
        } else {
          ctx.strokeStyle = 'rgba(20,25,30,0.4)';
          ctx.strokeRect(6, y + 6, s - 12, plank - 12);
        }
      }
    });
    tex.repeat.set(5, 5);
    m = mk(tex, { rough: kind === 'hardwood' ? 0.6 : 0.8 });
  } else if (kind === 'marble') {
    tex = canvasTex('marble', 256, (ctx, s) => {
      ctx.fillStyle = '#e6e4df';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 26; i++) {
        ctx.strokeStyle = `rgba(140,145,155,${0.2 + Math.random() * 0.3})`;
        ctx.lineWidth = 1 + Math.random() * 2;
        ctx.beginPath();
        ctx.moveTo(Math.random() * s, 0);
        let x = Math.random() * s;
        for (let y = 0; y < s; y += 32) {
          x += (Math.random() - 0.5) * 40;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(90,90,100,0.5)';
      ctx.lineWidth = 3;
      for (let i = 0; i <= s; i += 128) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, s); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(s, i); ctx.stroke();
      }
    });
    tex.repeat.set(4, 4);
    m = mk(tex, { rough: 0.35, metal: 0.05 });
  } else if (kind === 'sealed') {
    tex = canvasTex('sealed', 256, (ctx, s) => {
      ctx.fillStyle = '#d7dcdc';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(70,80,80,0.4)';
      ctx.lineWidth = 4;
      for (let i = 0; i <= s; i += 64) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, s); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(s, i); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      for (let i = 0; i < 600; i++) ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    });
    tex.repeat.set(6, 6);
    m = mk(tex, { rough: 0.5 });
  } else {
    tex = canvasTex('default', 64, (ctx, s) => {
      ctx.fillStyle = '#9aa0a6';
      ctx.fillRect(0, 0, s, s);
    });
    m = mk(tex);
  }
  if (!floorMat.cache) floorMat.cache = new Map();
  floorMat.cache.set(key, m);
  return m;
}

function wallMat(color) {
  const key = 'wall:' + color;
  if (!wallMat.cache) wallMat.cache = new Map();
  if (wallMat.cache.has(key)) return wallMat.cache.get(key);
  const tex = canvasTex('wallnoise', 128, (ctx, s) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    }
  });
  tex.repeat.set(4, 2);
  const m = new THREE.MeshStandardMaterial({ map: tex, color, roughness: 0.92 });
  wallMat.cache.set(key, m);
  return m;
}

// ── stage world ─────────────────────────────────────────────────────────
export class World {
  constructor(scene) {
    this.scene = scene;
    this.group = null;
    this.colliders = [];
    this.doorCollider = null;
    this.interactables = new Map(); // puzzleId → { group, puzzle, meshes }
    this.raycastTargets = [];
    this.exit = null; // { pos: Vector3, door: Group, open(), indicator }
    this._disposables = [];
  }

  dispose() {
    if (this.group) {
      this.scene.remove(this.group);
      this.group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
      this.group = null;
    }
    this.colliders = [];
    this.doorCollider = null;
    this.interactables.clear();
    this.raycastTargets = [];
    this.exit = null;
  }

  build(stage) {
    this.dispose();
    const { room } = stage;
    const W = room.w;
    const D = room.d;
    const H = room.h;
    const grp = new THREE.Group();
    this.group = grp;
    this.scene.add(grp);

    // floor & ceiling
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat(room.floor));
    floor.rotation.x = -Math.PI / 2;
    grp.add(floor);
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(W, D),
      new THREE.MeshStandardMaterial({ color: '#dfe3e6', roughness: 1 })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = H;
    grp.add(ceil);

    // exit geometry
    const doorAxis = room.exitWall; // n/s/e/w
    const isHoriz = doorAxis === 'n' || doorAxis === 's'; // wall runs along X
    const wallSign = doorAxis === 'n' || doorAxis === 'w' ? -1 : 1;
    const doorCenter = isHoriz
      ? new THREE.Vector3(room.exitOffset ?? 0, 0, (wallSign * D) / 2)
      : new THREE.Vector3((wallSign * W) / 2, 0, room.exitOffset ?? 0);

    // walls
    const wm = wallMat(room.wall);
    const mkWall = (cx, cy, cz, sx, sy, sz) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), wm);
      mesh.position.set(cx, cy, cz);
      grp.add(mesh);
      const halfX = sx / 2;
      const halfZ = sz / 2;
      this.colliders.push({ minX: cx - halfX, maxX: cx + halfX, minZ: cz - halfZ, maxZ: cz + halfZ });
      return mesh;
    };

    const wallLenH = W + WALL_T * 2; // north/south walls span X
    const wallLenV = D + WALL_T * 2; // east/west walls span Z
    const t = WALL_T;

    // north (z = -D/2), south (z = +D/2)
    for (const side of ['n', 's']) {
      const z = (side === 'n' ? -1 : 1) * (D / 2 + t / 2);
      if (side === doorAxis && isHoriz) {
        const gapL = doorCenter.x - DOOR_W / 2;
        const gapR = doorCenter.x + DOOR_W / 2;
        const leftW = gapL - (-W / 2);
        const rightW = W / 2 - gapR;
        if (leftW > 0.01) mkWall(-W / 2 + leftW / 2, H / 2, z, leftW, H, t);
        if (rightW > 0.01) mkWall(gapR + rightW / 2, H / 2, z, rightW, H, t);
        // lintel above door
        mkWall(doorCenter.x, (DOOR_H + H) / 2, z, DOOR_W, H - DOOR_H, t);
      } else {
        mkWall(0, H / 2, z, wallLenH, H, t);
      }
    }
    // west (x = -W/2), east (x = +W/2)
    for (const side of ['w', 'e']) {
      const x = (side === 'w' ? -1 : 1) * (W / 2 + t / 2);
      if (side === doorAxis && !isHoriz) {
        const gapL = doorCenter.z - DOOR_W / 2;
        const gapR = doorCenter.z + DOOR_W / 2;
        const botW = gapL - (-D / 2);
        const topW = D / 2 - gapR;
        if (botW > 0.01) mkWall(x, H / 2, -D / 2 + botW / 2, t, H, botW);
        if (topW > 0.01) mkWall(x, H / 2, gapR + topW / 2, t, H, topW);
        mkWall(x, (DOOR_H + H) / 2, doorCenter.z, t, H - DOOR_H, DOOR_W);
      } else {
        mkWall(x, H / 2, 0, t, H, wallLenV);
      }
    }

    // windows (decorative, interior frames)
    for (const w of room.windows || []) {
      this._addWindow(grp, w, W, D, H, room.accent);
    }

    // ceiling lights
    const lightCount = Math.max(2, Math.round((W * D) / 22));
    const cols = Math.ceil(Math.sqrt(lightCount * (W / Math.max(D, 1))));
    const rows = Math.ceil(lightCount / cols);
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const x = -W / 2 + ((i + 1) * W) / (cols + 1);
        const z = -D / 2 + ((j + 1) * D) / (rows + 1);
        const fixture = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 0.07, 0.55),
          new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff6d8', emissiveIntensity: 0.9 })
        );
        fixture.position.set(x, H - 0.06, z);
        grp.add(fixture);
        const pl = new THREE.PointLight('#fff3d6', 14, Math.max(W, D) * 0.75, 1.6);
        pl.position.set(x, H - 0.4, z);
        grp.add(pl);
      }
    }
    const hemi = new THREE.HemisphereLight('#cfd8e3', '#3a3f46', 0.75);
    grp.add(hemi);
    const amb = new THREE.AmbientLight('#ffffff', 0.25);
    grp.add(amb);

    // ── exit door ──
    const doorGrp = new THREE.Group();
    doorGrp.position.copy(doorCenter);
    doorGrp.rotation.y = isHoriz ? 0 : Math.PI / 2; // local +Z faces into room
    if (doorAxis === 'n') doorGrp.rotation.y = 0;
    if (doorAxis === 's') doorGrp.rotation.y = Math.PI;
    if (doorAxis === 'e') doorGrp.rotation.y = -Math.PI / 2;
    if (doorAxis === 'w') doorGrp.rotation.y = Math.PI / 2;

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(DOOR_W + 0.24, DOOR_H + 0.16, 0.16),
      new THREE.MeshStandardMaterial({ color: '#3a4148', roughness: 0.7, metalness: 0.4 })
    );
    frame.position.y = (DOOR_H + 0.16) / 2;
    // hollow the frame visually with a dark inner slab behind the door
    const doorMat = new THREE.MeshStandardMaterial({ color: room.accent || '#5d6d7e', roughness: 0.6, metalness: 0.35 });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(DOOR_W - 0.06, DOOR_H - 0.04, 0.1), doorMat);
    panel.position.y = DOOR_H / 2;
    panel.position.z = 0.02;
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.3, 10),
      new THREE.MeshStandardMaterial({ color: '#d4d9de', metalness: 0.9, roughness: 0.3 })
    );
    handle.rotation.z = Math.PI / 2;
    handle.position.set(DOOR_W / 2 - 0.2, 1.05, 0.1);
    const indicator = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.14, 0.06),
      new THREE.MeshStandardMaterial({ color: '#111', emissive: '#e53e3e', emissiveIntensity: 1.2 })
    );
    indicator.position.set(0, DOOR_H + 0.3, 0.12);
    doorGrp.add(frame, panel, handle, indicator);
    grp.add(doorGrp);

    // doorway plane trigger position (inside the room, in front of door)
    const inward = new THREE.Vector3();
    if (doorAxis === 'n') inward.set(0, 0, 1);
    if (doorAxis === 's') inward.set(0, 0, -1);
    if (doorAxis === 'e') inward.set(-1, 0, 0);
    if (doorAxis === 'w') inward.set(1, 0, 0);
    const exitPos = doorCenter.clone().addScaledVector(inward, 0.4);

    // door gap collider (removed when exit opens)
    this.doorCollider = isHoriz
      ? { minX: doorCenter.x - DOOR_W / 2, maxX: doorCenter.x + DOOR_W / 2, minZ: doorCenter.z - t, maxZ: doorCenter.z + t }
      : { minX: doorCenter.x - t, maxX: doorCenter.x + t, minZ: doorCenter.z - DOOR_W / 2, maxZ: doorCenter.z + DOOR_W / 2 };
    this.colliders.push(this.doorCollider);

    this.exit = {
      pos: exitPos,
      door: doorGrp,
      panel,
      indicator,
      inward,
      open: false,
      setOpen(v) {
        if (this.open === v) return;
        this.open = v;
        indicator.material.emissive.set(v ? '#48bb78' : '#e53e3e');
      },
      update(dt) {
        if (this._anim === undefined) this._anim = 1; // 1 = fully closed
        const target = this.open ? 0 : 1;
        this._anim += (target - this._anim) * Math.min(1, dt * 3.5);
        // slide the panel up into the lintel as it opens
        panel.position.y = DOOR_H / 2 + (1 - this._anim) * DOOR_H;
        panel.visible = this._anim > 0.03;
        handle.visible = this._anim > 0.5;
      },
    };

    // ── props ──
    const addProp = (type, x, z, rot, y, puzzleId) => {
      const { group, wall, col } = buildProp(type);
      const yy = wall ? (y ?? 1.5) : y ?? 0;
      group.position.set(x, yy, z);
      group.rotation.y = ((rot || 0) * Math.PI) / 180;
      if (puzzleId) {
        group.traverse((o) => {
          o.userData.puzzleId = puzzleId;
        });
        this.interactables.set(puzzleId, { group, meshes: [] });
      }
      grp.add(group);
      if (col) {
        const rad = ((rot || 0) * Math.PI) / 180;
        const cw = Math.abs(col.w * Math.cos(rad)) + Math.abs(col.d * Math.sin(rad));
        const cd = Math.abs(col.w * Math.sin(rad)) + Math.abs(col.d * Math.cos(rad));
        if (cw > 0.02 && cd > 0.02) {
          this.colliders.push({ minX: x - cw / 2, maxX: x + cw / 2, minZ: z - cd / 2, maxZ: z + cd / 2 });
        }
      }
      if (puzzleId) {
        const entry = this.interactables.get(puzzleId);
        group.traverse((o) => {
          if (o.isMesh) {
            o.userData.puzzleId = puzzleId;
            entry.meshes.push(o);
            this.raycastTargets.push(o);
          }
        });
      }
      return group;
    };

    for (const p of stage.props || []) {
      addProp(p.type, p.x, p.z, p.rot, p.y, null);
    }
    for (const p of stage.puzzles || []) {
      addProp(p.prop, p.x, p.z, p.rot, p.y, p.id);
    }

    // exit door is interactable too
    doorGrp.traverse((o) => {
      if (o.isMesh) {
        o.userData.exitDoor = true;
        this.raycastTargets.push(o);
      }
    });

    return {
      colliders: this.colliders,
      exit: this.exit,
      exitPos,
      stage,
    };
  }

  _addWindow(grp, wall, W, D, H, accent) {
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#8fb8d8',
      roughness: 0.15,
      metalness: 0.4,
      transparent: true,
      opacity: 0.5,
      emissive: '#2a4a6a',
      emissiveIntensity: 0.5,
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: '#f0f3f5', roughness: 0.8 });
    const wW = 1.7;
    const wH = 1.2;
    const y = 1.6;
    const mk = (x, z, rotY) => {
      const g = new THREE.Group();
      const glass = new THREE.Mesh(new THREE.BoxGeometry(wW, wH, 0.06), glassMat);
      const top = new THREE.Mesh(new THREE.BoxGeometry(wW + 0.16, 0.1, 0.1), frameMat);
      top.position.y = wH / 2 + 0.04;
      const bot = top.clone();
      bot.position.y = -wH / 2 - 0.04;
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.1, wH + 0.2, 0.1), frameMat);
      l.position.x = -wW / 2 - 0.04;
      const r = l.clone();
      r.position.x = wW / 2 + 0.04;
      const mull = new THREE.Mesh(new THREE.BoxGeometry(0.06, wH, 0.07), frameMat);
      g.add(glass, top, bot, l, r, mull);
      g.position.set(x, y, z);
      g.rotation.y = rotY;
      grp.add(g);
    };
    if (wall === 'n') mk(0, -D / 2 + 0.17, 0);
    if (wall === 's') mk(0, D / 2 - 0.17, Math.PI);
    if (wall === 'e') mk(W / 2 - 0.17, 0, -Math.PI / 2);
    if (wall === 'w') mk(-W / 2 + 0.17, 0, Math.PI / 2);
  }

  // Visual feedback: tint a solved puzzle's prop green.
  setSolved(puzzleId) {
    const entry = this.interactables.get(puzzleId);
    if (!entry || entry._solved) return;
    entry._solved = true;
    for (const mesh of entry.meshes) {
      mesh.material = mesh.material.clone();
      if (mesh.material.color) mesh.material.color.lerp(new THREE.Color('#48bb78'), 0.35);
      if ('emissive' in mesh.material) {
        mesh.material.emissive = new THREE.Color('#1c4532');
        mesh.material.emissiveIntensity = 0.8;
      }
    }
  }

  removeDoorCollider() {
    const i = this.colliders.indexOf(this.doorCollider);
    if (i >= 0) this.colliders.splice(i, 1);
  }
}
