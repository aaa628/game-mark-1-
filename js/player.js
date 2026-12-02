// First-person player: input, movement & collision, vitals, interaction, tool use, combat
import * as THREE from 'three';
import G from './game.js';
import { ITEMS } from './items.js';
import { PIECES, PLAN_ORDER } from './building.js';
import { ponds, SEA } from './terrain.js';
import { clamp, lerp } from './noise.js';

const UP = new THREE.Vector3(0, 1, 0);
const PLAN_ICONS = { foundation: '⬛', tri_foundation: '◣', wall: '▮', doorway: '⊓', door: '🚪', floor: '▭', tri_floor: '◤', stairs: '⫽' };

export class Player {
  constructor() {
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.onGround = false; this.crouch = false; this.sprinting = false; this.swimming = false;
    this.eyeH = 1.62;
    this.slot = 0;
    this.keys = {};
    this.lmb = false; this.rmb = false;
    this.health = 60; this.hunger = 40; this.thirst = 40; this.warmth = 100;
    this.temp = 20; this.wet = 0; this.bleeding = 0; this.poison = 0; this.oxygen = 100;
    this.comfort = false; this.nearFire = false;
    this.swingT = -1; this.swingDur = 0.7; this.hitDone = true;
    this.bowDraw = 0; this.bowCool = 0; this.useT = -1; this.useItem = null;
    this.stepAcc = 0; this.shakeAmt = 0;
    this.mdx = 0; this.mdy = 0;
    this.lastFall = 0;
    this.wakeT = 0;
    this.camUnderwater = false;
    this.torchLight = new THREE.PointLight(0xffa155, 0, 24, 2);
    G.scene.add(this.torchLight);
    this.ray = { o: new THREE.Vector3(), d: new THREE.Vector3() };
    this.bindInput();
  }

