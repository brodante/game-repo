// Remote player avatars: capsule body, head, floating nametag.
import * as THREE from 'three';

const tagCache = new Map();

function nameTag(name, color) {
  const key = name + '|' + color;
  if (tagCache.has(key)) return tagCache.get(key).clone();
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.font = '700 56px Segoe UI, sans-serif';
  const w = Math.min(480, ctx.measureText(name).width + 60);
  ctx.fillStyle = 'rgba(8, 10, 16, 0.78)';
  roundRect(ctx, (512 - w) / 2, 18, w, 86, 26);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  roundRect(ctx, (512 - w) / 2, 18, w, 86, 26);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 256, 64, w - 40);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  spr.scale.set(1.5, 0.375, 1);
  tagCache.set(key, spr);
  return spr.clone();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Roster {
  constructor(scene) {
    this.scene = scene;
    this.avatars = new Map(); // id → { group, target: {x,y,z,yaw}, tag }
    this.selfId = null;
  }

  clear() {
    for (const a of this.avatars.values()) this.scene.remove(a.group);
    this.avatars.clear();
  }

  setSelf(id) {
    this.selfId = id;
  }

  upsert(p) {
    if (p.id === this.selfId) return;
    let a = this.avatars.get(p.id);
    if (!a) {
      const group = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.6 });
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.9, 6, 12), bodyMat);
      body.position.y = 0.86;
      const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.19, 16, 12),
        new THREE.MeshStandardMaterial({ color: '#e8c39e', roughness: 0.8 })
      );
      head.position.y = 1.62;
      const visor = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.08, 0.1),
        new THREE.MeshStandardMaterial({ color: '#1a1f26', emissive: p.color, emissiveIntensity: 0.5 })
      );
      visor.position.set(0, 1.64, -0.15);
      const tag = nameTag(p.name, p.color);
      tag.position.y = 2.15;
      group.add(body, head, visor, tag);
      this.scene.add(group);
      group.position.set(p.x, p.y ?? 0, p.z);
      a = { group, tag, target: { x: p.x, y: p.y ?? 0, z: p.z, yaw: p.yaw ?? 0 } };
      this.avatars.set(p.id, a);
    } else {
      a.target = { x: p.x, y: p.y ?? 0, z: p.z, yaw: p.yaw ?? a.target.yaw };
    }
    return a;
  }

  remove(id) {
    const a = this.avatars.get(id);
    if (a) {
      this.scene.remove(a.group);
      this.avatars.delete(id);
    }
  }

  move(id, p, yaw) {
    const a = this.avatars.get(id);
    if (!a || !p) return;
    a.target = { x: p[0], y: p[1] ?? 0, z: p[2], yaw: yaw ?? a.target.yaw };
  }

  update(dt) {
    const k = Math.min(1, dt * 11);
    for (const a of this.avatars.values()) {
      const g = a.group;
      g.position.x += (a.target.x - g.position.x) * k;
      g.position.y += (a.target.y - g.position.y) * k;
      g.position.z += (a.target.z - g.position.z) * k;
      // shortest-path yaw lerp
      let dy = a.target.yaw - g.rotation.y;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      g.rotation.y += dy * k;
    }
  }
}
