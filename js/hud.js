// HUD: vitals, hotbar, crosshair, prompts, notifications, radial wheel, overlays
import G from './game.js';
import { ITEMS, iconFor } from './items.js';

const $ = (s) => document.querySelector(s);

export class HUD {
  constructor() {
    this.hotbarEl = $('#hotbar');
    this.toastsEl = $('#toasts');
    this.queueEl = $('#craftq');
    this.promptEl = $('#prompt');
    this.statusEl = $('#status');
    this.radialEl = $('#radial');
    this.targetEl = $('#target-info');
    this.gains = new Map();
    this.radial = null;
    this.hotbarEl.innerHTML = '';
    for (let i = 0; i < 6; i++) {
      const s = document.createElement('div');
      s.className = 'slot';
      s.innerHTML = '';
      this.hotbarEl.append(s);
    }
    this.hotbarEl.addEventListener('mousedown', (e) => e.stopPropagation());
    // compass
    const strip = $('#compass-strip');
    const marks = [];
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    for (let k = -1; k <= 2; k++) for (let d = 0; d < 360; d += 15) {
      const deg = d + k * 360;
      marks.push(`<span class="cm ${names[d] ? 'major' : ''}" style="left:${deg * 3}px">${names[d] || '|'}</span>`);
    }
    strip.innerHTML = marks.join('');
    this.vit = {
      health: { bar: $('#v-health .fill'), val: $('#v-health .val') },
      hunger: { bar: $('#v-hunger .fill'), val: $('#v-hunger .val') },
      thirst: { bar: $('#v-thirst .fill'), val: $('#v-thirst .val') },
      warmth: { bar: $('#v-warmth .fill'), val: $('#v-warmth .val') },
    };
  }

  refreshHotbar() {
    const slots = this.hotbarEl.children;
    for (let i = 0; i < 6; i++) {
      const it = G.inv.hotbar.slots[i];
      const s = slots[i];
      let h = `<span class="slot-label">${i + 1}</span>`;
      if (it) {
        const d = ITEMS[it.id];
        h += `<img src="${iconFor(it.id)}">`;
        if (it.qty > 1 || d.stack > 1) h += `<span class="qty">x${it.qty}</span>`;
        if (d.cond) h += `<div class="cond"><div style="height:${Math.max(0, it.cond / d.cond * 100)}%"></div></div>`;
        if (d.bow) h += `<span class="ammo">${G.inv.count('arrow')}</span>`;
        if (d.gun) h += `<span class="ammo">${it.mag || 0}/${G.inv.count(d.gun.ammo)}</span>`;
      }
      s.innerHTML = h;
      s.classList.toggle('selected', G.player && G.player.slot === i);
      s.classList.toggle('filled', !!it);
    }
  }

  gain(id, qty) {
    const now = performance.now();
    let g = this.gains.get(id);
    if (g && now - g.t < 3500) {
      g.qty += qty; g.t = now;
      g.el.querySelector('.n').textContent = `+${g.qty}`;
      g.el.classList.remove('fade'); void g.el.offsetWidth;
    } else {
      const el = document.createElement('div');
      el.className = 'toast gain';
      el.innerHTML = `<img src="${iconFor(id)}"><span class="name">${ITEMS[id].name}</span><span class="n">+${qty}</span>`;
      this.toastsEl.prepend(el);
      g = { qty, t: now, el };
      this.gains.set(id, g);
    }
    G.audio.play('pickup', { vol: 0.5 });
  }

  toast(text, type = '') {
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = text;
    this.toastsEl.prepend(el);
    el._t = performance.now();
    setTimeout(() => el.classList.add('fade'), 3000);
    setTimeout(() => el.remove(), 3800);
  }

