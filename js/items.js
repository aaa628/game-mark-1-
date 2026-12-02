// Item definitions, crafting recipes, loot tables and procedurally drawn icons

export const ITEMS = {
  // ---------- resources ----------
  wood: { name: 'Wood', cat: 'Resources', stack: 1000, desc: 'Basic building and crafting material. Chop trees to collect.' },
  stone: { name: 'Stones', cat: 'Resources', stack: 1000, desc: 'Gathered from boulders. Used for tools and stone construction.' },
  metal_ore: { name: 'Metal Ore', cat: 'Resources', stack: 1000, desc: 'Raw ore. Smelt it in a furnace to get Metal Fragments.' },
  metal_frags: { name: 'Metal Fragments', cat: 'Resources', stack: 1000, desc: 'Smelted metal used for advanced tools and sheet metal upgrades.' },
  cloth: { name: 'Cloth', cat: 'Resources', stack: 1000, desc: 'Fibers from hemp plants. Used for clothing, bows and bandages.' },
  scrap: { name: 'Scrap', cat: 'Resources', stack: 1000, desc: 'Salvaged junk. Needed for metal tools.' },
  rope: { name: 'Rope', cat: 'Resources', stack: 50, desc: 'A crafting component.' },
  leather: { name: 'Leather', cat: 'Resources', stack: 1000, desc: 'Harvested from animal corpses.' },
  animal_fat: { name: 'Animal Fat', cat: 'Resources', stack: 1000, desc: 'Harvested from animals. Used to build a furnace.' },
  sulfur_ore: { name: 'Sulfur Ore', cat: 'Resources', stack: 1000, desc: 'Yellow ore from sulfur nodes. Smelt it in a furnace.' },
  sulfur: { name: 'Sulfur', cat: 'Resources', stack: 1000, desc: 'Refined sulfur. Mix with charcoal to make gunpowder.' },
  charcoal: { name: 'Charcoal', cat: 'Resources', stack: 1000, desc: 'Left over when wood burns in a campfire or furnace.' },
  gunpowder: { name: 'Gun Powder', cat: 'Resources', stack: 1000, desc: 'Explosive powder for ammunition.' },
  // ---------- food ----------
  raw_meat: { name: 'Raw Meat', cat: 'Food', stack: 20, desc: 'Uncooked meat. Eating it raw can make you sick. Cook it in a campfire.', food: { hunger: 6, thirst: 0, health: -4 } },
  cooked_meat: { name: 'Cooked Meat', cat: 'Food', stack: 20, desc: 'Nicely cooked meat. Restores lots of food.', food: { hunger: 30, thirst: 2, health: 6 } },
  burnt_meat: { name: 'Burnt Meat', cat: 'Food', stack: 20, desc: 'Charred. Still edible, barely.', food: { hunger: 8, thirst: -3, health: 0 } },
  berries: { name: 'Wild Berries', cat: 'Food', stack: 20, desc: 'Sweet and juicy. A little food and water.', food: { hunger: 7, thirst: 6, health: 1 } },
  mushroom: { name: 'Mushroom', cat: 'Food', stack: 10, desc: 'A small edible mushroom.', food: { hunger: 9, thirst: 3, health: 1 } },
  beans: { name: 'Can of Beans', cat: 'Food', stack: 10, desc: 'Canned food found in barrels and crates.', food: { hunger: 40, thirst: 6, health: 3 } },
  water_bottle: { name: 'Water Bottle', cat: 'Food', stack: 5, desc: 'Clean drinking water.', food: { hunger: 0, thirst: 35, health: 0 } },
  // ---------- tools / weapons ----------
  rock: { name: 'Rock', cat: 'Tools', stack: 1, desc: 'A rock. Crude, but it can gather wood and stone.', tool: { damage: 10, tree: 0.55, ore: 0.55, flesh: 0.4, range: 2.1, swing: 0.72, hit: 0.42 }, cond: 120 },
  torch: { name: 'Torch', cat: 'Tools', stack: 1, desc: 'A burning torch. Lights the way at night.', tool: { damage: 6, tree: 0.1, ore: 0.1, flesh: 0.2, range: 2.0, swing: 0.6, hit: 0.35 }, torch: true, cond: 600 },
  stone_hatchet: { name: 'Stone Hatchet', cat: 'Tools', stack: 1, desc: 'A crude axe. Much better at cutting wood.', tool: { damage: 15, tree: 1.0, ore: 0.25, flesh: 0.8, range: 2.2, swing: 0.8, hit: 0.45 }, cond: 180 },
  stone_pickaxe: { name: 'Stone Pickaxe', cat: 'Tools', stack: 1, desc: 'Breaks rocks and ore efficiently.', tool: { damage: 15, tree: 0.25, ore: 1.0, flesh: 0.5, range: 2.2, swing: 0.85, hit: 0.47 }, cond: 180 },
  metal_hatchet: { name: 'Salvaged Hatchet', cat: 'Tools', stack: 1, desc: 'A metal hatchet. Fast wood gathering.', tool: { damage: 22, tree: 1.6, ore: 0.3, flesh: 1.1, range: 2.3, swing: 0.75, hit: 0.42 }, cond: 350 },
  metal_pickaxe: { name: 'Salvaged Pickaxe', cat: 'Tools', stack: 1, desc: 'A metal pickaxe. Fast ore gathering.', tool: { damage: 22, tree: 0.3, ore: 1.6, flesh: 0.6, range: 2.3, swing: 0.8, hit: 0.45 }, cond: 350 },
  wooden_spear: { name: 'Wooden Spear', cat: 'Weapons', stack: 1, desc: 'Long reach melee weapon. Hold right click to aim and throw.', tool: { damage: 32, tree: 0.15, ore: 0.1, flesh: 0.7, range: 3.1, swing: 0.7, hit: 0.38, thrust: true }, throwable: true, cond: 150 },
  hunting_bow: { name: 'Hunting Bow', cat: 'Weapons', stack: 1, desc: 'Hold right click to draw, left click to fire. Uses Wooden Arrows.', bow: true, cond: 200 },
  arrow: { name: 'Wooden Arrow', cat: 'Ammo', stack: 64, desc: 'Ammunition for the Hunting Bow and Crossbow.' },
  eoka: { name: 'Eoka Pistol', cat: 'Weapons', stack: 1, desc: 'A crude flintlock shotgun. Hold left click to strike the flint until it fires. Uses Handmade Shells.', gun: { ammo: 'handmade_shell', mag: 1, pellets: 10, damage: 11, spread: 0.07, speed: 160, rate: 0.5, reload: 2.2, flint: 0.35, recoil: 0.09, sound: 'eoka' }, cond: 80 },
  revolver: { name: 'Revolver', cat: 'Weapons', stack: 1, desc: 'Six-shot revolver. R to reload, right click to aim. Uses Pistol Bullets.', gun: { ammo: 'pistol_ammo', mag: 6, pellets: 1, damage: 38, spread: 0.012, speed: 260, rate: 0.28, reload: 2.6, recoil: 0.05, sound: 'revolver' }, cond: 250 },
  crossbow: { name: 'Crossbow', cat: 'Weapons', stack: 1, desc: 'Powerful, slow to reload. Fires Wooden Arrows. R to reload.', gun: { ammo: 'arrow', mag: 1, pellets: 1, damage: 72, spread: 0.002, speed: 80, rate: 0.4, reload: 2.8, recoil: 0.03, sound: 'crossbow', arrow: true }, cond: 200 },
  handmade_shell: { name: 'Handmade Shell', cat: 'Ammo', stack: 64, desc: 'Crude shotgun shell for the Eoka.' },
  pistol_ammo: { name: 'Pistol Bullet', cat: 'Ammo', stack: 128, desc: 'Ammunition for the Revolver.' },
  // ---------- medical ----------
  bandage: { name: 'Bandage', cat: 'Medical', stack: 5, desc: 'Stops bleeding and heals a little.', med: { heal: 12, bleed: true } },
  // ---------- clothing ----------
  burlap_headwrap: { name: 'Burlap Headwrap', cat: 'Clothing', stack: 1, desc: 'Keeps your head warm. +2°C', wear: { slot: 0, warmth: 2.5, armor: 0.05 } },
  burlap_shirt: { name: 'Burlap Shirt', cat: 'Clothing', stack: 1, desc: 'Crude shirt. +5°C', wear: { slot: 1, warmth: 5, armor: 0.08 } },
  burlap_trousers: { name: 'Burlap Trousers', cat: 'Clothing', stack: 1, desc: 'Crude trousers. +4°C', wear: { slot: 2, warmth: 4, armor: 0.07 } },
  burlap_shoes: { name: 'Burlap Shoes', cat: 'Clothing', stack: 1, desc: 'Wrapped feet. +2°C', wear: { slot: 3, warmth: 2.5, armor: 0.04 } },
  // ---------- construction ----------
  building_plan: { name: 'Building Plan', cat: 'Construction', stack: 1, desc: 'Place structures. Right click (hold) to choose the piece, R to rotate.', plan: true },
  hammer: { name: 'Hammer', cat: 'Construction', stack: 1, desc: 'Hit structures to repair. Hold right click on a structure to upgrade, rotate or demolish.', hammer: true },
  campfire: { name: 'Camp Fire', cat: 'Items', stack: 1, desc: 'Cook food and keep warm. Burns wood.', deploy: 'campfire' },
  furnace: { name: 'Furnace', cat: 'Items', stack: 1, desc: 'Smelts Metal Ore into Metal Fragments. Burns wood.', deploy: 'furnace' },
  tool_cupboard: { name: 'Tool Cupboard', cat: 'Items', stack: 1, desc: 'Grants building privilege and stops nearby structures from decaying. Must be placed on a foundation or floor.', deploy: 'tool_cupboard' },
  workbench: { name: 'Workbench Level 1', cat: 'Items', stack: 1, desc: 'Stand near it to craft advanced items: guns, ammo, gunpowder and metal tools.', deploy: 'workbench' },
  wood_box: { name: 'Wood Storage Box', cat: 'Items', stack: 1, desc: 'Stores 18 stacks of items.', deploy: 'wood_box' },
  sleeping_bag: { name: 'Sleeping Bag', cat: 'Items', stack: 1, desc: 'Respawn point. Choose it when you die.', deploy: 'sleeping_bag' },
};
for (const [id, d] of Object.entries(ITEMS)) d.id = id;

