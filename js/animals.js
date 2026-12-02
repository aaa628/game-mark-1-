// Wildlife: deer & boar (passive, flee), wolves & bears (hostile). Procedural models,
// leg animation, simple steering AI, corpses that can be harvested.
import * as THREE from 'three';
import G from './game.js';
import { MAT } from './models.js';
import { mulberry32 } from './noise.js';

const SPECIES = {
  deer: { hp: 100, walk: 1.6, run: 8.5, radius: 0.55, aggressive: false, sense: 26, fur: 'furDeer', call: 'deer_call', yields: { raw_meat: 6, leather: 40, animal_fat: 10 }, len: 1.5, height: 1.05, legLen: 0.85, pitch: 1 },
  boar: { hp: 150, walk: 1.3, run: 7, radius: 0.5, aggressive: false, retaliate: true, sense: 18, fur: 'furBoar', call: 'boar_grunt', yields: { raw_meat: 8, leather: 50, animal_fat: 18 }, len: 1.25, height: 0.75, legLen: 0.45, pitch: 1, damage: 9, attackRange: 1.5, cooldown: 1.3 },
  wolf: { hp: 150, walk: 1.8, run: 7.6, radius: 0.45, aggressive: true, sense: 30, fur: 'furWolf', call: 'wolf_howl', yields: { raw_meat: 5, leather: 30, animal_fat: 8 }, len: 1.25, height: 0.8, legLen: 0.6, pitch: 1, damage: 12, attackRange: 1.7, cooldown: 1.2 },
  bear: { hp: 400, walk: 1.4, run: 7.0, radius: 0.8, aggressive: true, sense: 22, fur: 'furBear', call: 'bear_roar', yields: { raw_meat: 15, leather: 80, animal_fat: 30 }, len: 1.9, height: 1.25, legLen: 0.7, pitch: 1, damage: 26, attackRange: 2.3, cooldown: 1.7 },
};

function part(geo, mat, x, y, z, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.castShadow = true;
  parent.add(m);
  return m;
}

