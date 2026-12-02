// Boot + main loop
import * as THREE from 'three';
import G from './game.js';
import { generateTextures } from './textures.js';
import { buildMaterials } from './models.js';
import { Terrain } from './terrain.js';
import { Physics } from './physics.js';
import { Sky } from './sky.js';
import { Nature } from './nature.js';
import { Effects } from './effects.js';
import { Building } from './building.js';
import { Animals } from './animals.js';
import { Player } from './player.js';
import { ViewModel } from './viewmodel.js';
import { HUD } from './hud.js';
import { UI } from './ui.js';
import { Inventory, Crafting } from './inventory.js';
import audio from './audio.js';
import { Post } from './post.js';
import { loadAssets } from './assets.js';
import { Weather } from './weather.js';
import { GameMap } from './map.js';
import { Journal } from './journal.js';
import { Monument } from './monument.js';
import * as Save from './save.js';

const $ = (s) => document.querySelector(s);

function setLoad(frac, text) {
  $('#load-bar div').style.width = `${Math.round(frac * 100)}%`;
  if (text) $('#load-text').textContent = text;
}
const tick = () => new Promise(r => setTimeout(r, 0));

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem('washed-ashore-settings') || 'null');
    if (s) Object.assign(G.settings, s);
    if (!QUALITIES.includes(G.settings.quality)) G.settings.quality = 'high';
  } catch (e) { /* storage unavailable */ }
}
function saveSettings() {
  try { localStorage.setItem('washed-ashore-settings', JSON.stringify(G.settings)); } catch (e) { /* ignore */ }
}

const QUALITIES = ['low', 'medium', 'high', 'ultra'];
function pixelRatioFor(q) {
  return Math.min(devicePixelRatio, q === 'ultra' ? 2 : q === 'high' ? 1.5 : 1);
}

// Exponential-squared distance fog (more natural falloff than linear) for every material
function installFog() {
  THREE.ShaderChunk.fog_fragment = `
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    #else
      float fdn = max( vFogDepth - fogNear, 0.0 ) / max( fogFar - fogNear, 1.0 );
      float fogFactor = 1.0 - exp( - fdn * fdn * 3.2 - fdn * 0.5 );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
  #endif`;
}

function applyQuality(q) {
  G.settings.quality = q;
  G.renderer.setPixelRatio(pixelRatioFor(q));
  G.renderer.setSize(innerWidth, innerHeight);
  if (G.post) { G.post.bloom.enabled = q === 'high' || q === 'ultra'; G.post.rays.enabled = q === 'high' || q === 'ultra'; G.post.resize(); }
  const res = q === 'ultra' ? 4096 : q === 'low' ? 1024 : 2048;
  const sun = G.sky.sun;
  if (sun.shadow.mapSize.x !== res) {
    sun.shadow.mapSize.set(res, res);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    G.sky.shadowRes = res;
  }
}

