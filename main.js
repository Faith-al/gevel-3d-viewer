// Gevel 3D — "magic window" viewer voor een Gaussian splat.
// Houd je telefoon voor je: de bewegingssensor stuurt de camera, de joystick laat je lopen.
import * as THREE from "three";
import { SparkRenderer, SplatMesh } from "@sparkjsdev/spark";

const $ = (id) => document.getElementById(id);

// ---------- Instellingen ----------
const defaults = { splat: "scans/voorbeeld.splat", upAxis: "z", eyeHeight: 0.2, walkSpeed: 2.5, start: "origin" };
let config = { ...defaults };
try {
  const res = await fetch("config.json", { cache: "no-store" });
  if (res.ok) config = { ...defaults, ...(await res.json()) };
} catch (_) { /* standaardwaarden gebruiken */ }
// Met ?splat=... in de URL kun je snel een ander bestand testen.
const params = new URLSearchParams(location.search);
if (params.get("splat")) config.splat = params.get("splat");
if (params.get("up")) config.upAxis = params.get("up");

// ---------- Three.js basis ----------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x87a9c9); // lichte lucht als achtergrond
$("app").appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 500);
camera.rotation.order = "YXZ";

const spark = new SparkRenderer({ renderer });
scene.add(spark);

addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Splat laden ----------
const splat = new SplatMesh({
  url: config.splat,
  onProgress: (e) => {
    if (e.lengthComputable && e.total) {
      const pct = Math.round((e.loaded / e.total) * 100);
      $("bar").style.width = pct + "%";
      $("status").textContent = `Scan laden… ${pct}%`;
    } else {
      $("status").textContent = `Scan laden… ${(e.loaded / 1e6).toFixed(0)} MB`;
    }
  },
});
// Scans van de Eagle hebben Z omhoog; Three.js gebruikt Y omhoog.
if (config.upAxis === "z") splat.rotation.x = -Math.PI / 2;
else if (config.upAxis === "-y") splat.rotation.x = Math.PI;
scene.add(splat);

const startPos = new THREE.Vector3();
let startYaw = 0;

splat.initialized.then(() => {
  splat.updateMatrixWorld(true);
  const box = splat.getBoundingBox(true).clone().applyMatrix4(splat.matrixWorld);
  const center = box.getCenter(new THREE.Vector3());

  if (config.start === "center") {
    // Midden van de scan, een stuk naar achteren
    const size = box.getSize(new THREE.Vector3());
    startPos.set(center.x, box.min.y + 1.6, center.z + Math.max(size.x, size.z) * 0.6);
  } else {
    // Beginpunt van de scan (waar de scanner aan het begin stond)
    startPos.set(0, 0, 0).applyMatrix4(splat.matrixWorld);
    startPos.y += config.eyeHeight;
  }
  // Kijk richting het midden van de scan
  startYaw = Math.atan2(-(center.x - startPos.x), -(center.z - startPos.z));
  resetView();

  $("bar").style.width = "100%";
  $("status").textContent = "Klaar!";
  $("go").disabled = false;
}).catch((err) => {
  console.error(err);
  $("status").textContent = "Kon de scan niet laden: " + config.splat;
});

// ---------- Kijkrichting ----------
let yawOffset = 0;   // bijdraaien met je vinger
let pitch = 0;       // alleen gebruikt zonder bewegingssensor
let manualYaw = 0;
let gyroOn = false;
let gyroAligned = false;
let deviceOrientation = null;
let screenAngle = 0;

const zee = new THREE.Vector3(0, 0, 1);
const euler = new THREE.Euler();
const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -90° om X
const qYaw = new THREE.Quaternion();
const yAxis = new THREE.Vector3(0, 1, 0);

function sensorQuaternion(out, alpha, beta, gamma, orient) {
  euler.set(beta, alpha, -gamma, "YXZ");
  out.setFromEuler(euler);
  out.multiply(q1);
  out.multiply(q0.setFromAxisAngle(zee, -orient));
  return out;
}

addEventListener("deviceorientation", (e) => {
  if (e.alpha === null) return;
  deviceOrientation = e;
});
const updateScreenAngle = () => { screenAngle = (screen.orientation && screen.orientation.angle) || window.orientation || 0; };
updateScreenAngle();
addEventListener("orientationchange", updateScreenAngle);
screen.orientation?.addEventListener?.("change", updateScreenAngle);

const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler(0, 0, 0, "YXZ");

function updateLook() {
  if (gyroOn && deviceOrientation) {
    const d = deviceOrientation;
    sensorQuaternion(tmpQ, THREE.MathUtils.degToRad(d.alpha), THREE.MathUtils.degToRad(d.beta),
      THREE.MathUtils.degToRad(d.gamma), THREE.MathUtils.degToRad(screenAngle));
    if (!gyroAligned) {
      // Eerste meting: zorg dat je naar de gevel kijkt, hoe je telefoon ook gericht is
      tmpE.setFromQuaternion(tmpQ, "YXZ");
      yawOffset = startYaw - tmpE.y;
      gyroAligned = true;
    }
    qYaw.setFromAxisAngle(yAxis, yawOffset);
    camera.quaternion.copy(qYaw).multiply(tmpQ);
  } else {
    camera.rotation.set(pitch, startYaw + manualYaw, 0, "YXZ");
  }
}

