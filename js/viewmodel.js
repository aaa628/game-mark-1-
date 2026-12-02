// First-person viewmodel: hands + held item with sway, bob, swing/draw/use animations
import * as THREE from 'three';
import G from './game.js';
import TEX from './textures.js';
import { MAT, rockGeo } from './models.js';
import { ITEMS } from './items.js';
import { A } from './assets.js';
import { lerp, clamp } from './noise.js';

const ease = (t) => t * t * (3 - 2 * t);
function seg(mesh, a, b) {
  const d = new THREE.Vector3().subVectors(b, a);
  const l = d.length();
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.scale.set(1, l, 1);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
}

export class ViewModel {
  constructor() {
    const scene = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.01, 10);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    this.dir = new THREE.DirectionalLight(0xffffff, 1);
    this.dir.position.set(0.5, 1, 0.3);
    this.torchL = new THREE.PointLight(0xffa155, 0, 3, 2);
    scene.add(this.hemi, this.dir, this.torchL);
    this.rig = new THREE.Group();        // right hand rig
    this.left = new THREE.Group();       // left hand rig (bow / plan)
    scene.add(this.rig, this.left);
    this.rArm = this.makeArm(1); this.rig.add(this.rArm);
    this.lArm = this.makeArm(-1); this.left.add(this.lArm);
    this.itemHolder = new THREE.Group(); this.rig.add(this.itemHolder);
    this.leftHolder = new THREE.Group(); this.left.add(this.leftHolder);
    this.cur = null; this.curId = null;
    this.swingT = -1; this.swingDur = 0.7;
    this.useT = -1; this.useDur = 1;
    this.equipT = 1;
    this.impactT = 0; this.fireT = 0; this.reloadT = -1; this.kick = 0;
    this.sway = new THREE.Vector2(); this.swayV = new THREE.Vector2();
    this.walkPh = 0;
    this.flames = [];
  }

  makeArm(side) {
    const g = new THREE.Group();
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.48, 10).rotateX(Math.PI / 2).translate(0, -0.02, 0.27), MAT.skin);
    fore.userData.sleeve = true;
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.04, 0.06, 10).rotateX(Math.PI / 2).translate(0, -0.01, 0.04), MAT.skin);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.04, 0.1), MAT.skin);
    palm.position.set(0, 0, -0.03);
    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.035), MAT.skin);
    fingers.position.set(-0.005 * side, 0.025, -0.075);
    const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.03), MAT.skin);
    knuckle.position.set(-0.005 * side, -0.005, -0.09);
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 0.06), MAT.skin);
    thumb.position.set(-0.045 * side, 0.02, -0.05); thumb.rotation.y = 0.5 * side;
    g.add(fore, wrist, palm, fingers, knuckle, thumb);
    g.userData.fore = fore;
    return g;
  }

  // ------------------------------------------------------------ item models
  buildItem(id) {
    const g = new THREE.Group();
    const d = ITEMS[id];
    const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
    // photoscanned prop: scaled to `size` along its longest axis, standing on y = yOff
    const scan = (name, size, rotY = 0, yOff = -0.08, rx = 0, rz = 0) => {
      const md = A.models[name];
      const grp = new THREE.Group();
      const sc = size / Math.max(md.size.x, md.size.y, md.size.z);
      for (const p of md.parts) grp.add(new THREE.Mesh(p.geometry, p.material));
      grp.scale.setScalar(sc); grp.rotation.set(rx, rotY, rz); grp.position.y = yOff;
      g.add(grp);
      return grp;
    };
    const handle = (len, r = 0.018) => add(new THREE.CylinderGeometry(r, r * 1.15, len, 8).translate(0, len / 2 - 0.08, 0), MAT.woodgrain);
    switch (id) {
      case 'rock': scan('stone_01', 0.15, 0.4, -0.01, 0.3); break;
      case 'torch': {
        handle(0.5, 0.02);
        add(new THREE.CylinderGeometry(0.032, 0.026, 0.1, 8), MAT.burlap, 0, 0.4, 0);
        const fl = [];
        for (let i = 0; i < 5; i++) {
          const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.flame, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
          s.position.set(0, 0.48 + i * 0.03, 0); s.scale.setScalar(0.12);
          g.add(s); fl.push(s);
        }
        g.userData.flames = fl;
        break;
      }
      case 'stone_hatchet': scan('wooden_axe', 0.5, Math.PI / 2, -0.14); break;
      case 'metal_hatchet': scan('hatchet', 0.4, Math.PI / 2, -0.1); break;
      case 'stone_pickaxe': case 'metal_pickaxe': {
        handle(0.55);
        const mat = id === 'stone_pickaxe' ? MAT.rockPlain : MAT.metalLight;
        add(new THREE.ConeGeometry(0.025, 0.2, 6), mat, -0.1, 0.43, 0, 0, 0, Math.PI / 2 + 0.25);
        add(new THREE.ConeGeometry(0.025, 0.16, 6), mat, 0.09, 0.43, 0, 0, 0, -Math.PI / 2 - 0.25);
        add(new THREE.CylinderGeometry(0.028, 0.028, 0.06, 8), id === 'stone_pickaxe' ? MAT.rope : MAT.metalDark, 0, 0.43, 0);
        break;
      }
      case 'wooden_spear': {
        add(new THREE.CylinderGeometry(0.016, 0.02, 1.9, 8).translate(0, 0.6, 0), MAT.woodgrain);
        add(new THREE.ConeGeometry(0.018, 0.18, 8), MAT.woodgrain, 0, 1.64, 0);
        break;
      }
      case 'hunting_bow': {
        const pts = [];
        for (let i = 0; i <= 16; i++) { const t = i / 16 - 0.5; pts.push(new THREE.Vector3(Math.abs(t) * Math.abs(t) * 0.35 - 0.06, t * 0.95, 0)); }
        const curve = new THREE.CatmullRomCurve3(pts);
        add(new THREE.TubeGeometry(curve, 24, 0.012, 6), MAT.woodgrain);
        add(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 8), MAT.burlap, -0.06, 0, 0);
        const sm = new THREE.MeshBasicMaterial({ color: 0xd8d0c0 });
        const s1 = add(new THREE.CylinderGeometry(0.002, 0.002, 1, 4), sm);
        const s2 = add(new THREE.CylinderGeometry(0.002, 0.002, 1, 4), sm);
        const arrow = new THREE.Group();
        arrow.add(new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.75, 5).rotateZ(Math.PI / 2).translate(-0.375, 0, 0), MAT.woodgrain));
        arrow.add(new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.05, 6).rotateZ(Math.PI / 2).translate(-0.77, 0, 0), MAT.metalDark));
        g.add(arrow);
        g.userData.bow = { s1, s2, arrow, top: new THREE.Vector3(0.0275, 0.475, 0), bot: new THREE.Vector3(0.0275, -0.475, 0) };
        break;
      }
      case 'building_plan': {
        const m = add(new THREE.BoxGeometry(0.2, 0.004, 0.15), [MAT.white, MAT.white, MAT.blueprint, MAT.white, MAT.white, MAT.white], 0, 0.02, -0.08);
        m.rotation.set(0.9, 0, 0.1);
        break;
      }
      case 'hammer': scan('wooden_hammer_01', 0.42, 0, -0.1); break;
      case 'raw_meat': case 'cooked_meat': case 'burnt_meat': {
        const m = add(new THREE.SphereGeometry(0.07, 10, 8), id === 'raw_meat' ? MAT.meatRaw : id === 'cooked_meat' ? MAT.meatCooked : MAT.charcoal, 0, 0.05, -0.02);
        m.scale.set(1.3, 0.8, 1); break;
      }
      case 'mushroom': {
        add(new THREE.CylinderGeometry(0.012, 0.016, 0.06, 6), MAT.mushStem, 0, 0.04, 0);
        add(new THREE.SphereGeometry(0.035, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), MAT.mushCap, 0, 0.07, 0); break;
      }
      case 'beans': add(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 12), MAT.metalLight, 0, 0.05, 0); add(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 12), MAT.barrelRed, 0, 0.05, 0); break;
      case 'water_bottle': add(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 10), new THREE.MeshStandardMaterial({ color: 0x8fc4f0, transparent: true, opacity: 0.7, roughness: 0.1 }), 0, 0.07, 0); add(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8), MAT.barrelBlue, 0, 0.16, 0); break;
      case 'bandage': add(new THREE.CylinderGeometry(0.035, 0.035, 0.06, 12).rotateZ(Math.PI / 2), MAT.white, 0, 0.04, 0); break;
      case 'revolver': {
        // barrel points along -z; grip below the hand origin
        const steel = MAT.metalDark, blued = MAT.metalLight;
        add(new THREE.CylinderGeometry(0.011, 0.012, 0.2, 12).rotateX(Math.PI / 2), steel, 0, 0.06, -0.15);
        add(new THREE.BoxGeometry(0.022, 0.014, 0.2), steel, 0, 0.074, -0.15);                   // top rib
        add(new THREE.BoxGeometry(0.004, 0.012, 0.01), steel, 0, 0.086, -0.245);                // front sight
        const drum = add(new THREE.CylinderGeometry(0.027, 0.027, 0.045, 6).rotateX(Math.PI / 2), blued, 0, 0.055, -0.03);
        for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; add(new THREE.CylinderGeometry(0.006, 0.006, 0.047, 6).rotateX(Math.PI / 2), MAT.charcoal, Math.cos(a) * 0.016, 0.055 + Math.sin(a) * 0.016, -0.03); }
        g.userData.drum = drum;
        add(new THREE.BoxGeometry(0.026, 0.05, 0.07), steel, 0, 0.05, 0.02);                    // frame
        add(new THREE.BoxGeometry(0.008, 0.02, 0.012), steel, 0, 0.085, 0.05).rotation.x = -0.6; // hammer
        const grip = add(new THREE.BoxGeometry(0.03, 0.1, 0.04), MAT.woodgrain, 0, -0.01, 0.06); grip.rotation.x = 0.35;
        add(new THREE.TorusGeometry(0.018, 0.003, 6, 12, Math.PI), steel, 0, 0.02, 0.015).rotation.set(Math.PI / 2, 0, Math.PI);
        g.userData.muzzle = new THREE.Vector3(0, 0.06, -0.26);
        break;
      }
      case 'eoka': {
        add(new THREE.CylinderGeometry(0.02, 0.02, 0.26, 10).rotateX(Math.PI / 2), MAT.rust, 0, 0.05, -0.12);
        add(new THREE.BoxGeometry(0.05, 0.05, 0.18), MAT.woodgrain, 0, 0.03, 0.02);
        for (const z of [-0.05, 0.03]) add(new THREE.CylinderGeometry(0.027, 0.027, 0.025, 10).rotateX(Math.PI / 2), MAT.burlap, 0, 0.05, z);
        add(new THREE.BoxGeometry(0.012, 0.03, 0.03), MAT.rockPlain, 0, 0.085, 0.06);            // flint
        const gr = add(new THREE.BoxGeometry(0.035, 0.11, 0.045), MAT.woodgrain, 0, -0.03, 0.09); gr.rotation.x = 0.3;
        g.userData.muzzle = new THREE.Vector3(0, 0.05, -0.26);
        break;
      }
      case 'crossbow': {
        add(new THREE.BoxGeometry(0.05, 0.05, 0.62), MAT.woodgrain, 0, 0.04, -0.12);
        const st = add(new THREE.BoxGeometry(0.045, 0.12, 0.05), MAT.woodgrain, 0, -0.02, 0.12); st.rotation.x = 0.3;
        const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.32, 0.05, -0.33), new THREE.Vector3(0, 0.05, -0.47), new THREE.Vector3(0.32, 0.05, -0.33));
        add(new THREE.TubeGeometry(curve, 16, 0.012, 6), MAT.metalDark);
        const sm = new THREE.MeshBasicMaterial({ color: 0xd8d0c0 });
        const s1 = add(new THREE.CylinderGeometry(0.0025, 0.0025, 1, 4), sm), s2 = add(new THREE.CylinderGeometry(0.0025, 0.0025, 1, 4), sm);
        const bolt = new THREE.Group();
        bolt.add(new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.4, 5).rotateX(Math.PI / 2).translate(0, 0, -0.2), MAT.woodgrain));
        bolt.add(new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.04, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.42), MAT.metalDark));
        g.add(bolt);
        g.userData.xbow = { s1, s2, bolt, l: new THREE.Vector3(-0.32, 0.05, -0.33), r: new THREE.Vector3(0.32, 0.05, -0.33) };
        g.userData.muzzle = new THREE.Vector3(0, 0.07, -0.45);
        break;
      }
      default: {
        const m = new THREE.Mesh(G.fx.dropGeo, G.fx.iconMat(id));
        m.scale.setScalar(0.4); m.position.set(0, 0.04, -0.02);
        g.add(m);
      }
    }
    g.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
    return g;
  }

  refresh(equip) {
    const it = G.inv.hotbar.slots[G.player.slot];
    const id = it ? it.id : null;
    // sleeves
    const shirt = G.inv.wear.slots[1];
    for (const a of [this.rArm, this.lArm]) a.userData.fore.material = shirt ? MAT.burlap : MAT.skin;
    if (id === this.curId) return;
    this.curId = id;
    this.itemHolder.clear(); this.leftHolder.clear();
    this.cur = null;
    if (id) {
      this.cur = this.buildItem(id);
      if (ITEMS[id].bow) this.leftHolder.add(this.cur);
      else this.itemHolder.add(this.cur);
    }
    this.equipT = 0;
    this.swingT = -1; this.useT = -1; this.reloadT = -1; this.kick = 0;
  }

  swing(dur) { this.swingT = 0; this.swingDur = dur; }
  fire(recoil) {
    this.kick = Math.min(1, (this.kick || 0) + recoil * 8);
    const m = this.cur && this.cur.userData.muzzle;
    if (m) {
      if (!this.flash) {
        this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.flame, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffd090 }));
        this.flash.scale.setScalar(0.16);
      }
      this.cur.add(this.flash); this.flash.position.copy(m); this.flash.material.rotation = Math.random() * 6; this.flashT = 0.05;
      this.torchFlash = 0.06;
    }
  }
  reload(dur) { this.reloadT = 0; this.reloadDur = dur; }
  strike() { this.strikeT = 0.15; }
  use(dur) { this.useT = 0; this.useDur = dur; }
  impact() { this.impactT = 0.15; }
  fireBow() { this.fireT = 0.25; }
  mouse(dx, dy) { this.swayV.x += dx; this.swayV.y += dy; }

  update(dt) {
    const P = G.player;
    const d = P.heldDef();
    this.scene.environment = G.scene.environment;
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    // lighting mirrors the world
    const sky = G.sky;
    this.hemi.color.copy(sky.hemi.color); this.hemi.groundColor.copy(sky.hemi.groundColor);
    this.hemi.intensity = sky.hemi.intensity * (P._shelter ? 0.5 : 1);
    this.dir.color.copy(sky.sun.color); this.dir.intensity = sky.sun.intensity * 0.8 * (P._shelter ? 0.3 : 1);
    const L = sky.lightDir.clone().applyQuaternion(G.camera.quaternion.clone().invert());
    this.dir.position.copy(L);
    // extra light from nearby fires
    const fire = G.building.nearestFire(P.pos, 8);
    const fireI = fire ? 2.5 * (1 - fire.dist / 8) : 0;
    this.torchFlash = Math.max(0, (this.torchFlash || 0) - dt);
    this.torchL.intensity = (d && d.torch ? 0.9 + Math.random() * 0.1 : 0) + fireI + (this.torchFlash > 0 ? 6 : 0);
    if (this.cur && this.cur.userData.flames) {
      this.rig.updateMatrixWorld(true);
      this.torchL.position.setFromMatrixPosition(this.cur.userData.flames[0].matrixWorld);
      this.torchL.position.x -= 0.05; this.torchL.position.z += 0.05;
      this.torchL.distance = 4;
    } else this.torchL.position.set(0.25, 0.25, -0.35);
    this.torchL.color.setHex(0xffa155);

    // timers
    this.equipT = Math.min(1, this.equipT + dt / 0.35);
    if (this.swingT >= 0) { this.swingT += dt / this.swingDur; if (this.swingT >= 1) this.swingT = -1; }
    if (this.useT >= 0) { this.useT += dt / this.useDur; if (this.useT >= 1) this.useT = -1; }
    this.impactT = Math.max(0, this.impactT - dt);
    this.fireT = Math.max(0, this.fireT - dt);
    // sway (spring)
    this.sway.x += (clamp(this.swayV.x * 0.002, -0.08, 0.08) - this.sway.x) * Math.min(1, dt * 8);
    this.sway.y += (clamp(this.swayV.y * 0.002, -0.08, 0.08) - this.sway.y) * Math.min(1, dt * 8);
    this.swayV.multiplyScalar(Math.max(0, 1 - dt * 14));
    // bob
    const sp = P.onGround ? Math.min(1, (P.speed2d || 0) / 6.5) : 0;
    this.walkPh += dt * (P.sprinting ? 12 : 8) * (sp > 0.05 ? 1 : 0);
    const bx = Math.sin(this.walkPh) * 0.012 * sp * (P.sprinting ? 2 : 1);
    const by = -Math.abs(Math.cos(this.walkPh)) * 0.012 * sp * (P.sprinting ? 2 : 1);
    const breathe = Math.sin(G.time * 1.6) * 0.004;
    const sprint = P.sprinting ? 1 : 0;
    this._spr = lerp(this._spr || 0, sprint, Math.min(1, dt * 6));
    const spr = this._spr;

    // ---------------- right hand pose
    let px = 0.26, py = -0.27, pz = -0.42, rx = 0.15, ry = 0.05, rz = 0.05;
    const id = this.curId;
    if (!id) { px = 0.24; py = -0.3; pz = -0.38; rx = -0.2; }
    if (id === 'rock') { px = 0.2; py = -0.2; pz = -0.45; rx = 0.0; }
    if (id === 'torch') { px = 0.27; py = -0.42; pz = -0.55; rx = -0.15; rz = 0.2; }
    if (d && d.plan) { px = 0.16; py = -0.3; pz = -0.45; rx = 0.1; ry = -0.2; rz = 0; }
    if (id === 'stone_hatchet' || id === 'metal_hatchet' || id === 'hammer') { px = 0.3; py = -0.36; pz = -0.55; rx = 0.05; ry = 0.1; rz = 0.12; }
    if (id === 'wooden_spear') { px = 0.25; py = -0.35; pz = -0.4; rx = -0.9; ry = 0.15; }
    if (d && (d.food || d.med)) { px = 0.22; py = -0.24; pz = -0.38; rx = 0.1; }
    if (d && d.gun) {
      const ads = P.aiming && P.rmb && !(this.reloadT >= 0 && this.reloadT < 1) ? 1 : 0;
      this._ads = lerp(this._ads || 0, ads, Math.min(1, dt * 12));
      const A2 = this._ads;
      const hip = id === 'crossbow' ? [0.11, -0.15, -0.3] : [0.13, -0.15, -0.34];
      const aim = id === 'crossbow' ? [0, -0.115, -0.22] : [0, -0.088, -0.3];
      px = lerp(hip[0], aim[0], A2); py = lerp(hip[1], aim[1], A2); pz = lerp(hip[2], aim[2], A2);
      rx = lerp(0.02, 0, A2); ry = lerp(0.06, 0, A2); rz = lerp(-0.04, 0, A2);
      this.rArm.visible = A2 < 0.5;
      if (this.cur && this.cur.userData.xbow) {
        const xb = this.cur.userData.xbow, it = G.inv.hotbar.slots[P.slot];
        const loaded = it && it.mag > 0;
        const nock = new THREE.Vector3(0, 0.07, loaded ? -0.02 : -0.3);
        seg(xb.s1, xb.l, nock); seg(xb.s2, xb.r, nock);
        xb.bolt.visible = !!loaded; xb.bolt.position.set(0, 0.075, -0.02);
      }
    } else this.rArm.visible = true;
    // sprint pose
    px += spr * -0.04; py += spr * -0.05; rx += spr * -0.35; ry += spr * 0.5; rz += spr * 0.3;
    // spear aim (raise for throw)
    if (id === 'wooden_spear' && P.aiming) { px = 0.2; py = -0.08; pz = -0.1; rx = -1.55; ry = 0.0; rz = 0.0; }
    // swing
    if (this.swingT >= 0) {
      const t = this.swingT;
      const thrust = id === 'wooden_spear';
      if (thrust) {
        if (t < 0.35) { const k = ease(t / 0.35); pz += 0.12 * k; py += 0.02 * k; }
        else if (t < 0.55) { const k = ease((t - 0.35) / 0.2); pz += 0.12 - 0.55 * k; py += 0.02 + 0.04 * k; }
        else { const k = ease((t - 0.55) / 0.45); pz += -0.43 * (1 - k); py += 0.06 * (1 - k); }
      } else {
        let a, b, c; // windup, strike, recover weights
        if (t < 0.38) { a = ease(t / 0.38); b = 0; }
        else if (t < 0.55) { a = 1 - ease((t - 0.38) / 0.17); b = ease((t - 0.38) / 0.17); }
        else { a = 0; b = 1 - ease((t - 0.55) / 0.45); }
        px += a * 0.05 + b * -0.12; py += a * 0.16 + b * -0.1; pz += a * 0.1 + b * -0.15;
        rx += a * 0.9 + b * -1.2; ry += a * 0.2 + b * -0.1; rz += a * -0.3 + b * 0.35;
      }
    }
    // gun recoil / reload / flint strike
    if (this.kick > 0) { pz += this.kick * 0.07; rx += this.kick * 0.35; py += this.kick * 0.015; this.kick = Math.max(0, this.kick - dt * 7); }
    if (this.reloadT >= 0 && this.reloadT < 1) {
      this.reloadT += dt / this.reloadDur;
      const k = Math.sin(Math.min(1, this.reloadT) * Math.PI);
      rx -= k * 0.55; rz += k * 0.7; py -= k * 0.08; px -= k * 0.05;
      if (this.cur && this.cur.userData.drum) this.cur.userData.drum.rotation.z += dt * 6 * k;
      if (this.reloadT >= 1) this.reloadT = -1;
    }
    if (this.strikeT > 0) { this.strikeT -= dt; py += Math.sin(this.strikeT * 60) * 0.006; rz += Math.sin(this.strikeT * 40) * 0.03; }
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0 && this.flash && this.flash.parent) this.flash.parent.remove(this.flash); }
    // use (eat/bandage)
    if (this.useT >= 0) {
      const t = this.useT;
      const k = t < 0.25 ? ease(t / 0.25) : t > 0.8 ? 1 - ease((t - 0.8) / 0.2) : 1;
      px += -0.2 * k; py += 0.1 * k; pz += 0.15 * k; rx += 0.5 * k;
      py += Math.sin(t * 40) * 0.01 * k;
    }
    // impact jolt
    py += this.impactT * 0.2;
    // equip
    const eq = 1 - ease(this.equipT);
    py -= eq * 0.35; rx -= eq * 0.6;
    // sway
    px -= this.sway.x * 0.35; py += this.sway.y * 0.35;
    ry -= this.sway.x * 1.2; rx -= this.sway.y * 1.0;
    // bow: right hand pulls the string
    const bowDraw = P.bowDraw;
    if (d && d.bow) {
      const aim = P.aiming ? 1 : 0;
      this._aim = lerp(this._aim || 0, aim, Math.min(1, dt * 10));
      const A = this._aim;
      // left hand holds bow
      const lx = lerp(0.18, 0.0, A), ly = lerp(-0.3, -0.04, A), lz = lerp(-0.5, -0.55, A);
      this.left.position.set(lx + bx - this.sway.x * 0.35, ly + by + breathe - eq * 0.35 + this.sway.y * 0.35 + spr * -0.05, lz);
      this.left.rotation.set(lerp(0.3, 0.05, A) - this.sway.y, lerp(0.6, 0.05, A) - this.sway.x * 1.2 + spr * 0.5, lerp(-0.4, -0.12, A));
      this.left.visible = true;
      this.lArm.rotation.set(0, 0, 0);
      this.cur.position.set(0, 0, -0.02);
      this.cur.rotation.set(0, -Math.PI / 2, 0);
      const bow = this.cur.userData.bow;
      // string nock point in bow local space (string plane: x)
      const pull = bowDraw * 0.45 * A;
      const nock = new THREE.Vector3(0.0275 + pull, 0, 0);
      seg(bow.s1, bow.top, nock); seg(bow.s2, bow.bot, nock);
      bow.arrow.visible = A > 0.5 && G.inv.count('arrow') > 0 && this.fireT <= 0;
      bow.arrow.position.copy(nock);
      // right hand at the nock in camera space
      this.left.updateMatrixWorld(true);
      const nw = nock.clone().applyMatrix4(this.cur.matrixWorld);
      this.rig.position.set(nw.x + 0.02, nw.y - 0.03, nw.z + 0.07);
      this.rig.rotation.set(0.1, -0.4, -0.2);
      if (A < 0.5) { this.rig.position.set(0.3, -0.32 - eq * 0.3, -0.4); this.rig.rotation.set(-0.2, 0.2, 0); }
      this.rig.visible = true;
      return;
    }
    this.left.visible = false;
    this.rig.position.set(px + bx, py + by + breathe, pz);
    this.rig.rotation.set(rx, ry, rz);
    this.rig.visible = true;
    // torch flames
    if (this.cur && this.cur.userData.flames) {
      this.cur.userData.flames.forEach((s, i) => {
        const k = 0.8 + Math.sin(G.time * (10 + i * 3) + i) * 0.2;
        s.scale.setScalar((0.13 - i * 0.015) * k);
        s.position.x = Math.sin(G.time * 7 + i) * 0.01;
        s.material.opacity = 0.9 - i * 0.12;
      });
    }
  }
}