async function boot() {
  loadSettings();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(pixelRatioFor(G.settings.quality));
  installFog();
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;
  $('#game').append(renderer.domElement);
  G.renderer = renderer;
  G.scene = new THREE.Scene();
  G.camera = new THREE.PerspectiveCamera(G.settings.fov, innerWidth / innerHeight, 0.1, 1200);
  G.audio = audio;

  setLoad(0.02, 'Generating textures…');
  await generateTextures((f, k) => setLoad(0.02 + f * 0.25, `Generating textures… (${k})`));
  await loadAssets((f, k) => setLoad(0.27 + f * 0.2, `Loading photoscanned assets… (${k})`));
  buildMaterials();

  G.inv = new Inventory();
  G.crafting = new Crafting();
  setLoad(0.5, 'Shaping the island…'); await tick();
  G.terrain = new Terrain();
  G.physics = new Physics();
  setLoad(0.6, 'Raising the sky…'); await tick();
  G.sky = new Sky();
  G.fx = new Effects();
  setLoad(0.65, 'Growing forests…'); await tick();
  G.nature = new Nature();
  G.building = new Building();
  setLoad(0.85, 'Releasing wildlife…'); await tick();
  G.monument = new Monument();
  G.animals = new Animals();
  G.player = new Player();
  G.vm = new ViewModel();
  G.vmScene = G.vm.scene; G.vmCamera = G.vm.camera;
  G.post = new Post();
  G.post.bloom.enabled = G.settings.quality === 'high' || G.settings.quality === 'ultra';
  G.hud = new HUD();
  G.ui = new UI();
  G.weather = new Weather();
  G.map = new GameMap();
  G.journal = new Journal();

  // spawn on a beach with a rock and a torch
  const s = G.terrain.findBeachSpawn();
  G.player.pos.set(s.x, G.terrain.heightAt(s.x, s.z) + 0.1, s.z);
  G.player.yaw = -s.yaw - Math.PI / 2;
  G.inv.hotbar.slots[0] = G.inv.newItem('rock');
  G.inv.hotbar.slots[1] = G.inv.newItem('torch');
  G.inv.changed();
  G.hud.refreshHotbar();
  G.vm.refresh();
  G.player.wakeT = 3; // scenic title view; reset when waking up

  setLoad(0.95, 'Compiling shaders…'); await tick();
  G.sky.update(0, G.player.pos);
  G.player.updateCamera(0);
  G.nature.update(0);
  renderer.compile(G.scene, G.camera);
  setLoad(1, 'Ready');
  $('#loading').classList.add('hidden');
  $('#start-screen').classList.remove('hidden');
  bindMenus();
  G.hud.update(0);
  window.G = G; window.THREE = THREE; // handy for debugging from the console
  requestAnimationFrame(loop);
}

function bindMenus() {
  const canvas = G.renderer.domElement;
  G.requestLock = () => {
    try {
      const p = canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => { });
    } catch (e) { /* ignore */ }
  };
  if (Save.hasSave()) {
    $('#continue-btn').classList.remove('hidden');
    try { const d = JSON.parse(localStorage.getItem('washed-ashore-save-v1')); $('#save-info').textContent = `Saved game: day ${d.day}, ${new Date(d.savedAt).toLocaleString()}. Wake Up starts a new game.`; } catch (e) { }
  }
  $('#continue-btn').onclick = () => {
    if (!Save.load()) { G.hud.toast('Save could not be loaded', 'warn'); return; }
    audio.init(); audio.resume(); audio.setVolume(G.settings.volume);
    G.started = true; G.paused = false;
    $('#start-screen').classList.add('hidden');
    G.vm.refresh(true); G.hud.refreshHotbar();
    G.requestLock();
    G.hud.toast(`Welcome back - day ${G.sky.day}`, 'info');
  };
  $('#save-btn').onclick = () => Save.save(true);
  window.addEventListener('beforeunload', () => Save.save(false));
  $('#wake-btn').onclick = () => {
    audio.init(); audio.resume(); audio.setVolume(G.settings.volume);
    G.started = true; G.paused = false;
    $('#start-screen').classList.add('hidden');
    G.player.wakeT = 0;
    G.requestLock();
    G.hud.toast('You wake up on a beach with nothing but a rock and a torch.', 'info');
    setTimeout(() => G.hud.toast('Hit trees and rocks with your rock. Press TAB to craft.', 'info'), 4000);
  };
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas;
    if (locked) { G.paused = false; $('#pause-menu').classList.add('hidden'); }
    else if (G.started && !G.invOpen && !G.dead) {
      if (G.hud.radial) G.hud.closeRadial(false);
      G.paused = true; $('#pause-menu').classList.remove('hidden');
      Save.save(false);
    }
  });
  $('#resume-btn').onclick = () => { $('#pause-menu').classList.add('hidden'); G.paused = false; G.requestLock(); };
  // settings
  const bind = (id, key, fmt, apply) => {
    const e = $(id);
    e.value = G.settings[key];
    const lab = $(id + '-val');
    const upd = () => {
      G.settings[key] = e.type === 'checkbox' ? e.checked : parseFloat(e.value);
      if (lab) lab.textContent = fmt(G.settings[key]);
      apply && apply(G.settings[key]);
      saveSettings();
    };
    if (e.type === 'checkbox') e.checked = G.settings[key];
    e.addEventListener('input', upd);
    if (lab) lab.textContent = fmt(G.settings[key]);
  };
  bind('#set-sens', 'sensitivity', v => v.toFixed(2));
  bind('#set-vol', 'volume', v => Math.round(v * 100) + '%', v => audio.setVolume(v));
  bind('#set-fov', 'fov', v => Math.round(v) + '°');
  bind('#set-view', 'viewDist', v => Math.round(v * 100) + '%');
  bind('#set-shadows', 'shadows', v => (v ? 'On' : 'Off'));
  $('#help-btn').onclick = () => $('#help-panel').classList.toggle('hidden');
  for (const id of ['#set-quality', '#start-quality']) {
    const sel = $(id);
    sel.value = G.settings.quality;
    sel.addEventListener('change', () => {
      applyQuality(sel.value);
      for (const o of ['#set-quality', '#start-quality']) $(o).value = sel.value;
      saveSettings();
    });
  }
  window.addEventListener('resize', () => {
    G.renderer.setSize(innerWidth, innerHeight);
    if (G.post) G.post.resize();
    G.camera.aspect = innerWidth / innerHeight;
    G.camera.updateProjectionMatrix();
  });
  // unlock audio on any interaction
  window.addEventListener('pointerdown', () => { if (audio.ctx) audio.resume(); });
}

