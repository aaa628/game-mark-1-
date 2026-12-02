// Inventory / crafting / loot screen with drag & drop, stack splitting and dropping
import * as THREE from 'three';
import G from './game.js';
import { ITEMS, RECIPES, iconFor } from './items.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const CATS = ['All', 'Tools', 'Weapons', 'Construction', 'Items', 'Clothing', 'Medical', 'Resources', 'Food', 'Ammo'];
const WEAR_LABEL = ['Head', 'Chest', 'Legs', 'Feet'];

export class UI {
  constructor() {
    this.root = $('#inventory');
    this.lootTarget = null;
    this.lootClose = null;
    this.selected = null;  // {c, i}
    this.cat = 'All';
    this.recipe = RECIPES[0];
    this.craftN = 1;
    this.drag = null;
    this.build();
  }

  build() {
    const left = $('#inv-craft'), center = $('#inv-center'), right = $('#inv-right');
    // crafting
    left.innerHTML = '';
    left.append(el('div', 'panel-title', 'CRAFTING'));
    const tabs = el('div', 'craft-tabs');
    for (const c of CATS) {
      const b = el('button', 'tab', c);
      b.onclick = () => { this.cat = c; G.audio.play('ui'); this.renderCraft(); };
      b.dataset.cat = c;
      tabs.append(b);
    }
    left.append(tabs);
    this.recipeList = el('div', 'recipe-list'); left.append(this.recipeList);
    this.recipeInfo = el('div', 'recipe-info'); left.append(this.recipeInfo);

    // center: clothing, main, belt
    center.innerHTML = '';
    center.append(el('div', 'panel-title', 'CLOTHING'));
    this.wearGrid = el('div', 'grid wear'); center.append(this.wearGrid);
    this.stats = el('div', 'inv-stats'); center.append(this.stats);
    center.append(el('div', 'panel-title', 'INVENTORY'));
    this.mainGrid = el('div', 'grid main'); center.append(this.mainGrid);
    center.append(el('div', 'panel-title', 'BELT'));
    this.beltGrid = el('div', 'grid belt'); center.append(this.beltGrid);

    // right: loot + item info
    right.innerHTML = '';
    this.lootPanel = el('div', 'loot-panel hidden'); right.append(this.lootPanel);
    this.info = el('div', 'item-info'); right.append(this.info);

    this.mkSlots(this.wearGrid, 'wear', 4, WEAR_LABEL);
    this.mkSlots(this.mainGrid, 'main', 18);
    this.mkSlots(this.beltGrid, 'hotbar', 6, ['1', '2', '3', '4', '5', '6']);

    // drag & drop
    this.ghost = el('div', 'drag-ghost hidden');
    document.body.append(this.ghost);
    this.root.addEventListener('mousedown', (e) => this.onDown(e));
    window.addEventListener('mousemove', (e) => this.onMove(e));
    window.addEventListener('mouseup', (e) => this.onUp(e));
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.renderCraft();
  }

  mkSlots(parent, key, n, labels) {
    parent.innerHTML = '';
    for (let i = 0; i < n; i++) {
      const s = el('div', 'slot');
      s.dataset.c = key; s.dataset.i = i;
      if (labels) s.append(el('span', 'slot-label', labels[i]));
      parent.append(s);
    }
  }

  container(key) {
    if (key === 'loot') return this.lootTarget;
    return G.inv[key];
  }

  // ---------------------------------------------------------- open / close
  get isOpen() { return !this.root.classList.contains('hidden'); }
  open() {
    if (G.dead) return;
    this.root.classList.remove('hidden');
    G.invOpen = true;
    document.exitPointerLock && document.exitPointerLock();
    $('#hotbar').classList.add('hidden');
    this.refresh();
    this.renderCraft();
  }
  close() {
    this.root.classList.add('hidden');
    G.invOpen = false;
    $('#hotbar').classList.remove('hidden');
    this.closeLoot(true);
    this.selected = null;
    this.endDrag();
    if (G.started && !G.dead) G.requestLock();
  }
  toggle() { this.isOpen ? this.close() : this.open(); }

  openLoot(container, onClose) {
    if (this.lootTarget && this.lootTarget !== container) this.closeLoot(true);
    this.lootTarget = container;
    this.lootClose = onClose || null;
    G.audio.play('loot_open');
    this.open();
  }
  closeLoot(silent) {
    if (!this.lootTarget) return;
    const cb = this.lootClose;
    this.lootTarget = null; this.lootClose = null;
    if (cb) cb();
    if (!silent && this.isOpen) this.refresh();
  }

