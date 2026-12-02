// Full-screen island map (M): shaded terrain, grid, your position and key locations
import G from './game.js';
import { SIZE, HALF, ponds, forestAt, roadDist } from './terrain.js';

const RES = 640;

export class GameMap {
  constructor() {
    this.open = false;
    this.root = document.createElement('div');
    this.root.id = 'map';
    this.root.className = 'hidden';
    this.root.innerHTML = '<div class="map-frame"><canvas width="' + RES + '" height="' + RES + '"></canvas><div class="map-legend"><b>ISLAND MAP</b><span class="lg you">You</span><span class="lg base">Tool Cupboard</span><span class="lg bag">Sleeping Bag</span><span class="lg death">Your backpack</span><span class="lg mon">Monument</span><span class="muted">M to close</span></div></div>';
    document.body.append(this.root);
    this.canvas = this.root.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.base = null;
  }

  renderBase() {
    const c = document.createElement('canvas'); c.width = c.height = RES;
    const x = c.getContext('2d');
    const img = x.createImageData(RES, RES);
    const T = G.terrain;
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
      const wx = -HALF + (i + 0.5) / RES * SIZE, wz = -HALF + (j + 0.5) / RES * SIZE;
      const h = T.heightAt(wx, wz);
      const hl = T.heightAt(wx - 1.5, wz - 1.5);
      const shade = Math.max(0.55, Math.min(1.35, 1 + (h - hl) * 0.12));
      let r, g, b;
      if (h < 0) { const d = Math.min(1, -h / 14); r = 40 - d * 25; g = 92 - d * 45; b = 118 - d * 35; }
      else if (h < 1.6) { r = 196; g = 180; b = 132; }
      else {
        const surf = T.surfaceAt(wx, wz);
        if (surf === 'rock') { r = 128; g = 124; b = 116; }
        else if (surf === 'dirt') { r = 112; g = 96; b = 66; }
        else { r = 92; g = 118; b = 60; }
        const f = forestAt(wx, wz);
        r *= 1 - f * 0.35; g *= 1 - f * 0.2; b *= 1 - f * 0.35;
        if (roadDist(wx, wz) < 2.2) { r = 140; g = 118; b = 84; }
        r *= shade; g *= shade; b *= shade;
      }
      for (const p of ponds) if (Math.hypot(wx - p.x, wz - p.z) < p.r) { r = 50; g = 96; b = 108; }
      const k = (j * RES + i) * 4;
      img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    // grid like a survey map
    x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 1; x.font = 'bold 12px Roboto Condensed, Arial'; x.fillStyle = 'rgba(0,0,0,0.55)';
    const n = 8;
    for (let k = 0; k <= n; k++) {
      const p = k / n * RES;
      x.beginPath(); x.moveTo(p, 0); x.lineTo(p, RES); x.moveTo(0, p); x.lineTo(RES, p); x.stroke();
      if (k < n) { x.fillText(String.fromCharCode(65 + k), p + 4, 13); x.fillText(String(k + 1), 3, p + 15); }
    }
    this.base = c;
  }

  toggle() {
    this.open = !this.open;
    this.root.classList.toggle('hidden', !this.open);
    if (this.open) { if (!this.base) this.renderBase(); this.draw(); G.audio.play('ui'); }
  }

  toMap(x, z) { return [(x + HALF) / SIZE * RES, (z + HALF) / SIZE * RES]; }

  marker(x, z, color, r = 6, label) {
    const c = this.ctx; const [mx, my] = this.toMap(x, z);
    c.fillStyle = color; c.strokeStyle = '#111'; c.lineWidth = 2;
    c.beginPath(); c.arc(mx, my, r, 0, Math.PI * 2); c.fill(); c.stroke();
    if (label) { c.font = 'bold 13px Roboto Condensed, Arial'; c.fillStyle = '#fff'; c.strokeStyle = 'rgba(0,0,0,0.8)'; c.lineWidth = 3; c.strokeText(label, mx + 9, my + 4); c.fillText(label, mx + 9, my + 4); }
  }

  draw() {
    const c = this.ctx;
    c.drawImage(this.base, 0, 0);
    const M = G.monument;
    if (M) this.marker(M.pos.x, M.pos.z, '#e0b44a', 8, 'Radio Station');
    for (const d of G.building.deploys) {
      if (d.type === 'tool_cupboard') this.marker(d.pos.x, d.pos.z, '#8fb94c', 6);
      if (d.type === 'sleeping_bag') this.marker(d.pos.x, d.pos.z, '#4fa0d8', 5);
    }
    for (const d of G.fx.drops) if (d.bag) this.marker(d.pos.x, d.pos.z, '#d0402a', 5, 'Backpack');
    // player arrow
    const P = G.player; const [px, py] = this.toMap(P.pos.x, P.pos.z);
    c.save(); c.translate(px, py); c.rotate(-P.yaw);
    c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, -11); c.lineTo(7, 8); c.lineTo(0, 4); c.lineTo(-7, 8); c.closePath(); c.fill(); c.stroke();
    c.restore();
    const gx = String.fromCharCode(65 + Math.floor(px / RES * 8)), gy = Math.floor(py / RES * 8) + 1;
    c.font = 'bold 14px Roboto Condensed, Arial'; c.fillStyle = '#fff'; c.fillText(`Grid ${gx}${gy}`, RES - 80, RES - 12);
  }

  update() { if (this.open) this.draw(); }
}