  // ------------------------------------------------------------------ input
  bindInput() {
    const canvas = G.renderer.domElement;
    document.addEventListener('keydown', (e) => {
      if (!G.started) return;
      if (e.code === 'Tab') { e.preventDefault(); if (!G.dead && !G.paused) G.ui.toggle(); return; }
      if (G.invOpen) {
        if (e.code === 'Escape' || e.code === 'KeyE') G.ui.close();
        return;
      }
      if (G.paused || G.dead) return;
      this.keys[e.code] = true;
      if (e.code.startsWith('Digit')) {
        const n = +e.code.slice(5);
        if (n >= 1 && n <= 6) this.select(n - 1);
      }
      if (e.code === 'KeyE') this.interact();
      if (e.code === 'KeyR') { const hd = this.heldDef(); if (hd && hd.gun) this.reload(); else { G.building.rot++; G.audio.play('ui'); } }
      if (e.code === 'KeyM') G.map && G.map.toggle();
      if (e.code === 'KeyJ') G.journal && G.journal.toggle();
      if (e.code === 'Space') e.preventDefault();
    });
    document.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    canvas.addEventListener('mousedown', (e) => {
      if (!G.started || G.dead || G.invOpen) return;
      if (!document.pointerLockElement) { G.requestLock(); return; }
      if (e.button === 0) { this.lmb = true; this.onPrimary(); }
      if (e.button === 2) { this.rmb = true; this.onSecondary(); }
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.lmb = false;
      if (e.button === 2) { this.rmb = false; this.onSecondaryUp(); }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas) return;
      if (G.hud.radial) { G.hud.radialMove(e.movementX, e.movementY); return; }
      const s = 0.0022 * G.settings.sensitivity * (this.bowDraw > 0.5 ? 0.6 : 1);
      this.yaw -= e.movementX * s;
      this.pitch = clamp(this.pitch - e.movementY * s, -1.55, 1.55);
      this.mdx += e.movementX; this.mdy += e.movementY;
    });
    document.addEventListener('wheel', (e) => {
      if (!G.started || G.invOpen || G.paused || G.dead || G.hud.radial) return;
      this.select((this.slot + (e.deltaY > 0 ? 1 : 5)) % 6);
    }, { passive: true });
  }

  select(i) {
    if (this.slot === i) return;
    this.slot = i;
    this.cancelActions();
    G.audio.play('ui');
    G.hud.refreshHotbar();
    G.vm.refresh(true);
    G.building.hidePreview();
  }
  cancelActions() {
    this.swingT = -1; this.hitDone = true; this.bowDraw = 0; this.useT = -1; this.aiming = false;
    if (G.hud.radial) G.hud.closeRadial(false);
  }

  held() { return G.inv.hotbar.slots[this.slot]; }
  heldDef() { const h = this.held(); return h ? ITEMS[h.id] : null; }

  eye() { return G.camera.position; }
  forward() { return new THREE.Vector3(0, 0, -1).applyQuaternion(G.camera.quaternion); }

  // ------------------------------------------------------------------ actions
  onPrimary() {
    const it = this.held(), d = this.heldDef();
    if (!it) return; // bare-hand punches are handled while LMB is held (updateActions)
    if (d.plan) { G.building.placePending(); return; }
    if (d.deploy) {
      if (G.building.placeDeploy(it)) { it.qty--; if (it.qty <= 0) G.inv.hotbar.slots[this.slot] = null; G.inv.changed(); }
      return;
    }
    if (d.gun) { if (d.id !== 'eoka') this.fireGun(); return; }
    if (d.bow) { this.fireBow(); return; }
    if (d.throwable && this.aiming) { this.throwSpear(); return; }
    if (d.food || d.med) { this.startUse(it); return; }
    if (d.wear) { G.ui.quickUse('hotbar', this.slot); return; }
  }

  onSecondary() {
    const d = this.heldDef();
    if (!d) return;
    if (d.plan) {
      const opts = PLAN_ORDER.map(t => {
        const cost = G.building.costOf(t);
        return { label: PIECES[t].name, icon: PLAN_ICONS[t], sub: G.building.costText(cost), type: t };
      });
      G.hud.openRadial('Building Plan', opts, (o) => { G.building.planType = o.type; G.building.rot = 0; });
      return;
    }
    if (d.hammer) {
      const t = G.building.hammerTarget(this.eye(), this.forward());
      if (t) G.building.hammerWheel(t);
      else G.hud.toast('Aim at a structure to upgrade it', 'warn');
      return;
    }
    if (d.bow) {
      if (G.inv.count('arrow') <= 0) { G.hud.toast('No arrows', 'warn'); G.audio.play('error'); return; }
      this.aiming = true;
      G.audio.play('bow_draw');
      return;
    }
    if (d.throwable) { this.aiming = true; return; }
    if (d.gun) { this.aiming = true; return; }
  }
  onSecondaryUp() {
    if (G.hud.radial) G.hud.closeRadial(true);
    this.aiming = false;
  }

  startSwing(tool) {
    if (this.swingT >= 0) return;
    this.swingT = 0; this.swingDur = tool.swing; this.hitFrac = tool.hit; this.hitDone = false;
    this.swingTool = tool;
    G.vm.swing(tool.swing);
    G.audio.play('swing', { pitch: 0.9 + Math.random() * 0.2, delay: tool.swing * tool.hit * 0.6 });
  }

  startUse(it) {
    if (this.useT >= 0) return;
    this.useT = 0; this.useItem = it;
    G.vm.use(1.0);
  }

  consume(it) {
    const d = ITEMS[it.id];
    if (d.food) {
      const f = d.food;
      if (f.hunger > 0 && this.hunger > 98 && f.thirst <= 0) { G.hud.toast("You're full", 'warn'); return false; }
      this.hunger = clamp(this.hunger + f.hunger, 0, 100);
      this.thirst = clamp(this.thirst + f.thirst, 0, 100);
      if (f.health > 0) this.health = clamp(this.health + f.health, 0, 100);
      if (it.id === 'raw_meat') { this.poison += 12; G.hud.toast('Raw meat made you sick', 'warn'); }
      if (it.id === 'cooked_meat') G.stats.ateCooked = true;
      G.audio.play(it.id === 'water_bottle' ? 'drink' : 'eat');
      return true;
    }
    if (d.med) {
      this.health = clamp(this.health + d.med.heal, 0, 100);
      if (d.med.bleed) this.bleeding = 0;
      G.audio.play('bandage');
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ guns
  reload() {
    const it = this.held(), d = this.heldDef();
    if (!d || !d.gun || this.reloadT > 0) return;
    const g = d.gun;
    if ((it.mag || 0) >= g.mag) return;
    if (G.inv.count(g.ammo) <= 0) { G.hud.toast(`No ${ITEMS[g.ammo].name}`, 'warn'); G.audio.play('dry_fire'); return; }
    this.reloadT = g.reload; this.reloadItem = it;
    G.vm.reload(g.reload);
    G.audio.play('reload', { len: g.reload });
  }
  finishReload() {
    const it = this.reloadItem, d = it && ITEMS[it.id];
    this.reloadItem = null;
    if (!d || it !== this.held()) return;
    const need = d.gun.mag - (it.mag || 0);
    const n = Math.min(need, G.inv.count(d.gun.ammo));
    if (n > 0 && G.inv.take(d.gun.ammo, n)) it.mag = (it.mag || 0) + n;
    G.hud.refreshHotbar();
  }
  fireGun() {
    const it = this.held(), d = this.heldDef();
    if (!d || !d.gun || this.gunCool > 0 || this.reloadT > 0) return false;
    const g = d.gun;
    if (!(it.mag > 0)) { G.audio.play('dry_fire'); this.gunCool = 0.3; if (G.inv.count(g.ammo) > 0) this.reload(); else G.hud.toast(`No ${ITEMS[g.ammo].name}`, 'warn'); return false; }
    it.mag--;
    this.gunCool = g.rate;
    const fwd = this.forward();
    const cam = G.camera;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const moving = Math.min(1, (this.speed2d || 0) / 4);
    const spread = g.spread * (this.aiming ? 0.5 : 1.2) * (1 + moving * 1.5) * (this.onGround ? 1 : 2.5);
    const muzzle = this.eye().clone().addScaledVector(fwd, 0.6).addScaledVector(right, this.aiming ? 0 : 0.12).addScaledVector(up, -0.06);
    for (let i = 0; i < g.pellets; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
      const dir = fwd.clone().addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      G.fx.fire_projectile(g.arrow ? 'arrow' : 'bullet', this.eye().clone().addScaledVector(dir, 0.4), dir, g.speed, g.damage, g.arrow ? G.inv.newItem('arrow', 1) : null);
    }
    G.audio.play(g.sound);
    if (!g.arrow) G.fx.muzzle(muzzle, fwd);
    G.vm.fire(g.recoil);
    this.pitch = Math.min(1.5, this.pitch + g.recoil * (this.aiming ? 0.6 : 1));
    this.yaw += (Math.random() - 0.5) * g.recoil * 0.5;
    this.shake(g.recoil * 2.5);
    G.animals.noise(this.pos, g.arrow ? 20 : 90);
    this.wear(1);
    G.hud.refreshHotbar();
    G.stats.shots = (G.stats.shots || 0) + 1;
    return true;
  }

  fireBow() {
    if (!this.aiming || this.bowDraw < 0.3 || this.bowCool > 0) return;
    if (!G.inv.take('arrow', 1)) { G.hud.toast('No arrows', 'warn'); return; }
    const p = this.bowDraw;
    const dir = this.forward();
    const o = this.eye().clone().addScaledVector(dir, 0.5);
    G.fx.fire_projectile('arrow', o, dir, 22 + 38 * p, 18 + 32 * p, G.inv.newItem('arrow', 1));
    G.audio.play('bow_release');
    this.bowDraw = 0; this.bowCool = 0.5;
    this.wear(1);
    G.vm.fireBow();
    if (G.inv.count('arrow') <= 0) this.aiming = false;
  }

  throwSpear() {
    const it = this.held();
    const dir = this.forward();
    const o = this.eye().clone().addScaledVector(dir, 0.6);
    G.inv.hotbar.slots[this.slot] = null;
    G.fx.fire_projectile('spear', o, dir.clone().add(new THREE.Vector3(0, 0.04, 0)).normalize(), 26, 55, it);
    G.audio.play('throw');
    this.aiming = false;
    G.inv.changed();
  }

  wear(n) {
    const it = this.held();
    if (!it || it.cond === undefined) return;
    it.cond -= n;
    if (it.cond <= 0) {
      G.hud.toast(`${ITEMS[it.id].name} broke!`, 'warn');
      G.audio.play('wood_break', { vol: 0.5 });
      G.inv.hotbar.slots[this.slot] = null;
      G.inv.changed();
    } else G.hud.refreshHotbar();
  }

  performHit() {
    const tool = this.swingTool;
    const o = this.eye(), d = this.forward();
    const hit = G.physics.raycast(o, d, tool.range || 1.8, { extra: G.animals.raySpheres(o, 8), filter: c => c.solid });
    if (!hit) return;
    const c = hit.col;
    const p = hit.point;
    const def = this.heldDef();
    const isHammer = def && def.hammer;
    if (!c) {
      // terrain
      const surf = G.terrain.surfaceAt(p.x, p.z);
      G.audio.play(surf === 'rock' ? 'stone_hit' : 'step_dirt', { pos: p, vol: 1.5 });
      G.fx.burst(p, { count: 6, color: surf === 'sand' ? [0.75, 0.68, 0.5] : [0.4, 0.32, 0.22], speed: 2, size: 0.06 });
      return;
    }
    let used = true;
    switch (c.kind) {
      case 'tree': if (!isHammer) G.nature.hitTree(c.ref, p, tool); else G.audio.play('chop', { pos: p }); break;
      case 'node': if (!isHammer) G.nature.hitNode(c.ref, p, tool); else G.audio.play('stone_hit', { pos: p }); break;
      case 'boulder':
        G.audio.play('stone_hit', { pos: p, pitch: 0.8 });
        G.fx.burst(p, { count: 5, color: [1, 0.8, 0.4], speed: 4, size: 0.04, life: 0.25, additive: true });
        if (!this._bhint) { this._bhint = true; G.hud.toast('Too big to mine - look for smaller ore nodes', 'warn'); }
        break;
      case 'barrel': G.nature.hitBarrel(c.ref, tool.damage, p); break;
      case 'crate': G.nature.hitCrate(c.ref, tool.damage, p); break;
      case 'junk': G.audio.play('barrel_hit', { pos: p, pitch: 0.7 }); break;
      case 'animal':
        if (c.ref.alive) {
          G.animals.damage(c.ref, tool.damage * (c.head ? 1.4 : 1), p, d, 'player');
          G.hud.hitMarker(c.head);
          G.audio.play('flesh', { pos: p });
        } else G.animals.harvestCorpse(c.ref, tool, p);
        break;
      case 'piece':
        if (isHammer) G.building.repair(c.ref);
        else G.audio.play(c.ref.tier === 'stone' ? 'stone_hit' : c.ref.tier === 'metal' ? 'barrel_hit' : 'chop', { pos: p });
        break;
      case 'deploy': G.audio.play('chop', { pos: p, pitch: 1.2 }); break;
      default: used = false;
    }
    if (used && !isHammer) this.wear(1);
  }

  interactTarget() {
    const o = this.eye(), d = this.forward();
    const hit = G.physics.raycast(o, d, 3.2, { extra: G.animals.raySpheres(o, 6) });
    // water check
    let water = null;
    if (d.y < -0.05) {
      const levels = [{ level: SEA, fresh: false }].concat(ponds.map(p => ({ level: p.level, fresh: true, pond: p })));
      for (const L of levels) {
        const t = (L.level - o.y) / d.y;
        if (t > 0 && t < 3.2 && (!hit || t < hit.t)) {
          const x = o.x + d.x * t, z = o.z + d.z * t;
          if (L.pond ? Math.hypot(x - L.pond.x, z - L.pond.z) < L.pond.r : G.terrain.heightAt(x, z) < L.level) {
            if (G.terrain.heightAt(x, z) < L.level) water = L;
          }
        }
      }
    }
    if (water) return { water };
    if (!hit || !hit.col) return null;
    return { col: hit.col, hit };
  }

  describeTarget(t) {
    if (!t) return null;
    if (t.water) return t.water.fresh ? 'Drink fresh water' : 'Drink salt water';
    const c = t.col;
    switch (c.kind) {
      case 'hemp': return 'Pick up Hemp';
      case 'mushroom': return 'Pick up Mushroom';
      case 'berry': return 'Pick Berries';
      case 'drop': return `Pick up ${ITEMS[c.ref.item.id].name}${c.ref.item.qty > 1 ? ' x' + c.ref.item.qty : ''}`;
      case 'bag': return 'Open ' + c.ref.container.name;
      case 'crate': return c.ref.military ? 'Open Military Crate' : 'Open Wooden Crate';
      case 'deploy': {
        const d = c.ref;
        if (d.type === 'sleeping_bag') return null;
        if (d.type === 'workbench') return 'Use Workbench';
        return 'Open ' + ITEMS[d.type].name;
      }
      case 'piece': if (PIECES[c.ref.type].door) return c.ref.target ? 'Close Door' : 'Open Door'; return null;
    }
    return null;
  }

  interact() {
    if (G.hud.radial) return;
    const t = this.interactTarget();
    if (!t) return;
    if (t.water) {
      if (t.water.fresh) { this.thirst = clamp(this.thirst + 12, 0, 100); G.audio.play('drink'); }
      else { this.thirst = clamp(this.thirst - 4, 0, 100); this.hunger = clamp(this.hunger - 1, 0, 100); G.audio.play('drink'); G.hud.toast('Salt water makes you thirstier!', 'warn'); }
      return;
    }
    const c = t.col;
    switch (c.kind) {
      case 'hemp': G.nature.pickHemp(c.ref); break;
      case 'mushroom': G.nature.pickMush(c.ref); break;
      case 'berry': G.nature.pickBerry(c.ref); break;
      case 'drop': G.fx.pickDrop(c.ref); break;
      case 'bag': G.fx.pickDrop(c.ref); break;
      case 'crate': { const cr = c.ref; G.ui.openLoot(cr.container, () => cr.military ? G.monument.closed(cr) : G.nature.crateClosed(cr)); break; }
      case 'deploy': if (c.ref.container) G.ui.openLoot(c.ref.container); else if (c.ref.type === 'workbench') G.ui.open(); break;
      case 'piece': if (PIECES[c.ref.type].door) G.building.toggleDoor(c.ref); break;
    }
  }

  // ------------------------------------------------------------------ damage / death
  damage(amount, cause, bleedChance = 0) {
    if (G.dead) return;
    amount *= 1 - G.inv.armor();
    this.health -= amount;
    G.hud.damageFlash(amount);
    G.audio.play('hurt');
    this.shake(Math.min(0.6, amount / 30));
    if (Math.random() < bleedChance) this.bleeding = Math.min(40, this.bleeding + amount * 0.8);
    if (this.health <= 0) this.die(cause);
  }
  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); }

  die(cause) {
    if (G.dead) return;
    G.dead = true;
    this.health = 0;
    G.audio.play('death');
    G.ui.close();
    G.hud.closeRadial(false);
    document.exitPointerLock && document.exitPointerLock();
    G.inv.dropAllToBag(this.pos.clone().add(new THREE.Vector3(0, 0.6, 0)));
    G.crafting.queue.length = 0; G.hud.refreshQueue();
    const causes = { wolf: 'Killed by a wolf', bear: 'Mauled by a bear', boar: 'Gored by a boar', cold: 'Froze to death', hunger: 'Starved to death', thirst: 'Died of dehydration', bleed: 'Bled out', fall: 'Fell to your death', drown: 'Drowned', fire: 'Burned to death', poison: 'Died of food poisoning' };
    const bags = G.building.sleepingBags().map(b => ({ b, dist: b.pos.distanceTo(this.pos) }));
    setTimeout(() => G.hud.showDeath(causes[cause] || 'You died', bags), 1200);
  }

  respawn(bag) {
    G.hud.hideDeath();
    G.dead = false;
    this.health = 60; this.hunger = 40; this.thirst = 40; this.warmth = 100; this.wet = 0; this.bleeding = 0; this.poison = 0; this.oxygen = 100;
    this.vel.set(0, 0, 0);
    if (bag) {
      this.pos.copy(bag.b.pos).add(new THREE.Vector3(0, 0.3, 0));
    } else {
      const s = G.terrain.findBeachSpawn();
      this.pos.set(s.x, G.terrain.heightAt(s.x, s.z) + 0.1, s.z);
      this.yaw = -s.yaw - Math.PI / 2;
    }
    this.pitch = 0;
    this.slot = 0;
    G.inv.hotbar.slots[0] = G.inv.newItem('rock');
    G.inv.hotbar.slots[1] = G.inv.newItem('torch');
    G.inv.changed();
    this.wakeT = 0;
    G.requestLock();
  }

  nearFreshWater() {
    for (const p of ponds) if (Math.hypot(this.pos.x - p.x, this.pos.z - p.z) < p.r + 3) return true;
    return false;
  }

  waterLevelAt(x, z) {
    const p = G.terrain.inWaterPond(x, z);
    if (p) return p.level;
    return SEA;
  }

  // ------------------------------------------------------------------ per frame
  update(dt) {
    if (G.dead) { this.updateCamera(dt); return; }
    this.move(dt);
    this.updateVitals(dt);
    this.updateActions(dt);
    this.updateCamera(dt);
    this.updateTorch(dt);
    this.updatePrompt();
  }

  move(dt) {
    const k = this.keys;
    const locked = !!document.pointerLockElement && !G.invOpen;
    const fwd = locked ? (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0) : 0;
    const str = locked ? (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0) : 0;
    this.crouch = locked && (k.KeyC || k.ControlLeft);
    const wl = this.waterLevelAt(this.pos.x, this.pos.z);
    const depth = wl - this.pos.y;
    this.swimming = depth > 1.25;
    this.sprinting = locked && k.ShiftLeft && fwd > 0 && !this.crouch && !this.swimming && this.bowDraw <= 0;
    const speed = this.swimming ? 2.6 : this.crouch ? 1.7 : this.sprinting ? 6.6 : 3.8;
    const slow = depth > 0.4 && !this.swimming ? 0.7 : 1;
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    let wx = -sy * fwd + cy * str, wz = -cy * fwd - sy * str;
    const wl2 = Math.hypot(wx, wz);
    if (wl2 > 0) { wx = wx / wl2 * speed * slow; wz = wz / wl2 * speed * slow; }
    const acc = this.onGround || this.swimming ? 12 : 2.5;
    this.vel.x += (wx - this.vel.x) * Math.min(1, acc * dt);
    this.vel.z += (wz - this.vel.z) * Math.min(1, acc * dt);

    if (this.swimming) {
      const target = wl - 1.45;
      this.vel.y += ((target - this.pos.y) * 3 - this.vel.y) * Math.min(1, dt * 3);
      if (locked && k.Space) this.vel.y = 2;
      if (this.crouch) this.vel.y = -2.2;
      this._swimT = (this._swimT || 0) + dt * Math.hypot(this.vel.x, this.vel.z);
      if (this._swimT > 2.2) { this._swimT = 0; G.audio.play('swim', { vol: 0.7 }); }
    } else {
      this.vel.y -= 16 * dt;
      if (locked && k.Space && this.onGround && !this.crouch) {
        this.vel.y = 6.0; this.onGround = false; G.audio.play('jump');
      }
    }

    const height = this.crouch ? 1.15 : 1.8;
    const r = 0.32, stepH = 0.55;
    const steps = Math.max(1, Math.ceil(Math.hypot(this.vel.x, this.vel.z) * dt / 0.25));
    const prevX = this.pos.x, prevZ = this.pos.z;
    for (let s = 0; s < steps; s++) {
      const nx = this.pos.x + this.vel.x * dt / steps, nz = this.pos.z + this.vel.z * dt / steps;
      const [rx, rz] = G.physics.resolve(nx, nz, r, this.pos.y + (this.onGround ? stepH : 0.25), this.pos.y + height);
      this.pos.x = rx; this.pos.z = rz;
    }
    // world bounds
    const R = Math.hypot(this.pos.x, this.pos.z);
    if (R > 390) { this.pos.x *= 390 / R; this.pos.z *= 390 / R; }

    let ny = this.pos.y + this.vel.y * dt;
    if (this.vel.y > 0) {
      const ceil = G.physics.ceiling(this.pos.x, this.pos.z, r, this.pos.y + height - 0.2, ny + height + 0.05);
      if (ceil < ny + height) { ny = ceil - height; this.vel.y = 0; }
    }
    const gnd = G.physics.ground(this.pos.x, this.pos.z, r, Math.max(this.pos.y, ny) + (this.onGround ? stepH : 0.3));
    const wasGround = this.onGround;
    if (ny <= gnd.y) {
      if (!wasGround && this.vel.y < -11) {
        const dmg = (Math.abs(this.vel.y) - 11) * 6;
        this.damage(dmg, 'fall');
        G.audio.play('land');
      } else if (!wasGround && this.vel.y < -4) G.audio.play('land', { vol: 0.5 });
      ny = gnd.y; this.vel.y = 0; this.onGround = true;
    } else if (wasGround && this.vel.y <= 0 && ny - gnd.y < 0.4 && !this.swimming) {
      ny = gnd.y; this.vel.y = 0; this.onGround = true;
    } else this.onGround = false;
    if (this.swimming) this.onGround = false;
    this.pos.y = ny;
    this.groundCol = this.onGround ? gnd.col : null;

    // footsteps
    const moved = Math.hypot(this.pos.x - prevX, this.pos.z - prevZ);
    if (this.onGround && moved > 0.001) {
      this.stepAcc += moved;
      const stride = this.sprinting ? 2.7 : this.crouch ? 1.3 : 2.0;
      if (this.stepAcc > stride) {
        this.stepAcc = 0;
        let surf;
        if (depth > 0.05) surf = 'water';
        else if (this.groundCol && this.groundCol.kind === 'piece') { const t = this.groundCol.ref.tier; surf = t === 'stone' ? 'stone' : t === 'metal' ? 'metal' : 'wood'; }
        else if (this.groundCol && this.groundCol.kind === 'deploy') surf = 'wood';
        else if (this.groundCol) surf = 'rock';
        else surf = G.terrain.surfaceAt(this.pos.x, this.pos.z);
        G.audio.play('step_' + surf, { vol: this.crouch ? 0.35 : this.sprinting ? 1.2 : 0.8 });
        if (surf === 'water' && Math.random() < 0.5) G.fx.splash(this.pos.clone().setY(wl));
      }
    }
    this.speed2d = moved / Math.max(dt, 1e-4);
    // entering water splash
    if (this._lastDepth !== undefined && this._lastDepth < 0.3 && depth >= 0.3 && this.vel.y < -3) { G.audio.play('splash'); G.fx.splash(this.pos.clone().setY(wl)); }
    this._lastDepth = depth;
    this.depth = depth;
  }

  updateVitals(dt) {
    const sprintF = this.sprinting ? 1.9 : 1;
    this.hunger = Math.max(0, this.hunger - dt * (100 / 1500) * sprintF);
    this.thirst = Math.max(0, this.thirst - dt * (100 / 1100) * sprintF * (this.temp > 26 ? 1.3 : 1));
    // wetness
    if (this.depth > 0.1) this.wet = Math.min(1, this.wet + dt * (this.swimming ? 1 : 0.15 * this.depth));
    // temperature
    const fire = G.building.nearestFire(this.pos, 5);
    this.nearFire = !!fire;
    let shelter = false;
    if ((this._shT = (this._shT || 0) - dt) <= 0) {
      this._shT = 0.5;
      const h = G.physics.raycast(this.eye(), UP, 12, { filter: c => c.kind === 'piece', noTerrain: true });
      this._shelter = !!h;
    }
    shelter = this._shelter;
    this.wet = Math.max(0, this.wet - dt * (fire ? 1 / 15 : 1 / 70));
    let temp = G.sky.airTemp() + G.inv.warmth() - this.wet * 12 - Math.max(0, this.pos.y - 25) * 0.08;
    if (fire) temp += 6 + 22 * (1 - fire.dist / 5);
    if (shelter) temp += 6;
    this.temp += (temp - this.temp) * Math.min(1, dt * 0.5);
    this.comfort = !!(fire || shelter);
    if (this.temp < 6) this.warmth = Math.max(0, this.warmth - (6 - this.temp) * 0.14 * dt);
    else this.warmth = Math.min(100, this.warmth + (this.temp > 12 ? 3 : 1) * dt);
    // burning in fire
    if (fire && fire.dist < 0.75 && this.pos.y < fire.d.pos.y + 0.5) {
      this._burnT = (this._burnT || 0) + dt;
      if (this._burnT > 0.5) { this._burnT = 0; this.damage(4, 'fire'); }
    }
    // drowning
    this.camUnderwater = this.eye().y < this.waterLevelAt(this.eye().x, this.eye().z) - 0.05;
    if (this.camUnderwater) {
      this.oxygen -= dt * 6;
      if (this.oxygen <= 0) { this.oxygen = 0; this._drT = (this._drT || 0) + dt; if (this._drT > 1) { this._drT = 0; this.damage(8, 'drown'); } }
    } else this.oxygen = Math.min(100, this.oxygen + dt * 25);
    // health effects
    let dh = 0, cause = null;
    if (this.warmth <= 0) { dh -= 0.7; cause = 'cold'; }
    if (this.hunger <= 0) { dh -= 0.3; cause = cause || 'hunger'; }
    if (this.thirst <= 0) { dh -= 0.45; cause = cause || 'thirst'; }
    if (this.bleeding > 0) { const b = Math.min(this.bleeding, 1.3 * dt); this.bleeding -= b; dh -= b / dt; cause = cause || 'bleed'; if (Math.random() < dt * 2) G.fx.blood(this.pos.clone().setY(this.pos.y + 0.8)); }
    if (this.poison > 0) { const p = Math.min(this.poison, 0.8 * dt); this.poison -= p; dh -= p / dt; cause = cause || 'poison'; }
    if (dh === 0 && this.hunger > 25 && this.thirst > 25) dh = this.comfort ? 0.4 : 0.12;
    this.health = Math.min(100, this.health + dh * dt);
    if (this.health <= 0) this.die(cause);
  }

  updateActions(dt) {
    const it = this.held(), d = this.heldDef();
    const locked = !!document.pointerLockElement;
    // melee swings
    if (this.swingT >= 0) {
      this.swingT += dt;
      if (!this.hitDone && this.swingT >= this.swingDur * this.hitFrac) { this.hitDone = true; this.performHit(); }
      if (this.swingT >= this.swingDur) this.swingT = -1;
    }
    if (this.lmb && locked && !G.hud.radial) {
      if (!it) this.startSwing({ swing: 0.6, hit: 0.35, damage: 4, tree: 0.15, ore: 0.1, flesh: 0.2, range: 1.6 });
      else if (d.tool && !(d.throwable && this.aiming)) this.startSwing(d.tool);
      else if (d.hammer) this.startSwing({ swing: 0.6, hit: 0.4, damage: 2, tree: 0, ore: 0, flesh: 0.1, range: 3.5 });
    }
    // guns: cooldown, reload, eoka flint strikes
    this.gunCool = (this.gunCool || 0) - dt;
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) this.finishReload(); }
    if (d && d.gun && d.id === 'eoka' && this.lmb && locked && !G.hud.radial) {
      this._strike = (this._strike || 0) - dt;
      if (this._strike <= 0 && this.gunCool <= 0 && this.reloadT <= 0) {
        this._strike = 0.28;
        if (!(it.mag > 0)) this.fireGun();
        else if (Math.random() < d.gun.flint) this.fireGun();
        else { G.audio.play('flint'); G.vm.strike(); G.fx.burst(this.eye().clone().addScaledVector(this.forward(), 0.5), { count: 4, color: [1, 0.8, 0.4], speed: 1.5, size: 0.02, life: 0.2, additive: true }); }
      }
    }
    if (!d || !d.gun) { if (this.reloadT > 0) { this.reloadT = 0; this.reloadItem = null; } }
    // bow draw
    this.bowCool -= dt;
    if (d && d.bow && this.aiming && this.rmb) this.bowDraw = Math.min(1, this.bowDraw + dt / 0.9);
    else this.bowDraw = Math.max(0, this.bowDraw - dt * 4);
    // consume
    if (this.useT >= 0) {
      this.useT += dt;
      if (this.useT >= 1.0) {
        this.useT = -1;
        const u = this.useItem;
        if (u && u === this.held() && this.consume(u)) {
          u.qty--;
          if (u.qty <= 0) G.inv.hotbar.slots[this.slot] = null;
          G.inv.changed();
        }
      }
    }
    // building / deploy previews
    if (d && d.plan && !G.hud.radial) G.building.updatePlan(this.eye(), this.forward());
    else if (d && d.deploy) G.building.updateDeployPreview(d.deploy, this.eye(), this.forward());
    else G.building.hidePreview();
    if (d && d.hammer) {
      const t = G.building.hammerTarget(this.eye(), this.forward());
      if (t && t.piece) {
        const p = t.piece;
        G.hud.target(`${PIECES[p.type].name} · ${PIECES[p.type].door ? 'Wood' : p.tier[0].toUpperCase() + p.tier.slice(1)} · ${Math.ceil(p.hp)}/${p.maxHp}${G.building.privilegeAt(p) ? '' : ' · <span class="bad">decaying</span>'}`, p.hp / p.maxHp);
      } else if (t && t.deploy) G.hud.target(ITEMS[t.deploy.type].name);
      else G.hud.target(null);
    } else G.hud.target(null);
  }

  updatePrompt() {
    const d = this.heldDef();
    if (d && (d.plan || d.deploy)) return; // building owns the prompt
    if ((this._pt = (this._pt || 0) - G.dt) > 0) return;
    this._pt = 0.08;
    const t = this.interactTarget();
    const txt = this.describeTarget(t);
    let extra = '';
    if (d && d.bow) extra = `<span class="muted">Arrows: ${G.inv.count('arrow')} · Hold RMB to draw, LMB to fire</span>`;
    else if (d && d.gun) extra = `<span class="muted">${this.reloadT > 0 ? 'Reloading…' : d.id === 'eoka' ? 'Hold LMB to strike the flint · R reload · RMB aim' : 'LMB fire · R reload · RMB aim'}</span>`;
    else if (d && d.throwable) extra = `<span class="muted">Hold RMB + LMB to throw</span>`;
    else if (d && d.hammer) extra = `<span class="muted">LMB: repair · Hold RMB on a structure: upgrade / demolish</span>`;
    else if (d && (d.food || d.med)) extra = `<span class="muted">LMB: ${d.food ? 'eat' : 'use'}</span>`;
    G.hud.setPrompt((txt ? `<span class="key">E</span> ${txt}` : '') + (txt && extra ? '<br>' : '') + extra);
  }

  updateTorch(dt) {
    const d = this.heldDef();
    const on = !!(d && d.torch);
    const L = this.torchLight;
    const cam = G.camera;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const fwd = this.forward();
    L.position.copy(cam.position).addScaledVector(right, 0.35).addScaledVector(fwd, 0.45).add(new THREE.Vector3(0, -0.1, 0));
    const fl = 0.85 + Math.sin(G.time * 17) * 0.06 + Math.sin(G.time * 29.3) * 0.05 + (Math.random() - 0.5) * 0.06;
    L.intensity = on ? 24 * fl : 0;
    L.visible = on;
    if (on) {
      // the torch slowly burns down
      const it = this.held();
      this._tb = (this._tb || 0) + dt;
      if (this._tb > 1) { this._tb = 0; this.wear(1); }
    }
  }

  updateCamera(dt) {
    const cam = G.camera;
    this.wakeT = Math.min(3, this.wakeT + dt);
    const wake = Math.min(1, this.wakeT / 2.5);
    const targetEye = G.dead ? 0.3 : this.crouch ? 1.05 : this.swimming ? 1.5 : 1.62;
    this.eyeH += (targetEye - this.eyeH) * Math.min(1, dt * 10);
    const eyeH = lerp(0.35, this.eyeH, wake * wake * (3 - 2 * wake));
    // head bob
    const sp = this.onGround ? Math.min(1, (this.speed2d || 0) / 6) : 0;
    this._bob = (this._bob || 0) + dt * (this.sprinting ? 13 : 9) * (sp > 0.05 ? 1 : 0);
    const bob = Math.sin(this._bob) * 0.04 * sp;
    cam.position.set(this.pos.x, this.pos.y + eyeH + bob, this.pos.z);
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 1.5);
    const sh = this.shakeAmt * this.shakeAmt;
    const roll = G.dead ? 0.8 : lerp(0.6, 0, wake) + Math.sin(this._bob * 0.5) * 0.004 * sp;
    cam.rotation.set(this.pitch + (Math.random() - 0.5) * sh * 0.1 + lerp(-0.4, 0, wake), this.yaw + (Math.random() - 0.5) * sh * 0.1, roll, 'YXZ');
    const d = this.heldDef();
    const zoom = d && d.bow && this.bowDraw > 0 ? lerp(G.settings.fov, G.settings.fov - 18, this.bowDraw) : (d && d.gun && this.aiming && this.rmb ? G.settings.fov - (d.id === 'crossbow' ? 30 : 20) : (d && d.throwable && this.aiming ? G.settings.fov - 8 : G.settings.fov));
    if (Math.abs(cam.fov - zoom) > 0.05) { cam.fov += (zoom - cam.fov) * Math.min(1, dt * 10); cam.updateProjectionMatrix(); }
    G.vm.mouse(this.mdx, this.mdy); this.mdx = 0; this.mdy = 0;
  }
}