function resetView() {
  camera.position.copy(startPos);
  manualYaw = 0; pitch = 0;
  gyroAligned = false;
  updateLook();
}

// ---------- Vinger slepen = bijdraaien ----------
let dragId = null, lastX = 0, lastY = 0;
renderer.domElement.addEventListener("pointerdown", (e) => {
  dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener("pointermove", (e) => {
  if (e.pointerId !== dragId) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  const k = 0.005;
  if (gyroOn) yawOffset += dx * k;
  else {
    manualYaw += dx * k;
    pitch = THREE.MathUtils.clamp(pitch + dy * k, -1.4, 1.4);
  }
  $("hint").style.opacity = 0;
});
const endDrag = (e) => { if (e.pointerId === dragId) dragId = null; };
renderer.domElement.addEventListener("pointerup", endDrag);
renderer.domElement.addEventListener("pointercancel", endDrag);

// ---------- Joystick = lopen ----------
const joy = { x: 0, y: 0, id: null };
const joyEl = $("joystick"), knob = $("knob");
function joyMove(e) {
  const r = joyEl.getBoundingClientRect();
  const max = r.width / 2;
  let x = e.clientX - (r.left + max), y = e.clientY - (r.top + max);
  const len = Math.hypot(x, y);
  if (len > max) { x = (x / len) * max; y = (y / len) * max; }
  knob.style.transform = `translate(${x}px, ${y}px)`;
  joy.x = x / max; joy.y = y / max;
}
joyEl.addEventListener("pointerdown", (e) => { joy.id = e.pointerId; joyEl.setPointerCapture(e.pointerId); joyMove(e); e.stopPropagation(); });
joyEl.addEventListener("pointermove", (e) => { if (e.pointerId === joy.id) joyMove(e); });
const joyEnd = (e) => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.transform = ""; };
joyEl.addEventListener("pointerup", joyEnd);
joyEl.addEventListener("pointercancel", joyEnd);

// ---------- Knoppen ----------
let vertical = 0;
const hold = (el, v) => {
  el.addEventListener("pointerdown", (e) => { vertical = v; e.stopPropagation(); });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) el.addEventListener(ev, () => { vertical = 0; });
};
hold($("up"), 1);
hold($("down"), -1);
$("reset").addEventListener("click", resetView);
$("gyro").addEventListener("click", async () => {
  if (!gyroOn) await enableGyro(); else gyroOn = false;
  if (!gyroOn) { manualYaw = 0; pitch = 0; }
  $("gyro").classList.toggle("off", !gyroOn);
  gyroAligned = false;
});

// Toetsenbord (voor testen op een laptop)
const keys = new Set();
addEventListener("keydown", (e) => keys.add(e.key.toLowerCase()));
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

// ---------- Start ----------
async function enableGyro() {
  if (!("DeviceOrientationEvent" in window)) return (gyroOn = false);
  let granted = false;
  try {
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      granted = (await DeviceOrientationEvent.requestPermission()) === "granted"; // o.a. iPhone
    }
  } catch (_) { /* niet ondersteund */ }
  // Op Android is meestal geen toestemming nodig. Komen er geen sensor-metingen binnen,
  // dan valt de viewer vanzelf terug op slepen met je vinger.
  gyroOn = granted || navigator.maxTouchPoints > 0 || deviceOrientation !== null;
  return gyroOn;
}

$("go").addEventListener("click", async () => {
  await enableGyro();
  $("gyro").classList.toggle("off", !gyroOn);
  try { await document.documentElement.requestFullscreen?.({ navigationUI: "hide" }); } catch (_) {}
  $("start").hidden = true;
  $("start").style.display = "none";
  $("hud").hidden = false;
  setTimeout(() => { $("hint").style.opacity = 0; }, 5000);
  resetView();
});

// ---------- Animatie ----------
const clock = new THREE.Clock();
const fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3();

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  updateLook();

  // Lopen in de horizontale kijkrichting
  camera.getWorldDirection(fwd); fwd.y = 0;
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
  fwd.normalize();
  right.crossVectors(fwd, yAxis).normalize();

  let f = -joy.y, s = joy.x, v = vertical;
  if (keys.has("w") || keys.has("arrowup")) f += 1;
  if (keys.has("s") || keys.has("arrowdown")) f -= 1;
  if (keys.has("d") || keys.has("arrowright")) s += 1;
  if (keys.has("a") || keys.has("arrowleft")) s -= 1;
  if (keys.has("e")) v += 1;
  if (keys.has("q")) v -= 1;

  move.set(0, 0, 0).addScaledVector(fwd, f).addScaledVector(right, s);
  move.y += v * 0.6;
  camera.position.addScaledVector(move, config.walkSpeed * dt);

  renderer.render(scene, camera);
});