  refreshQueue() {
    const q = G.crafting.queue;
    this.queueEl.innerHTML = '';
    q.forEach((e, i) => {
      const d = document.createElement('div');
      d.className = 'cq';
      d.title = 'Click to cancel';
      d.innerHTML = `<img src="${iconFor(e.recipe.out)}"><span class="n">${e.count > 1 ? 'x' + e.count : ''}</span><div class="bar"><div></div></div>`;
      d.onclick = () => G.crafting.cancel(i);
      this.queueEl.append(d);
    });
    this.updateQueueProgress();
  }
  updateQueueProgress() {
    const q = G.crafting.queue[0];
    const first = this.queueEl.firstChild;
    if (q && first) first.querySelector('.bar div').style.width = `${(1 - q.timeLeft / q.total) * 100}%`;
  }

  setPrompt(text) {
    if (this._prompt === text) return;
    this._prompt = text;
    this.promptEl.innerHTML = text || '';
    this.promptEl.classList.toggle('hidden', !text);
  }

  target(text, frac) {
    if (!text) { this.targetEl.classList.add('hidden'); return; }
    this.targetEl.classList.remove('hidden');
    this.targetEl.innerHTML = `<div>${text}</div>${frac !== undefined ? `<div class="hpbar"><div style="width:${Math.max(0, Math.min(1, frac)) * 100}%"></div></div>` : ''}`;
  }

  hitMarker(head) {
    const h = $('#hitmarker');
    h.classList.remove('show', 'head'); void h.offsetWidth;
    h.classList.add('show'); if (head) h.classList.add('head');
    G.audio.play('hit_marker');
  }

  damageFlash(a) {
    const d = $('#damage');
    d.style.opacity = Math.min(0.85, a / 25 + 0.25);
    clearTimeout(this._df);
    this._df = setTimeout(() => { d.style.opacity = 0; }, 120);
  }

  setVital(k, v, max, text) {
    const o = this.vit[k];
    o.bar.style.width = `${Math.max(0, Math.min(1, v / max)) * 100}%`;
    o.val.textContent = text ?? Math.round(v);
  }

  update(dt) {
    const P = G.player;
    this.setVital('health', P.health, 100);
    this.setVital('hunger', P.hunger, 100);
    this.setVital('thirst', P.thirst, 100);
    this.setVital('warmth', P.warmth, 100, `${Math.round(P.temp)}°C`);
    $('#v-health').classList.toggle('low', P.health < 25);
    $('#v-hunger').classList.toggle('low', P.hunger < 15);
    $('#v-thirst').classList.toggle('low', P.thirst < 15);
    $('#v-warmth').classList.toggle('low', P.warmth < 25);
    // status chips
    const chips = [];
    if (P.bleeding > 0) chips.push(['bleed', 'Bleeding']);
    if (P.temp < 5) chips.push(['cold', P.warmth <= 0 ? 'Freezing' : 'Cold']);
    if (P.wet > 0.05) chips.push(['wet', `Wet ${Math.round(P.wet * 100)}%`]);
    if (P.hunger <= 0) chips.push(['bad', 'Starving']);
    if (P.thirst <= 0) chips.push(['bad', 'Dehydrated']);
    if (P.poison > 0) chips.push(['bad', 'Poisoned']);
    if (P.comfort) chips.push(['good', 'Comfort']);
    if (P.nearFire) chips.push(['good', 'Warm (fire)']);
    const priv = G.building ? G.building.privilegeAt(P.pos) : null;
    if (priv) chips.push(['priv', 'Building Privilege']);
    else if (G.building && G.building.decayingNear(P.pos)) chips.push(['bad', 'Structures decaying']);
    const key = chips.map(c => c[1]).join('|');
    if (key !== this._chips) {
      this._chips = key;
      this.statusEl.innerHTML = chips.map(([c, t]) => `<div class="chip ${c}">${t}</div>`).join('');
    }
    // ammo counter
    const hd = P.heldDef(), hit = P.held();
    const am = document.getElementById('ammo');
    if (hd && hd.gun && !G.invOpen) {
      am.classList.remove('hidden');
      am.innerHTML = `<b>${hit.mag || 0}</b><span>/ ${G.inv.count(hd.gun.ammo)}</span><div class="muted">${hd.name}${P.reloadT > 0 ? ' · reloading' : ''}</div>`;
    } else am.classList.add('hidden');
    // compass & clock
    const deg = ((-P.yaw * 180 / Math.PI) % 360 + 360) % 360;
    document.getElementById('compass-strip').style.transform = `translateX(${-(deg * 3) + 150}px)`;
    $('#clock').textContent = `Day ${G.sky.day} · ${G.sky.clockString()}`;
    // gains fade
    const now = performance.now();
    for (const [id, g] of this.gains) {
      if (now - g.t > 3500) { g.el.classList.add('fade'); }
      if (now - g.t > 4300) { g.el.remove(); this.gains.delete(id); }
    }
    // overlays
    $('#cold-overlay').style.opacity = Math.max(0, (35 - P.warmth) / 35) * 0.8;
    const low = Math.max(0, (30 - P.health) / 30);
    $('#vignette').style.opacity = 0.25 + low * 0.5;
    $('#vignette').classList.toggle('hurt', low > 0);
    $('#underwater').style.opacity = P.camUnderwater ? 1 : 0;
  }