export const RECIPES = [
  { out: 'stone_hatchet', qty: 1, time: 6, cost: { wood: 200, stone: 100 } },
  { out: 'stone_pickaxe', qty: 1, time: 6, cost: { wood: 200, stone: 100 } },
  { out: 'building_plan', qty: 1, time: 2, cost: { wood: 20 } },
  { out: 'hammer', qty: 1, time: 3, cost: { wood: 100 } },
  { out: 'campfire', qty: 1, time: 4, cost: { wood: 100 } },
  { out: 'wooden_spear', qty: 1, time: 5, cost: { wood: 300 } },
  { out: 'hunting_bow', qty: 1, time: 8, cost: { wood: 200, cloth: 50 } },
  { out: 'arrow', qty: 2, time: 2, cost: { wood: 25, stone: 10 } },
  { out: 'bandage', qty: 1, time: 2, cost: { cloth: 4 } },
  { out: 'burlap_headwrap', qty: 1, time: 3, cost: { cloth: 10 } },
  { out: 'burlap_shirt', qty: 1, time: 4, cost: { cloth: 20 } },
  { out: 'burlap_trousers', qty: 1, time: 4, cost: { cloth: 20 } },
  { out: 'burlap_shoes', qty: 1, time: 3, cost: { cloth: 10, leather: 5 } },
  { out: 'tool_cupboard', qty: 1, time: 8, cost: { wood: 600 } },
  { out: 'torch', qty: 1, time: 2, cost: { wood: 20, cloth: 5 } },
  { out: 'rope', qty: 1, time: 2, cost: { cloth: 15 } },
  { out: 'furnace', qty: 1, time: 8, cost: { stone: 200, wood: 100, animal_fat: 25 } },
  { out: 'wood_box', qty: 1, time: 4, cost: { wood: 150 } },
  { out: 'sleeping_bag', qty: 1, time: 5, cost: { cloth: 30 } },
  { out: 'workbench', qty: 1, time: 10, cost: { wood: 500, metal_frags: 100, scrap: 50 } },
  { out: 'metal_hatchet', qty: 1, time: 8, cost: { wood: 100, metal_frags: 75, scrap: 10 }, wb: true },
  { out: 'metal_pickaxe', qty: 1, time: 8, cost: { wood: 100, metal_frags: 125, scrap: 10 }, wb: true },
  { out: 'gunpowder', qty: 10, time: 3, cost: { charcoal: 30, sulfur: 20 }, wb: true },
  { out: 'handmade_shell', qty: 2, time: 3, cost: { gunpowder: 5, stone: 5 } },
  { out: 'pistol_ammo', qty: 4, time: 3, cost: { gunpowder: 5, metal_frags: 10 }, wb: true },
  { out: 'eoka', qty: 1, time: 8, cost: { wood: 75, metal_frags: 30, scrap: 15 }, wb: true },
  { out: 'revolver', qty: 1, time: 12, cost: { metal_frags: 125, scrap: 40, rope: 1 }, wb: true },
  { out: 'crossbow', qty: 1, time: 10, cost: { wood: 200, metal_frags: 75, rope: 2 }, wb: true },
  { out: 'water_bottle', qty: 1, time: 1, cost: { cloth: 2 }, needWater: true },
];