function buildModel(kind) {
  const S = SPECIES[kind];
  const fur = MAT[S.fur];
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const body = new THREE.Group();
  root.add(body);
  const L = S.len, H = S.height, leg = S.legLen;
  const legs = [];
  const mkLeg = (x, z, thick, front) => {
    const hip = new THREE.Group();
    hip.position.set(x, leg, z);
    body.add(hip);
    const upper = part(new THREE.CylinderGeometry(thick, thick * 0.75, leg * 0.55, 6).translate(0, -leg * 0.275, 0), fur, 0, 0, 0, hip);
    const knee = new THREE.Group(); knee.position.y = -leg * 0.52; hip.add(knee);
    part(new THREE.CylinderGeometry(thick * 0.7, thick * 0.5, leg * 0.5, 6).translate(0, -leg * 0.25, 0), fur, 0, 0, 0, knee);
    part(new THREE.CylinderGeometry(thick * 0.55, thick * 0.65, 0.07, 6), kind === 'deer' || kind === 'boar' ? MAT.hoof : MAT.nose, 0, -leg * 0.5, 0, knee);
    legs.push({ hip, knee, front });
  };
  if (kind === 'deer') {
    part(new THREE.SphereGeometry(0.5, 12, 8).scale(1.5, 0.75, 0.72), fur, 0, leg + 0.28, 0, body);
    const neck = new THREE.Group(); neck.position.set(L * 0.42, leg + 0.4, 0); body.add(neck);
    part(new THREE.CylinderGeometry(0.11, 0.17, 0.75, 8).translate(0, 0.33, 0), fur, 0, 0, 0, neck).rotation.z = -0.45;
    const head = new THREE.Group(); head.position.set(0.3, 0.68, 0); neck.add(head);
    part(new THREE.SphereGeometry(0.16, 10, 8).scale(1.6, 0.9, 0.85), fur, 0.08, 0, 0, head);
    part(new THREE.SphereGeometry(0.07, 8, 6), MAT.nose, 0.31, -0.03, 0, head);
    for (const s of [-1, 1]) {
      part(new THREE.ConeGeometry(0.05, 0.18, 5).rotateX(s * 0.9), fur, -0.05, 0.14, s * 0.1, head);
      part(new THREE.SphereGeometry(0.025, 5, 4), MAT.eye, 0.15, 0.05, s * 0.1, head);
      // antlers
      const a = part(new THREE.CylinderGeometry(0.015, 0.025, 0.45, 5).translate(0, 0.22, 0), MAT.horn, -0.02, 0.12, s * 0.07, head);
      a.rotation.set(s * 0.4, 0, -0.3);
      const b = part(new THREE.CylinderGeometry(0.01, 0.018, 0.22, 4).translate(0, 0.11, 0), MAT.horn, 0, 0.25, 0, a);
      b.rotation.set(0, 0, 0.8);
    }
    part(new THREE.ConeGeometry(0.06, 0.18, 5).rotateZ(1.9), MAT.white, -L * 0.5, leg + 0.38, 0, body);
    for (const [x, z, f] of [[0.48, 0.17, 1], [0.48, -0.17, 1], [-0.5, 0.17, 0], [-0.5, -0.17, 0]]) mkLeg(x, z, 0.055, f);
    root.userData.head = head;
  } else if (kind === 'boar') {
    part(new THREE.SphereGeometry(0.5, 12, 8).scale(1.3, 0.85, 0.75), fur, 0, leg + 0.22, 0, body);
    part(new THREE.BoxGeometry(0.7, 0.12, 0.08), fur, 0.1, leg + 0.62, 0, body); // bristly ridge
    const head = new THREE.Group(); head.position.set(0.62, leg + 0.18, 0); body.add(head);
    part(new THREE.ConeGeometry(0.26, 0.55, 8).rotateZ(-Math.PI / 2), fur, 0.15, 0, 0, head);
    part(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 8).rotateZ(Math.PI / 2), MAT.nose, 0.43, 0, 0, head);
    for (const s of [-1, 1]) {
      part(new THREE.ConeGeometry(0.06, 0.14, 4), fur, -0.02, 0.22, s * 0.12, head);
      part(new THREE.ConeGeometry(0.02, 0.14, 4).rotateZ(-0.6), MAT.tusk, 0.33, -0.08, s * 0.1, head);
      part(new THREE.SphereGeometry(0.022, 5, 4), MAT.eye, 0.13, 0.1, s * 0.12, head);
    }
    for (const [x, z, f] of [[0.35, 0.18, 1], [0.35, -0.18, 1], [-0.38, 0.18, 0], [-0.38, -0.18, 0]]) mkLeg(x, z, 0.07, f);
    root.userData.head = head;
  } else if (kind === 'wolf') {
    part(new THREE.SphereGeometry(0.45, 12, 8).scale(1.45, 0.72, 0.62), fur, 0, leg + 0.18, 0, body);
    part(new THREE.SphereGeometry(0.33, 10, 8).scale(1, 1, 0.9), fur, 0.38, leg + 0.25, 0, body); // chest ruff
    const head = new THREE.Group(); head.position.set(0.72, leg + 0.42, 0); body.add(head);
    part(new THREE.SphereGeometry(0.17, 10, 8).scale(1.2, 0.95, 0.95), fur, 0, 0, 0, head);
    part(new THREE.ConeGeometry(0.09, 0.32, 7).rotateZ(-Math.PI / 2), fur, 0.25, -0.04, 0, head);
    part(new THREE.SphereGeometry(0.04, 6, 4), MAT.nose, 0.41, -0.03, 0, head);
    for (const s of [-1, 1]) {
      part(new THREE.ConeGeometry(0.06, 0.16, 4), fur, -0.04, 0.17, s * 0.09, head);
      const e = part(new THREE.SphereGeometry(0.025, 5, 4), new THREE.MeshStandardMaterial({ color: 0x221100, emissive: 0x553300, emissiveIntensity: 0.5 }), 0.13, 0.05, s * 0.08, head);
    }
    const tail = part(new THREE.ConeGeometry(0.09, 0.6, 6).rotateZ(Math.PI / 2 + 0.5), fur, -0.78, leg + 0.1, 0, body);
    root.userData.tail = tail;
    for (const [x, z, f] of [[0.42, 0.13, 1], [0.42, -0.13, 1], [-0.42, 0.13, 0], [-0.42, -0.13, 0]]) mkLeg(x, z, 0.05, f);
    root.userData.head = head;
  } else if (kind === 'bear') {
    part(new THREE.SphereGeometry(0.6, 14, 10).scale(1.55, 0.95, 0.95), fur, 0, leg + 0.38, 0, body);
    part(new THREE.SphereGeometry(0.5, 12, 8), fur, 0.5, leg + 0.5, 0, body); // hump
    const head = new THREE.Group(); head.position.set(1.05, leg + 0.45, 0); body.add(head);
    part(new THREE.SphereGeometry(0.3, 12, 8).scale(1.1, 0.95, 1), fur, 0, 0, 0, head);
    part(new THREE.CylinderGeometry(0.11, 0.15, 0.28, 8).rotateZ(-Math.PI / 2), fur, 0.3, -0.06, 0, head);
    part(new THREE.SphereGeometry(0.06, 6, 4), MAT.nose, 0.45, -0.04, 0, head);
    for (const s of [-1, 1]) {
      part(new THREE.SphereGeometry(0.08, 6, 5), fur, -0.05, 0.25, s * 0.18, head);
      part(new THREE.SphereGeometry(0.03, 5, 4), MAT.eye, 0.22, 0.08, s * 0.13, head);
    }
    for (const [x, z, f] of [[0.62, 0.3, 1], [0.62, -0.3, 1], [-0.62, 0.3, 0], [-0.62, -0.3, 0]]) mkLeg(x, z, 0.14, f);
    root.userData.head = head;
  }
  root.userData.body = body;
  root.userData.legs = legs;
  root.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
  return root;
}