  // ---------------------------------------------------------- rendering
  slotHTML(it) {
    if (!it) return '';
    const d = ITEMS[it.id];
    let h = `<img src="${iconFor(it.id)}" draggable="false">`;
    if (it.qty > 1 || d.stack > 1) h += `<span class="qty">x${it.qty}</span>`;
    if (d.cond) h += `<div class="cond"><div style="height:${Math.max(0, it.cond / d.cond * 100)}%"></div></div>`;
    return h;
  }
  fillGrid(grid, cont) {
    const slots = grid.querySelectorAll('.slot');
    slots.forEach((s, i) => {
      const it = cont.slots[i];
      const lab = s.querySelector('.slot-label');
      s.innerHTML = this.slotHTML(it);
      if (lab && !it) s.append(lab);
      s.classList.toggle('filled', !!it);
      s.classList.toggle('selected', !!this.selected && this.selected.c === s.dataset.c && this.selected.i === i);
    });
  }

  refresh() {
    if (!this.isOpen) return;
    this.fillGrid(this.wearGrid, G.inv.wear);
    this.fillGrid(this.mainGrid, G.inv.main);
    this.fillGrid(this.beltGrid, G.inv.hotbar);
    const P = G.player;
    this.stats.innerHTML = `<span>Warmth bonus <b>+${G.inv.warmth().toFixed(1)}°C</b></span><span>Protection <b>${Math.round(G.inv.armor() * 100)}%</b></span>`;
    this.renderLoot();
    this.renderInfo();
    this.renderCraft(true);
  }

  renderLoot() {
    const lp = this.lootPanel;
    const c = this.lootTarget;
    if (!c) { lp.classList.add('hidden'); return; }
    lp.classList.remove('hidden');
    if (!lp._built || lp._for !== c) {
      lp.innerHTML = '';
      lp.append(el('div', 'panel-title', c.name.toUpperCase()));
      if (c.hint) lp.append(el('div', 'loot-hint', c.hint));
      const g = el('div', 'grid loot'); lp.append(g);
      this.mkSlots(g, 'loot', c.slots.length);
      lp._grid = g;
      if (c.toggle) {
        const b = el('button', 'btn toggle');
        b.onclick = () => { c.toggle(); G.audio.play('ui'); this.renderLoot(); };
        lp.append(b); lp._toggle = b;
      } else lp._toggle = null;
      const status = el('div', 'loot-status'); lp.append(status); lp._status = status;
      const all = el('button', 'btn', 'Take All');
      all.onclick = () => { this.takeAll(); };
      lp.append(all);
      lp._built = true; lp._for = c;
    }
    this.fillGrid(lp._grid, c);
    if (lp._toggle) lp._toggle.textContent = c.isOn() ? 'Turn Off' : 'Turn On';
    lp._status.textContent = c.status ? c.status() : '';
  }

  takeAll() {
    const c = this.lootTarget; if (!c) return;
    for (let i = 0; i < c.slots.length; i++) {
      const it = c.slots[i];
      if (!it) continue;
      const left = G.inv.giveItem(it);
      if (left <= 0) c.slots[i] = null;
    }
    G.audio.play('pickup');
    this.refresh();
  }

