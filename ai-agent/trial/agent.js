// AIエージェントのキャラクター（3D）。申込みのページと、準備の様子のページで使う。
// ページには #stage（舞台）・#bubble（吹き出し）・.zzz（眠っているときの z）を置く。
// AI Agent のページの「無料で始める」のとなりでも使う（そこでは、吹き出しを出さない）。
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// ---------- 場面 ----------
const stage = document.getElementById("stage");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
camera.position.set(0.9, 0.62, 4.6);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.05, 0);
controls.enableZoom = false; controls.enablePan = false;
controls.enableDamping = true;
controls.minPolarAngle = Math.PI * 0.32; controls.maxPolarAngle = Math.PI * 0.56;

scene.add(new THREE.HemisphereLight(0xffffff, 0xdfe3f5, 0.9));
const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(2.5, 4, 3); scene.add(key);
const rim = new THREE.DirectionalLight(0xc9d6ff, 1.1); rim.position.set(-3, 2, -2.5); scene.add(rim);

// 足もとの、やわらかい影
const shadowTex = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d"); const r = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  r.addColorStop(0, "rgba(40,50,110,0.38)"); r.addColorStop(0.5, "rgba(40,50,110,0.14)"); r.addColorStop(1, "rgba(40,50,110,0)");
  g.fillStyle = r; g.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c);
})();
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.0), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.76; scene.add(shadow);

// ---------- 体 ----------
// ころんとした丸。下は平らに、下ほど少しふくらむ
const SY = 0.93;
function deform(v) {
  const y0 = v.y; const s = 1 + 0.06 * Math.max(0, -y0);
  let y = y0 * SY; if (y0 < -0.76) y = (-0.76 + (y0 + 0.76) * 0.25) * SY;
  v.set(v.x * s, y, v.z * s); return v;
}
// 体の表面（前側）の z を、見た目の x・y から求める
function surfaceZ(x, y) {
  const y0 = y / SY; const s = 1 + 0.06 * Math.max(0, -y0); const x0 = x / s;
  return Math.sqrt(Math.max(0, 1 - x0 * x0 - y0 * y0)) * s;
}

const bodyGeo = new THREE.SphereGeometry(1, 160, 120);
{ const p = bodyGeo.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); deform(v); p.setXYZ(i, v.x, v.y, v.z); }
  bodyGeo.computeVertexNormals(); }

const uniforms = { uColor: { value: new THREE.Color("#8B5CF6") }, uDeep: { value: new THREE.Color("#5B3BC4") }, uLight: { value: new THREE.Color("#B49BFA") }, uWhite: { value: new THREE.Color("#F8F8FC") }, uAmount: { value: 0 } };
const bodyMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.18, sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color("#e9ecff") });
bodyMat.onBeforeCompile = (sh) => {
  Object.assign(sh.uniforms, uniforms);
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vPos;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPos = position;");
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vPos;\nuniform vec3 uColor; uniform vec3 uDeep; uniform vec3 uLight; uniform vec3 uWhite; uniform float uAmount;")
    .replace("#include <color_fragment>", `#include <color_fragment>
      // 色の境目：前は低く、横から後ろへ斜めに上がる。境目はくっきり、少しだけ丸める
      float b = mix(-1.0, 0.1 - 0.36 * vPos.z + 0.05 * sin(vPos.x * 2.6 + 0.8), uAmount);
      float white = smoothstep(b - 0.008, b + 0.008, vPos.y);
      // 色の中にも、上は明るく、下は深く、のグラデーション
      float k = smoothstep(-0.7, b, vPos.y);
      vec3 col = mix(uDeep, uColor, smoothstep(0.0, 0.55, k));
      col = mix(col, uLight, smoothstep(0.7, 1.0, k) * 0.35);
      diffuseColor.rgb = mix(col, uWhite, white);`);
};
const agent = new THREE.Group(); scene.add(agent);
const bodyGroup = new THREE.Group(); agent.add(bodyGroup);
const body = new THREE.Mesh(bodyGeo, bodyMat); bodyGroup.add(body);

