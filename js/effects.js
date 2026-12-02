// Particles, dropped items/bags in the world, projectiles (arrows / thrown spears)
import * as THREE from 'three';
import G from './game.js';
import TEX from './textures.js';
import { MAT, mergeGeos } from './models.js';
import { ITEMS, iconFor } from './items.js';

const pVert = `
attribute float size; attribute float alpha; attribute vec3 color;
varying float vA; varying vec3 vC;
uniform float uScale;
void main(){
  vA = alpha; vC = color;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * uScale / max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
}`;
const pFrag = `
uniform sampler2D map; uniform float uLight;
varying float vA; varying vec3 vC;
void main(){
  vec4 t = texture2D(map, gl_PointCoord);
  gl_FragColor = vec4(vC * uLight, t.a * vA);
  if (gl_FragColor.a < 0.01) discard;
  #include <colorspace_fragment>
}`;

class PSys {
  constructor(n, additive, opacity = 1) {
    this.n = n; this.i = 0; this.opacity = opacity;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n); this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.grav = new Float32Array(n); this.drag = new Float32Array(n); this.grow = new Float32Array(n); this.base = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    const mk = (a, s) => { const b = new THREE.BufferAttribute(a, s); b.setUsage(THREE.DynamicDrawUsage); return b; };
    g.setAttribute('position', mk(this.pos, 3)); g.setAttribute('color', mk(this.col, 3));
    g.setAttribute('size', mk(this.size, 1)); g.setAttribute('alpha', mk(this.alpha, 1));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: TEX.soft }, uScale: { value: 400 }, uLight: { value: 1 } },
      vertexShader: pVert, fragmentShader: pFrag, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.additive = additive;
    this.pts = new THREE.Points(g, this.mat);
    this.pts.frustumCulled = false;
    this.pts.renderOrder = 5;
    G.scene.add(this.pts);
  }
  spawn(x, y, z, vx, vy, vz, r, gg, b, size, life, grav = 0, drag = 0, grow = 0) {
    const i = this.i; this.i = (this.i + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = r; this.col[i * 3 + 1] = gg; this.col[i * 3 + 2] = b;
    this.size[i] = this.base[i] = size; this.life[i] = life; this.max[i] = life;
    this.grav[i] = grav; this.drag[i] = drag; this.grow[i] = grow; this.alpha[i] = 1;
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3;
      this.vel[k + 1] -= this.grav[i] * dt;
      const dr = 1 - this.drag[i] * dt;
      this.vel[k] *= dr; this.vel[k + 1] *= dr; this.vel[k + 2] *= dr;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      const t = Math.max(0, this.life[i] / this.max[i]);
      this.alpha[i] = (this.additive ? t : Math.min(1, t * 2, (1 - t) * 6)) * this.opacity;
      this.size[i] = this.base[i] * (1 + this.grow[i] * (1 - t));
    }
    const a = this.geo.attributes;
    a.position.needsUpdate = a.color.needsUpdate = a.size.needsUpdate = a.alpha.needsUpdate = true;
  }
}

export class Effects {
  constructor() {
    this.debris = new PSys(1500, false);
    this.glow = new PSys(1500, true);
    this.smoke = new PSys(600, false, 0.32);
    this.drops = [];
    this.projectiles = [];
    this.iconMats = {};
    this.dropGeo = new THREE.BoxGeometry(0.34, 0.2, 0.34);
    this.bagGeo = new THREE.SphereGeometry(0.35, 10, 8).scale(1, 0.75, 1);
    this.buildArrow();
  }

