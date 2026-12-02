// Sky dome, sun/moon lighting, fog, day-night cycle, ocean + pond water
import * as THREE from 'three';
import G from './game.js';
import { ponds, SEA } from './terrain.js';
import { clamp, lerp, smoothstep } from './noise.js';
import { sunUniforms } from './models.js';

const C = (r, g, b) => new THREE.Color(r, g, b);
function lerpC(out, a, b, t) { out.r = lerp(a.r, b.r, t); out.g = lerp(a.g, b.g, t); out.b = lerp(a.b, b.b, t); return out; }

// palette keyed by sun elevation
const PAL = {
  night: { zen: C(0.004, 0.006, 0.016), hor: C(0.012, 0.016, 0.03), fog: C(0.008, 0.01, 0.018) },
  twilight: { zen: C(0.03, 0.04, 0.12), hor: C(0.28, 0.16, 0.18), fog: C(0.12, 0.08, 0.1) },
  sunset: { zen: C(0.16, 0.26, 0.55), hor: C(0.95, 0.5, 0.26), fog: C(0.7, 0.45, 0.3) },
  day: { zen: C(0.1, 0.28, 0.72), hor: C(0.5, 0.63, 0.8), fog: C(0.55, 0.63, 0.72) },
};

const skyVert = `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const skyFrag = `
uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uMoonDir;
uniform float uNight; uniform float uTime; uniform float uSunVis; uniform float uCloudLight; uniform float uCloud; uniform float uFlash;
varying vec3 vDir;
float hash3(vec3 p){ p = fract(p*0.3183099 + .1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash2(i), hash2(i+vec2(1,0)), f.x), mix(hash2(i+vec2(0,1)), hash2(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*vnoise(p); p*=2.03; a*=0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.5));
  if (h < 0.0) col = mix(uHorizon, uHorizon * 0.35, clamp(-h * 4.0, 0.0, 1.0));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (pow(sd, 6.0) * 0.18 + pow(sd, 48.0) * 0.45) * uSunVis;
  col += uSunCol * smoothstep(0.99935, 0.99965, sd) * 12.0 * uSunVis;
  float md = dot(d, uMoonDir);
  col += vec3(0.85, 0.88, 1.0) * smoothstep(0.99905, 0.9993, md) * 1.6 * uNight;
  col += vec3(0.25, 0.3, 0.45) * pow(max(md, 0.0), 40.0) * 0.12 * uNight;
  // stars
  if (h > 0.0) {
    vec3 sp = d * 260.0; vec3 cell = floor(sp); float r = hash3(cell);
    vec3 f = fract(sp) - 0.5;
    float star = step(0.9955, r) * smoothstep(0.32, 0.0, length(f));
    float tw = 0.6 + 0.4 * sin(uTime * 2.5 + r * 400.0);
    col += vec3(0.9, 0.95, 1.0) * star * tw * uNight * smoothstep(0.0, 0.25, h) * 1.6;
    // clouds
    vec2 uv = d.xz / (h + 0.12) * 1.2 + vec2(uTime * 0.006, uTime * 0.002);
    float c = fbm(uv * 1.3);
    c = smoothstep(0.48 - uCloud * 0.5, 0.78 - uCloud * 0.35, c) * smoothstep(0.0, 0.18, h);
    vec3 lit = mix(uHorizon * 1.15, vec3(1.0), 0.35) * uCloudLight + uSunCol * pow(sd, 4.0) * 0.35 * uSunVis;
    vec3 cloudCol = mix(lit, uZenith * 0.6, smoothstep(0.6, 1.0, c) * 0.5) * (1.0 - uCloud * 0.55);
    col = mix(col, cloudCol, c * (0.85 + uCloud * 0.15));
  }
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, vec3(lum) * 0.85, uCloud * 0.6);
  col += vec3(0.55, 0.6, 0.75) * uFlash * smoothstep(-0.1, 0.4, h);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const waterVert = `
uniform float uTime; uniform float uAmp;
varying vec3 vW;
#include <fog_pars_vertex>
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float w = sin(wp.x * 0.045 + uTime * 0.7) * 0.5 + sin(wp.z * 0.063 + uTime * 0.95) * 0.35 + sin((wp.x + wp.z) * 0.11 + uTime * 1.6) * 0.15;
  wp.y += w * uAmp;
  vW = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const waterFrag = `
uniform float uTime; uniform float uLevel; uniform float uLight; uniform float uFoam;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uSky; uniform vec3 uHorizon; uniform vec3 uDeep; uniform vec3 uShallow;
uniform sampler2D uHeight;
uniform vec3 uTorchPos; uniform float uTorch;
varying vec3 vW;
#include <common>
#include <fog_pars_fragment>
float terrainH(vec2 xz){ vec2 uv = (xz + 400.0) / 800.0;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -6.0;
  return texture2D(uHeight, uv).r * 12.0 - 6.0; }
