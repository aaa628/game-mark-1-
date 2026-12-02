// Shared game context (singleton). Modules attach their systems here at boot.
const G = {
  scene: null,
  camera: null,
  renderer: null,
  vmScene: null,
  vmCamera: null,
  time: 0,          // seconds since start
  dt: 0,
  started: false,
  paused: true,
  invOpen: false,
  dead: false,
  stats: {},
  settings: {
    quality: 'high',
    sensitivity: 1.0,
    volume: 0.8,
    shadows: true,
    viewDist: 1.0,
    fov: 75,
  },
  // systems (filled at boot)
  terrain: null,
  sky: null,
  nature: null,
  physics: null,
  player: null,
  inv: null,
  ui: null,
  hud: null,
  building: null,
  animals: null,
  fx: null,
  vm: null,
  audio: null,
  crafting: null,
};

export default G;
