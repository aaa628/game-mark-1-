// Player inventory model + crafting queue
import * as THREE from 'three';
import G from './game.js';
import { ITEMS, RECIPES } from './items.js';

let UID = 1;

export class Inventory {
  constructor() {
    this.hotbar = { name: 'Belt', key: 'hotbar', slots: new Array(6).fill(null) };
    this.main = { name: 'Inventory', key: 'main', slots: new Array(18).fill(null) };
    this.wear = { name: 'Clothing', key: 'wear', slots: new Array(4).fill(null) };
  }

  newItem(id, qty = 1, cond) {
    const d = ITEMS[id];
    const it = { id, qty, uid: UID++ };
    if (d && d.cond) it.cond = cond ?? d.cond;
    return it;
  }

  all() { return [this.hotbar, this.main]; }

  count(id) {
    let n = 0;
    for (const c of this.all()) for (const s of c.slots) if (s && s.id === id) n += s.qty;
    return n;
  }
  has(cost, mult = 1) {
    for (const [id, n] of Object.entries(cost)) if (this.count(id) < n * mult) return false;
    return true;
  }
  take(id, n) {
    for (const c of [this.main, this.hotbar]) {
      for (let i = 0; i < c.slots.length && n > 0; i++) {
        const s = c.slots[i];
        if (s && s.id === id) {
          const k = Math.min(s.qty, n);
          s.qty -= k; n -= k;
          if (s.qty <= 0) c.slots[i] = null;
        }
      }
    }
    this.changed();
    return n <= 0;
  }
  takeCost(cost, mult = 1) {
    if (!this.has(cost, mult)) return false;
    for (const [id, n] of Object.entries(cost)) this.take(id, n * mult);
    return true;
  }

  prefersHotbar(id) {
    const d = ITEMS[id];
    return !!(d.tool || d.bow || d.gun || d.plan || d.hammer || d.deploy || d.med || d.throwable || d.torch);
  }

  // Add an item object into the inventory. Returns leftover quantity (item.qty updated).
  giveItem(item, silent = false) {
    const d = ITEMS[item.id];
    const before = item.qty;
    if (d.stack > 1) {
      for (const c of [this.hotbar, this.main]) for (const s of c.slots) {
        if (item.qty <= 0) break;
        if (s && s.id === item.id && s.qty < d.stack) {
          const k = Math.min(d.stack - s.qty, item.qty);
          s.qty += k; item.qty -= k;
        }
      }
    }
    if (item.qty > 0) {
      const order = this.prefersHotbar(item.id) ? [this.hotbar, this.main] : [this.main, this.hotbar];
      outer: for (const c of order) for (let i = 0; i < c.slots.length; i++) {
        if (!c.slots[i]) {
          if (item.qty > d.stack) {
            c.slots[i] = this.newItem(item.id, d.stack, item.cond);
            item.qty -= d.stack;
          } else {
            c.slots[i] = Object.assign({}, item);
            item.qty = 0;
            break outer;
          }
        }
      }
    }
    const got = before - item.qty;
    if (got > 0) { const gs = G.stats.gained || (G.stats.gained = {}); gs[item.id] = (gs[item.id] || 0) + got; }
    if (got > 0 && !silent) G.hud.gain(item.id, got);
    this.changed();
    return item.qty;
  }

  // Give a quantity of an item; overflow drops at the player's feet
  give(id, qty, silent = false) {
    const it = this.newItem(id, qty);
    const left = this.giveItem(it, silent);
    if (left > 0) {
      const p = G.player.pos.clone(); p.y += 1.2;
      G.fx.dropItem(this.newItem(id, left, it.cond), p);
      G.hud.toast('Inventory full - item dropped', 'warn');
    }
  }

  warmth() {
    let w = 0;
    for (const s of this.wear.slots) if (s) w += ITEMS[s.id].wear.warmth;
    return w;
  }
  armor() {
    let a = 0;
    for (const s of this.wear.slots) if (s) a += ITEMS[s.id].wear.armor;
    return a;
  }

  changed() {
    if (G.ui) G.ui.refresh();
    if (G.hud) G.hud.refreshHotbar();
    if (G.vm) G.vm.refresh();
  }

  dropAllToBag(pos) {
    const items = [];
    for (const c of [this.hotbar, this.main, this.wear]) {
      for (let i = 0; i < c.slots.length; i++) if (c.slots[i]) { items.push(c.slots[i]); c.slots[i] = null; }
    }
    if (items.length) G.fx.spawnBag(pos, items, 'Your Backpack');
    this.changed();
  }
}

export class Crafting {
  constructor() {
    this.queue = []; // {recipe, count, timeLeft}
  }
  recipeFor(id) { return RECIPES.find(r => r.out === id); }
  canCraft(r, n = 1) {
    if (r.needWater && !G.player.nearFreshWater()) return false;
    if (r.wb && !G.building.nearWorkbench(G.player.pos)) return false;
    return G.inv.has(r.cost, n);
  }
  craft(r, n = 1) {
    if (n < 1) return false;
    if (r.needWater && !G.player.nearFreshWater()) { G.hud.toast('Must be at fresh water to fill a bottle', 'warn'); G.audio.play('error'); return false; }
    if (r.wb && !G.building.nearWorkbench(G.player.pos)) { G.hud.toast('Requires a Workbench nearby', 'warn'); G.audio.play('error'); return false; }
    if (!G.inv.takeCost(r.cost, n)) { G.audio.play('error'); return false; }
    const last = this.queue[this.queue.length - 1];
    if (last && last.recipe === r) last.count += n;
    else this.queue.push({ recipe: r, count: n, timeLeft: r.time, total: r.time });
    G.audio.play('craft_start');
    G.hud.refreshQueue();
    return true;
  }
  cancel(i) {
    const q = this.queue[i];
    if (!q) return;
    for (const [id, n] of Object.entries(q.recipe.cost)) G.inv.give(id, n * q.count, true);
    this.queue.splice(i, 1);
    G.hud.refreshQueue();
    G.inv.changed();
  }
  update(dt) {
    const q = this.queue[0];
    if (!q) return;
    q.timeLeft -= dt;
    if (q.timeLeft <= 0) {
      G.inv.give(q.recipe.out, q.recipe.qty);
      const cs = G.stats.crafted || (G.stats.crafted = {}); cs[q.recipe.out] = (cs[q.recipe.out] || 0) + 1;
      G.audio.play('craft_done');
      q.count--;
      if (q.count <= 0) this.queue.shift();
      else q.timeLeft = q.total;
      G.hud.refreshQueue();
    }
    G.hud.updateQueueProgress();
  }
}