// Building tiers
export const TIERS = {
  twig: { name: 'Twig', hp: 10, cost: (f) => ({ wood: Math.round(50 * f) }) },
  wood: { name: 'Wood', hp: 250, cost: (f) => ({ wood: Math.round(200 * f) }) },
  stone: { name: 'Stone', hp: 500, cost: (f) => ({ stone: Math.round(300 * f) }) },
  metal: { name: 'Sheet Metal', hp: 1000, cost: (f) => ({ metal_frags: Math.round(200 * f) }) },
};
export const TIER_ORDER = ['twig', 'wood', 'stone', 'metal'];

export const LOOT = {
  barrel: [
    { id: 'scrap', min: 2, max: 5, p: 1 },
    { id: 'metal_frags', min: 10, max: 25, p: 0.5 },
    { id: 'cloth', min: 5, max: 15, p: 0.3 },
    { id: 'rope', min: 1, max: 1, p: 0.25 },
    { id: 'beans', min: 1, max: 1, p: 0.15 },
    { id: 'water_bottle', min: 1, max: 1, p: 0.12 },
    { id: 'bandage', min: 1, max: 2, p: 0.12 },
    { id: 'arrow', min: 3, max: 6, p: 0.1 },
  ],
  military: [
    { id: 'scrap', min: 15, max: 30, p: 1 },
    { id: 'metal_frags', min: 50, max: 120, p: 0.8 },
    { id: 'pistol_ammo', min: 8, max: 20, p: 0.45 },
    { id: 'handmade_shell', min: 6, max: 12, p: 0.35 },
    { id: 'gunpowder', min: 20, max: 50, p: 0.35 },
    { id: 'sulfur', min: 30, max: 80, p: 0.3 },
    { id: 'revolver', min: 1, max: 1, p: 0.12 },
    { id: 'crossbow', min: 1, max: 1, p: 0.1 },
    { id: 'eoka', min: 1, max: 1, p: 0.15 },
    { id: 'bandage', min: 2, max: 4, p: 0.4 },
    { id: 'beans', min: 1, max: 3, p: 0.35 },
    { id: 'rope', min: 1, max: 3, p: 0.4 },
  ],
  crate: [
    { id: 'scrap', min: 5, max: 12, p: 1 },
    { id: 'metal_frags', min: 20, max: 50, p: 0.6 },
    { id: 'rope', min: 1, max: 2, p: 0.35 },
    { id: 'bandage', min: 1, max: 3, p: 0.3 },
    { id: 'beans', min: 1, max: 2, p: 0.3 },
    { id: 'water_bottle', min: 1, max: 2, p: 0.25 },
    { id: 'arrow', min: 6, max: 12, p: 0.25 },
    { id: 'cloth', min: 10, max: 30, p: 0.3 },
    { id: 'burlap_shirt', min: 1, max: 1, p: 0.08 },
    { id: 'hunting_bow', min: 1, max: 1, p: 0.05 },
    { id: 'pistol_ammo', min: 4, max: 8, p: 0.12 },
    { id: 'eoka', min: 1, max: 1, p: 0.03 },
    { id: 'metal_hatchet', min: 1, max: 1, p: 0.04 },
    { id: 'metal_pickaxe', min: 1, max: 1, p: 0.04 },
  ],
};