// 手：白い、まるい手
const handMat = new THREE.MeshPhysicalMaterial({ color: "#F8F8FC", roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.2, sheen: 0.4, sheenColor: new THREE.Color("#e9ecff") });
const hands = [];
for (const [sx, y, z] of [[-1, -0.42, 0.46], [1, -0.4, 0.56]]) {
  const h = new THREE.Mesh(new THREE.SphereGeometry(0.22, 64, 48), handMat);
  h.scale.set(1.05, 0.88, 1); h.position.set(sx * 0.76, y, z); bodyGroup.add(h); hands.push(h);
}

// アンテナ：頭の上に、細い1本
const antennaMat = new THREE.MeshPhysicalMaterial({ color: "#1E2647", roughness: 0.35, clearcoat: 0.6 });
const tipMat = new THREE.MeshPhysicalMaterial({ color: "#1E2647", roughness: 0.35, clearcoat: 0.6, emissive: new THREE.Color("#5CC8FF"), emissiveIntensity: 0 });
const tipPos = new THREE.Vector3(-0.07, 0.21, 0);
const antenna = new THREE.Group();
{ const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.04, 0), new THREE.Vector3(-0.02, 0.1, 0), new THREE.Vector3(-0.07, 0.21, 0)]);
  antenna.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.017, 12), antennaMat));
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.032, 24, 16), tipMat); tip.position.set(-0.07, 0.21, 0); antenna.add(tip);
  const base = new THREE.Mesh(new THREE.SphereGeometry(0.035, 24, 16), antennaMat); base.scale.set(1, 0.5, 1); base.position.y = -0.01; antenna.add(base);
}
{ const x0 = -0.3, z0 = -0.05, y0 = Math.sqrt(1 - x0 * x0 - z0 * z0);
  antenna.position.set(x0, y0 * SY - 0.01, z0); antenna.rotation.set(0.1, 0, 0.38); }
bodyGroup.add(antenna);

// ---------- 顔 ----------
// 顔は、体の表面にぴったり沿わせた1枚の面に、絵を描いて貼る。
// 起きている顔：Oyatsu AI Agent のロゴ（波と丸）。眠っている顔：閉じた目の線。
const FACE = { cx: 0.0, cy: 0.1, w: 1.3, h: 0.84, px: 2560 };
const facePH = Math.round(FACE.px * FACE.h / FACE.w);
const ppu = FACE.px / FACE.w; // 1単位あたりの画素
const toPx = (x, y) => [(x + FACE.w / 2) * ppu, (FACE.h / 2 - y) * ppu];

// ロゴの線：中心線と太さ（ロゴの画像の座標で写したもの）
const LOGO = {
  pts: [[560, 492, 112], [680, 476, 108], [800, 395, 110], [930, 285, 104], [1095, 242, 100], [1250, 300, 102], [1365, 425, 86], [1470, 505, 62], [1575, 520, 40], [1640, 480, 18], [1672, 430, 4]],
  dot: [1565, 330, 112], cx: 1115, cy: 395, scale: 0.84 / 1200,
};
const L = ([x, y]) => [(x - LOGO.cx) * LOGO.scale, -(y - LOGO.cy) * LOGO.scale];

function strokeStamp(ctx, pts, fill) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, "centripetal");
  const n = pts.length - 1, N = 3000;
  ctx.fillStyle = fill;
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = curve.getPoint(t), f = t * n, k = Math.min(n - 1, Math.floor(f));
    const r = pts[k][2] + (pts[k + 1][2] - pts[k][2]) * (f - k);
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.5, r), 0, Math.PI * 2); ctx.fill();
  }
  return curve;
}