  renderInfo() {
    const inf = this.info;
    const sel = this.selected;
    const it = sel ? this.container(sel.c)?.slots[sel.i] : null;
    if (!it) { inf.innerHTML = '<div class="panel-title">ITEM</div><div class="muted">Select an item to see details.<br><br>Drag to move · Right-drag to move half · Shift+click to quick-move · Double-click to use/wear · Drag outside the panels to drop.</div>'; return; }
    const d = ITEMS[it.id];
    inf.innerHTML = '';
    inf.append(el('div', 'panel-title', d.name.toUpperCase()));
    const top = el('div', 'info-top');
    top.append(el('img', 'info-icon')); top.firstChild.src = iconFor(it.id);
    const lines = [];
    if (d.tool) lines.push(`Damage <b>${d.tool.damage}</b>`, `Wood <b>${Math.round(d.tool.tree * 100)}%</b> · Ore <b>${Math.round(d.tool.ore * 100)}%</b>`);
    if (d.food) lines.push(`Food <b>${d.food.hunger > 0 ? '+' : ''}${d.food.hunger}</b> · Water <b>${d.food.thirst > 0 ? '+' : ''}${d.food.thirst}</b> · Health <b>${d.food.health > 0 ? '+' : ''}${d.food.health}</b>`);
    if (d.med) lines.push(`Heals <b>${d.med.heal}</b> · Stops bleeding`);
    if (d.wear) lines.push(`Warmth <b>+${d.wear.warmth}°C</b> · Protection <b>${Math.round(d.wear.armor * 100)}%</b>`);
    if (d.cond) lines.push(`Condition <b>${Math.round(it.cond / d.cond * 100)}%</b>`);
    top.append(el('div', 'info-stats', lines.join('<br>')));
    inf.append(top);
    inf.append(el('div', 'info-desc', d.desc));
    const acts = el('div', 'info-actions');
    const useLabel = d.food ? (d.id === 'water_bottle' ? 'Drink' : 'Eat') : d.med ? 'Use' : d.wear ? (sel.c === 'wear' ? 'Take Off' : 'Wear') : null;
    if (useLabel) { const b = el('button', 'btn', useLabel); b.onclick = () => this.quickUse(sel.c, sel.i); acts.append(b); }
    inf.append(acts);
    if (it.qty > 1) {
      const row = el('div', 'split-row');
      const rng = el('input'); rng.type = 'range'; rng.min = 1; rng.max = it.qty - 1; rng.value = Math.floor(it.qty / 2);
      const lab = el('span', 'split-val', rng.value);
      rng.oninput = () => { lab.textContent = rng.value; };
      const sb = el('button', 'btn', 'Split');
      sb.onclick = () => this.split(sel, +rng.value);
      const db = el('button', 'btn danger', 'Drop');
      db.onclick = () => this.dropFrom(sel, +rng.value);
      row.append(rng, lab, sb, db);
      inf.append(row);
    }
    const da = el('button', 'btn danger', it.qty > 1 ? 'Drop All' : 'Drop');
    da.onclick = () => this.dropFrom(sel, it.qty);
    acts.append(da);
  }

  renderCraft(soft) {
    // tabs
    document.querySelectorAll('.craft-tabs .tab').forEach(b => b.classList.toggle('active', b.dataset.cat === this.cat));
    const list = RECIPES.filter(r => this.cat === 'All' || ITEMS[r.out].cat === this.cat);
    if (!soft || !this._lastList || this._lastList.join() !== list.map(r => r.out).join()) {
      this.recipeList.innerHTML = '';
      for (const r of list) {
        const row = el('div', 'recipe');
        row.dataset.out = r.out;
        row.innerHTML = `<img src="${iconFor(r.out)}"><span>${ITEMS[r.out].name}${r.qty > 1 ? ' x' + r.qty : ''}</span>`;
        row.onclick = () => { this.recipe = r; this.craftN = 1; G.audio.play('ui'); this.renderCraft(); };
        this.recipeList.append(row);
      }
      this._lastList = list.map(r => r.out);
    }
    this.recipeList.querySelectorAll('.recipe').forEach(row => {
      const r = RECIPES.find(x => x.out === row.dataset.out);
      row.classList.toggle('can', G.crafting.canCraft(r));
      row.classList.toggle('active', r === this.recipe);
    });
    // details
    const r = this.recipe;
    const d = ITEMS[r.out];
    const ri = this.recipeInfo;
    let max = 999;
    for (const [id, n] of Object.entries(r.cost)) max = Math.min(max, Math.floor(G.inv.count(id) / n));
    let h = `<div class="ri-head"><img src="${iconFor(r.out)}"><div><b>${d.name}</b>${r.qty > 1 ? ' x' + r.qty : ''}<div class="muted small">${d.desc}</div></div></div>`;
    h += '<table class="ri-cost"><tr><th>Ingredient</th><th>Need</th><th>Have</th></tr>';
    for (const [id, n] of Object.entries(r.cost)) {
      const have = G.inv.count(id);
      h += `<tr class="${have >= n * this.craftN ? 'ok' : 'bad'}"><td>${ITEMS[id].name}</td><td>${n * this.craftN}</td><td>${have}</td></tr>`;
    }
    if (r.wb) h += `<tr class="${G.building.nearWorkbench(G.player.pos) ? 'ok' : 'bad'}"><td colspan=3>Requires standing near a Workbench</td></tr>`;
    if (r.needWater) h += `<tr class="${G.player.nearFreshWater() ? 'ok' : 'bad'}"><td colspan=3>Requires standing at fresh water (pond)</td></tr>`;
    h += '</table>';
    h += `<div class="ri-foot"><span class="muted">Time ${r.time * this.craftN}s</span>
      <div class="qty-ctl"><button class="btn sm" data-a="-">-</button><span>${this.craftN}</span><button class="btn sm" data-a="+">+</button><button class="btn sm" data-a="max">Max</button></div>
      <button class="btn craft ${G.crafting.canCraft(r, this.craftN) ? '' : 'disabled'}" data-a="craft">CRAFT</button></div>`;
    ri.innerHTML = h;
    ri.querySelectorAll('button').forEach(b => b.onclick = () => {
      const a = b.dataset.a;
      if (a === '-') this.craftN = Math.max(1, this.craftN - 1);
      if (a === '+') this.craftN = Math.min(99, this.craftN + 1);
      if (a === 'max') this.craftN = Math.max(1, Math.min(99, max));
      if (a === 'craft') { if (G.crafting.craft(r, this.craftN)) this.craftN = 1; }
      G.audio.play('ui');
      this.renderCraft();
    });
  }