export function rollLoot(table) {
  const out = [];
  for (const e of LOOT[table]) {
    if (Math.random() < e.p) out.push({ id: e.id, qty: e.min + Math.floor(Math.random() * (e.max - e.min + 1)) });
  }
  return out;
}

export function makeItem(id, qty = 1) {
  const d = ITEMS[id];
  const it = { id, qty };
  if (d && d.cond) it.cond = d.cond;
  return it;
}

// ------------------------- icons -------------------------
const iconCache = {};
export function iconFor(id) {
  if (iconCache[id]) return iconCache[id];
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  drawIcon(x, id);
  iconCache[id] = c.toDataURL();
  return iconCache[id];
}

function grad(x, x0, y0, x1, y1, stops) {
  const g = x.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
}
function rgrad(x, cx, cy, r, stops) {
  const g = x.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
}
function log(x, cx, cy, len, rad, ang) {
  x.save(); x.translate(cx, cy); x.rotate(ang);
  x.fillStyle = grad(x, 0, -rad, 0, rad, ['#8a5d33', '#6b4426', '#3e2614']);
  x.fillRect(-len / 2, -rad, len, rad * 2);
  x.fillStyle = '#d9b07a'; x.beginPath(); x.ellipse(len / 2, 0, rad * 0.45, rad, 0, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#9c7448'; x.lineWidth = 1; x.beginPath(); x.ellipse(len / 2, 0, rad * 0.25, rad * 0.55, 0, 0, Math.PI * 2); x.stroke();
  x.restore();
}
function stoneBlob(x, cx, cy, r, col = ['#bbb', '#888', '#555']) {
  x.fillStyle = rgrad(x, cx, cy, r, col);
  x.beginPath();
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; const rr = r * (0.8 + 0.2 * Math.sin(i * 2.7 + cx)); x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.85); }
  x.closePath(); x.fill();
}
function handle(x, x0, y0, x1, y1, w = 6) {
  x.strokeStyle = '#3a2412'; x.lineWidth = w + 2; x.lineCap = 'round';
  x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
  x.strokeStyle = '#8a6038'; x.lineWidth = w;
  x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke();
}
function shirtShape(x, col) {
  x.fillStyle = col; x.strokeStyle = '#3d2f1c'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(20, 12); x.lineTo(8, 20); x.lineTo(12, 32); x.lineTo(18, 28); x.lineTo(18, 54); x.lineTo(46, 54); x.lineTo(46, 28); x.lineTo(52, 32); x.lineTo(56, 20); x.lineTo(44, 12); x.quadraticCurveTo(32, 20, 20, 12); x.fill(); x.stroke();
}