function makeCanvas() { const c = document.createElement("canvas"); c.width = FACE.px; c.height = facePH; return c; }
// ロゴの形を描く。lit：光っているか（起きている）、消えているか（眠っている）
function logoShape(lit) {
  const shape = makeCanvas(), g = shape.getContext("2d");
  const pts = LOGO.pts.map((p) => { const [x, y] = L(p); const [X, Y] = toPx(x, y); return [X, Y, p[2] * LOGO.scale * ppu]; });
  const [lx0] = toPx(...L([470, 0])), [lx1] = toPx(...L([1680, 0]));
  const grad = g.createLinearGradient(lx0, 0, lx1, 0);
  const stops = lit
    ? [[0, "#D07BFB"], [0.1, "#8A44FF"], [0.26, "#3D4BFF"], [0.45, "#0A62FF"], [0.66, "#05BFFF"], [0.84, "#10F0FF"], [1, "#A4FCFF"]]
    : [[0, "#D9D3EC"], [0.5, "#D3D8EC"], [1, "#D6E3EE"]];
  stops.forEach(([o, c]) => grad.addColorStop(o, c));
  strokeStamp(g, pts, grad);
  const [dx, dy] = toPx(...L(LOGO.dot)), dr = LOGO.dot[2] * LOGO.scale * ppu;
  const dg = g.createLinearGradient(dx - dr, dy + dr, dx + dr, dy - dr);
  dg.addColorStop(0, lit ? "#0A5CFF" : "#D3D8EC"); dg.addColorStop(1, lit ? "#0FD6FF" : "#DCE6EF");
  g.fillStyle = dg; g.beginPath(); g.arc(dx, dy, dr, 0, Math.PI * 2); g.fill();
  // つや：形の上だけに、上側へ細い白を重ねる
  g.globalCompositeOperation = "source-atop";
  strokeStamp(g, pts.slice(2, 7).map(([x, y, r]) => [x, y - r * 0.52, r * 0.14]), `rgba(255,255,255,${lit ? 0.18 : 0.5})`);
  g.fillStyle = `rgba(255,255,255,${lit ? 0.3 : 0.5})`; g.beginPath(); g.ellipse(dx - dr * 0.3, dy - dr * 0.4, dr * 0.36, dr * 0.18, -0.5, 0, Math.PI * 2); g.fill();
  return shape;
}
function awakeFace() {
  // 光のにじみを下に敷いてから、形をのせる
  const shape = logoShape(true), out = makeCanvas(), o = out.getContext("2d");
  o.shadowColor = "rgba(40,120,255,0.75)"; o.shadowBlur = 90; o.drawImage(shape, 0, 0);
  o.shadowColor = "rgba(80,200,255,0.5)"; o.shadowBlur = 24; o.drawImage(shape, 0, 0);
  o.shadowBlur = 0; o.drawImage(shape, 0, 0);
  return out;
}
function sleepFace() {
  // 眠っている顔：同じロゴの形で、明かりが消えている。目覚めると光る
  const shape = logoShape(false), out = makeCanvas(), o = out.getContext("2d");
  o.shadowColor = "rgba(90,100,160,0.18)"; o.shadowBlur = 6; o.shadowOffsetY = 3; o.drawImage(shape, 0, 0);
  return out;
}