vec2 wave(vec2 p, vec2 dir, float f, float a, float s){ float ph = dot(p, dir) * f + uTime * s; return dir * cos(ph) * a * f; }
void main(){
  vec2 p = vW.xz;
  vec2 d = vec2(0.0);
  d += wave(p, normalize(vec2(0.8, 0.6)), 0.35, 0.18, 1.3);
  d += wave(p, normalize(vec2(-0.5, 0.9)), 0.6, 0.09, 1.9);
  d += wave(p, normalize(vec2(0.2, -1.0)), 1.3, 0.04, 2.7);
  d += wave(p, normalize(vec2(-0.9, -0.3)), 2.7, 0.018, 3.9);
  d += wave(p, normalize(vec2(0.7, -0.7)), 5.1, 0.008, 5.3);
  d += wave(p, normalize(vec2(0.1, 0.99)), 9.0, 0.004, 7.0);
  vec3 N = normalize(vec3(-d.x, 1.0, -d.y));
  vec3 V = normalize(cameraPosition - vW);
  float camBelow = step(cameraPosition.y, uLevel);
  if (camBelow > 0.5) N = -N;
  float ndv = max(dot(N, V), 0.0);
  float fres = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
  float depth = uLevel - terrainH(p);
  vec3 base = mix(uShallow, uDeep, smoothstep(0.0, 6.0, depth)) * uLight;
  vec3 R = reflect(-V, N);
  vec3 refl = mix(uHorizon, uSky, clamp(R.y * 1.5, 0.0, 1.0));
  vec3 col = mix(base, refl, clamp(fres, 0.0, 1.0) * 0.85);
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), 260.0) * 4.0 + pow(max(dot(N, H), 0.0), 40.0) * 0.12;
  col += uSunCol * spec * step(0.0, uSunDir.y);
  // torch light glint
  float td = length(uTorchPos - vW);
  col += vec3(1.0, 0.55, 0.25) * uTorch * 2.0 / (1.0 + td * td * 0.25) * (0.3 + 0.7 * fres);
  // shoreline foam
  float fn = sin(p.x * 1.7 + uTime * 1.1) * sin(p.y * 1.3 - uTime * 0.8) * 0.5 + 0.5;
  float band = 1.0 - smoothstep(0.0, 0.5 + fn * 0.5, depth);
  float lap = smoothstep(0.3, 1.0, sin(depth * 9.0 - uTime * 2.2) * 0.5 + 0.5) * (1.0 - smoothstep(0.0, 1.6, depth));
  float foam = clamp(band * 0.8 + lap * 0.5, 0.0, 1.0) * uFoam;
  col = mix(col, vec3(0.92, 0.95, 0.97) * max(uLight, 0.04), foam * 0.75);
  float alpha = mix(0.45, 0.97, smoothstep(0.0, 3.0, depth));
  alpha = max(alpha, clamp(fres, 0.0, 1.0));
  alpha = max(alpha, foam * 0.85);
  if (camBelow > 0.5) alpha = 0.6;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class Sky {
  constructor() {
    const scene = G.scene;
    this.time = 8.2; // hours
    this.day = 1;
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.moonDir = new THREE.Vector3(0, -1, 0);
    this.lightDir = new THREE.Vector3(0, 1, 0);
    this.daylight = 1;
    this.night = false;

    // lights
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 3);
    sun.castShadow = true;
    this.shadowRes = G.settings.quality === 'ultra' ? 4096 : G.settings.quality === 'low' ? 1024 : 2048;
    sun.shadow.mapSize.set(this.shadowRes, this.shadowRes);
    const sc = sun.shadow.camera;
    sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 400;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.05;
    scene.add(sun); scene.add(sun.target);
    this.hemi = new THREE.HemisphereLight(0x9fbfff, 0x4a3f30, 1);
    scene.add(this.hemi);

    // sky dome
    this.skyUniforms = {
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
      uSunDir: { value: this.sunDir }, uSunCol: { value: new THREE.Color(1, 0.9, 0.7) }, uMoonDir: { value: this.moonDir },
      uNight: { value: 0 }, uTime: { value: 0 }, uSunVis: { value: 1 }, uCloudLight: { value: 1 }, uCloud: { value: 0 }, uFlash: { value: 0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms, vertexShader: skyVert, fragmentShader: skyFrag,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 20), skyMat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    scene.fog = new THREE.Fog(0x9fb0c0, 40, 420);
    scene.background = new THREE.Color(0x000000);

    // water
    this.waterMats = [];
    const sea = this.makeWaterMat(SEA, 0.25, 1);
    const seaGeo = new THREE.PlaneGeometry(2000, 2000, 200, 200);
    seaGeo.rotateX(-Math.PI / 2);
    this.sea = new THREE.Mesh(seaGeo, sea);
    this.sea.renderOrder = 2;
    scene.add(this.sea);
    for (const p of ponds) {
      const m = this.makeWaterMat(p.level, 0.02, 0.35);
      m.uniforms.uDeep.value.set(0.03, 0.08, 0.06);
      m.uniforms.uShallow.value.set(0.12, 0.2, 0.14);
      const g = new THREE.CircleGeometry(p.r * 1.02, 48);
      g.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(p.x, p.level, p.z);
      mesh.renderOrder = 2;
      scene.add(mesh);
    }
    this._c = new THREE.Color();
  }

  updateEnv() {
    const R = G.renderer;
    if (!this.pmrem) {
      this.pmrem = new THREE.PMREMGenerator(R);
      this.envScene = new THREE.Scene();
      this.envDome = new THREE.Mesh(this.dome.geometry, this.dome.material);
      this.envScene.add(this.envDome);
      // a dark ground disc so reflections below the horizon aren't sky-coloured
      this.envGround = new THREE.Mesh(new THREE.CircleGeometry(700, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000 }));
      this.envGround.position.y = -20;
      this.envScene.add(this.envGround);
    }
    this.envGround.material.color.copy(this.hemi.groundColor).multiplyScalar(0.5 + this.daylight * 0.5);
    const prevTarget = R.getRenderTarget();
    const rt = this.pmrem.fromScene(this.envScene, 0, 1, 1500);
    R.setRenderTarget(prevTarget);
    if (this.envRT) this.envRT.dispose();
    this.envRT = rt;
    G.scene.environment = rt.texture;
  }

  makeWaterMat(level, amp, foam) {
    const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uLevel: { value: level }, uAmp: { value: amp }, uLight: { value: 1 }, uFoam: { value: foam },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
      uSky: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
      uDeep: { value: new THREE.Color(0.01, 0.07, 0.11) }, uShallow: { value: new THREE.Color(0.08, 0.3, 0.3) },
      uHeight: { value: G.terrain.heightTex }, uTorchPos: { value: new THREE.Vector3() }, uTorch: { value: 0 },
    }]);
    u.uHeight.value = G.terrain.heightTex;
    const m = new THREE.ShaderMaterial({
      uniforms: u, vertexShader: waterVert, fragmentShader: waterFrag,
      transparent: true, fog: true, side: THREE.DoubleSide, depthWrite: true,
    });
    this.waterMats.push(m);
    return m;
  }

  hoursPerSecond() {
    const t = this.time;
    return (t >= 6 && t < 20) ? 1 / 45 : 1 / 22;
  }

  clockString() {
    const h = Math.floor(this.time), m = Math.floor((this.time - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  // ambient air temperature in °C
  airTemp() {
    return lerp(2, 21, this.daylight);
  }

  update(dt, focus) {
    this.time += dt * this.hoursPerSecond();
    if (this.time >= 24) { this.time -= 24; this.day++; }
    const t = this.time;
    let ang;
    if (t >= 6 && t < 20) ang = Math.PI * (t - 6) / 14;
    else ang = Math.PI + Math.PI * (((t - 20 + 24) % 24) / 10);
    this.sunDir.set(Math.cos(ang) * 0.9, Math.sin(ang), 0.38).normalize();
    this.moonDir.set(-Math.cos(ang) * 0.85, -Math.sin(ang), -0.3).normalize();
    const e = this.sunDir.y;
    const day = smoothstep(-0.05, 0.3, e);
    const sunset = smoothstep(-0.12, 0.04, e) * (1 - smoothstep(0.15, 0.42, e));
    const twi = smoothstep(-0.3, -0.02, e);
    this.daylight = day;
    this.night = e < -0.06;

    // sky palette
    const zen = this.skyUniforms.uZenith.value, hor = this.skyUniforms.uHorizon.value;
    const fogC = this._c;
    lerpC(zen, PAL.night.zen, PAL.twilight.zen, twi); lerpC(hor, PAL.night.hor, PAL.twilight.hor, twi); lerpC(fogC, PAL.night.fog, PAL.twilight.fog, twi);
    const dz = PAL.day.zen.clone(), dh = PAL.day.hor.clone(), df = PAL.day.fog.clone();
    lerpC(dz, dz, PAL.sunset.zen, sunset); lerpC(dh, dh, PAL.sunset.hor, sunset); lerpC(df, df, PAL.sunset.fog, sunset);
    const dayMix = smoothstep(-0.08, 0.12, e);
    lerpC(zen, zen, dz, dayMix); lerpC(hor, hor, dh, dayMix); lerpC(fogC, fogC, df, dayMix);

    const sunCol = this.skyUniforms.uSunCol.value;
    sunCol.setRGB(1, lerp(0.42, 0.93, smoothstep(0.02, 0.45, e)), lerp(0.16, 0.82, smoothstep(0.05, 0.5, e)));
    this.skyUniforms.uSunVis.value = smoothstep(-0.06, 0.02, e);
    this.skyUniforms.uNight.value = 1 - smoothstep(-0.2, 0.02, e);
    this.skyUniforms.uTime.value = G.time;
    this.skyUniforms.uCloudLight.value = lerp(0.05, 1, smoothstep(-0.2, 0.2, e));

    // directional light: sun by day, moon by night
    const sunI = 3.4 * smoothstep(-0.02, 0.25, e);
    const moonI = 0.13 * (1 - smoothstep(-0.15, 0.0, e));
    if (sunI >= moonI) {
      this.lightDir.copy(this.sunDir);
      this.sun.color.copy(sunCol);
      this.sun.intensity = sunI;
    } else {
      this.lightDir.copy(this.moonDir);
      this.sun.color.setRGB(0.55, 0.65, 1.0);
      this.sun.intensity = moonI;
    }
    this.hemi.color.copy(zen).lerp(new THREE.Color(0.6, 0.7, 0.9), 0.4);
    this.hemi.groundColor.setRGB(0.3, 0.26, 0.2).multiplyScalar(0.3 + day * 0.7);
    // most ambient light now comes from the sky environment map; the hemisphere fills the rest
    const W = G.weather || { cloud: 0, rain: 0, flash: 0 };
    this.sun.intensity *= 1 - W.cloud * 0.78;
    this.hemi.intensity = (0.02 + 0.45 * day + 0.15 * sunset) * (1 - W.cloud * 0.25) + W.flash * 1.5;
    this.skyUniforms.uCloud.value = W.cloud;
    this.skyUniforms.uFlash.value = W.flash;
    this.weatherDim = 1 - W.cloud * 0.45;
    sunUniforms.uSunDir.value.copy(this.sunDir.y > -0.05 ? this.sunDir : this.moonDir);
    sunUniforms.uSunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity / 3.4);

    // shadow camera follows the focus point, snapped to texels to avoid shimmering
    const L = this.lightDir;
    const texel = 120 / this.shadowRes;
    const up = Math.abs(L.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(up, L).normalize();
    const up2 = new THREE.Vector3().crossVectors(L, right).normalize();
    const cr = Math.round(focus.dot(right) / texel) * texel;
    const cu = Math.round(focus.dot(up2) / texel) * texel;
    const cl = focus.dot(L);
    const center = new THREE.Vector3().addScaledVector(right, cr).addScaledVector(up2, cu).addScaledVector(L, cl);
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(L, 180);
    this.sun.castShadow = G.settings.shadows && this.sun.intensity > 0.05;

    // fog
    const vd = G.settings.viewDist;
    const fog = G.scene.fog;
    const W2 = G.weather || { cloud: 0, rain: 0 };
    fogC.lerp(new THREE.Color(0.45, 0.48, 0.52).multiplyScalar(0.15 + day * 0.85), W2.cloud * 0.6);
    fog.color.copy(fogC);
    fog.near = lerp(2, 35, day) * vd;
    fog.far = lerp(75, 430, smoothstep(-0.15, 0.25, e)) * vd * (1 - W2.rain * 0.55);
    fog.near *= 1 - W2.rain * 0.6;
    this.fogColor = fogC;

    // water
    const torch = G.player ? G.player.torchLight : null;
    for (const m of this.waterMats) {
      const u = m.uniforms;
      u.uTime.value = G.time;
      u.uSunDir.value.copy(this.lightDir);
      u.uSunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity / 3.4);
      u.uSky.value.copy(zen); u.uHorizon.value.copy(hor);
      u.uLight.value = 0.05 + day * 0.95;
      if (torch && torch.visible) { u.uTorchPos.value.copy(torch.getWorldPosition(new THREE.Vector3())); u.uTorch.value = torch.intensity / 30; }
      else u.uTorch.value = 0;
    }
    this.dome.position.copy(G.camera.position);
    // refresh image-based lighting from the current sky every few seconds
    this._envT = (this._envT ?? 99) + dt;
    if (this._envT > 3 || this._envForce) { this._envT = 0; this._envForce = false; this.updateEnv(); }
    this.sea.position.x = Math.round(G.camera.position.x / 10) * 10;
    this.sea.position.z = Math.round(G.camera.position.z / 10) * 10;
  }
}
