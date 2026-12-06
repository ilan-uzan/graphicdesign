import * as THREE from "three";
import { $, clamp, damp, mapRange, perf, reduced, state, whileVisible, isNarrow } from "./core";

/* The hero is a synthetic-vision display: contour-line terrain either side
   of a runway, a starfield, and the head-up symbology on top. Your pointer
   banks and pitches the aircraft (the 3D camera and the HUD ladder move
   together); scrolling is the takeoff roll and the climb. */

const NOISE = /* glsl */ `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
  }
`;

const HORIZON = new THREE.Color("#0b1d15");
const TOP = new THREE.Color("#020407");

/** The WebGL terrain and sky. Loaded on its own so three.js stays out of the first bundle. */
export function startHeroGL(onReady: () => void) {
  const hero = $(".hero");
  const canvas = $<HTMLCanvasElement>(".hero-gl", hero);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch {
    hero.classList.add("no-gl");
    onReady();
    return;
  }
  renderer.setPixelRatio(perf.low ? 1 : Math.min(window.devicePixelRatio, isNarrow() ? 1.5 : 1.75));
  renderer.setClearColor(TOP);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 140);
  camera.rotation.order = "YXZ";

  // --- terrain
  const geo = perf.low ? new THREE.PlaneGeometry(90, 110, 120, 130) : new THREE.PlaneGeometry(90, 110, 240, 260);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -45);
  const terrainMat = new THREE.ShaderMaterial({
    uniforms: {
      uTravel: { value: 0 },
      uTime: { value: 0 },
      uRunway: { value: 1 },
      uLine: { value: new THREE.Color("#8dffb6") },
      uHorizon: { value: HORIZON },
    },
    vertexShader: /* glsl */ `
      uniform float uTravel;
      varying float vH;
      varying float vValley;
      varying vec2 vGround;
      varying float vDist;
      ${NOISE}
      void main(){
        vec3 p = position;
        vec2 w = vec2(p.x, p.z - uTravel);
        float valley = smoothstep(3.2, 11.0, abs(p.x));
        float h = (fbm(w * 0.075) * 9.0 + fbm(w * 0.31) * 0.9) * valley;
        h += valley * valley * 2.0;
        p.y = h - 0.02;
        vH = h;
        vValley = valley;
        vGround = w;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uLine;
      uniform vec3 uHorizon;
      uniform float uRunway;
      uniform float uTime;
      varying float vH;
      varying float vValley;
      varying vec2 vGround;
      varying float vDist;
      void main(){
        // contour lines, anti-aliased with screen-space derivatives
        float k = vH * 1.35;
        float fw = fwidth(k);
        float contour = 1.0 - smoothstep(0.0, fw * 1.4, abs(fract(k - 0.5) - 0.5));
        contour *= smoothstep(0.02, 0.4, vValley);
        // a faint survey grid on the valley floor
        vec2 g = vGround * 0.5;
        vec2 gw = fwidth(g);
        vec2 gl = 1.0 - smoothstep(vec2(0.0), gw * 1.2, abs(fract(g - 0.5) - 0.5));
        float grid = max(gl.x, gl.y) * (1.0 - vValley) * 0.22;

        vec3 col = vec3(0.012, 0.03, 0.022) * (0.7 + vH * 0.09);
        col += uLine * (contour * 0.75 + grid);

        // the runway: centreline, edge lights, threshold bars
        float onStrip = 1.0 - smoothstep(2.0, 2.06, abs(vGround.x));
        col = mix(col, vec3(0.018, 0.022, 0.026), onStrip * 0.85 * uRunway);
        float cl = (1.0 - smoothstep(0.03, 0.05, abs(vGround.x))) * step(0.55, fract(vGround.y * 0.11));
        col += vec3(0.9, 0.95, 0.92) * cl * 0.28 * uRunway;
        vec2 q = vec2(abs(vGround.x) - 2.05, mod(vGround.y, 3.2) - 1.6);
        float lamp = exp(-dot(q, q) * 70.0);
        col += vec3(1.0, 0.82, 0.55) * lamp * 2.2 * uRunway;

        float fog = exp(-vDist * 0.045);
        col = mix(uHorizon, col, fog);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const terrain = new THREE.Mesh(geo, terrainMat);
  scene.add(terrain);

  // --- sky dome with stars, follows the camera
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uTop: { value: TOP }, uHorizon: { value: HORIZON } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uTop; uniform vec3 uHorizon;
      varying vec3 vDir;
      ${NOISE}
      void main(){
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 col = mix(uHorizon, uTop, smoothstep(-0.02, 0.32, y));
        col += vec3(0.06, 0.16, 0.1) * exp(-abs(y) * 22.0) * 0.6;
        vec2 uv = vec2(atan(d.z, d.x) * 70.0, y * 140.0);
        vec2 id = floor(uv); vec2 f = fract(uv) - 0.5;
        float h = hash(id);
        float star = step(0.988, h) * smoothstep(0.12, 0.0, length(f)) * smoothstep(0.03, 0.25, y);
        col += star * (0.55 + 0.45 * sin(uTime * 1.7 + h * 60.0)) * 0.9;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), skyMat);
  scene.add(sky);

  // Phones fire resize whenever the toolbar slides; the hero is sized in svh, so
  // most of those change nothing, and setSize() would still reallocate the canvas.
  let heroH = 1;
  let sizeKey = "";
  let lastDrawn = "";
  const resize = () => {
    const w = hero.clientWidth;
    const h = hero.clientHeight;
    heroH = Math.max(h, 1);
    const key = `${w}x${h}`;
    if (key === sizeKey) return;
    sizeKey = key;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    lastDrawn = ""; // the new size needs a frame
  };
  resize();
  window.addEventListener("resize", resize);

  // --- symbology
  const ladder = $<SVGGElement>(".hh-ladder");
  const bankG = $<SVGGElement>(".hh-bank");
  const fpm = $<SVGGElement>(".hh-fpm");

  let bank = 0;
  let pitch = 0;
  let fx = 0;
  let fy = 0;
  let travel = 0;
  let speed = reduced || perf.low ? 0 : 1.2;
  let climb = 0;

  const frame = (_t: number, dtMs: number) => {
    const dt = Math.min(dtMs / 1000, 0.05);
    // the hero is the first thing on the page, so its progress is just scrollY
    const heroP = clamp(state.y / heroH);
    climb = damp(climb, heroP, 6, dt);

    const live = !reduced && !perf.low;
    const bankTarget = live ? -state.mx * 0.32 : 0;
    const pitchTarget = live ? -state.my * 0.09 + climb * 0.16 : 0;
    bank = damp(bank, bankTarget, 2.4, dt);
    pitch = damp(pitch, pitchTarget, 2.4, dt);
    fx = damp(fx, live ? state.mx * 140 : 0, 5, dt);
    fy = damp(fy, live ? state.my * 80 : 0, 5, dt);

    const targetSpeed = 1.1 + climb * 10 + Math.min(Math.abs(state.vel) * 0.06, 6);
    speed = live ? damp(speed, targetSpeed, 2, dt) : 0;
    travel += speed * dt;

    camera.position.set(0, 1.15 + climb * climb * 9, 6);
    camera.rotation.set(-0.06 + pitch, 0, bank);
    sky.position.copy(camera.position);

    terrainMat.uniforms.uTravel.value = travel;
    terrainMat.uniforms.uRunway.value = 1 - mapRange(climb, 0.35, 0.9);
    skyMat.uniforms.uTime.value = live ? state.time : 0; // reduced motion / low power: no twinkle
    // with nothing moving on its own, a frame is only worth drawing when the view changed
    const view = `${climb.toFixed(4)} ${bank.toFixed(4)} ${pitch.toFixed(4)} ${travel.toFixed(4)}`;
    if (live || view !== lastDrawn) {
      renderer.render(scene, camera);
      lastDrawn = view;
    }

    // the HUD agrees with the camera: same bank, pitch in ladder units
    const deg = THREE.MathUtils.radToDeg;
    ladder.setAttribute("transform", `rotate(${deg(bank).toFixed(2)}) translate(0 ${(deg(pitch - 0.06) * 12 + 0).toFixed(1)})`);
    bankG.setAttribute("transform", `rotate(${deg(bank).toFixed(2)})`);
    fpm.setAttribute("transform", `translate(${fx.toFixed(1)} ${fy.toFixed(1)})`);
  };

  frame(0, 16);
  whileVisible(hero, frame);
  onReady();
}