class Animal {
  constructor(kind, pos) {
    this.kind = kind;
    this.S = SPECIES[kind];
    this.radius = this.S.radius;
    this.mesh = buildModel(kind);
    G.scene.add(this.mesh);
    this.pos = pos.clone();
    this.home = pos.clone();
    this.yaw = Math.random() * Math.PI * 2; // heading angle (our xz convention)
    this.speed = 0;
    this.reset();
  }
  reset() {
    this.alive = true; this.hp = this.S.hp;
    this.state = 'idle'; this.timer = 1 + Math.random() * 4;
    this.target = null; this.phase = Math.random() * 10; this.attackT = 0; this.callT = 5 + Math.random() * 30;
    this.harvest = null; this.corpseAge = 0; this.extraLoot = [];
    this.mesh.visible = true;
    this.mesh.rotation.set(0, 0, 0);
    this.deathT = 0;
    this.angry = 0;
  }
}

export class Animals {
  constructor() {
    this.list = [];
    const rng = mulberry32(4711);
    const counts = { deer: 16, boar: 12, wolf: 10, bear: 4 };
    for (const [k, n] of Object.entries(counts)) {
      for (let i = 0; i < n; i++) {
        const p = G.nature.randomLandPoint(rng, { minH: 3 });
        this.list.push(new Animal(k, p));
        if (k === 'wolf' && i % 2 === 0 && i + 1 < n) {
          // pack mate nearby
          i++;
          const q = p.clone().add(new THREE.Vector3(3, 0, 2));
          q.y = G.terrain.heightAt(q.x, q.z);
          this.list.push(new Animal(k, q));
        }
      }
    }
    this._sph = [];
  }

