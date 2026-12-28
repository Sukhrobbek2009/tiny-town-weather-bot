// The 3D town. index.html decides the weather and the clothes; this file only draws them.
import * as THREE from "./lib/three.module.min.js";

// How each kind of weather looks: sky colours, light, clouds and fog.
const LOOKS = {
  "clear":       { day: 0x9fd6f5, night: 0x14224a, sun: 2.6, clouds: 0, cloud: 0xffffff, fog: 0 },
  "some clouds": { day: 0xa9d5ee, night: 0x18264a, sun: 2.2, clouds: 3, cloud: 0xffffff, fog: 0 },
  "cloudy":      { day: 0xb3c4d1, night: 0x1e2a42, sun: 1.0, clouds: 7, cloud: 0xdde4ea, fog: 0 },
  "fog":         { day: 0xc6ced3, night: 0x38424f, sun: 0.7, clouds: 2, cloud: 0xd5dbdf, fog: 0.062 },
  "rain":        { day: 0x8ea4b5, night: 0x1a2539, sun: 0.8, clouds: 7, cloud: 0x9aa7b3, fog: 0.014 },
  "snow":        { day: 0x9db1c4, night: 0x2a3852, sun: 1.0, clouds: 7, cloud: 0xd3dce5, fog: 0.016 },
  "storm":       { day: 0x66747f, night: 0x141b2c, sun: 0.5, clouds: 7, cloud: 0x65707b, fog: 0.014 },
};
const SKY_TOP = 5.4;      // rain and snow start at this height
const ISLAND = 5;         // radius of the island
const DROPS = 420;
const FLAKES = 420;