// 光がともる順番の地図：ロゴの線の始まりから終わりへ、最後に丸。暗いほど先にともる
const PROG_K = 0.5; // 地図は半分の大きさで作る
const LOGO_END = 0.84; // 線がともり終わるところ。そのあとに丸
function progressMap() {
  const c = document.createElement("canvas"); c.width = FACE.px * PROG_K; c.height = Math.round(facePH * PROG_K);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  const pts = LOGO.pts.map((p) => { const [x, y] = L(p); const [X, Y] = toPx(x, y); return [X * PROG_K, Y * PROG_K, (p[2] * LOGO.scale * ppu + 90) * PROG_K]; });
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, "centripetal");
  const n = pts.length - 1, N = 1500;
  for (let i = 0; i <= N; i++) {
    const t = i / N, q = curve.getPoint(t), f = t * n, k = Math.min(n - 1, Math.floor(f));
    const r = pts[k][2] + (pts[k + 1][2] - pts[k][2]) * (f - k), v = Math.round(t * LOGO_END * 255);
    g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.arc(q.x, q.y, r, 0, Math.PI * 2); g.fill();
  }
  const [dx, dy] = toPx(...L(LOGO.dot)), dr = (LOGO.dot[2] * LOGO.scale * ppu + 90) * PROG_K, v = Math.round(0.9 * 255);
  g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.arc(dx * PROG_K, dy * PROG_K, dr, 0, Math.PI * 2); g.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.NoColorSpace; return tex;
}
// ロゴの線の、体の上での通り道（光の粒が走る）
const logoPath = new THREE.CatmullRomCurve3(LOGO.pts.map((p) => { const [x, y] = L(p); const X = x + FACE.cx, Y = y + FACE.cy; return new THREE.Vector3(X, Y, surfaceZ(X, Y) + 0.03); }), false, "centripetal");
const dotPos3 = (() => { const [x, y] = L(LOGO.dot); const X = x + FACE.cx, Y = y + FACE.cy; return new THREE.Vector3(X, Y, surfaceZ(X, Y) + 0.03); })();

function facePatch(canvas, reveal) {
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const geo = new THREE.PlaneGeometry(FACE.w, FACE.h, 96, 64); const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + FACE.cx, y = p.getY(i) + FACE.cy; p.setXYZ(i, x, y, surfaceZ(x, y) + 0.004); }
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  if (reveal) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uProg = { value: progressMap() }; sh.uniforms.uReveal = faceUniforms.uReveal;
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D uProg; uniform float uReveal;")
        .replace("#include <map_fragment>", `#include <map_fragment>
          float pr = texture2D(uProg, vMapUv).r;
          diffuseColor.a *= smoothstep(pr, pr + 0.04, uReveal);
          // ともったばかりのところは、白く明るく光る
          float front = exp(-pow((uReveal - pr) * 14.0, 2.0)) * step(pr, 0.99);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), front * 0.7);`);
    };
  }
  return new THREE.Mesh(geo, mat);
}
const faceUniforms = { uReveal: { value: 0 } };
const faceAwake = facePatch(awakeFace(), true); bodyGroup.add(faceAwake);
const faceSleep = facePatch(sleepFace(), false); bodyGroup.add(faceSleep);

// 光の表現に使う、やわらかい光の玉と、きらきら
function glowTexture(star) {
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.25, "rgba(255,255,255,0.7)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  if (star) { g.fillStyle = "#fff"; g.beginPath(); g.moveTo(64, 4); g.quadraticCurveTo(70, 58, 124, 64); g.quadraticCurveTo(70, 70, 64, 124); g.quadraticCurveTo(58, 70, 4, 64); g.quadraticCurveTo(58, 58, 64, 4); g.fill(); }
  return new THREE.CanvasTexture(c);
}
const softTex = glowTexture(false), starTex = glowTexture(true);
const glowSprite = (color, tex = softTex, additive = true) => new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity: 0, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, toneMapped: false }));
const spark = glowSprite("#BFEFFF"); spark.scale.setScalar(0.22); bodyGroup.add(spark);
const dotFlash = glowSprite("#8FD8FF"); dotFlash.position.copy(dotPos3); bodyGroup.add(dotFlash);
const tipFlash = glowSprite("#8FD8FF"); tipFlash.position.copy(tipPos); antenna.add(tipFlash);
// 顔の光が、白い体にうっすら映る
const faceLight = new THREE.PointLight("#5AA8FF", 0, 2.2, 1.5); faceLight.position.set(0.05, 0.12, 1.35); bodyGroup.add(faceLight);