  // spheres for ray tests (arrows / melee)
  raySpheres(near, r = 40) {
    const out = this._sph; out.length = 0;
    for (const a of this.list) {
      if (!a.mesh.visible) continue;
      if (Math.abs(a.pos.x - near.x) > r || Math.abs(a.pos.z - near.z) > r) continue;
      const S = a.S;
      const fx = Math.cos(a.yaw), fz = Math.sin(a.yaw);
      if (!a.alive) {
        out.push({ shape: 'sphere', x: a.pos.x, y: a.pos.y + 0.35, z: a.pos.z, r: S.len * 0.5, kind: 'animal', ref: a, corpse: true });
        continue;
      }
      const by = a.pos.y + S.legLen + S.height * 0.25;
      out.push({ shape: 'sphere', x: a.pos.x, y: by, z: a.pos.z, r: S.len * 0.42, kind: 'animal', ref: a });
      out.push({ shape: 'sphere', x: a.pos.x + fx * S.len * 0.38, y: by, z: a.pos.z + fz * S.len * 0.38, r: S.len * 0.3, kind: 'animal', ref: a });
      const hd = S.len * 0.62;
      out.push({ shape: 'sphere', x: a.pos.x + fx * hd, y: by + S.height * 0.2, z: a.pos.z + fz * hd, r: S.len * 0.18, kind: 'animal', ref: a, head: true });
    }
    return out;
  }

  // loud noise (gunshot): prey bolts, predators come to investigate
  noise(pos, radius) {
    for (const a of this.list) {
      if (!a.alive) continue;
      const d = a.pos.distanceTo(pos);
      if (d > radius) continue;
      if (a.S.aggressive) { if (d < radius * 0.5) { a.state = 'chase'; a.timer = 10; a.angry = 6; } }
      else { a.state = 'flee'; a.timer = 6 + Math.random() * 4; }
    }
  }

  attachLoot(a, item) { if (a) a.extraLoot.push(item); }

  damage(a, dmg, point, dir, source) {
    if (!a.alive) return;
    a.hp -= dmg;
    G.fx.blood(point, dir);
    G.audio.play('animal_hurt', { pos: a.pos, pitch: a.kind === 'bear' ? 0.5 : a.kind === 'deer' ? 1.3 : 0.9 });
    if (a.hp <= 0) { this.kill(a); return; }
    if (a.S.aggressive || (a.S.retaliate && Math.random() < 0.6)) {
      a.state = 'chase'; a.timer = 12; a.angry = 10;
      if (a.hp < a.S.hp * 0.25 && a.kind !== 'bear') { a.state = 'flee'; a.timer = 8; }
    } else { a.state = 'flee'; a.timer = 6 + Math.random() * 4; }
  }

  kill(a) {
    a.alive = false;
    a.state = 'dead';
    a.harvest = Object.assign({}, a.S.yields);
    a.corpseAge = 0;
    a.deathT = 0;
    G.audio.play('animal_die', { pos: a.pos, pitch: a.kind === 'bear' ? 0.5 : 1 });
    G.hud.toast(`Killed a ${a.kind}`, 'good');
    G.stats.kills = (G.stats.kills || 0) + 1;
  }

  harvestCorpse(a, tool, point) {
    if (a.alive || !a.harvest) return;
    G.audio.play('flesh', { pos: point });
    G.fx.blood(point);
    if (a.extraLoot.length) { for (const it of a.extraLoot) G.inv.giveItem(it); a.extraLoot = []; }
    const m = tool.flesh;
    for (const k of Object.keys(a.harvest)) {
      const total = a.S.yields[k];
      let n = Math.max(1, Math.round(total * 0.2 * m));
      n = Math.min(n, a.harvest[k]);
      if (n > 0) { a.harvest[k] -= n; G.inv.give(k, n); }
    }
    if (Object.values(a.harvest).every(v => v <= 0)) {
      a.harvest = null;
      a.mesh.visible = false;
      a.respawnT = 120 + Math.random() * 120;
      G.fx.dust(a.pos.clone().setY(a.pos.y + 0.3), 1);
    }
  }

  respawn(a) {
    const P = G.player.pos;
    for (let k = 0; k < 30; k++) {
      const p = G.nature.randomLandPoint(Math.random, { minH: 3 });
      if (p.distanceTo(P) > 80) { a.pos.copy(p); a.home.copy(p); break; }
    }
    a.reset();
  }

