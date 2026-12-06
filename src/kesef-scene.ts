import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { perf } from "./core";

/* A procedural iPhone (no model file to download) and Kesef's four
   background looks as one shader. Everything is driven from outside via
   `set()`; this module only builds and renders. */

const W = 1.434; // 71.5 mm × 149.6 mm × 8.25 mm, scaled to 3 units tall
const H = 3.0;
const D = 0.165;
const R = 0.235;

export const FINISHES = ["#c8673f", "#2a2a2e", "#d9d9dc", "#2f3f63"];

function rrect(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

const BG_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec2 uRes;
  uniform int uA;
  uniform int uB;
  uniform float uMix;
  varying vec2 vUv;

  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.02 + vec2(3.1, 1.7); a *= 0.5; }
    return v;
  }

  const vec3 DEEP = vec3(0.045, 0.018, 0.012);
  const vec3 MID = vec3(0.36, 0.13, 0.065);
  const vec3 ACC = vec3(0.851, 0.467, 0.341);
  const vec3 HI = vec3(1.0, 0.84, 0.74);

  vec3 look(int mode, vec2 uv, float t){
    vec2 p = (uv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
    vec3 col = DEEP;
    if (mode == 0) {
      // aurora: curtains of light drifting sideways
      float n1 = fbm(vec2(p.x * 1.1 + t * 0.035, t * 0.05));
      float wave = sin(p.x * 2.3 + n1 * 3.2 + t * 0.22);
      float band = exp(-pow((p.y - 0.08 - wave * 0.17) * 3.0, 2.0));
      float rays = fbm(vec2(p.x * 9.0 + n1 * 2.5, p.y * 0.5 - t * 0.12));
      col = mix(DEEP, MID * 0.55, smoothstep(-0.7, 0.7, p.y));
      col += band * mix(ACC, HI, rays * rays) * (0.35 + 0.75 * rays);
      col += exp(-pow((p.y + 0.12 - wave * 0.08) * 5.0, 2.0)) * ACC * 0.22;
    } else if (mode == 1) {
      // beam: a shaft of light from above
      vec2 q = p - vec2(0.0, 0.78);
      float ang = atan(q.x, -q.y);
      float r = length(q);
      float rays = fbm(vec2(ang * 7.0, t * 0.12)) * fbm(vec2(ang * 15.0 - t * 0.05, 2.0));
      float cone = smoothstep(0.85, 0.0, abs(ang));
      col = DEEP + MID * 0.25 * (1.0 - r * 0.4);
      col += ACC * rays * cone * exp(-r * 0.85) * 2.6;
      col += HI * exp(-r * 5.0) * 0.45;
    } else if (mode == 2) {
      // ripple: two sources interfering
      float r1 = length(p - vec2(-0.25, -0.1));
      float r2 = length(p - vec2(0.45, 0.25));
      float w1 = 0.5 + 0.5 * sin(r1 * 24.0 - t * 1.4);
      float w2 = 0.5 + 0.5 * sin(r2 * 19.0 - t * 1.1);
      float m = pow(w1 * w2, 1.6);
      col = mix(DEEP, MID, 0.3 + 0.2 * sin(r1 * 3.0 - t * 0.3));
      col += ACC * m * (exp(-r1 * 1.3) + exp(-r2 * 1.6)) * 0.85;
    } else {
      // halftone: a dot screen over drifting noise
      float a = 0.5;
      mat2 rot = mat2(cos(a), -sin(a), sin(a), cos(a));
      vec2 g = rot * p * 46.0;
      vec2 id = floor(g);
      vec2 f = fract(g) - 0.5;
      float v = fbm(id * 0.045 + vec2(t * 0.05, -t * 0.03));
      v = smoothstep(0.25, 0.85, v);
      float rad = v * 0.52;
      float dot = smoothstep(rad, rad - 0.09, length(f));
      col = DEEP + MID * 0.18 + mix(ACC, HI, v) * dot * (0.35 + v * 0.9);
    }
    return col;
  }

  void main(){
    float t = uTime;
    vec3 a = look(uA, vUv, t);
    vec3 col = a;
    if (uMix > 0.001) col = mix(a, look(uB, vUv, t), uMix);
    vec2 c = vUv - 0.5;
    col *= 1.0 - dot(c, c) * 1.1;
    col += (hash(vUv * uRes + t) - 0.5) * 0.025;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export type KesefScene = ReturnType<typeof createKesefScene>;

export function createKesefScene(canvas: HTMLCanvasElement, screens: string[]) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(perf.low ? 1 : Math.min(window.devicePixelRatio, window.innerWidth < 900 ? 1.5 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;

  // --- background pass
  const bgScene = new THREE.Scene();
  const bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bgMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uA: { value: 0 },
      uB: { value: 0 },
      uMix: { value: 0 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: BG_FRAG,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  });
  bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat));

  // --- phone pass
  const scene = new THREE.Scene();
  // the reflections are baked once; a lost GPU context (tab backgrounded on a phone, driver reset) wipes them
  const bakeEnvironment = () => {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment?.dispose();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
  };
  bakeEnvironment();
  canvas.addEventListener("webglcontextlost", (e) => e.preventDefault()); // allow the browser to restore it
  canvas.addEventListener("webglcontextrestored", bakeEnvironment);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0, 7);

  const key = new THREE.DirectionalLight("#fff1e8", 1.6);
  key.position.set(3, 4, 5);
  const rim = new THREE.DirectionalLight("#ff8a5c", 2.2);
  rim.position.set(-4, 1, -3);
  scene.add(key, rim, new THREE.AmbientLight("#ffffff", 0.15));

  const phone = new THREE.Group();
  const tilt = new THREE.Group();
  tilt.add(phone);
  scene.add(tilt);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: FINISHES[0],
    metalness: 0.88,
    roughness: 0.3,
    clearcoat: 0.35,
    clearcoatRoughness: 0.25,
    envMapIntensity: 1.1,
  });
  const backMat = new THREE.MeshPhysicalMaterial({
    color: FINISHES[0],
    metalness: 0.4,
    roughness: 0.5,
    clearcoat: 0.6,
    clearcoatRoughness: 0.4,
  });

  // body
  const bevel = 0.04;
  const bodyGeo = new THREE.ExtrudeGeometry(rrect(W - bevel * 2, H - bevel * 2, R - bevel), {
    depth: D - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 8,
    curveSegments: 40,
  });
  bodyGeo.translate(0, 0, -(D - bevel * 2) / 2);
  phone.add(new THREE.Mesh(bodyGeo, bodyMat));

  // front glass
  const glass = new THREE.Mesh(
    new THREE.ShapeGeometry(rrect(W - 0.028, H - 0.028, R - 0.014), 40),
    new THREE.MeshPhysicalMaterial({ color: "#030304", roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 }),
  );
  glass.position.z = D / 2 + 0.002;
  phone.add(glass);

  // screen: crossfades between two textures and catches a moving sheen
  const SW = W - 0.12;
  const SH = H - 0.12;
  const loader = new THREE.TextureLoader();
  const textures = screens.map((src) => {
    const t = loader.load(src);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  });
  const screenMat = new THREE.ShaderMaterial({
    uniforms: {
      uA: { value: textures[0] },
      uB: { value: textures[0] },
      uMix: { value: 0 },
      uSheen: { value: 0 },
      uSize: { value: new THREE.Vector2(SW, SH) },
    },
    vertexShader: /* glsl */ `
      uniform vec2 uSize;
      varying vec2 vUv;
      void main(){ vUv = position.xy / uSize + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uA; uniform sampler2D uB; uniform float uMix; uniform float uSheen;
      varying vec2 vUv;
      void main(){
        vec3 a = texture2D(uA, vUv).rgb;
        vec3 b = texture2D(uB, vUv).rgb;
        vec3 col = mix(a, b, smoothstep(0.0, 1.0, uMix));
        float band = smoothstep(0.18, 0.0, abs(vUv.x + vUv.y * 0.55 - uSheen));
        col += band * 0.07;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
    toneMapped: false,
  });
  const screen = new THREE.Mesh(new THREE.ShapeGeometry(rrect(SW, SH, R - 0.06), 40), screenMat);
  screen.position.z = D / 2 + 0.004;
  phone.add(screen);

  const island = new THREE.Mesh(
    new THREE.ShapeGeometry(rrect(0.36, 0.105, 0.0525), 16),
    new THREE.MeshBasicMaterial({ color: "#000000" }),
  );
  island.position.set(0, SH / 2 - 0.095, D / 2 + 0.006);
  phone.add(island);

  // back glass + camera plateau
  const back = new THREE.Mesh(new THREE.ShapeGeometry(rrect(W - 0.03, H - 0.03, R - 0.015), 40), backMat);
  back.rotation.y = Math.PI;
  back.position.z = -D / 2 - 0.002;
  phone.add(back);

  const plateau = new THREE.Mesh(
    new THREE.ExtrudeGeometry(rrect(0.62, 0.64, 0.15), { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 4, curveSegments: 20 }),
    backMat,
  );
  plateau.rotation.y = Math.PI;
  plateau.position.set(W / 2 - 0.08 - 0.31, H / 2 - 0.08 - 0.32, -D / 2 - 0.002);
  phone.add(plateau);

  const lensRing = new THREE.MeshPhysicalMaterial({ color: "#1a1a1c", metalness: 0.9, roughness: 0.25 });
  const lensGlass = new THREE.MeshPhysicalMaterial({ color: "#06070a", metalness: 0.2, roughness: 0.05, clearcoat: 1, iridescence: 0.6, iridescenceIOR: 1.5 });
  const lensGeo = new THREE.CylinderGeometry(0.115, 0.12, 0.05, 40);
  const glassGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.052, 40);
  const lensPos: Array<[number, number]> = [
    [0.14, 0.15],
    [0.14, -0.15],
    [-0.13, 0.0],
  ];
  for (const [lx, ly] of lensPos) {
    const ring = new THREE.Mesh(lensGeo, lensRing);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(plateau.position.x + lx, plateau.position.y + ly, -D / 2 - 0.06);
    const g = new THREE.Mesh(glassGeo, lensGlass);
    g.rotation.x = Math.PI / 2;
    g.position.copy(ring.position).add(new THREE.Vector3(0, 0, -0.004));
    phone.add(ring, g);
  }
  const flash = new THREE.Mesh(new THREE.CircleGeometry(0.04, 24), new THREE.MeshBasicMaterial({ color: "#f3eadf" }));
  flash.rotation.y = Math.PI;
  flash.position.set(plateau.position.x - 0.13, plateau.position.y + 0.2, -D / 2 - 0.05);
  phone.add(flash);

  // side buttons
  const btnGeo = new THREE.BoxGeometry(0.02, 1, 0.07);
  const addBtn = (side: number, y: number, len: number) => {
    const b = new THREE.Mesh(btnGeo, bodyMat);
    b.scale.y = len;
    b.position.set((side * W) / 2 + side * 0.008, y, 0);
    phone.add(b);
  };
  addBtn(-1, 0.95, 0.14);
  addBtn(-1, 0.62, 0.26);
  addBtn(-1, 0.3, 0.26);
  addBtn(1, 0.55, 0.4);
  addBtn(1, -0.45, 0.22);

  // soft contact glow under the phone, like Kesef's Studio stage
  const glowMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uO: { value: 0.5 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uO; varying vec2 vUv; void main(){ float d = length((vUv - 0.5) * vec2(1.0, 2.6)); gl_FragColor = vec4(1.0, 0.55, 0.38, smoothstep(0.5, 0.0, d) * uO * 0.35); }`,
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.4), glowMat);
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = -H / 2 - 0.35;
  scene.add(glow);

  // --- API
  let current = 0;
  let mixT = 0;
  const finishTarget = new THREE.Color(FINISHES[0]);
  let bgA = 0;
  let bgB = 0;
  let bgMix = 0;

  let sizeKey = "";
  const resize = () => {
    const w = canvas.clientWidth || canvas.parentElement!.clientWidth;
    const h = canvas.clientHeight || canvas.parentElement!.clientHeight;
    // mobile toolbars fire resize without changing this svh-sized canvas
    const key = `${w}x${h}`;
    if (key === sizeKey) return;
    sizeKey = key;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    bgMat.uniforms.uRes.value.set(w, h);
  };
  resize();
  window.addEventListener("resize", resize);
  const colorDone = () => Math.abs(bodyMat.color.r - finishTarget.r) + Math.abs(bodyMat.color.g - finishTarget.g) + Math.abs(bodyMat.color.b - finishTarget.b) < 0.002;

  return {
    setScreen(i: number) {
      if (i === current) return;
      screenMat.uniforms.uA.value = screenMat.uniforms.uMix.value > 0.5 ? screenMat.uniforms.uB.value : screenMat.uniforms.uA.value;
      screenMat.uniforms.uB.value = textures[i];
      mixT = 0;
      current = i;
    },
    setFinish(i: number) {
      finishTarget.set(FINISHES[i]);
    },
    setBackground(i: number) {
      if (i === bgB && bgMix > 0) return;
      bgA = bgMix > 0.5 ? bgB : bgA;
      bgB = i;
      bgMix = i === bgA ? 0 : 0.0001;
    },
    render(dt: number, time: number, pose: { rx: number; ry: number; rz: number; x: number; y: number; z: number; camZ: number }) {
      mixT = Math.min(1, mixT + dt * 2.2);
      screenMat.uniforms.uMix.value = mixT;
      if (bgMix > 0) bgMix = Math.min(1, bgMix + dt * 1.6);
      if (bgMix >= 1) {
        bgA = bgB;
        bgMix = 0;
      }
      bgMat.uniforms.uA.value = bgA;
      bgMat.uniforms.uB.value = bgB;
      bgMat.uniforms.uMix.value = bgMix;
      bgMat.uniforms.uTime.value = time;

      bodyMat.color.lerp(finishTarget, Math.min(1, dt * 5));
      backMat.color.copy(bodyMat.color).offsetHSL(0, -0.04, -0.03);

      tilt.position.set(pose.x, pose.y, pose.z);
      tilt.rotation.set(pose.rx, 0, pose.rz);
      phone.rotation.y = pose.ry;
      camera.position.z = pose.camZ;
      glow.position.x = pose.x;
      glowMat.uniforms.uO.value = Math.max(0, Math.cos(pose.rx) * 0.9);
      screenMat.uniforms.uSheen.value = 0.6 + Math.sin(pose.ry) * 0.9 + pose.rx * 0.5;

      renderer.clear();
      renderer.render(bgScene, bgCam);
      renderer.render(scene, camera);
    },
    /** true once every transition (screen crossfade, background blend, finish colour) has landed */
    idle() {
      return mixT >= 1 && bgMix === 0 && colorDone();
    },
    resize,
  };
}
