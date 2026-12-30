// The 3D globe for choosing a city. The bright side of the globe is where it is day right now.
import * as THREE from "./lib/three.module.min.js";

const DOTS = 15000;       // places to check for land
const TAP = 26;           // how near a tap must be to a city, in pixels
const RAD = Math.PI / 180;

function place(lat, lon, radius = 1) {
  const flat = Math.cos(lat * RAD) * radius;
  return new THREE.Vector3(flat * Math.sin(lon * RAD), Math.sin(lat * RAD) * radius, flat * Math.cos(lon * RAD));
}

// The point on Earth that has the sun straight above it.
function sunPlace(date) {
  const day = (date - Date.UTC(date.getUTCFullYear(), 0, 0)) / 86400000;
  const lat = -23.44 * Math.cos((day + 10) * 2 * Math.PI / 365.25);
  const hours = date.getUTCHours() + date.getUTCMinutes() / 60;
  return place(lat, (12 - hours) * 15, 10);
}

// cities: a list of { lat, lon }. onPick gets the number of the city that was tapped.
export function createGlobe(holder, cities, land, onPick) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  holder.prepend(renderer.domElement);
  const canvas = renderer.domElement;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  const globe = new THREE.Group();
  scene.add(globe, new THREE.AmbientLight(0xb9ccff, 1.9));
  const sunLight = new THREE.DirectionalLight(0xfff1d6, 3.4);
  globe.add(sunLight, sunLight.target);  // turns together with the globe

  globe.add(new THREE.Mesh(new THREE.SphereGeometry(1, 72, 48),
    new THREE.MeshStandardMaterial({ color: 0x1b5fae, roughness: 0.55 })));

  // A thin blue edge of air around the globe.
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.16, 64, 40), new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false,
    vertexShader: "varying vec3 n; void main() { n = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec3 n; void main() { float a = pow(clamp(-n.z * 1.9, 0.0, 1.0), 3.0); gl_FragColor = vec4(0.42, 0.7, 1.0, a * 0.55); }",
  })));

  // ---------- Land: many small round dots ----------
  const bits = Uint8Array.from(atob(land.bits), (letter) => letter.charCodeAt(0));
  function isLand(lat, lon) {
    const row = Math.min(land.rows - 1, Math.floor((90 - lat) / 180 * land.rows));
    const column = Math.floor((lon + 180) / 360 * land.columns) % land.columns;
    const number = row * land.columns + column;
    return (bits[number >> 3] >> (7 - number % 8)) & 1;
  }
  const spots = [];
  for (let i = 0; i < DOTS; i++) {
    const lat = Math.asin(1 - 2 * (i + 0.5) / DOTS) / RAD;
    const lon = (i * 137.50776405) % 360 - 180;
    if (isLand(lat, lon)) spots.push(place(lat, lon, 1.004));
  }
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.0125, 7),
    new THREE.MeshLambertMaterial({ color: 0x9be28a }), spots.length);
  const helper = new THREE.Object3D();
  spots.forEach((spot, i) => {
    helper.position.copy(spot);
    helper.lookAt(spot.x * 2, spot.y * 2, spot.z * 2);
    helper.updateMatrix();
    dots.setMatrixAt(i, helper.matrix);
  });
  globe.add(dots);

  // ---------- Cities ----------
  const places = cities.map((city) => place(city.lat, city.lon, 1.012));
  const dot = document.createElement("canvas");
  dot.width = dot.height = 32;
  const pen = dot.getContext("2d");
  pen.fillStyle = "#fff";
  pen.arc(16, 16, 14, 0, Math.PI * 2);
  pen.fill();
  const cityDots = new THREE.Points(new THREE.BufferGeometry().setFromPoints(places),
    new THREE.PointsMaterial({ color: 0xffd35c, size: 3.4, sizeAttenuation: false, map: new THREE.CanvasTexture(dot), alphaTest: 0.4 }));
  globe.add(cityDots);

  const pin = new THREE.Group();
  const pinPaint = new THREE.MeshBasicMaterial({ color: 0xff5f6d });
  pin.add(new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), pinPaint));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40),
    new THREE.MeshBasicMaterial({ color: 0xff8f99, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  pin.add(ring);
  globe.add(pin);

  // ---------- Labels with real weather, made in HTML ----------
  let labels = [];        // { number, element, spot }
  function setLabels(list) {
    for (const label of labels) label.element.remove();
    labels = list.map(({ number, element }) => {
      element.addEventListener("click", () => onPick(number));
      holder.append(element);
      return { number, element, spot: places[number] };
    });
  }

  const view = new THREE.Vector3();
  function onScreen(spot) {
    view.copy(spot).applyMatrix4(globe.matrixWorld);
    // The angle to the camera tells if the place is on our side of the globe.
    const facing = view.dot(camera.position) - 1;
    view.project(camera);
    return { x: (view.x + 1) / 2 * width, y: (1 - view.y) / 2 * height, facing };
  }

  function moveLabels() {
    const taken = [];
    for (const { element, spot } of labels) {
      const { x, y, facing } = onScreen(spot);
      const wide = element.offsetWidth / 2 + 3;
      const free = facing > 0.35 && x > wide && x < width - wide && y > 34 && y < height - 4 &&
        !taken.some((other) => Math.abs(other.x - x) < other.wide + wide && Math.abs(other.y - y) < 32);
      element.classList.toggle("off", !free);
      element.tabIndex = -1;  // the list under the globe has the same cities for the keyboard
      if (free) {
        taken.push({ x, y, wide });
        element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, calc(-100% - 6px))`;
      }
    }
  }

  // ---------- Turning, moving and zooming ----------
  let lat = 25, lon = 60;            // what we look at now
  let target = null;                 // where the globe is flying to
  let speedLat = 0, speedLon = 0;    // the globe goes on turning after a swipe
  let zoom = 1, idle = 0;
  const fingers = new Map();
  let moved = 0, pinch = 0;

  function flyTo(number) {
    const city = cities[number];
    pin.position.copy(places[number]);
    pin.lookAt(globe.localToWorld(places[number].clone().multiplyScalar(2)));
    target = { lat: city.lat, lon: city.lon };
    speedLat = speedLon = 0;
    idle = 0;
    if (calm) { lat = target.lat; lon = target.lon; target = null; }
  }
  const setZoom = (value) => { zoom = Math.min(3.2, Math.max(1, value)); };

  canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size === 1) moved = 0;
    pinch = 0;
    target = null;
    speedLat = speedLon = 0;
  });
  canvas.addEventListener("pointermove", (event) => {
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    const dx = event.clientX - finger.x, dy = event.clientY - finger.y;
    finger.x = event.clientX;
    finger.y = event.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    idle = 0;
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()];
      const apart = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) setZoom(zoom * apart / pinch);
      pinch = apart;
      return;
    }
    const slow = 0.32 / zoom;
    speedLon = -dx * slow;
    speedLat = dy * slow;
    lon += speedLon;
    lat += speedLat;
  });
  canvas.addEventListener("pointerup", (event) => {
    const tap = fingers.size === 1 && moved < 9;
    fingers.delete(event.pointerId);
    pinch = 0;
    if (!tap) return;
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left, y = event.clientY - box.top;
    let best = -1, nearest = TAP;
    places.forEach((spot, number) => {
      const seen = onScreen(spot);
      const far = Math.hypot(seen.x - x, seen.y - y);
      if (seen.facing > 0.05 && far < nearest) { nearest = far; best = number; }
    });
    if (best >= 0) onPick(best);
  });
  canvas.addEventListener("pointercancel", (event) => { fingers.delete(event.pointerId); pinch = 0; });
  canvas.addEventListener("wheel", (event) => {
    event.preventDefault();
    setZoom(zoom * Math.exp(-event.deltaY * 0.0015));
    idle = 0;
  }, { passive: false });

  let running = 0, before = 0, time = 0, active = false;
  function frame(now) {
    running = requestAnimationFrame(frame);
    const step = before ? Math.min((now - before) / 1000, 0.05) : 0;
    before = now;
    time += step;
    idle += step;
    if (target) {
      const ease = 1 - Math.exp(-step * 4.5);
      const turn = ((target.lon - lon + 540) % 360 + 360) % 360 - 180;  // the short way round
      lat += (target.lat - lat) * ease;
      lon += turn * ease;
      if (Math.abs(turn) + Math.abs(target.lat - lat) < 0.05) target = null;
    } else if (!fingers.size) {
      const slower = Math.exp(-step * 3.5);
      speedLon *= slower;
      speedLat *= slower;
      lon += speedLon;
      lat += speedLat;
      if (!calm && idle > 6) lon += step * 3;
    }
    lat = Math.min(80, Math.max(-80, lat));
    globe.rotation.set(lat * RAD, -lon * RAD, 0);
    camera.position.z = distance / zoom + (1 - 1 / zoom);  // closer, but never inside the globe
    camera.updateMatrixWorld();
    globe.updateMatrixWorld();
    const age = calm ? 0.5 : (time * 0.7) % 1;
    ring.scale.setScalar(0.02 + age * 0.07);
    ring.material.opacity = 1 - age;
    renderer.render(scene, camera);
    moveLabels();
  }

  // Draw only while the globe is open and visible.
  function setActive(value) {
    active = value;
    cancelAnimationFrame(running);
    running = 0;
    if (!active || document.hidden) return;
    sunLight.position.copy(sunPlace(new Date()));
    before = 0;
    resize();
    running = requestAnimationFrame(frame);
  }
  document.addEventListener("visibilitychange", () => { if (active) setActive(true); });

  let width = 1, height = 1, distance = 4;
  function resize() {
    if (!holder.clientWidth || !holder.clientHeight) return;
    width = holder.clientWidth;
    height = holder.clientHeight;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    const half = Math.tan(camera.fov / 2 * RAD);
    distance = 1.13 / Math.min(half, half * camera.aspect) + 0.15;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(holder);

  return { flyTo, setLabels, setActive };
}