  update(dt) {
    const P = G.player;
    const pp = P.pos;
    const night = G.sky.night;
    for (const a of this.list) {
      const S = a.S;
      const dx = pp.x - a.pos.x, dz = pp.z - a.pos.z;
      const dist = Math.hypot(dx, dz);
      if (!a.alive) {
        a.corpseAge += dt;
        if (a.mesh.visible) {
          a.deathT = Math.min(1, a.deathT + dt * 2.5);
          a.mesh.rotation.x = a.deathT * Math.PI / 2 * 0.95;
          if (a.corpseAge > 300) { a.mesh.visible = false; a.respawnT = 60; }
        } else {
          a.respawnT -= dt;
          if (a.respawnT <= 0 && dist > 80) this.respawn(a);
        }
        continue;
      }
      // LOD: far animals update slowly
      if (dist > 160) { a._acc = (a._acc || 0) + dt; if (a._acc < 0.5) continue; }
      const step = dist > 160 ? a._acc : dt; a._acc = 0;

      a.timer -= step;
      a.attackT -= step;
      a.angry = Math.max(0, a.angry - step);
      const sense = S.sense * (P.crouch ? 0.55 : 1) * (night && S.aggressive ? 1.3 : 1) * (P.sprinting ? 1.25 : 1);
      const playerOk = !G.dead && !P.swimming;
      const fire = G.building.nearestFire(pp, 6);

      // state transitions
      if (a.state === 'idle' || a.state === 'wander') {
        if (playerOk && dist < sense) {
          if (S.aggressive && !(fire && a.kind === 'wolf')) { a.state = 'chase'; a.timer = 15; if (Math.random() < 0.6) G.audio.play(a.kind === 'wolf' ? 'wolf_growl' : 'bear_roar', { pos: a.pos }); }
          else if (!S.aggressive) { a.state = 'flee'; a.timer = 5 + Math.random() * 3; if (Math.random() < 0.5) G.audio.play(S.call, { pos: a.pos }); }
        } else if (a.timer <= 0) {
          if (a.state === 'idle') {
            a.state = 'wander'; a.timer = 4 + Math.random() * 7;
            const toHome = Math.atan2(a.home.z - a.pos.z, a.home.x - a.pos.x);
            a.yaw = a.pos.distanceTo(a.home) > 40 ? toHome + (Math.random() - 0.5) : a.yaw + (Math.random() - 0.5) * 2.5;
          } else { a.state = 'idle'; a.timer = 2 + Math.random() * 6; }
        }
      } else if (a.state === 'flee') {
        if (a.timer <= 0 && dist > sense * 1.3) { a.state = 'idle'; a.timer = 3; }
      } else if (a.state === 'chase') {
        if (!playerOk || (dist > sense * 2.2 && a.angry <= 0) || a.timer <= 0 && dist > 12) { a.state = 'wander'; a.timer = 5; a.yaw += Math.PI; }
        if (fire && a.kind === 'wolf' && dist < 9) { a.state = 'flee'; a.timer = 4; }
        if (dist < 25) a.timer = Math.max(a.timer, 3);
      }

      // desired motion
      let speed = 0, want = a.yaw;
      if (a.state === 'wander') speed = S.walk;
      else if (a.state === 'flee') { want = Math.atan2(-dz, -dx); speed = S.run; }
      else if (a.state === 'chase') {
        want = Math.atan2(dz, dx);
        speed = dist > S.attackRange * 0.8 ? S.run : 0;
        if (dist < (S.attackRange || 1.6) && a.attackT <= 0 && Math.abs(pp.y - a.pos.y) < 2) {
          a.attackT = S.cooldown || 1.2;
          a.lunge = 0.3;
          G.audio.play(a.kind === 'wolf' ? 'wolf_bite' : a.kind === 'bear' ? 'bear_swipe' : 'boar_grunt', { pos: a.pos });
          P.damage(S.damage || 8, a.kind, a.kind !== 'boar' ? 0.35 : 0.1);
        }
      }
      // turn smoothly
      let da = want - a.yaw; da = Math.atan2(Math.sin(da), Math.cos(da));
      a.yaw += Math.max(-step * 4, Math.min(step * 4, da));
      a.speed += (speed - a.speed) * Math.min(1, step * 3);

      // move with obstacle & water avoidance
      const fx = Math.cos(a.yaw), fz = Math.sin(a.yaw);
      let nx = a.pos.x + fx * a.speed * step, nz = a.pos.z + fz * a.speed * step;
      const aheadH = G.terrain.heightAt(a.pos.x + fx * 3, a.pos.z + fz * 3);
      if (aheadH < 0.6 || G.terrain.inWaterPond(a.pos.x + fx * 3, a.pos.z + fz * 3)) {
        a.yaw += Math.PI * 0.6 * (Math.random() < 0.5 ? 1 : -1) * Math.min(1, step * 5);
        nx = a.pos.x; nz = a.pos.z;
        if (a.state === 'wander') a.yaw += 0.5;
      }
      const [rx, rz] = G.physics.resolve(nx, nz, S.radius, a.pos.y + 0.3, a.pos.y + S.height + S.legLen);
      if (Math.hypot(rx - nx, rz - nz) > 0.01 && a.speed > 0.5) a.yaw += step * 2.5; // slide around obstacles
      a.pos.x = rx; a.pos.z = rz;
      // don't walk through the player
      if (dist < S.radius + 0.4 && dist > 0.01) { a.pos.x -= dx / dist * (S.radius + 0.4 - dist); a.pos.z -= dz / dist * (S.radius + 0.4 - dist); }
      const g = G.physics.ground(a.pos.x, a.pos.z, 0.3, a.pos.y + 0.6).y;
      a.pos.y += (g - a.pos.y) * Math.min(1, step * 10);

      // calls
      a.callT -= step;
      if (a.callT <= 0) {
        a.callT = 20 + Math.random() * 40;
        if (dist < 90 && (a.kind !== 'wolf' || night || Math.random() < 0.2)) G.audio.play(S.call, { pos: a.pos.clone().setY(a.pos.y + 1), vol: 0.8 });
      }

      // animate
      if (dist < 160) {
        const mesh = a.mesh;
        mesh.position.copy(a.pos);
        mesh.rotation.y = -a.yaw;
        const ud = mesh.userData;
        const gaitSpeed = a.speed;
        a.phase += step * (2 + gaitSpeed * 1.6);
        const amp = Math.min(0.9, 0.12 + gaitSpeed * 0.09);
        for (const l of ud.legs) {
          const ph = a.phase + (l.front ? 0 : Math.PI) + (l.hip.position.z > 0 ? Math.PI * 0.5 : 0);
          l.hip.rotation.z = Math.sin(ph) * amp * (a.speed > 0.1 ? 1 : 0.1);
          l.knee.rotation.z = Math.max(0, -Math.cos(ph)) * amp * 0.9 * (l.front ? -1 : 1);
        }
        ud.body.position.y = Math.abs(Math.sin(a.phase)) * 0.04 * Math.min(1, gaitSpeed / 3);
        // terrain pitch
        const ahead = G.terrain.heightAt(a.pos.x + fx * 0.8, a.pos.z + fz * 0.8) - G.terrain.heightAt(a.pos.x - fx * 0.8, a.pos.z - fz * 0.8);
        ud.body.rotation.z = Math.atan2(ahead, 1.6) * 0.8;
        if (ud.head) ud.head.rotation.z = a.state === 'idle' ? Math.sin(G.time * 0.7 + a.phase) * 0.25 - 0.25 : 0;
        if (a.lunge > 0) { a.lunge -= step; ud.body.position.x = Math.sin((0.3 - a.lunge) / 0.3 * Math.PI) * 0.35; } else ud.body.position.x = 0;
        if (ud.tail) ud.tail.rotation.y = Math.sin(G.time * 6) * 0.2;
      }
    }
  }
}