const clock = new THREE.Clock();
const fwd = new THREE.Vector3();
let fpsT = 0, fpsN = 0;

function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  G.dt = dt;
  const running = G.started && (!G.paused || G.invOpen);
  if (running) {
    G.time += dt;
    G.weather.update(dt);
    G.sky.update(dt, G.player.pos);
    G.player.update(dt);
    G.journal.update(dt);
    G.monument.update(dt);
    G.map.update();
    Save.tick(dt);
    G.nature.update(dt);
    G.animals.update(dt);
    G.building.update(dt);
    G.fx.update(dt);
    G.crafting.update(dt);
    G.ui.update();
    G.vm.update(dt);
    G.hud.update(dt);
    G.camera.getWorldDirection(fwd);
    audio.updateListener(G.camera.position, fwd);
    const P = G.player;
    audio.update(dt, {
      pos: P.pos, altitude: P.pos.y, night: G.sky.night, shore: G.terrain.shoreFactor(P.pos.x, P.pos.z),
      underwater: P.camUnderwater, indoors: !!P._shelter, torch: !!(P.heldDef() && P.heldDef().torch) && !G.dead,
      forest: Math.min(1, G.nature.trees.length ? forestNear(P.pos) : 0),
    });
  } else if (!G.started) {
    // slow orbit-ish idle on the title screen
    G.time += dt;
    G.sky.update(dt * 0.0, G.player.pos);
    G.nature.update(0);
    G.player.yaw += dt * 0.04;
    G.player.updateCamera(dt);
    G.vm.update(dt);
  }
  // underwater fog override
  if (G.player.camUnderwater) {
    const f = G.scene.fog;
    f.color.setRGB(0.02, 0.09, 0.1).multiplyScalar(0.2 + G.sky.daylight);
    f.near = 0.5; f.far = 22;
  }
  const R = G.renderer;
  if (G.settings.quality === 'low') {
    R.toneMappingExposure = 1.0;
    R.setRenderTarget(null);
    R.clear();
    R.render(G.scene, G.camera);
    if (!G.dead && G.started) { R.clearDepth(); R.render(G.vmScene, G.vmCamera); }
  } else {
    G.post.render(dt);
  }
  fpsN++; fpsT += dt;
  if (fpsT > 1) { $('#fps').textContent = `${Math.round(fpsN / fpsT)} fps`; fpsN = 0; fpsT = 0; }
}

let _fnT = 0, _fnV = 0;
function forestNear(p) {
  if (G.time - _fnT < 2) return _fnV;
  _fnT = G.time;
  let n = 0;
  for (const t of G.nature.trees) if (t.alive && Math.abs(t.x - p.x) < 30 && Math.abs(t.z - p.z) < 30) n++;
  _fnV = n / 25;
  return _fnV;
}

boot().catch(err => {
  console.error(err);
  $('#load-text').textContent = 'Failed to start: ' + err.message;
});
