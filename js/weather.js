// Dynamic weather: clear / overcast / rain / thunderstorm. Drives cloud cover, light, fog,
// rain streaks + splashes, wet glossy ground, getting soaked, lightning and thunder.
import * as THREE from 'three';
import G from './game.js';
import { weatherUniforms } from './models.js';
import { lerp } from './noise.js';

const STATES = {
  clear: { cloud: 0.0, rain: 0, label: '' },
  cloudy: { cloud: 0.6, rain: 0, label: 'Overcast' },
  rain: { cloud: 0.85, rain: 0.65, label: 'Rain' },
  storm: { cloud: 1.0, rain: 1.0, label: 'Thunderstorm' },
};

export class Weather {
  constructor() {
    this.state = 'clear';
    this.cloud = 0; this.rain = 0; this.flash = 0;
    this.timer = 150 + Math.random() * 150;
    this.boltT = 10;
    this.thunderQ = [];
    const N = this.N = 5000;
    const pos = new Float32Array(N * 6);
    this.drops = new Float32Array(N * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.LineBasicMaterial({ color: 0x9aa6b4, transparent: true, opacity: 0.32, depthWrite: false, fog: true });
    this.lines = new THREE.LineSegments(g, this.mat);
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    G.scene.add(this.lines);
    this.seeded = false;
  }

  set(state) {
    this.state = state;
    this.timer = 180 + Math.random() * 240;
    const lab = STATES[state].label;
    if (lab && G.hud) G.hud.toast(state === 'storm' ? 'A storm is rolling in…' : state === 'rain' ? 'It starts to rain' : 'Clouds gather overhead', 'info');
  }

  pick() {
    const r = Math.random();
    const next = r < 0.42 ? 'clear' : r < 0.67 ? 'cloudy' : r < 0.9 ? 'rain' : 'storm';
    this.set(next === this.state ? 'clear' : next);
  }

  seed(cam) {
    for (let i = 0; i < this.N; i++) {
      this.drops[i * 3] = cam.x + (Math.random() - 0.5) * 50;
      this.drops[i * 3 + 1] = cam.y - 8 + Math.random() * 26;
      this.drops[i * 3 + 2] = cam.z + (Math.random() - 0.5) * 50;
    }
    this.seeded = true;
  }

  update(dt) {
    this.timer -= dt;
    if (this.timer <= 0) this.pick();
    const T = STATES[this.state];
    const k = Math.min(1, dt * 0.03);
    this.cloud += (T.cloud - this.cloud) * k;
    this.rain += (T.rain - this.rain) * k * 1.4;
    if (this.rain < 0.001) this.rain = 0;
    weatherUniforms.uWet.value += ((this.rain > 0.15 ? 1 : 0) - weatherUniforms.uWet.value) * Math.min(1, dt * (this.rain > 0.15 ? 0.05 : 0.01));

    const cam = G.camera.position;
    const P = G.player;
    // rain streaks
    const active = Math.floor(this.N * Math.min(1, this.rain * 1.1));
    this.lines.visible = active > 10 && !P.camUnderwater;
    if (this.lines.visible) {
      if (!this.seeded) this.seed(cam);
      const pos = this.geo.attributes.position.array;
      const wind = 2 + this.rain * 4, speed = 20;
      const len = 0.45 + this.rain * 0.4;
      for (let i = 0; i < active; i++) {
        const j = i * 3;
        let x = this.drops[j], y = this.drops[j + 1], z = this.drops[j + 2];
        y -= speed * dt; x += wind * dt * 0.6;
        if (y < cam.y - 8 || Math.abs(x - cam.x) > 25 || Math.abs(z - cam.z) > 25) {
          x = cam.x + (Math.random() - 0.5) * 50; z = cam.z + (Math.random() - 0.5) * 50; y = cam.y + 10 + Math.random() * 8;
        }
        this.drops[j] = x; this.drops[j + 1] = y; this.drops[j + 2] = z;
        const o = i * 6;
        pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
        pos[o + 3] = x - wind * 0.03 * len; pos[o + 4] = y + len; pos[o + 5] = z;
      }
      this.geo.setDrawRange(0, active * 2);
      this.geo.attributes.position.needsUpdate = true;
      this.mat.opacity = 0.1 + this.rain * 0.14;
      this.mat.color.setRGB(0.6, 0.65, 0.72).multiplyScalar(0.15 + G.sky.daylight * 0.85);
      // splashes around the player
      const n = Math.floor(this.rain * 40 * dt * 60 / 60 * 3);
      for (let i = 0; i < n; i++) {
        const x = cam.x + (Math.random() - 0.5) * 16, z = cam.z + (Math.random() - 0.5) * 16;
        const gy = G.physics.ground(x, z, 0.05, cam.y + 2).y;
        G.fx.debris.spawn(x, gy + 0.02, z, (Math.random() - 0.5) * 0.6, 0.6 + Math.random() * 0.6, (Math.random() - 0.5) * 0.6, 0.7, 0.75, 0.8, 0.04, 0.25, 9, 0);
      }
    }
    // getting soaked
    if (this.rain > 0.2 && !P._shelter && !G.dead) P.wet = Math.min(1, P.wet + this.rain * dt / 90);

    // lightning + thunder
    this.flash = Math.max(0, this.flash - dt * 5);
    if (this.rain > 0.85) {
      this.boltT -= dt;
      if (this.boltT <= 0) {
        this.boltT = 6 + Math.random() * 18;
        this.flash = 1;
        setTimeout(() => { if (this.rain > 0.5) this.flash = 0.8; }, 120 + Math.random() * 150);
        const dist = 200 + Math.random() * 1500;
        this.thunderQ.push({ t: dist / 343, vol: Math.max(0.25, 1 - dist / 1800), pitch: 0.8 + Math.random() * 0.4 });
      }
    }
    for (let i = this.thunderQ.length - 1; i >= 0; i--) {
      const q = this.thunderQ[i];
      q.t -= dt;
      if (q.t <= 0) { G.audio.play('thunder', { vol: q.vol * (P._shelter ? 0.7 : 1), pitch: q.pitch }); this.thunderQ.splice(i, 1); }
    }
    G.audio.setRain && G.audio.setRain(this.rain * (P._shelter ? 0.55 : 1) * (P.camUnderwater ? 0.2 : 1));
    const ind = document.getElementById('weather-ind');
    const label = this.rain > 0.8 ? 'Thunderstorm' : this.rain > 0.15 ? 'Rain' : this.cloud > 0.4 ? 'Overcast' : '';
    if (ind && ind._l !== label) { ind._l = label; ind.textContent = label; }
  }
}
