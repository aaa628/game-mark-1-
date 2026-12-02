// Survival journal: a guided chain of objectives shown top-left (J to hide/show)
import G from './game.js';

const has = (id) => G.inv.count(id) > 0 || G.inv.wear.slots.some(s => s && s.id === id);
const gained = (id) => (G.stats.gained && G.stats.gained[id]) || 0;
const crafted = (id) => (G.stats.crafted && G.stats.crafted[id]) || 0;
const pieces = (types) => G.building.pieces.filter(p => types.includes(p.type)).length;
const deploy = (t) => G.building.deploys.some(d => d.type === t);
const frac = (v, n) => Math.min(1, v / n);

const STEPS = [
  { t: 'Gather wood', d: 'Hit trees with your rock. Aim for the red X for bonus wood.', p: () => frac(gained('wood'), 200), n: '200 wood' },
  { t: 'Gather stone', d: 'Hit rocks and ore nodes. Strike the glint for a bonus.', p: () => frac(gained('stone'), 100), n: '100 stone' },
  { t: 'Collect cloth', d: 'Press E on tall hemp plants.', p: () => frac(gained('cloth'), 30), n: '30 cloth' },
  { t: 'Craft a Stone Hatchet', d: 'Press TAB to open crafting.', p: () => (crafted('stone_hatchet') || has('stone_hatchet') ? 1 : 0) },
  { t: 'Craft a Building Plan', d: 'You need a base before nightfall.', p: () => (crafted('building_plan') || has('building_plan') ? 1 : 0) },
  { t: 'Lay a foundation', d: 'Equip the Building Plan, hold right click to pick a piece, left click to place.', p: () => frac(pieces(['foundation', 'tri_foundation']), 1) },
  { t: 'Raise walls and a doorway', d: 'Snap walls onto the foundation edges.', p: () => frac(pieces(['wall', 'doorway']), 4), n: '4 walls' },
  { t: 'Place a Tool Cupboard', d: 'Stops your base from decaying. Place it on a foundation.', p: () => (deploy('tool_cupboard') ? 1 : 0) },
  { t: 'Light a Camp Fire', d: 'Put wood inside and turn it on. It keeps you warm.', p: () => (G.stats.fireLit ? 1 : 0) },
  { t: 'Hunt an animal', d: 'Deer and boar flee. Wolves and bears fight back.', p: () => frac(G.stats.kills || 0, 1) },
  { t: 'Eat cooked meat', d: 'Harvest a corpse, cook the raw meat in your campfire.', p: () => (G.stats.ateCooked ? 1 : 0) },
  { t: 'Smelt metal', d: 'Mine metal ore, smelt it in a Furnace (stone + wood + animal fat).', p: () => frac(gained('metal_frags'), 100), n: '100 metal fragments' },
  { t: 'Build a Workbench', d: 'Unlocks guns, ammo and metal tools.', p: () => (deploy('workbench') ? 1 : 0) },
  { t: 'Get a firearm', d: 'Craft an Eoka or Revolver, or loot one from a military crate.', p: () => (['eoka', 'revolver', 'crossbow'].some(has) ? 1 : 0) },
  { t: 'Explore the Radio Station', d: 'Check your map (M). Military crates hold the best loot.', p: () => (G.stats.visitedMonument ? 1 : 0) },
  { t: 'Survive the first night', d: 'Stay warm, fed and alive until morning.', p: () => (G.sky.day >= 2 && G.sky.time > 7 ? 1 : 0) },
];

export class Journal {
  constructor() {
    this.el = document.getElementById('objective');
    this.visible = true;
    this.step = 0;
    this._t = 0;
  }
  toggle() { this.visible = !this.visible; this.render(true); }
  update(dt) {
    this._t -= dt;
    if (this._t > 0) return;
    this._t = 0.5;
    while (this.step < STEPS.length && STEPS[this.step].p() >= 1) {
      this.step++;
      if (G.started) {
        G.audio.play('craft_done');
        G.hud.toast(this.step < STEPS.length ? `Objective complete: ${STEPS[this.step - 1].t}` : 'Journal complete - the island is yours', 'good');
      }
    }
    this.render();
  }
  render(force) {
    const el = this.el;
    if (!G.started || !this.visible || G.invOpen) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    if (this.step >= STEPS.length) {
      el.innerHTML = `<div class="ob-title">JOURNAL COMPLETE</div>Free play: expand your base, raid the Radio Station and survive.<div class="muted small">J to hide</div>`;
      return;
    }
    const s = STEPS[this.step], p = s.p();
    el.innerHTML = `<div class="ob-title">OBJECTIVE ${this.step + 1}/${STEPS.length}</div><b>${s.t}</b>${s.n ? ` <span class="muted">(${s.n})</span>` : ''}<div class="muted small">${s.d}</div><div class="ob-bar"><div style="width:${Math.round(p * 100)}%"></div></div>`;
  }
}