export function createTown(holder) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  holder.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(LOOKS.clear.day);
  scene.fog = new THREE.FogExp2(LOOKS.clear.day, 0);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 80);
  const island = new THREE.Group();
  scene.add(island);

  // ---------- Small helpers ----------
  const paint = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
  function add(parent, geometry, material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function group(parent, x = 0, y = 0, z = 0) {
    const result = new THREE.Group();
    result.position.set(x, y, z);
    parent.add(result);
    return result;
  }
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const tube = (top, bottom, h, sides = 16) => new THREE.CylinderGeometry(top, bottom, h, sides);
  const cone = (r, h, sides = 9) => new THREE.ConeGeometry(r, h, sides);
  const ball = (r) => new THREE.SphereGeometry(r, 20, 14);
  const dome = (r) => new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);

  const white = paint(0xf8fbff);
  const wood = paint(0x7a5136);
  const snowParts = [];   // shown only when it snows
  function addSnow(parent, geometry, x, y, z) {
    const mesh = add(parent, geometry, white, x, y, z);
    snowParts.push(mesh);
    return mesh;
  }

  // ---------- Light, sun, moon and stars ----------
  const skyLight = new THREE.HemisphereLight(0xffffff, 0x8a9a78, 1.6);
  const sunLight = new THREE.DirectionalLight(0xffffff, 2.4);
  sunLight.position.set(-6, 10, 8);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  Object.assign(sunLight.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 });
  sunLight.shadow.normalBias = 0.04;
  scene.add(skyLight, sunLight);

  const sun = add(scene, ball(0.75), new THREE.MeshBasicMaterial({ color: 0xffd45c }), -4, 4.3, -5);
  const moon = add(scene, ball(0.7), new THREE.MeshBasicMaterial({ color: 0xf6f0d2 }), 4, 4.3, -5);
  const crater = new THREE.MeshBasicMaterial({ color: 0xdcd4b0 });
  for (const [x, y, r] of [[-0.25, 0.2, 0.15], [0.2, -0.1, 0.2], [-0.15, -0.32, 0.1]]) {
    add(moon, new THREE.CircleGeometry(r, 16), crater, x, y, 0.72);
  }
  for (const body of [sun, moon, ...moon.children]) body.castShadow = body.receiveShadow = false;

  const starPlaces = [];
  for (let i = 0; i < 90; i++) {
    starPlaces.push((Math.random() - 0.5) * 34, Math.random() * 15 - 4, -13);
  }
  const stars = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(starPlaces, 3)),
    new THREE.PointsMaterial({ color: 0xffffff, size: 0.1 }));
  scene.add(stars);

  // ---------- Island ----------
  const grass = paint(0x79b860);
  add(island, tube(ISLAND, ISLAND - 0.15, 0.4, 48), grass, 0, -0.2);
  add(island, tube(ISLAND - 0.15, 2.4, 1.5, 24), paint(0x8b6748), 0, -1.15);
  for (const [x, z] of [[-1.35, 0.5], [-1.3, 1.05], [-1.15, 1.6], [-1.05, 2.15]]) {
    add(island, tube(0.24, 0.24, 0.04), paint(0xc9c1b2), x, 0.02, z);
  }

  // ---------- House ----------
  const house = group(island, -1.6, 0, -1);
  house.rotation.y = 0.2;
  const front = new THREE.Shape();
  front.moveTo(-1.1, 0); front.lineTo(1.1, 0); front.lineTo(1.1, 1.4);
  front.lineTo(0, 2.3); front.lineTo(-1.1, 1.4); front.closePath();
  add(house, new THREE.ExtrudeGeometry(front, { depth: 1.9, bevelEnabled: false }), paint(0xf5e3c3), 0, 0, -0.95);
  const slope = Math.atan2(0.9, 1.1);
  const roofPaint = paint(0xb9503f);
  for (const side of [-1, 1]) {
    const onRoof = (along, up) => [
      side * (Math.cos(slope) * along + Math.sin(slope) * up),
      2.3 - Math.sin(slope) * along + Math.cos(slope) * up,
    ];
    add(house, box(1.7, 0.12, 2.3), roofPaint, ...onRoof(0.8, 0.06)).rotation.z = -side * slope;
    addSnow(house, box(1.66, 0.13, 2.26), ...onRoof(0.79, 0.18), 0).rotation.z = -side * slope;
  }
  add(house, box(0.36, 1.1, 0.36), paint(0x96584a), 0.6, 2.25, -0.35);
  addSnow(house, box(0.42, 0.1, 0.42), 0.6, 2.85, -0.35);
  add(house, box(0.46, 0.85, 0.06), paint(0x2f6f73), 0, 0.43, 0.96);
  add(house, ball(0.03), paint(0xf0c040), 0.15, 0.42, 1.01);
  const glass = paint(0x9cc7dc, { emissive: 0xffb63d, emissiveIntensity: 0 });
  for (const x of [-0.67, 0.67]) {
    add(house, box(0.48, 0.5, 0.04), white, x, 0.82, 0.95);
    add(house, box(0.38, 0.4, 0.06), glass, x, 0.82, 0.96);
  }
  add(house, box(0.06, 0.45, 0.6), glass, 1.1, 0.82, 0);
  add(house, tube(0.18, 0.18, 0.06), glass, 0, 1.6, 0.95).rotation.x = Math.PI / 2;

  // ---------- Trees. Each has joints, so it bends like a bow. ----------
  const trees = [];
  function addPine(x, z, size) {
    const joints = [group(island, x, 0, z)];
    joints[0].scale.setScalar(size);
    add(joints[0], tube(0.1, 0.14, 0.6), wood, 0, 0.3);
    let joint = joints[0];
    [[0.75, 1.0, 0.5], [0.6, 0.9, 0.5], [0.44, 0.8, 0.5]].forEach(([radius, height, up], i) => {
      joint = group(joint, 0, up, 0);
      joints.push(joint);
      add(joint, cone(radius, height), paint([0x2f7550, 0x37845a, 0x419465][i]), 0, height / 2);
      addSnow(joint, cone(radius * 0.7, height * 0.62), 0, height * 0.72, 0);
    });
    trees.push(joints);
  }
  function addRoundTree(x, z, size) {
    const joints = [group(island, x, 0, z)];
    joints[0].scale.setScalar(size);
    add(joints[0], tube(0.1, 0.15, 0.9), wood, 0, 0.45);
    joints.push(group(joints[0], 0, 0.8, 0));
    add(joints[1], ball(0.62), paint(0x62a84a), 0, 0.45);
    addSnow(joints[1], dome(0.66), 0, 0.5, 0);
    joints.push(group(joints[1], 0, 0.75, 0));
    add(joints[2], ball(0.42), paint(0x74b957), 0, 0.25);
    addSnow(joints[2], dome(0.46), 0, 0.3, 0);
    trees.push(joints);
  }
  addPine(-4, 0.1, 1);
  addPine(1.1, -3.1, 1.2);
  addPine(3.1, -1.6, 0.95);
  addRoundTree(-3.1, 2.2, 0.85);
  addRoundTree(4, 0.2, 0.75);

  // ---------- Pond and street lamp ----------
  add(island, tube(1.32, 1.32, 0.06, 32), paint(0xb8ad97), 2.3, 0.01, 1.9);
  const water = paint(0x3f95c4);
  add(island, tube(1.16, 1.16, 0.08, 32), water, 2.3, 0.02, 1.9);

  const lamp = group(island, 0.8, 0, 3.2);
  const iron = paint(0x34434e);
  add(lamp, tube(0.16, 0.2, 0.14), iron, 0, 0.07);
  add(lamp, tube(0.045, 0.06, 2.1), iron, 0, 1.1);
  const bulb = paint(0xf4f0e2, { emissive: 0xffc65a, emissiveIntensity: 0 });
  add(lamp, ball(0.18), bulb, 0, 2.26).castShadow = false;
  add(lamp, cone(0.27, 0.18, 16), iron, 0, 2.47);
  const lampLight = new THREE.PointLight(0xffbf66, 0, 7);
  lampLight.position.set(0, 2.2, 0.3);
  lamp.add(lampLight);

  // ---------- Person ----------
  const person = group(island, -0.95, 0.02, 2.8);
  person.scale.setScalar(1.25);
  const skin = paint(0xe0a77c);
  const hair = paint(0x4a2f22);
  const dark = paint(0x25323b);
  // clothes["coat"] is the list of 3D parts to show when the person wears a coat.
  const clothes = { "coat": [], "jacket": [], "scarf": [], "warm hat": [], "umbrella": [], "boots": [], "cap": [] };
  const wear = (name, ...parts) => clothes[name].push(...parts);

  for (const x of [-0.11, 0.11]) {
    add(person, tube(0.085, 0.08, 0.5), paint(0x3d5a80), x, 0.27);
    add(person, box(0.15, 0.09, 0.25), dark, x, 0.045, 0.04);
    const boot = paint(0x8a4b22);
    wear("boots",
      add(person, tube(0.115, 0.115, 0.27), boot, x, 0.17),
      add(person, box(0.2, 0.12, 0.31), boot, x, 0.06, 0.05));
  }
  add(person, tube(0.17, 0.2, 0.5), paint(0xf6f6f0), 0, 0.72);
  const coatPaint = paint(0xc0392b);
  const jacketPaint = paint(0x2a9d8f);
  wear("coat", add(person, tube(0.21, 0.31, 0.72), coatPaint, 0, 0.64));
  wear("jacket", add(person, tube(0.2, 0.235, 0.46), jacketPaint, 0, 0.75));
  for (const y of [0.5, 0.66, 0.82]) wear("coat", add(person, ball(0.025), white, 0, y, 0.3 - (y - 0.4) * 0.13));
  wear("jacket", add(person, box(0.025, 0.42, 0.02), white, 0, 0.75, 0.22));

  function addArm(side) {
    const arm = group(person, side * 0.21, 0.92, 0);
    add(arm, tube(0.055, 0.05, 0.42), skin, 0, -0.2);
    add(arm, ball(0.065), skin, 0, -0.43);
    add(arm, tube(0.075, 0.075, 0.16), paint(0xf6f6f0), 0, -0.06);
    wear("coat", add(arm, tube(0.09, 0.095, 0.42), coatPaint, 0, -0.17));
    wear("jacket", add(arm, tube(0.082, 0.082, 0.4), jacketPaint, 0, -0.16));
    return arm;
  }
  const leftArm = addArm(-1);
  const rightArm = addArm(1);
  leftArm.rotation.z = -0.22;

  add(person, ball(0.24), skin, 0, 1.2);
  add(person, dome(0.255), hair, 0, 1.22, -0.02).rotation.x = -0.35;
  for (const x of [-0.085, 0.085]) add(person, ball(0.028), dark, x, 1.21, 0.225);
  add(person, box(0.09, 0.018, 0.02), paint(0xa14a3f), 0, 1.11, 0.225);

  const scarfPaint = paint(0xf2b134);
  const scarfRing = add(person, new THREE.TorusGeometry(0.17, 0.065, 10, 20), scarfPaint, 0, 0.99);
  scarfRing.rotation.x = Math.PI / 2;
  wear("scarf", scarfRing, add(person, box(0.11, 0.36, 0.05), scarfPaint, 0.1, 0.8, 0.27));

  const hatPaint = paint(0x5b4bb0);
  const hatEdge = add(person, new THREE.TorusGeometry(0.235, 0.05, 10, 24), white, 0, 1.31);
  hatEdge.rotation.x = Math.PI / 2;
  wear("warm hat", hatEdge, add(person, dome(0.265), hatPaint, 0, 1.31), add(person, ball(0.075), white, 0, 1.6));

  const capPaint = paint(0x1f6fd0);
  const visor = add(person, tube(0.19, 0.19, 0.03, 20), capPaint, 0, 1.32, 0.2);
  wear("cap", visor, add(person, dome(0.268), capPaint, 0, 1.29));

  const umbrella = group(person, 0.42, 0.98, 0.16);
  add(umbrella, tube(0.018, 0.018, 1.05), dark, 0, 0.4);
  const canopy = add(umbrella, new THREE.SphereGeometry(0.82, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    paint(0xe2557a, { side: THREE.DoubleSide, flatShading: true }), -0.12, 0.72);
  canopy.scale.y = 0.45;
  add(umbrella, cone(0.03, 0.14), dark, -0.12, 1.14);
  umbrella.rotation.z = 0.04;
  wear("umbrella", umbrella);

  // ---------- Clouds, mist, rain, snow and lightning ----------
  const cloudPaint = paint(0xffffff);
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    const cloud = group(scene, 0, 4.2 + (i % 3) * 0.45, -2.6 + (i * 1.7) % 4);
    for (const [x, y, r] of [[0, 0.1, 0.62], [-0.65, -0.05, 0.45], [0.65, -0.05, 0.5], [0.2, 0.05, 0.55]]) {
      const puff = add(cloud, ball(r), cloudPaint, x, y);
      puff.scale.y = 0.75;
      puff.castShadow = puff.receiveShadow = false;
    }
    clouds.push({ cloud, x: ((i * 3) % 7) * 2 - 6, size: 0.8 + (i % 3) * 0.15 });
  }

  // A soft white dot, used for snowflakes and mist.
  const dot = document.createElement("canvas");
  dot.width = dot.height = 64;
  const pen = dot.getContext("2d");
  const soft = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
  soft.addColorStop(0, "rgba(255,255,255,1)");
  soft.addColorStop(0.5, "rgba(255,255,255,0.7)");
  soft.addColorStop(1, "rgba(255,255,255,0)");
  pen.fillStyle = soft;
  pen.fillRect(0, 0, 64, 64);
  const dotTexture = new THREE.CanvasTexture(dot);

  const mist = group(scene);
  const mistPaint = new THREE.SpriteMaterial({ map: dotTexture, opacity: 0.4, transparent: true, depthWrite: false, fog: false });
  for (let i = 0; i < 7; i++) {
    const puff = new THREE.Sprite(mistPaint);
    puff.position.set(-4.5 + i * 1.5, 0.5 + (i % 3) * 0.7, i % 2 ? 3.6 : 0.4);
    puff.scale.set(5, 1.5, 1);
    mist.add(puff);
  }

  // Rain and snow fall inside a circle the size of the island.
  function makeFalling(count, pointsEach) {
    const items = [];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const far = Math.sqrt(Math.random()) * (ISLAND - 0.2);
      items.push({ x: Math.cos(angle) * far, z: Math.sin(angle) * far, start: Math.random(), pace: 0.8 + Math.random() * 0.4 });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(count * pointsEach * 3), 3));
    return { items, geometry };
  }
  const rain = makeFalling(DROPS, 2);
  rain.mesh = new THREE.LineSegments(rain.geometry, new THREE.LineBasicMaterial({ color: 0xdcecf8, transparent: true, opacity: 0.75 }));
  const snow = makeFalling(FLAKES, 1);
  snow.mesh = new THREE.Points(snow.geometry, new THREE.PointsMaterial({
    color: 0xffffff, map: dotTexture, size: 0.17, transparent: true, depthWrite: false }));
  for (const mesh of [rain.mesh, snow.mesh]) {
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  const zigzag = new THREE.Shape();
  [[0.1, 0], [-0.5, -1.7], [-0.05, -1.6], [-0.45, -3.2], [0.55, -1.2], [0.1, -1.3], [0.55, 0]]
    .forEach(([x, y], i) => (i ? zigzag.lineTo(x, y) : zigzag.moveTo(x, y)));
  const bolt = add(scene, new THREE.ShapeGeometry(zigzag),
    new THREE.MeshBasicMaterial({ color: 0xffed8a, side: THREE.DoubleSide, fog: false }), 2.2, 4.1, -2.8);
  bolt.castShadow = bolt.receiveShadow = false;

  // ---------- Change the weather ----------
  let look = LOOKS.clear;
  let words = "clear";
  let isDay = true;
  let wind = 0;           // the wind we want
  let windNow = 0;        // moves smoothly to the wind we want
  let first = true;
  const skyWanted = new THREE.Color();
  const cloudWanted = new THREE.Color();

  function update(weather, clothesList) {
    words = LOOKS[weather.words] ? weather.words : "some clouds";
    look = LOOKS[words];
    isDay = weather.isDay;
    wind = Math.min(Math.max(weather.wind || 0, 0), 90);
    const isRain = words === "rain" || words === "storm";
    const isSnow = words === "snow";

    skyWanted.setHex(isDay ? look.day : look.night);
    cloudWanted.setHex(look.cloud);
    if (!isDay) cloudWanted.multiplyScalar(0.65);
    sun.visible = isDay && (words === "clear" || words === "some clouds");
    moon.visible = !isDay;
    stars.visible = !isDay && look.clouds <= 3 && words !== "fog";
    clouds.forEach(({ cloud }, i) => { cloud.visible = i < look.clouds; });
    mist.visible = words === "fog";

    // More rain or snow in the forecast means more drops or flakes.
    const amount = Math.min(1, 0.35 + (weather.precipitation || 0) * 0.2);
    rain.mesh.visible = isRain;
    rain.geometry.setDrawRange(0, Math.round(DROPS * amount) * 2);
    snow.mesh.visible = isSnow;
    snow.geometry.setDrawRange(0, Math.round(FLAKES * amount));
    snowParts.forEach((part) => { part.visible = isSnow; });
    grass.color.setHex(isSnow ? 0xe4edf2 : 0x79b860);
    water.color.setHex(isSnow ? 0xb5d9e8 : 0x3f95c4);

    skyLight.color.setHex(isDay ? 0xffffff : 0x9db4f0);
    sunLight.color.setHex(isDay ? 0xfff4dd : 0xa9c0ff);
    glass.emissiveIntensity = isDay ? 0 : 1.1;
    bulb.emissiveIntensity = isDay ? 0 : 1.3;
    lampLight.intensity = isDay ? 0 : 22;

    for (const [name, parts] of Object.entries(clothes)) {
      for (const part of parts) part.visible = clothesList.includes(name);
    }
    const holding = clothesList.includes("umbrella");
    rightArm.rotation.set(holding ? -1.75 : 0, 0, holding ? 0.45 : 0.22);

    if (first) {
      first = false;
      windNow = wind;
      scene.background.copy(skyWanted);
      cloudPaint.color.copy(cloudWanted);
      requestAnimationFrame(frame);
    }
  }

  // ---------- Movement ----------
  let turnWanted = 0;
  let lastX = null;
  const canvas = renderer.domElement;
  canvas.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary) return;
    lastX = event.clientX;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (lastX === null || !event.isPrimary) return;
    turnWanted += (event.clientX - lastX) * 0.01;
    lastX = event.clientX;
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
    canvas.addEventListener(name, () => { lastX = null; });
  }

  const bendAxis = new THREE.Vector3();
  let time = 0;
  let before = 0;
  let nextBolt = 1.5;
  let boltAge = 99;

  function frame(now) {
    requestAnimationFrame(frame);
    const step = Math.min((now - before) / 1000 || 0, 0.05);
    before = now;
    time += step;
    const ease = 1 - Math.exp(-step * 5);

    windNow += (wind - windNow) * ease;
    scene.background.lerp(skyWanted, ease);
    scene.fog.color.copy(scene.background);
    scene.fog.density += (look.fog - scene.fog.density) * ease;
    cloudPaint.color.lerp(cloudWanted, ease);
    island.rotation.y += (turnWanted - island.rotation.y) * (1 - Math.exp(-step * 12));

    // Trees bend to the right of the screen, even when the island is turned.
    bendAxis.set(0, 0, -1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -island.rotation.y);
    trees.forEach((joints, i) => {
      const sway = calm ? 0 : Math.sin(time * (1.5 + windNow * 0.05) + i * 1.7) * (0.015 + windNow * 0.0018);
      const bend = Math.min(windNow, 70) * 0.012 + sway;
      for (const joint of joints) joint.quaternion.setFromAxisAngle(bendAxis, bend / joints.length);
    });

    for (const item of clouds) {
      if (!calm) item.x += step * (0.1 + windNow * 0.025);
      if (item.x > 7) item.x -= 14;
      item.cloud.position.x = item.x;
      // Clouds shrink away at the edges, so they do not pop in and out.
      item.cloud.scale.setScalar(Math.max(0.001, item.size * Math.min(1, (7 - Math.abs(item.x)) / 1.5)));
    }
    if (mist.visible && !calm) mist.position.x = Math.sin(time * 0.25) * 0.8;

    if (rain.mesh.visible) moveRain();
    if (snow.mesh.visible) moveSnow();
    flash(step);
    renderer.render(scene, camera);
  }

  function moveRain() {
    const places = rain.geometry.attributes.position;
    const lean = Math.min(windNow, 70) * 0.014;
    rain.items.forEach((drop, i) => {
      const fallen = (drop.start + time * 1.5 * drop.pace) % 1;
      const y = SKY_TOP * (1 - fallen);
      const x = drop.x + lean * (SKY_TOP / 2 - y);
      places.setXYZ(i * 2, x, y, drop.z);
      places.setXYZ(i * 2 + 1, x - lean * 0.32, y + 0.32, drop.z);
    });
    places.needsUpdate = true;
  }

  function moveSnow() {
    const places = snow.geometry.attributes.position;
    const lean = Math.min(windNow, 70) * 0.022;
    snow.items.forEach((flake, i) => {
      const fallen = (flake.start + time * 0.16 * flake.pace) % 1;
      const y = SKY_TOP * (1 - fallen);
      const x = flake.x + lean * (SKY_TOP / 2 - y) + Math.sin(time + i) * 0.15;
      places.setXYZ(i, x, y, flake.z);
    });
    places.needsUpdate = true;
  }

  // Lightning is one soft flash every few seconds, never a fast flicker.
  function flash(step) {
    const storm = words === "storm";
    if (storm) nextBolt -= step;
    boltAge += step;
    if (storm && nextBolt <= 0) {
      boltAge = 0;
      nextBolt = 4 + Math.random() * 3;
      bolt.position.x = -2.5 + Math.random() * 5;
    }
    const glow = storm && !calm ? Math.max(0, 1 - boltAge / 0.6) : 0;
    bolt.visible = storm && (calm || boltAge < 0.45);
    sunLight.intensity = (isDay ? look.sun : 0.8) + glow * 1.2;
    skyLight.intensity = (isDay ? 1.7 : 0.95) + glow * 1.2;
  }

  // ---------- Size ----------
  function resize() {
    const width = holder.clientWidth;
    const height = holder.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    // Go far enough back to fit the whole island on narrow phones too.
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = Math.max(4.6 / half, 5.5 / (half * camera.aspect) + 1);
    camera.position.set(0, 1.2 + distance * 0.3, distance * 0.95);
    camera.lookAt(0, 1.2, 0);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(holder);
  resize();

  return { update };
}