// 跳ねたときに広がる、光の粒
const PALETTE = ["#D07BFB", "#8A44FF", "#3D4BFF", "#0A62FF", "#05BFFF", "#10F0FF", "#FFD66B"];
const bits = Array.from({ length: 30 }, (_, i) => { const s = glowSprite(PALETTE[i % PALETTE.length], i % 3 ? starTex : softTex, false); scene.add(s); return { s, v: new THREE.Vector3(), life: 0, size: 0 }; });
function burst() {
  bits.forEach((b, i) => {
    const a = (i / bits.length) * Math.PI * 2 + Math.random() * 0.3, up = 0.9 + Math.random() * 1.2, out = 1.1 + Math.random() * 0.9;
    b.s.position.set(Math.cos(a) * 0.7, -0.2 + Math.random() * 0.4, Math.sin(a) * 0.7);
    b.v.set(Math.cos(a) * out, up, Math.sin(a) * out); b.life = 1; b.size = 0.09 + Math.random() * 0.1;
  });
}

// ---------- 色 ----------
export const COLORS = [["ラベンダー", "#8B5CF6"], ["ブルー", "#3B5BF6"], ["スカイ", "#22B5EE"], ["ミント", "#2FBF8F"], ["ライム", "#8CCB3F"], ["オレンジ", "#F59A3B"], ["ピーチ", "#F47A9B"], ["スレート", "#5B6B86"]];
const target = new THREE.Color("#8B5CF6");
const NAVY = new THREE.Color("#1C2552"), WHITE = new THREE.Color("#ffffff");
let amountTarget = 0; // 0：真っ白、1：色がつく

// ---------- 眠り・目覚めの状態 ----------
// doze：申込みの途中。うとうとしていて、選ぶたびに、もぞっと動く
// sleep：申し込んだあと。ぐっすり眠って、準備を待つ
export const state = { awake: false, mode: "doze", wake: 0, hopT: 1, wakeT: 99, fired: {}, stirT: 9, charge: 0, chargeShown: 0 };
export const stir = () => { state.hopT = 0; state.stirT = 0; };

const bubble = document.getElementById("bubble");
let bubbleTimer;
export function say(text, ms = 2600, awake = false) {
  bubble.textContent = text; bubble.classList.toggle("is-awake", awake); bubble.classList.add("is-on");
  clearTimeout(bubbleTimer); if (ms) bubbleTimer = setTimeout(() => bubble.classList.remove("is-on"), ms);
}

const zs = [...document.querySelectorAll(".zzz")];
const headPos = new THREE.Vector3();

