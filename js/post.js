// Cinematic post-processing: HDR multisampled render, viewmodel overlay, bloom,
// colour grading (exposure adaptation, split toning, contrast, vignette, grain,
// lens fringing) and final ACES tone mapping.
import * as THREE from 'three';
import G from './game.js';
import { EffectComposer } from '../lib/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../lib/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../lib/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from '../lib/addons/postprocessing/ShaderPass.js';
import { OutputPass } from '../lib/addons/postprocessing/OutputPass.js';
import { Pass } from '../lib/addons/postprocessing/Pass.js';
import { lerp } from './noise.js';

// Draws the first-person hands on top of the world inside the composer
class ViewModelPass extends Pass {
  constructor() { super(); this.needsSwap = false; }
  render(renderer, writeBuffer, readBuffer) {
    if (G.dead || !G.started) return;
    renderer.setRenderTarget(readBuffer);
    renderer.clearDepth();
    renderer.render(G.vmScene, G.vmCamera);
  }
}

// Fullscreen underwater / damage tint is in CSS; this pass handles the photographic look
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uExposure: { value: 1 },
    uSat: { value: 1.05 },
    uContrast: { value: 1.08 },
    uVignette: { value: 0.35 },
    uGrain: { value: 0.035 },
    uFringe: { value: 1 },
    uWarm: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uExposure, uSat, uContrast, uVignette, uGrain, uFringe, uWarm; uniform vec2 uRes;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 dc = vUv - 0.5;
      float r2 = dot(dc, dc);
      vec2 off = dc * r2 * 0.005 * uFringe;
      vec3 c = vec3(texture2D(tDiffuse, vUv - off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + off).b);
      c *= uExposure;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSat);
      // contrast around photographic mid grey (in HDR, before tone mapping)
      c = 0.18 * pow(max(c, 0.0) / 0.18, vec3(uContrast));
      // split toning: cool shadows, warm highlights (stronger at golden hour)
      float t = l / (1.0 + l);
      vec3 shadowTint = vec3(0.93, 0.98, 1.07);
      vec3 highTint = mix(vec3(1.04, 1.0, 0.95), vec3(1.12, 0.98, 0.84), uWarm);
      c *= mix(shadowTint, highTint, smoothstep(0.05, 0.6, t));
      // vignette
      c *= 1.0 - uVignette * smoothstep(0.08, 0.55, r2 * 1.6);
      // film grain (luminance weighted, animated)
      float n = hash(vUv * uRes + fract(uTime * 7.13) * 100.0) - 0.5;
      c += n * uGrain * (0.04 + sqrt(max(l, 0.0)) * 0.6);
      gl_FragColor = vec4(max(c, 0.0), 1.0);
    }`,
};

export class Post {
  constructor() {
    const R = G.renderer;
    this.size = new THREE.Vector2();
    R.getDrawingBufferSize(this.size);
    const q = G.settings.quality;
    const rt = new THREE.WebGLRenderTarget(this.size.x, this.size.y, { type: THREE.HalfFloatType, samples: q === 'ultra' ? 8 : 4 });
    this.composer = new EffectComposer(R, rt);
    this.composer.addPass(new RenderPass(G.scene, G.camera));
    this.composer.addPass(new ViewModelPass());
    this.bloom = new UnrealBloomPass(new THREE.Vector2(this.size.x / 2, this.size.y / 2), 0.2, 0.45, 1.05);
    this.bloom.enabled = q !== 'medium';
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.exposure = 1;
    this.resize();
  }

  resize() {
    const R = G.renderer;
    this.composer.setPixelRatio(R.getPixelRatio());
    this.composer.setSize(innerWidth, innerHeight);
    R.getDrawingBufferSize(this.size);
    this.grade.uniforms.uRes.value.copy(this.size);
  }

  render(dt) {
    const u = this.grade.uniforms;
    u.uTime.value = G.time;
    // eye adaptation: open up a little at night and indoors, never so much that night stops being dark
    const P = G.player, sky = G.sky;
    let target = lerp(1.35, 1.0, sky.daylight);
    if (P && P._shelter && sky.daylight > 0.5) target *= 1.25;
    this.exposure += (target - this.exposure) * Math.min(1, dt * 0.8);
    u.uExposure.value = this.exposure;
    const e = sky.sunDir.y;
    u.uWarm.value = Math.max(0, 1 - Math.abs(e - 0.08) / 0.2) * 0.9;
    u.uSat.value = lerp(0.8, 1.06, sky.daylight);
    u.uFringe.value = 1 + (P && P.health < 30 ? (30 - P.health) / 10 : 0);
    this.composer.render(dt);
  }
}