  buildArrow() {
    const shaft = new THREE.CylinderGeometry(0.008, 0.008, 0.8, 5).rotateX(Math.PI / 2);
    const head = new THREE.ConeGeometry(0.02, 0.07, 6).rotateX(Math.PI / 2).translate(0, 0, 0.43);
    const f1 = new THREE.PlaneGeometry(0.03, 0.12).rotateX(Math.PI / 2).translate(0, 0, -0.34);
    const f2 = new THREE.PlaneGeometry(0.03, 0.12).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(0, 0, -0.34);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(shaft, MAT.woodgrain));
    g.add(new THREE.Mesh(head, MAT.metalDark));
    const fm = new THREE.MeshStandardMaterial({ color: 0xdddddd, side: THREE.DoubleSide });
    g.add(new THREE.Mesh(f1, fm)); g.add(new THREE.Mesh(f2, fm));
    this.arrowProto = g;
    const sp = new THREE.Group();
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 2.2, 6).rotateX(Math.PI / 2), MAT.woodgrain);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.2, 6).rotateX(Math.PI / 2).translate(0, 0, 1.18), MAT.woodgrain);
    sp.add(s, tip);
    this.spearProto = sp;
  }

  // ---------------------------------------------------- particles
  burst(p, o = {}) {
    const sys = o.additive ? this.glow : this.debris;
    const c = o.color || [1, 1, 1];
    const sp = o.speed || 2, spread = o.spread || 0.05;
    for (let i = 0; i < (o.count || 8); i++) {
      const vx = (Math.random() - 0.5) * 2 * sp, vy = Math.random() * sp * 1.2, vz = (Math.random() - 0.5) * 2 * sp;
      const k = 0.8 + Math.random() * 0.4;
      sys.spawn(p.x + (Math.random() - 0.5) * spread, p.y + (Math.random() - 0.5) * spread, p.z + (Math.random() - 0.5) * spread,
        vx, vy, vz, c[0] * k, c[1] * k, c[2] * k, (o.size || 0.08) * (0.6 + Math.random() * 0.8), (o.life || 0.8) * (0.6 + Math.random() * 0.6), o.gravity ?? 9, 1.5);
    }
  }
  dust(p, s = 1) {
    for (let i = 0; i < 8; i++) {
      this.smoke.spawn(p.x + (Math.random() - 0.5) * s, p.y + Math.random() * 0.4, p.z + (Math.random() - 0.5) * s,
        (Math.random() - 0.5) * 1.2, 0.3 + Math.random() * 0.6, (Math.random() - 0.5) * 1.2, 0.45, 0.4, 0.34, 0.9 * s, 1.8 + Math.random(), -0.1, 1.5, 2.5);
    }
  }
  blood(p, dir) {
    for (let i = 0; i < 14; i++) {
      this.debris.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * 3 + (dir ? dir.x * 2 : 0), Math.random() * 2.5, (Math.random() - 0.5) * 3 + (dir ? dir.z * 2 : 0),
        0.45, 0.02, 0.02, 0.06 + Math.random() * 0.05, 0.6 + Math.random() * 0.5, 9, 1);
    }
  }
  splash(p) {
    for (let i = 0; i < 20; i++) this.debris.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.75, 0.85, 0.9, 0.08, 0.7, 10, 0.5);
  }
  fire(p, scale = 1, dt = 0.016) {
    // flames
    const n = Math.max(1, Math.round(60 * dt * scale));
    for (let i = 0; i < n; i++) {
      this.glow.spawn(p.x + (Math.random() - 0.5) * 0.3 * scale, p.y + Math.random() * 0.1, p.z + (Math.random() - 0.5) * 0.3 * scale,
        (Math.random() - 0.5) * 0.3, 0.8 + Math.random() * 0.8 * scale, (Math.random() - 0.5) * 0.3,
        1.0, 0.45 + Math.random() * 0.25, 0.12, 0.35 * scale, 0.35 + Math.random() * 0.3, -0.5, 0.5, -0.6);
    }
    if (Math.random() < 6 * dt * scale) this.glow.spawn(p.x, p.y + 0.3, p.z, (Math.random() - 0.5) * 0.6, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 0.6, 1, 0.6, 0.2, 0.04, 1.5, -0.2, 0.3);
    if (Math.random() < 10 * dt * scale) this.smoke.spawn(p.x, p.y + 0.6 * scale, p.z, (Math.random() - 0.5) * 0.2, 0.7 + Math.random() * 0.4, (Math.random() - 0.5) * 0.2, 0.18, 0.17, 0.16, 0.4 * scale, 3, -0.05, 0.2, 3.5);
  }

  // ---------------------------------------------------- dropped items
  iconMat(id) {
    if (!this.iconMats[id]) {
      const img = new Image();
      const t = new THREE.Texture(img);
      img.onload = () => { t.needsUpdate = true; };
      img.src = iconFor(id);
      t.colorSpace = THREE.SRGBColorSpace;
      const top = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, color: 0xffffff });
      top.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
          vec4 tc = texture2D(map, vMapUv);
          diffuseColor.rgb = mix(vec3(0.42,0.34,0.22), tc.rgb, tc.a);`);
      };
      this.iconMats[id] = [MAT.burlap, MAT.burlap, top, MAT.burlap, top, top];
    }
    return this.iconMats[id];
  }

  dropItem(item, pos, vel) {
    const mesh = new THREE.Mesh(this.dropGeo, this.iconMat(item.id));
    mesh.castShadow = true;
    mesh.position.copy(pos);
    G.scene.add(mesh);
    const d = { kind: 'drop', item, mesh, pos: mesh.position, vel: vel || new THREE.Vector3((Math.random() - 0.5) * 2, 2 + Math.random() * 1.5, (Math.random() - 0.5) * 2), settled: false, age: 0, spin: (Math.random() - 0.5) * 6 };
    d.col = { shape: 'sphere', x: pos.x, y: pos.y, z: pos.z, r: 0.35, solid: false, ray: true, kind: 'drop', ref: d };
    this.drops.push(d);
    return d;
  }

  spawnDrops(pos, items) {
    for (const it of items) {
      const item = it.cond !== undefined || it.qty !== undefined ? G.inv.newItem(it.id, it.qty, it.cond) : it;
      this.dropItem(item, pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5)));
    }
  }

  spawnBag(pos, items, name = 'Backpack') {
    const mesh = new THREE.Mesh(this.bagGeo, MAT.bag);
    mesh.castShadow = true;
    mesh.position.copy(pos);
    G.scene.add(mesh);
    const slots = new Array(36).fill(null);
    items.forEach((it, i) => { if (i < 36) slots[i] = it; });
    const d = { kind: 'bag', container: { name, slots, pos: mesh.position }, mesh, pos: mesh.position, vel: new THREE.Vector3(0, 1, 0), settled: false, age: 0, spin: 0, bag: true };
    d.col = { shape: 'sphere', x: pos.x, y: pos.y, z: pos.z, r: 0.5, solid: false, ray: true, kind: 'bag', ref: d };
    this.drops.push(d);
    return d;
  }

  removeDrop(d) {
    G.scene.remove(d.mesh);
    if (d.col._cells) G.physics.remove(d.col);
    const i = this.drops.indexOf(d); if (i >= 0) this.drops.splice(i, 1);
  }

  pickDrop(d) {
    if (d.bag) { G.ui.openLoot(d.container, () => { if (d.container.slots.every(s => !s)) this.removeDrop(d); }); return; }
    const left = G.inv.giveItem(d.item);
    if (left <= 0) this.removeDrop(d);
    G.audio.play('pickup');
  }

  // ---------------------------------------------------- projectiles
  muzzle(pos, dir) {
    if (!this.flashLight) { this.flashLight = new THREE.PointLight(0xffb060, 0, 14, 2); G.scene.add(this.flashLight); }
    this.flashLight.position.copy(pos); this.flashLight.intensity = 60; this.flashT = 0.06;
    for (let i = 0; i < 6; i++) this.glow.spawn(pos.x + dir.x * 0.1 * i, pos.y + dir.y * 0.1 * i, pos.z + dir.z * 0.1 * i, dir.x * 2, dir.y * 2, dir.z * 2, 1, 0.75, 0.35, 0.18 - i * 0.02, 0.06, 0, 0);
    for (let i = 0; i < 4; i++) this.smoke.spawn(pos.x, pos.y, pos.z, dir.x * 1.5 + (Math.random() - 0.5) * 0.4, 0.3 + Math.random() * 0.3, dir.z * 1.5 + (Math.random() - 0.5) * 0.4, 0.6, 0.6, 0.6, 0.25, 1.2, -0.1, 1.5, 3);
  }

  fire_projectile(kind, origin, dir, speed, damage, item) {
    if (kind === 'bullet') {
      if (!this.tracerGeo) {
        this.tracerGeo = new THREE.BoxGeometry(0.012, 0.012, 1.6).translate(0, 0, -0.8);
        this.tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
      }
      const mesh = new THREE.Mesh(this.tracerGeo, this.tracerMat);
      mesh.position.copy(origin); mesh.lookAt(origin.clone().add(dir));
      G.scene.add(mesh);
      const p = { kind, mesh, pos: origin.clone(), vel: dir.clone().multiplyScalar(speed), damage, item: null, age: 0, stuck: false };
      this.projectiles.push(p);
      return p;
    }
    const mesh = (kind === 'spear' ? this.spearProto : this.arrowProto).clone();
    mesh.position.copy(origin);
    mesh.traverse(o => { if (o.isMesh) o.castShadow = true; });
    G.scene.add(mesh);
    const p = { kind, mesh, pos: origin.clone(), vel: dir.clone().multiplyScalar(speed), damage, item, age: 0, stuck: false };
    mesh.lookAt(origin.clone().add(dir));
    this.projectiles.push(p);
    return p;
  }

  update(dt) {
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flashLight.intensity = 0; }
    this.debris.update(dt); this.glow.update(dt); this.smoke.update(dt);
    const light = G.sky ? 0.12 + G.sky.daylight * 0.88 : 1;
    this.debris.mat.uniforms.uLight.value = light;
    this.smoke.mat.uniforms.uLight.value = light;
    const sc = G.renderer.domElement.height * 0.5 / Math.tan(THREE.MathUtils.degToRad(G.camera.fov / 2));
    this.debris.mat.uniforms.uScale.value = this.glow.mat.uniforms.uScale.value = this.smoke.mat.uniforms.uScale.value = sc;

    // drops
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      if (!d.settled) {
        d.vel.y -= 14 * dt;
        d.pos.addScaledVector(d.vel, dt);
        d.mesh.rotation.y += d.spin * dt;
        const g = G.physics.ground(d.pos.x, d.pos.z, 0.1, d.pos.y + 0.4).y;
        const off = d.bag ? 0.25 : 0.1;
        if (d.pos.y < g + off) {
          d.pos.y = g + off;
          if (Math.abs(d.vel.y) < 1.5) { d.settled = true; d.vel.set(0, 0, 0); }
          else { d.vel.y *= -0.3; d.vel.x *= 0.5; d.vel.z *= 0.5; }
        }
        if (d.pos.y < -0.5 && G.terrain.heightAt(d.pos.x, d.pos.z) < -0.5) { d.vel.multiplyScalar(0.9); }
        d.col.x = d.pos.x; d.col.y = d.pos.y; d.col.z = d.pos.z;
        if (d.settled) G.physics.add(d.col);
      }
      if (!d.bag && d.age > 600) this.removeDrop(d);
      if (d.bag && d.age > 1800) this.removeDrop(d);
    }

    // projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;
      if (p.stuck) continue;
      const prev = p.pos.clone();
      p.vel.y -= 9.81 * dt * (p.kind === 'spear' ? 1.2 : p.kind === 'bullet' ? 0.5 : 0.85);
      p.vel.multiplyScalar(1 - 0.02 * dt);
      const step = p.vel.clone().multiplyScalar(dt);
      const len = step.length();
      const dir = step.clone().normalize();
      const hit = G.physics.raycast(prev, dir, len, { extra: G.animals.raySpheres(prev, 60), filter: c => c.solid || c.kind === 'animal' });
      if (hit) {
        p.pos.copy(hit.point);
        this.onProjectileHit(p, hit, dir);
        if (!p.stuck) { G.scene.remove(p.mesh); this.projectiles.splice(i, 1); }
        continue;
      }
      p.pos.add(step);
      p.mesh.position.copy(p.pos);
      p.mesh.lookAt(p.pos.clone().add(p.vel));
      if (p.pos.y < -20 || p.age > (p.kind === 'bullet' ? 2.5 : 12)) { G.scene.remove(p.mesh); this.projectiles.splice(i, 1); }
      // water splash
      if (prev.y > 0 && p.pos.y <= 0) { this.splash(p.pos); G.audio.play('splash', { pos: p.pos, vol: 0.4 }); }
    }
  }

  onProjectileHit(p, hit, dir) {
    const c = hit.col;
    if (c && c.kind === 'animal') {
      const headshot = !!c.head;
      G.animals.damage(c.ref, p.damage * (headshot ? 1.5 : 1), hit.point, dir, 'player');
      G.hud.hitMarker(headshot);
      G.audio.play('flesh', { pos: hit.point });
      if (!p.item) return;
      // arrow may survive on the corpse
      if (Math.random() < 0.5) G.animals.attachLoot(c.ref, p.item.id === 'wooden_spear' ? p.item : G.inv.newItem(p.item.id, 1));
      else if (p.item.id === 'wooden_spear') G.animals.attachLoot(c.ref, p.item);
      return;
    }
    if (c && c.kind === 'barrel') G.nature.hitBarrel(c.ref, p.damage * 0.5, hit.point);
    if (c && c.kind === 'crate') G.nature.hitCrate(c.ref, p.damage * 0.3, hit.point);
    if (p.kind === 'bullet') {
      const hard = !c || c.kind === 'node' || c.kind === 'boulder' || c.kind === 'barrel' || (c.kind === 'piece' && c.ref.tier !== 'wood' && c.ref.tier !== 'twig');
      G.audio.play(hard ? 'ricochet' : 'arrow_hit', { pos: hit.point, vol: 0.7 });
      G.fx.burst(hit.point, { count: 8, color: hit.terrain ? [0.45, 0.38, 0.28] : [0.55, 0.52, 0.48], speed: 3, size: 0.05, life: 0.6 });
      if (hard) G.fx.burst(hit.point, { count: 6, color: [1, 0.8, 0.4], speed: 6, size: 0.03, life: 0.2, additive: true });
      G.fx.dust(hit.point, 0.25);
      return;
    }
    G.audio.play('arrow_hit', { pos: hit.point });
    G.fx.burst(hit.point, { count: 5, color: [0.5, 0.45, 0.35], speed: 2, size: 0.05, life: 0.5 });
    const survive = p.item.id === 'wooden_spear' || Math.random() < 0.7;
    if (!survive) return;
    // stick into the surface; becomes a pickup
    p.stuck = true;
    const back = p.kind === 'spear' ? 0.9 : 0.3;
    p.mesh.position.copy(hit.point).addScaledVector(dir, -back + 0.15);
    p.mesh.lookAt(hit.point.clone().add(dir));
    const d = { kind: 'drop', item: p.item.id === 'wooden_spear' ? p.item : G.inv.newItem(p.item.id, 1), mesh: p.mesh, pos: p.mesh.position, vel: new THREE.Vector3(), settled: true, age: 0, spin: 0, projectile: p };
    d.col = { shape: 'sphere', x: p.mesh.position.x, y: p.mesh.position.y, z: p.mesh.position.z, r: p.kind === 'spear' ? 0.6 : 0.3, solid: false, ray: true, kind: 'drop', ref: d };
    G.physics.add(d.col);
    this.drops.push(d);
    const i = this.projectiles.indexOf(p); if (i >= 0) this.projectiles.splice(i, 1);
  }
}