// ---------- 動き ----------
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h;
  // 横長でも縦長でも、キャラクターが画面の6割ほどに収まる距離にする
  camera.position.setLength(6.2 / Math.min(1, camera.aspect * 1.05)); camera.updateProjectionMatrix();
}
addEventListener("resize", resize); resize();
const clock = new THREE.Clock();
let simT = 0;
// 画面の外にあるあいだは、描かない（ページから loop.on を切りかえる）
export const loop = { on: true };
function frame() { const dt = Math.min(clock.getDelta(), 0.05); if (loop.on) { simT += dt; step(dt, simT); } requestAnimationFrame(frame); }
// 確かめる用：動きを一気に最後まで進めて描く
window.__settle = () => { for (let i = 0; i < 160; i++) { simT += 0.05; step(0.05, simT); } };
// 目覚めの時間表（秒）
//  0.00〜0.55 ためる：体がきゅっと縮み、アンテナの先がちかちか光る
//  0.40〜1.40 ともる：顔の光が、ロゴの線にそって左から右へ走り、最後に丸がぽっと光る
//  1.35〜2.00 跳ぶ：のびながら跳び、光の粒が広がる
//  2.00〜2.80 着地：むにっとつぶれて、ぷるんとゆれて落ち着く
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3), easeInOut = (x) => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
function step(dt, t) {
  // 色
  uniforms.uColor.value.lerp(target, 1 - Math.pow(0.002, dt));
  uniforms.uDeep.value.copy(uniforms.uColor.value).lerp(NAVY, 0.3);
  uniforms.uLight.value.copy(uniforms.uColor.value).lerp(WHITE, 0.45);
  // 色は、下からじわっと満ちていく
  uniforms.uAmount.value += (amountTarget - uniforms.uAmount.value) * (1 - Math.pow(0.15, dt));

  let sy = 1, hopY = 0, tipGlow = 0, sparkOn = 0;
  if (state.awake) {
    const T = (state.wakeT += dt);
    const once = (k, at, fn) => { if (T >= at && !state.fired[k]) { state.fired[k] = true; fn(); } };
    // ためる
    const charge = easeInOut(T / 0.5) * (1 - easeOut((T - 1.2) / 0.2));
    sy -= 0.1 * charge;
    tipGlow = T < 1.4 ? (0.5 + 0.5 * Math.sin(T * 26)) * clamp01(T / 0.3) : 0.35;
    // ともる
    const rev = easeInOut((T - 0.4) / 1.0);
    faceUniforms.uReveal.value = rev * 1.06;
    state.wake = clamp01((T - 0.4) / 1.0);
    if (rev > 0 && rev < LOGO_END) { spark.position.copy(logoPath.getPoint(rev / LOGO_END)); sparkOn = 1; }
    const df = clamp01((T - 1.22) / 0.5);
    dotFlash.material.opacity = df > 0 ? Math.sin(df * Math.PI) * 0.9 : 0; dotFlash.scale.setScalar(0.15 + df * 0.5);
    // 跳ぶ
    const j = (T - 1.4) / 0.6;
    if (j > 0 && j < 1) { hopY = Math.sin(j * Math.PI) * 0.42; sy += 0.12 * Math.sin(j * Math.PI) * (1 - j); }
    once("burst", 1.45, burst);
    once("tag", 1.5, () => hooks.onAwake?.());
    // 着地
    const l = T - 2.0;
    if (l > 0) sy -= 0.13 * Math.exp(-l * 5) * Math.cos(l * 16);
  } else {
    state.stirT += dt;
    tipGlow = Math.max(Math.max(0, 1 - state.stirT / 0.5) * (0.5 + 0.5 * Math.sin(state.stirT * 30)), state.chargeShown * 0.45 * (0.5 + 0.5 * Math.sin(t * 1.8)));
    state.wake += (0 - state.wake) * (1 - Math.pow(0.05, dt));
    faceUniforms.uReveal.value = 1.06;
  }
  const w = state.wake;
  state.chargeShown += (state.charge - state.chargeShown) * (1 - Math.pow(0.3, dt));
  const dream = state.chargeShown * (0.5 + 0.2 * Math.sin(t * 1.4)); // 眠ったまま、ゆっくり明るくなる
  faceAwake.material.opacity = state.awake ? 0.94 + 0.06 * Math.sin(t * 2.2) : Math.max(w, dream);
  faceSleep.material.opacity = (1 - w) * (1 - Math.min(0.85, dream));
  faceAwake.visible = state.awake || w > 0.01 || dream > 0.005; faceSleep.visible = w < 0.99;
  spark.material.opacity += ((sparkOn ? 1 : 0) - spark.material.opacity) * (1 - Math.pow(0.0001, dt));
  tipMat.emissiveIntensity = tipGlow * 1.6; tipFlash.material.opacity = tipGlow * 0.7; tipFlash.scale.setScalar(0.12 + tipGlow * 0.12);
  faceLight.intensity = w * 0.9 + dotFlash.material.opacity * 1.2;

  // 呼吸
  const breathe = (1 - w) * 0.02 * Math.sin(t * 1.5) + w * 0.008 * Math.sin(t * 2.4);
  bodyGroup.scale.set(1 - breathe * 0.4, 1 + breathe, 1 - breathe * 0.4);
  // 色を変えたときの小さなはね
  state.hopT = Math.min(1, state.hopT + dt * 1.6);
  hopY += Math.sin(state.hopT * Math.PI) * 0.08 * (1 - state.hopT * 0.3);
  // ちぢむ・のびる（足もとを動かさずに）
  const sxz = 1 + (1 - sy) * 0.6;
  agent.scale.set(sxz, sy, sxz);
  agent.position.y = -0.76 * (1 - sy) + hopY + w * 0.03 * Math.sin(t * 1.8);
  // 眠っているときは、少しうつむいて傾く。起きると前を向く
  agent.rotation.z = (1 - w) * 0.07 + w * 0.02 * Math.sin(t * 1.2);
  agent.rotation.x = (1 - w) * 0.1;
  hands.forEach((h, i) => { h.position.y = (i ? -0.4 : -0.42) + w * 0.04 * Math.sin(t * 2.4 + i * 1.4) + hopY * 0.35; });
  antenna.rotation.z = 0.38 + 0.06 * Math.sin(t * (1.2 + w * 1.4)) - hopY * 0.8 + (1 - sy) * 1.5;
  shadow.scale.setScalar(1 - hopY * 0.8); shadow.material.opacity = 1 - hopY * 1.5;
  // 光の粒
  bits.forEach((b) => {
    if (b.life <= 0) { b.s.material.opacity = 0; return; }
    b.life -= dt / 1.3; b.v.y -= 2.2 * dt; b.v.multiplyScalar(1 - dt * 0.8); b.s.position.addScaledVector(b.v, dt);
    b.s.material.opacity = Math.max(0, b.life) * (0.75 + 0.25 * Math.sin(t * 30 + b.size * 100)); b.s.scale.setScalar(b.size * (0.6 + b.life));
  });
  // 眠っているときの「z」
  headPos.set(0.55, 1.0, 0.2); agent.localToWorld(headPos); headPos.project(camera);
  const hx = (headPos.x * 0.5 + 0.5) * stage.clientWidth, hy = (-headPos.y * 0.5 + 0.5) * stage.clientHeight;
  const zOn = state.awake ? clamp01(1 - state.wakeT * 3) : (1 - w) * (state.mode === "sleep" ? 1 : 0.45);
  zs.forEach((z, i) => { const p = ((t * 0.35 + i / 3) % 1); z.style.left = `${hx + p * 40 + i * 6}px`; z.style.top = `${hy - p * 70}px`; z.style.fontSize = `${(state.mode === "sleep" ? 16 : 11) + i * (state.mode === "sleep" ? 7 : 4)}px`; z.style.opacity = String(zOn * Math.sin(p * Math.PI) * 0.8); });
  bubble.style.left = `${Math.max(12, hx - 30 - bubble.offsetWidth)}px`; bubble.style.top = `${Math.max(52, hy - bubble.offsetHeight + 10)}px`; // 左上のロゴに重ならないように
  controls.update();
  renderer.render(scene, camera);
}
// 確かめる用：目覚めの途中の、指定した秒の姿を描く
window.__wakeAt = (sec) => { state.awake = true; state.wakeT = 0; state.fired = {}; const n = Math.round(sec / 0.02); for (let i = 0; i < n; i++) { simT += 0.02; step(0.02, simT); } };
requestAnimationFrame(frame);
// ---------- ページから使うもの ----------
export const hooks = { onAwake: null };
// 体の下のほうに色をつける。now のときは、じわっと満ちる動きなしで、すぐにつける
export function setColor(color, now = false) {
  target.set(color); amountTarget = 1;
  if (now) { uniforms.uColor.value.set(color); uniforms.uAmount.value = 1; }
}
// 準備の進み具合（0〜1）。眠ったまま、顔が少しずつ明るくなる
export const setCharge = (x) => { state.charge = Math.min(1, Math.max(0, x)); };
// 目覚める。greeting は、跳んだあとに吹き出しで言うこと
export function wake(greeting) {
  if (state.awake) return;
  state.awake = true; state.wakeT = 0; state.fired = {};
  bubble.classList.remove("is-on");
  if (greeting) setTimeout(() => say(greeting, 0, true), 2600);
}