function drawIcon(x, id) {
  x.lineJoin = 'round';
  const burlap = '#b49a6a';
  switch (id) {
    case 'wood': log(x, 30, 40, 40, 8, -0.3); log(x, 34, 26, 40, 8, -0.3); break;
    case 'stone': stoneBlob(x, 22, 40, 13); stoneBlob(x, 42, 42, 12); stoneBlob(x, 32, 26, 12, ['#ccc', '#999', '#666']); break;
    case 'metal_ore': stoneBlob(x, 32, 34, 22, ['#8a7d70', '#5c524a', '#2f2a26']);
      x.fillStyle = '#c98a4a'; for (const [a, b] of [[24, 30], [38, 26], [34, 42], [44, 36], [22, 40]]) { x.beginPath(); x.arc(a, b, 3, 0, 7); x.fill(); } break;
    case 'metal_frags':
      for (const [a, b, r] of [[22, 30, 0.3], [40, 26, -0.5], [30, 42, 0.9], [44, 44, 0.2]]) {
        x.save(); x.translate(a, b); x.rotate(r); x.fillStyle = grad(x, -10, -6, 10, 6, ['#ddd', '#888', '#555']);
        x.beginPath(); x.moveTo(-10, -4); x.lineTo(6, -8); x.lineTo(11, 3); x.lineTo(-4, 8); x.closePath(); x.fill(); x.restore();
      } break;
    case 'cloth':
      x.fillStyle = grad(x, 10, 16, 54, 50, ['#e1d3a8', '#bfa874', '#8e7a50']);
      x.beginPath(); x.moveTo(10, 20); x.quadraticCurveTo(32, 12, 54, 20); x.lineTo(54, 46); x.quadraticCurveTo(32, 54, 10, 46); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(80,60,30,0.5)'; for (let i = 14; i < 54; i += 5) { x.beginPath(); x.moveTo(i, 18); x.lineTo(i, 48); x.stroke(); } break;
    case 'scrap':
      x.fillStyle = '#7d6e5c'; x.fillRect(14, 30, 22, 16);
      x.fillStyle = '#a2541f'; x.beginPath(); x.arc(42, 30, 11, 0, 7); x.fill(); x.fillStyle = '#4a3a2a'; x.beginPath(); x.arc(42, 30, 4, 0, 7); x.fill();
      x.strokeStyle = '#999'; x.lineWidth = 3; x.beginPath(); x.moveTo(16, 20); x.lineTo(34, 14); x.stroke();
      x.fillStyle = '#5a6670'; x.fillRect(26, 40, 20, 8); break;
    case 'rope':
      x.strokeStyle = '#8f7445'; x.lineWidth = 6;
      for (let i = 0; i < 3; i++) { x.beginPath(); x.ellipse(32, 32, 20 - i * 6, 14 - i * 4, 0, 0, Math.PI * 2); x.stroke(); }
      x.strokeStyle = '#c9ab72'; x.lineWidth = 2; x.setLineDash([3, 3]);
      for (let i = 0; i < 3; i++) { x.beginPath(); x.ellipse(32, 32, 20 - i * 6, 14 - i * 4, 0, 0, Math.PI * 2); x.stroke(); }
      x.setLineDash([]); break;
    case 'leather':
      x.fillStyle = grad(x, 10, 10, 54, 54, ['#a06a3a', '#7a4a24', '#552f15']);
      x.beginPath(); x.moveTo(14, 14); x.lineTo(30, 10); x.lineTo(50, 16); x.lineTo(54, 34); x.lineTo(46, 52); x.lineTo(24, 54); x.lineTo(10, 40); x.closePath(); x.fill(); break;
    case 'animal_fat':
      x.fillStyle = rgrad(x, 32, 34, 20, ['#fff8dc', '#efe0a8', '#c9b070']);
      x.beginPath(); x.ellipse(32, 36, 20, 14, 0.2, 0, Math.PI * 2); x.fill(); break;
    case 'raw_meat': case 'cooked_meat': case 'burnt_meat': {
      const cols = id === 'raw_meat' ? ['#e8707a', '#b83040', '#701820'] : id === 'cooked_meat' ? ['#c07a40', '#7a3f18', '#3e1e08'] : ['#3a3a3a', '#1f1a18', '#0c0a08'];
      x.fillStyle = rgrad(x, 30, 32, 22, cols);
      x.beginPath(); x.ellipse(30, 34, 20, 15, -0.4, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#eee2cc'; x.fillRect(44, 18, 12, 5); x.beginPath(); x.arc(56, 18, 4, 0, 7); x.arc(56, 23, 4, 0, 7); x.fill();
      if (id === 'raw_meat') { x.strokeStyle = 'rgba(255,230,230,0.7)'; x.lineWidth = 2; x.beginPath(); x.moveTo(18, 30); x.quadraticCurveTo(30, 24, 40, 34); x.stroke(); }
      break;
    }
    case 'mushroom':
      x.fillStyle = '#e8dcc0'; x.fillRect(27, 32, 10, 20);
      x.fillStyle = rgrad(x, 32, 28, 20, ['#d0864a', '#9a4e22', '#5a2a10']);
      x.beginPath(); x.ellipse(32, 30, 20, 12, 0, Math.PI, 0); x.fill();
      x.fillStyle = '#f4e8d0'; for (const [a, b] of [[24, 24], [36, 21], [42, 27]]) { x.beginPath(); x.arc(a, b, 2.2, 0, 7); x.fill(); } break;
    case 'beans':
      x.fillStyle = grad(x, 16, 0, 48, 0, ['#777', '#ddd', '#888', '#555']); x.fillRect(16, 12, 32, 42);
      x.fillStyle = '#b03a20'; x.fillRect(16, 22, 32, 22); x.fillStyle = '#f0d070'; x.font = 'bold 9px sans-serif'; x.fillText('BEANS', 18, 36);
      x.fillStyle = '#aaa'; x.beginPath(); x.ellipse(32, 12, 16, 4, 0, 0, 7); x.fill(); break;
    case 'water_bottle':
      x.fillStyle = 'rgba(150,200,240,0.6)'; x.strokeStyle = '#cfe6ff'; x.lineWidth = 2;
      x.beginPath(); x.moveTo(24, 18); x.lineTo(40, 18); x.lineTo(44, 26); x.lineTo(44, 56); x.lineTo(20, 56); x.lineTo(20, 26); x.closePath(); x.fill(); x.stroke();
      x.fillStyle = '#2f6fb0'; x.fillRect(26, 8, 12, 10); x.fillStyle = 'rgba(60,130,210,0.8)'; x.fillRect(21, 34, 22, 21); break;
    case 'rock': stoneBlob(x, 32, 34, 20); break;
    case 'torch':
      handle(x, 20, 56, 38, 22, 7);
      x.fillStyle = burlap; x.fillRect(32, 18, 12, 10);
      x.fillStyle = rgrad(x, 40, 14, 12, ['#fff6c0', '#ffaa30', 'rgba(255,60,0,0)']); x.beginPath(); x.arc(40, 14, 12, 0, 7); x.fill(); break;
    case 'stone_hatchet': case 'metal_hatchet':
      handle(x, 18, 58, 42, 10, 6);
      if (id === 'stone_hatchet') { stoneBlob(x, 40, 18, 12); x.fillStyle = burlap; x.fillRect(34, 16, 8, 8); }
      else { x.fillStyle = grad(x, 28, 8, 56, 30, ['#ddd', '#777']); x.beginPath(); x.moveTo(36, 8); x.lineTo(56, 6); x.lineTo(54, 30); x.lineTo(38, 22); x.closePath(); x.fill(); }
      break;
    case 'stone_pickaxe': case 'metal_pickaxe':
      handle(x, 18, 58, 40, 16, 6);
      x.fillStyle = id === 'stone_pickaxe' ? '#8a8a88' : grad(x, 10, 0, 60, 30, ['#ddd', '#777']);
      x.beginPath(); x.moveTo(12, 22); x.quadraticCurveTo(38, 2, 60, 18); x.lineTo(56, 22); x.quadraticCurveTo(38, 12, 16, 28); x.closePath(); x.fill();
      if (id === 'stone_pickaxe') { x.fillStyle = burlap; x.fillRect(34, 12, 8, 9); } break;
    case 'wooden_spear':
      handle(x, 8, 58, 52, 12, 5);
      x.fillStyle = '#c9a070'; x.beginPath(); x.moveTo(50, 14); x.lineTo(60, 4); x.lineTo(54, 18); x.closePath(); x.fill(); break;
    case 'hunting_bow':
      x.strokeStyle = '#6b4426'; x.lineWidth = 5; x.beginPath(); x.moveTo(14, 8); x.quadraticCurveTo(56, 32, 14, 56); x.stroke();
      x.strokeStyle = '#ddd'; x.lineWidth = 1; x.beginPath(); x.moveTo(14, 8); x.lineTo(14, 56); x.stroke();
      x.fillStyle = burlap; x.fillRect(30, 28, 7, 8); break;
    case 'arrow':
      handle(x, 12, 52, 50, 14, 3);
      x.fillStyle = '#888'; x.beginPath(); x.moveTo(48, 10); x.lineTo(58, 6); x.lineTo(54, 16); x.closePath(); x.fill();
      x.fillStyle = '#ddd'; x.beginPath(); x.moveTo(12, 52); x.lineTo(8, 46); x.lineTo(18, 48); x.closePath(); x.fill();
      x.beginPath(); x.moveTo(12, 52); x.lineTo(18, 58); x.lineTo(16, 48); x.closePath(); x.fill(); break;
    case 'bandage':
      x.fillStyle = grad(x, 10, 20, 54, 44, ['#fff', '#ddd', '#bbb']);
      x.beginPath(); x.ellipse(26, 32, 14, 16, 0, 0, 7); x.fill(); x.fillRect(26, 22, 28, 20);
      x.strokeStyle = '#c33'; x.lineWidth = 3; x.beginPath(); x.moveTo(40, 26); x.lineTo(40, 38); x.moveTo(34, 32); x.lineTo(46, 32); x.stroke(); break;
    case 'burlap_headwrap':
      x.fillStyle = burlap; x.beginPath(); x.ellipse(32, 34, 20, 18, 0, Math.PI, 0); x.lineTo(52, 42); x.lineTo(12, 42); x.fill();
      x.strokeStyle = '#7d6a44'; x.lineWidth = 2; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(12, 24 + i * 5); x.lineTo(52, 22 + i * 5); x.stroke(); } break;
    case 'burlap_shirt': shirtShape(x, burlap); break;
    case 'burlap_trousers':
      x.fillStyle = burlap; x.strokeStyle = '#3d2f1c'; x.lineWidth = 2;
      x.beginPath(); x.moveTo(18, 10); x.lineTo(46, 10); x.lineTo(50, 56); x.lineTo(36, 56); x.lineTo(32, 26); x.lineTo(28, 56); x.lineTo(14, 56); x.closePath(); x.fill(); x.stroke(); break;
    case 'burlap_shoes':
      x.fillStyle = burlap; x.strokeStyle = '#3d2f1c'; x.lineWidth = 2;
      for (const ox of [0, 22]) { x.beginPath(); x.moveTo(10 + ox, 20); x.lineTo(22 + ox, 20); x.lineTo(24 + ox, 44); x.lineTo(30 + ox, 50); x.lineTo(8 + ox, 52); x.closePath(); x.fill(); x.stroke(); } break;
    case 'building_plan':
      x.fillStyle = '#2a5d9f'; x.fillRect(10, 12, 44, 40);
      x.strokeStyle = 'rgba(220,235,255,0.9)'; x.lineWidth = 2; x.strokeRect(18, 28, 18, 16); x.strokeRect(36, 22, 10, 22);
      x.beginPath(); x.moveTo(18, 28); x.lineTo(27, 20); x.lineTo(36, 28); x.stroke(); break;
    case 'hammer':
      handle(x, 18, 58, 38, 18, 6);
      x.fillStyle = grad(x, 20, 6, 50, 24, ['#a8a8a8', '#606060']); x.save(); x.translate(38, 16); x.rotate(0.45); x.fillRect(-16, -6, 30, 12); x.restore(); break;
    case 'campfire':
      x.fillStyle = '#777'; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; x.beginPath(); x.arc(32 + Math.cos(a) * 20, 46 + Math.sin(a) * 7, 5, 0, 7); x.fill(); }
      log(x, 32, 42, 30, 4, 0.5); log(x, 32, 42, 30, 4, -0.5);
      x.fillStyle = rgrad(x, 32, 30, 14, ['#fff3b0', '#ff9a20', 'rgba(255,60,0,0)']); x.beginPath(); x.arc(32, 30, 14, 0, 7); x.fill(); break;
    case 'sulfur_ore': stoneBlob(x, 32, 34, 22, ['#c8b04a', '#8a7a2a', '#4a4020']);
      x.fillStyle = '#f0e040'; for (const [a, b] of [[24, 30], [38, 26], [34, 42], [44, 36]]) { x.beginPath(); x.arc(a, b, 3, 0, 7); x.fill(); } break;
    case 'sulfur': x.fillStyle = rgrad(x, 32, 36, 22, ['#fff6a0', '#e6d030', '#a08a10']); x.beginPath(); x.moveTo(10, 50); x.lineTo(32, 14); x.lineTo(54, 50); x.closePath(); x.fill(); break;
    case 'charcoal': for (const [a, b] of [[22, 38], [40, 40], [32, 26]]) { x.fillStyle = rgrad(x, a, b, 12, ['#555', '#222', '#000']); x.fillRect(a - 10, b - 6, 20, 12); } break;
    case 'gunpowder': x.fillStyle = rgrad(x, 32, 40, 22, ['#666', '#333', '#111']); x.beginPath(); x.ellipse(32, 42, 22, 12, 0, 0, 7); x.fill();
      x.fillStyle = '#444'; for (let i = 0; i < 30; i++) { x.fillRect(12 + Math.random() * 40, 30 + Math.random() * 20, 2, 2); } break;
    case 'berries': for (const [a, b] of [[24, 34], [36, 30], [30, 42], [42, 42], [20, 46]]) { x.fillStyle = rgrad(x, a, b, 8, ['#ff8a9a', '#c0182a', '#600010']); x.beginPath(); x.arc(a, b, 8, 0, 7); x.fill(); }
      x.fillStyle = '#4a7a2a'; x.beginPath(); x.ellipse(40, 18, 10, 5, -0.5, 0, 7); x.fill(); break;
    case 'handmade_shell': for (const o of [0, 16]) { x.fillStyle = '#b43a20'; x.fillRect(16 + o, 16, 12, 30); x.fillStyle = '#c9a040'; x.fillRect(16 + o, 44, 12, 6); } break;
    case 'pistol_ammo': for (const o of [0, 12, 24]) { x.fillStyle = '#c9a040'; x.fillRect(14 + o, 26, 9, 24); x.fillStyle = '#9a7a50'; x.beginPath(); x.ellipse(18.5 + o, 26, 4.5, 8, 0, Math.PI, 0); x.fill(); } break;
    case 'eoka': handle(x, 14, 52, 30, 40, 8); x.fillStyle = grad(x, 20, 20, 56, 30, ['#888', '#444']); x.save(); x.translate(36, 30); x.rotate(-0.5); x.fillRect(-6, -5, 30, 10); x.restore(); break;
    case 'revolver': x.fillStyle = '#5a3a20'; x.save(); x.translate(20, 44); x.rotate(0.4); x.fillRect(-5, -4, 12, 20); x.restore();
      x.fillStyle = grad(x, 14, 20, 56, 40, ['#aaa', '#555']); x.fillRect(16, 24, 38, 7); x.beginPath(); x.arc(24, 32, 8, 0, 7); x.fill(); x.fillStyle = '#333'; x.fillRect(16, 36, 10, 4); break;
    case 'crossbow': handle(x, 32, 58, 32, 12, 6); x.strokeStyle = '#555'; x.lineWidth = 4; x.beginPath(); x.moveTo(10, 22); x.quadraticCurveTo(32, 8, 54, 22); x.stroke();
      x.strokeStyle = '#ddd'; x.lineWidth = 1; x.beginPath(); x.moveTo(10, 22); x.lineTo(32, 30); x.lineTo(54, 22); x.stroke(); break;
    case 'workbench': x.fillStyle = grad(x, 8, 20, 56, 52, ['#a0784a', '#6a4826']); x.fillRect(8, 24, 48, 10); x.fillRect(12, 34, 6, 20); x.fillRect(46, 34, 6, 20);
      x.fillStyle = '#888'; x.fillRect(18, 16, 10, 8); x.fillStyle = '#c33'; x.fillRect(34, 18, 14, 6); break;
    case 'furnace':
      x.fillStyle = grad(x, 14, 10, 50, 56, ['#9a9a98', '#5a5a58']);
      x.beginPath(); x.moveTo(16, 56); x.lineTo(20, 14); x.lineTo(44, 14); x.lineTo(48, 56); x.closePath(); x.fill();
      x.fillStyle = '#1a1210'; x.fillRect(26, 38, 12, 12); x.fillStyle = '#ff8a20'; x.fillRect(28, 44, 8, 5); break;
    case 'tool_cupboard':
      x.fillStyle = grad(x, 12, 6, 52, 58, ['#a0784a', '#6a4826']); x.fillRect(16, 6, 32, 52);
      x.strokeStyle = '#3a2612'; x.lineWidth = 2; x.strokeRect(16, 6, 32, 52); x.beginPath(); x.moveTo(16, 30); x.lineTo(48, 30); x.stroke();
      x.fillStyle = '#ccc'; x.fillRect(22, 14, 3, 12); x.fillRect(30, 12, 3, 14); x.fillRect(38, 15, 3, 11); break;
    case 'wood_box':
      x.fillStyle = grad(x, 8, 18, 56, 52, ['#b88a50', '#7a5428']); x.fillRect(8, 20, 48, 32);
      x.strokeStyle = '#3a2612'; x.lineWidth = 2; x.strokeRect(8, 20, 48, 32); x.beginPath(); x.moveTo(8, 30); x.lineTo(56, 30); x.stroke(); break;
    case 'sleeping_bag':
      x.fillStyle = grad(x, 8, 20, 56, 48, ['#5a7a8a', '#34505e']); x.beginPath(); x.roundRect(8, 22, 48, 24, 10); x.fill();
      x.fillStyle = '#d8c8a0'; x.beginPath(); x.roundRect(8, 24, 14, 20, 7); x.fill(); break;
    default:
      x.fillStyle = '#888'; x.fillRect(16, 16, 32, 32);
  }
}