  // ---------------------------------------------------------- item ops
  fits(key, i, it) {
    if (!it) return true;
    if (key === 'wear') { const w = ITEMS[it.id].wear; return !!w && w.slot === i; }
    if (key === 'loot' && this.lootTarget && this.lootTarget.accepts) return this.lootTarget.accepts(it, i);
    return true;
  }

  move(from, to, amt) {
    const A = this.container(from.c), B = this.container(to.c);
    if (!A || !B) return;
    if (from.c === to.c && from.i === to.i) return;
    const s = A.slots[from.i];
    if (!s) return;
    amt = Math.min(amt ?? s.qty, s.qty);
    const d = B.slots[to.i];
    const def = ITEMS[s.id];
    if (!this.fits(to.c, to.i, s)) { G.audio.play('error'); return; }
    if (!d) {
      if (amt >= s.qty) { B.slots[to.i] = s; A.slots[from.i] = null; }
      else { B.slots[to.i] = G.inv.newItem(s.id, amt, s.cond); s.qty -= amt; }
    } else if (d.id === s.id && def.stack > 1) {
      const k = Math.min(amt, def.stack - d.qty);
      d.qty += k; s.qty -= k;
      if (s.qty <= 0) A.slots[from.i] = null;
    } else {
      if (amt < s.qty) { G.audio.play('error'); return; }
      if (!this.fits(from.c, from.i, d)) { G.audio.play('error'); return; }
      B.slots[to.i] = s; A.slots[from.i] = d;
    }
    G.audio.play('ui');
    this.selected = { c: to.c, i: to.i };
    G.inv.changed();
  }

  quickMove(key, i) {
    const A = this.container(key);
    const it = A && A.slots[i];
    if (!it) return;
    let targets;
    if (key === 'loot') targets = [G.inv.main, G.inv.hotbar];
    else if (this.lootTarget) targets = [this.lootTarget];
    else if (key === 'main') targets = [G.inv.hotbar];
    else if (key === 'hotbar') targets = [G.inv.main];
    else targets = [G.inv.main, G.inv.hotbar];
    if (ITEMS[it.id].wear && key !== 'wear' && !this.lootTarget) {
      return this.quickUse(key, i);
    }
    const def = ITEMS[it.id];
    for (const T of targets) {
      for (let j = 0; j < T.slots.length && it.qty > 0; j++) {
        const d = T.slots[j];
        if (d && d.id === it.id && def.stack > 1 && d.qty < def.stack) { const k = Math.min(it.qty, def.stack - d.qty); d.qty += k; it.qty -= k; }
      }
      for (let j = 0; j < T.slots.length && it.qty > 0; j++) {
        if (!T.slots[j] && (T !== this.lootTarget || !T.accepts || T.accepts(it, j))) { T.slots[j] = it; A.slots[i] = null; it.qty = it.qty; break; }
      }
      if (A.slots[i] !== it) break;
    }
    if (A.slots[i] === it && it.qty <= 0) A.slots[i] = null;
    G.audio.play('ui');
    G.inv.changed();
  }

  quickUse(key, i) {
    const A = this.container(key);
    const it = A && A.slots[i];
    if (!it) return;
    const d = ITEMS[it.id];
    if (d.wear) {
      if (key === 'wear') {
        const left = G.inv.giveItem(it, true);
        if (left <= 0) A.slots[i] = null; else { G.audio.play('error'); }
      } else {
        const cur = G.inv.wear.slots[d.wear.slot];
        G.inv.wear.slots[d.wear.slot] = it;
        A.slots[i] = cur || null;
        G.audio.play('bandage');
      }
      G.inv.changed();
      return;
    }
    if (d.food || d.med) {
      if (G.player.consume(it)) {
        it.qty--;
        if (it.qty <= 0) A.slots[i] = null;
        G.inv.changed();
      }
    }
  }

