// Save / continue: player, inventory, crafting queue, every building piece and deployable
// (with contents), time of day, weather and journal stats. Autosaves every minute.
import * as THREE from 'three';
import G from './game.js';
import { PIECES } from './building.js';

const KEY = 'washed-ashore-save-v1';
let timer = 0;

const cleanItem = (it) => (it ? { id: it.id, qty: it.qty, cond: it.cond, mag: it.mag } : null);
const mkItem = (o) => { if (!o) return null; const it = G.inv.newItem(o.id, o.qty, o.cond); if (o.mag) it.mag = o.mag; return it; };

export function hasSave() {
  try { return !!localStorage.getItem(KEY); } catch (e) { return false; }
}

export function save(manual = false) {
  if (!G.started || G.dead) return false;
  try {
    const B = G.building, P = G.player;
    const pieces = B.pieces.map(p => ({ type: p.type, x: p.x, y: p.y, z: p.z, yaw: p.yaw, tier: p.tier, hp: p.hp, open: p.target || 0, parent: p.parent ? B.pieces.indexOf(p.parent) : -1 }));
    const deploys = B.deploys.map(d => ({ type: d.type, pos: d.pos.toArray(), yaw: d.yaw, on: d.on, support: d.support ? B.pieces.indexOf(d.support) : -1, slots: d.container ? d.container.slots.map(cleanItem) : null }));
    const data = {
      v: 1, savedAt: Date.now(),
      time: G.sky.time, day: G.sky.day, weather: G.weather.state,
      player: { pos: P.pos.toArray(), yaw: P.yaw, pitch: P.pitch, health: P.health, hunger: P.hunger, thirst: P.thirst, warmth: P.warmth, wet: P.wet, bleeding: P.bleeding, slot: P.slot },
      inv: { hotbar: G.inv.hotbar.slots.map(cleanItem), main: G.inv.main.slots.map(cleanItem), wear: G.inv.wear.slots.map(cleanItem) },
      queue: G.crafting.queue.map(q => ({ out: q.recipe.out, count: q.count, timeLeft: q.timeLeft })),
      pieces, deploys, stats: G.stats, journal: G.journal.step,
    };
    localStorage.setItem(KEY, JSON.stringify(data));
    if (manual) G.hud.toast('Game saved', 'good');
    else { const s = document.getElementById('save-ind'); if (s) { s.classList.add('show'); setTimeout(() => s.classList.remove('show'), 1500); } }
    return true;
  } catch (e) {
    console.warn('save failed', e);
    if (manual) G.hud.toast('Could not save (browser storage unavailable)', 'warn');
    return false;
  }
}

export function load() {
  let data;
  try { data = JSON.parse(localStorage.getItem(KEY)); } catch (e) { return false; }
  if (!data || data.v !== 1) return false;
  const B = G.building, P = G.player;
  G.sky.time = data.time; G.sky.day = data.day; G.sky._envForce = true;
  if (data.weather) G.weather.set(data.weather);
  Object.assign(G.stats, data.stats || {});
  G.journal.step = data.journal || 0;
  const p = data.player;
  P.pos.fromArray(p.pos); P.yaw = p.yaw; P.pitch = p.pitch;
  Object.assign(P, { health: p.health, hunger: p.hunger, thirst: p.thirst, warmth: p.warmth, wet: p.wet, bleeding: p.bleeding, slot: p.slot || 0 });
  for (const k of ['hotbar', 'main', 'wear']) data.inv[k].forEach((o, i) => { G.inv[k].slots[i] = mkItem(o); });
  G.crafting.queue = (data.queue || []).map(q => { const r = G.crafting.recipeFor(q.out); return r ? { recipe: r, count: q.count, timeLeft: q.timeLeft, total: r.time } : null; }).filter(Boolean);
  const made = [];
  for (const s of data.pieces) {
    if (!PIECES[s.type]) { made.push(null); continue; }
    const parent = s.parent >= 0 ? made[s.parent] : undefined;
    if (PIECES[s.type].door && !parent) { made.push(null); continue; }
    const piece = B.addPiece(s.type, s.x, s.y, s.z, s.yaw, PIECES[s.type].door ? 'wood' : 'twig', parent);
    if (!PIECES[s.type].door && s.tier !== 'twig') B.setTier(piece, s.tier);
    piece.hp = Math.min(piece.maxHp, s.hp);
    if (s.open) { piece.target = 1; piece.open = 1; piece.mesh.rotation.y = -(piece.yaw + Math.PI / 2); B.buildColliders(piece); }
    made.push(piece);
  }
  for (const d of data.deploys) {
    const dep = B.addDeploy(d.type, new THREE.Vector3().fromArray(d.pos), d.yaw, d.support >= 0 ? made[d.support] : null);
    if (dep.container && d.slots) d.slots.forEach((o, i) => { dep.container.slots[i] = mkItem(o); });
    if (d.on) B.setFire(dep, true);
  }
  G.inv.changed();
  G.hud.refreshQueue();
  G.player.wakeT = 3;
  return true;
}

export function clear() { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }

export function tick(dt) {
  timer += dt;
  if (timer > 60) { timer = 0; save(false); }
}