  // -------------------------------------------- radial wheel
  openRadial(title, options, onPick) {
    this.radial = { options, onPick, x: 0, y: 0, sel: -1 };
    const R = this.radialEl;
    R.innerHTML = '';
    const n = options.length;
    options.forEach((o, i) => {
      const a = -Math.PI / 2 + i / n * Math.PI * 2;
      const d = document.createElement('div');
      d.className = 'r-opt' + (o.disabled ? ' disabled' : '');
      d.style.left = `${50 + Math.cos(a) * 36}%`;
      d.style.top = `${50 + Math.sin(a) * 36}%`;
      d.innerHTML = `${o.icon ? `<div class="r-ico">${o.icon}</div>` : ''}<div class="r-lab">${o.label}</div>`;
      R.append(d);
    });
    const c = document.createElement('div');
    c.className = 'r-center';
    c.innerHTML = `<div class="r-title">${title}</div><div class="r-sub"></div>`;
    R.append(c);
    R.classList.remove('hidden');
  }
  radialMove(dx, dy) {
    const r = this.radial; if (!r) return;
    r.x += dx; r.y += dy;
    const l = Math.hypot(r.x, r.y);
    if (l > 120) { r.x *= 120 / l; r.y *= 120 / l; }
    if (l < 25) r.sel = -1;
    else {
      const n = r.options.length;
      let a = Math.atan2(r.y, r.x) + Math.PI / 2;
      a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      r.sel = Math.round(a / (Math.PI * 2) * n) % n;
    }
    const opts = this.radialEl.querySelectorAll('.r-opt');
    opts.forEach((o, i) => o.classList.toggle('sel', i === r.sel));
    const sub = this.radialEl.querySelector('.r-sub');
    const o = r.options[r.sel];
    sub.innerHTML = o ? `<b>${o.label}</b><br>${o.sub || ''}` : '';
  }
  closeRadial(commit = true) {
    const r = this.radial; if (!r) return;
    this.radial = null;
    this.radialEl.classList.add('hidden');
    if (commit && r.sel >= 0) {
      const o = r.options[r.sel];
      if (o.disabled) { G.audio.play('error'); if (o.why) this.toast(o.why, 'warn'); return; }
      G.audio.play('ui');
      r.onPick(o, r.sel);
    }
  }

  // -------------------------------------------- death
  showDeath(cause, bags) {
    const d = $('#death-screen');
    d.classList.remove('hidden');
    $('#death-cause').textContent = cause;
    const list = $('#respawn-list');
    list.innerHTML = '';
    const mk = (label, fn) => { const b = document.createElement('button'); b.className = 'btn big'; b.textContent = label; b.onclick = fn; list.append(b); };
    mk('Respawn on the beach', () => G.player.respawn(null));
    for (const bag of bags) mk(`Respawn at Sleeping Bag (${Math.round(bag.dist)}m)`, () => G.player.respawn(bag));
  }
  hideDeath() { $('#death-screen').classList.add('hidden'); }
}