  split(sel, amt) {
    const A = this.container(sel.c);
    const it = A.slots[sel.i];
    if (!it || amt >= it.qty || amt < 1) return;
    let idx = A.slots.findIndex(s => !s);
    let T = A;
    if (idx < 0) { T = G.inv.main; idx = T.slots.findIndex(s => !s); }
    if (idx < 0) { T = G.inv.hotbar; idx = T.slots.findIndex(s => !s); }
    if (idx < 0) { G.hud.toast('No free slot to split into', 'warn'); G.audio.play('error'); return; }
    T.slots[idx] = G.inv.newItem(it.id, amt, it.cond);
    it.qty -= amt;
    G.audio.play('ui');
    G.inv.changed();
  }

  dropFrom(sel, amt) {
    const A = this.container(sel.c);
    const it = A && A.slots[sel.i];
    if (!it) return;
    amt = Math.min(amt, it.qty);
    let dropped;
    if (amt >= it.qty) { dropped = it; A.slots[sel.i] = null; }
    else { dropped = G.inv.newItem(it.id, amt, it.cond); it.qty -= amt; }
    const P = G.player;
    const f = P.forward();
    const p = P.eye().clone().addScaledVector(f, 0.6); p.y -= 0.3;
    G.fx.dropItem(dropped, p, f.clone().multiplyScalar(3).add(new THREE.Vector3(0, 2, 0)));
    G.audio.play('ui_drop');
    if (A.slots[sel.i] === null) this.selected = null;
    G.inv.changed();
  }

  // ---------------------------------------------------------- drag & drop
  onDown(e) {
    const s = e.target.closest('.slot');
    if (!s || (e.button !== 0 && e.button !== 2)) return;
    const c = s.dataset.c, i = +s.dataset.i;
    const it = this.container(c)?.slots[i];
    if (!it) { this.selected = null; this.refresh(); return; }
    if (e.shiftKey && e.button === 0) { this.quickMove(c, i); return; }
    e.preventDefault();
    this.drag = { c, i, half: e.button === 2, x: e.clientX, y: e.clientY, moved: false };
  }
  onMove(e) {
    if (!this.drag) return;
    const d = this.drag;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) {
      d.moved = true;
      const it = this.container(d.c).slots[d.i];
      if (!it) { this.drag = null; return; }
      d.amt = d.half ? Math.max(1, Math.ceil(it.qty / 2)) : it.qty;
      this.ghost.innerHTML = `<img src="${iconFor(it.id)}">${d.amt > 1 ? `<span class="qty">x${d.amt}</span>` : ''}`;
      this.ghost.classList.remove('hidden');
    }
    if (d.moved) { this.ghost.style.left = e.clientX + 'px'; this.ghost.style.top = e.clientY + 'px'; }
  }
  onUp(e) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this.ghost.classList.add('hidden');
    if (!d.moved) {
      const now = e.timeStamp;
      if (this._lastClick && this._lastClick.c === d.c && this._lastClick.i === d.i && now - this._lastClick.t < 400 && !d.half) {
        this._lastClick = null;
        this.quickUse(d.c, d.i);
        return;
      }
      this._lastClick = { c: d.c, i: d.i, t: now };
      this.selected = { c: d.c, i: d.i };
      G.audio.play('ui');
      this.refresh();
      return;
    }
    const tgt = document.elementFromPoint(e.clientX, e.clientY);
    const s = tgt && tgt.closest && tgt.closest('.slot');
    if (s) { this.move({ c: d.c, i: d.i }, { c: s.dataset.c, i: +s.dataset.i }, d.amt); return; }
    if (tgt && !tgt.closest('.inv-panel')) this.dropFrom({ c: d.c, i: d.i }, d.amt);
  }
  endDrag() { this.drag = null; if (this.ghost) this.ghost.classList.add('hidden'); }

  update() {
    if (!this.isOpen) return;
    // auto-close loot if walked away
    if (this.lootTarget && this.lootTarget.pos && G.player.pos.distanceTo(this.lootTarget.pos) > 5) this.closeLoot();
    this._t = (this._t || 0) + G.dt;
    if (this._t > 0.4) { this._t = 0; if (this.lootTarget) this.renderLoot(); }
  }
}
