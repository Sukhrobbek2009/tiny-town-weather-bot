// The 3D town. app.js decides the weather and the clothes; this file only draws them.
// The background is transparent: the sky colours behind the town are made in CSS.
import * as THREE from "./lib/three.module.min.js";

// How each kind of weather looks: strength of the sun, clouds and fog.
const LOOKS = {
  "clear":       { sun: 3.2, sky: 1.5, clouds: 0, cloud: 0xffffff, fog: 0 },
  "some clouds": { sun: 2.8, sky: 1.5, clouds: 4, cloud: 0xffffff, fog: 0 },
  "cloudy":      { sun: 1.1, sky: 1.9, clouds: 8, cloud: 0xe6ecf2, fog: 0 },
  "fog":         { sun: 0.8, sky: 1.9, clouds: 3, cloud: 0xe2e8ec, fog: 0.03 },
  "rain":        { sun: 0.8, sky: 1.6, clouds: 8, cloud: 0xa9b7c5, fog: 0.006 },
  "snow":        { sun: 1.3, sky: 1.8, clouds: 8, cloud: 0xe3ebf3, fog: 0.007 },
  "storm":       { sun: 0.5, sky: 1.2, clouds: 8, cloud: 0x6d7a89, fog: 0.006 },
};
const CLOUDS = 8;
const CLOUD_EDGE = 9;     // clouds turn around at this distance from the middle
const SKY_TOP = 7;        // rain and snow start at this height
const ISLAND = 5;         // radius of the island
const DROPS = 520;
const FLAKES = 520;
const PUFFS = 7;          // chimney smoke
const RIPPLES = 6;

export function createTown(holder) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.NeutralToneMapping;
  holder.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xbfe3fb, 0);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
  const island = new THREE.Group();
  scene.add(island);

  // ---------- Small helpers ----------
  const paint = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...extra });
  const glow = (color, extra) => new THREE.MeshBasicMaterial({ color, fog: false, toneMapped: false, ...extra });
  function add(parent, geometry, material, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function noShadow(...meshes) {
    for (const mesh of meshes) mesh.castShadow = mesh.receiveShadow = false;
  }
  function group(parent, x = 0, y = 0, z = 0) {
    const result = new THREE.Group();
    result.position.set(x, y, z);
    parent.add(result);
    return result;
  }
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const tube = (top, bottom, h, sides = 20) => new THREE.CylinderGeometry(top, bottom, h, sides);
  const cone = (r, h, sides = 20) => new THREE.ConeGeometry(r, h, sides);
  const ball = (r) => new THREE.SphereGeometry(r, 24, 18);
  const dome = (r) => new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const pill = (r, h) => new THREE.CapsuleGeometry(r, h, 6, 16);
  // A shape turned around the middle, from a list of [radius, height]. The list goes from the bottom up.
  const turned = (points, sides = 64) =>
    new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides);
  // A box with soft edges.
  function softBox(w, h, d, r = 0.05) {
    const shape = new THREE.Shape();
    const x = w / 2 - r, y = h / 2 - r;
    shape.absarc(x, y, r, 0, Math.PI / 2);
    shape.absarc(-x, y, r, Math.PI / 2, Math.PI);
    shape.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
    shape.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
    const deep = Math.max(d - r, 0.01);
    return new THREE.ExtrudeGeometry(shape, {
      depth: deep, bevelSize: 0, bevelThickness: r / 2, bevelSegments: 2, curveSegments: 5,
    }).translate(0, 0, -deep / 2);
  }

  const white = paint(0xffffff, { roughness: 0.6 });
  const wood = paint(0x8a5d3f);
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
  sunLight.shadow.mapSize.set(2048, 2048);
  Object.assign(sunLight.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 });
  sunLight.shadow.normalBias = 0.04;
  sunLight.shadow.radius = 5;
  scene.add(skyLight, sunLight);

  // A soft white dot, used for glow, snowflakes, smoke and mist.
  const dot = document.createElement("canvas");
  dot.width = dot.height = 64;
  const pen = dot.getContext("2d");
  const soft = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
  soft.addColorStop(0, "rgba(255,255,255,1)");
  soft.addColorStop(0.35, "rgba(255,255,255,0.65)");
  soft.addColorStop(1, "rgba(255,255,255,0)");
  pen.fillStyle = soft;
  pen.fillRect(0, 0, 64, 64);
  const dotTexture = new THREE.CanvasTexture(dot);
  const sprite = (color, opacity) => new THREE.Sprite(new THREE.SpriteMaterial({
    map: dotTexture, color, opacity, transparent: true, depthWrite: false, fog: false, toneMapped: false }));

  const sun = group(scene);
  noShadow(add(sun, ball(0.85), glow(0xffd766)));
  const sunGlow = sprite(0xffe2a0, 0.75);
  sunGlow.scale.setScalar(6);
  sunGlow.position.z = -0.9;
  sun.add(sunGlow);

  const moon = group(scene);
  noShadow(add(moon, ball(0.75), glow(0xfaf3d6)));
  for (const [x, y, r] of [[-0.25, 0.2, 0.16], [0.22, -0.1, 0.21], [-0.15, -0.34, 0.1]]) {
    noShadow(add(moon, new THREE.CircleGeometry(r, 20), glow(0xe2d9b4), x, y, 0.78));
  }
  const moonGlow = sprite(0xbfd0ff, 0.5);
  moonGlow.scale.setScalar(5);
  moonGlow.position.z = -0.8;
  moon.add(moonGlow);

  const starPlaces = [];
  for (let i = 0; i < 170; i++) {
    starPlaces.push((Math.random() - 0.5) * 44, Math.random() * 24 - 3, -14);
  }
  const stars = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(starPlaces, 3)),
    new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, map: dotTexture, transparent: true, depthWrite: false, fog: false }));
  scene.add(stars);

  // ---------- Island ----------
  const grass = paint(0x86c95f);
  add(island, turned([[0, -0.5], [4.7, -0.5], [4.9, -0.44], [ISLAND, -0.3], [ISLAND, -0.16], [4.88, -0.04], [4.72, 0], [0, 0]]), grass);
  add(island, turned([[3.7, -1.3], [4.1, -1.15], [4.6, -0.8], [4.72, -0.45]]), paint(0xb98a5e));
  add(island, turned([[0, -3], [1.2, -2.75], [2.2, -2.2], [3.3, -1.75], [3.8, -1.25]]), paint(0x8d6a55));
  const stone = paint(0xd9d2c5);
  for (const [x, z, r] of [[-1.3, 0.45, 0.26], [-1.2, 1.02, 0.23], [-1.3, 1.6, 0.27], [-1.05, 2.15, 0.24]]) {
    add(island, tube(r, r + 0.03, 0.07), stone, x, 0.02, z);
  }
  for (const [x, z, r] of [[3.75, 2.2, 0.26], [3.95, 1.85, 0.17], [-4.2, -1.1, 0.24], [0.4, -3.9, 0.22]]) {
    add(island, new THREE.IcosahedronGeometry(r, 1), paint(0xb4b2ac), x, 0.08, z).scale.y = 0.7;
  }

  // ---------- Houses ----------
  const glass = paint(0xa9d6ea, { emissive: 0xffb84d, emissiveIntensity: 0, roughness: 0.25 });
  function addHouse(x, z, turn, size, wallColor, roofColor, doorColor) {
    const house = group(island, x, 0, z);
    house.rotation.y = turn;
    house.scale.setScalar(size);
    const front = new THREE.Shape();
    front.moveTo(-1.1, 0); front.lineTo(1.1, 0); front.lineTo(1.1, 1.4);
    front.lineTo(0, 2.3); front.lineTo(-1.1, 1.4); front.closePath();
    add(house, new THREE.ExtrudeGeometry(front, { depth: 1.9, bevelEnabled: false }), paint(wallColor), 0, 0, -0.95);
    add(house, box(2.32, 0.16, 2.02), stone, 0, 0.08);
    const slope = Math.atan2(0.9, 1.1);
    const roof = paint(roofColor);
    for (const side of [-1, 1]) {
      const onRoof = (along, up) => [
        side * (Math.cos(slope) * along + Math.sin(slope) * up),
        2.3 - Math.sin(slope) * along + Math.cos(slope) * up,
      ];
      add(house, softBox(1.74, 0.14, 2.34, 0.06), roof, ...onRoof(0.79, 0.06)).rotation.z = -side * slope;
      addSnow(house, softBox(1.68, 0.15, 2.28, 0.07), ...onRoof(0.78, 0.19), 0).rotation.z = -side * slope;
    }
    add(house, softBox(0.36, 1.1, 0.36, 0.04), paint(0xb06a55), 0.6, 2.25, -0.35);
    add(house, softBox(0.46, 0.1, 0.46, 0.04), stone, 0.6, 2.8, -0.35);
    addSnow(house, softBox(0.46, 0.12, 0.46, 0.05), 0.6, 2.9, -0.35);
    add(house, softBox(0.5, 0.92, 0.07, 0.06), white, 0, 0.5, 0.96);
    add(house, softBox(0.4, 0.84, 0.09, 0.05), paint(doorColor), 0, 0.47, 0.97);
    add(house, ball(0.03), paint(0xf6cf5a, { metalness: 0.5, roughness: 0.3 }), 0.13, 0.46, 1.03);
    for (const wx of [-0.68, 0.68]) {
      add(house, softBox(0.5, 0.52, 0.06, 0.05), white, wx, 0.86, 0.95);
      add(house, softBox(0.39, 0.41, 0.08, 0.04), glass, wx, 0.86, 0.96);
      add(house, box(0.03, 0.4, 0.1), white, wx, 0.86, 0.965);
      add(house, softBox(0.54, 0.1, 0.16, 0.03), wood, wx, 0.54, 1.02);
      [0xff7f8e, 0xffd35c, 0xff7f8e].forEach((color, i) =>
        add(house, ball(0.055), paint(color), wx - 0.16 + i * 0.16, 0.63, 1.04));
    }
    add(house, box(0.06, 0.45, 0.6), glass, 1.1, 0.86, 0);
    add(house, tube(0.2, 0.2, 0.06, 28), white, 0, 1.6, 0.94).rotation.x = Math.PI / 2;
    add(house, tube(0.15, 0.15, 0.08, 28), glass, 0, 1.6, 0.95).rotation.x = Math.PI / 2;
    return house;
  }
  const house = addHouse(-1.75, -0.95, 0.22, 1, 0xfff0d6, 0xe2624b, 0x2b7f86);
  addHouse(0.75, -2.35, -0.12, 0.72, 0xdcecf5, 0x4a72b8, 0xe9a23b);

  // ---------- Windmill. Its speed follows the real wind. ----------
  const mill = group(island, 3, 0, -1.55);
  mill.rotation.y = -0.3;
  add(mill, tube(0.42, 0.72, 2.3, 24), paint(0xfff8ec), 0, 1.15);
  add(mill, tube(0.74, 0.8, 0.24, 24), stone, 0, 0.12);
  add(mill, dome(0.47), paint(0xe2624b), 0, 2.3);
  addSnow(mill, dome(0.52), 0, 2.33, -0.02);
  add(mill, softBox(0.34, 0.62, 0.08, 0.05), paint(0x2b7f86), 0, 0.52, 0.64).rotation.x = -0.13;
  add(mill, softBox(0.26, 0.28, 0.08, 0.05), glass, 0, 1.45, 0.53).rotation.x = -0.13;
  const sails = group(mill, 0, 2.32, 0.62);
  add(sails, tube(0.09, 0.09, 0.34), wood, 0, 0, -0.08).rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    const sail = group(sails);
    sail.rotation.z = i * Math.PI / 2;
    add(sail, box(0.05, 1.45, 0.05), wood, 0, 0.72);
    add(sail, softBox(0.3, 1.0, 0.03, 0.015), white, 0.17, 0.9, 0.02);
  }

  // ---------- Trees. Each has joints, so it bends like a bow. ----------
  const trees = [];
  const coolTrees = [];
  const palms = [];
  function addPine(x, z, size) {
    const joints = [group(island, x, 0, z)];
    joints[0].scale.setScalar(size);
    add(joints[0], tube(0.1, 0.14, 0.6), wood, 0, 0.3);
    let joint = joints[0];
    [[0.78, 1.0, 0.5], [0.62, 0.9, 0.5], [0.45, 0.8, 0.5]].forEach(([radius, height, up], i) => {
      joint = group(joint, 0, up, 0);
      joints.push(joint);
      add(joint, cone(radius, height), paint([0x2f8a5b, 0x3a9a66, 0x48aa71][i]), 0, height / 2);
      addSnow(joint, cone(radius * 0.7, height * 0.62), 0, height * 0.72, 0);
    });
    trees.push(joints);
    coolTrees.push(joints[0]);
  }
  function addRoundTree(x, z, size) {
    const joints = [group(island, x, 0, z)];
    joints[0].scale.setScalar(size);
    add(joints[0], tube(0.1, 0.15, 0.9), wood, 0, 0.45);
    joints.push(group(joints[0], 0, 0.8, 0));
    add(joints[1], ball(0.62), paint(0x6bb84f), 0, 0.45);
    add(joints[1], ball(0.4), paint(0x79c65a), 0.38, 0.3, 0.2);
    addSnow(joints[1], dome(0.66), 0, 0.5, 0);
    joints.push(group(joints[1], 0, 0.75, 0));
    add(joints[2], ball(0.42), paint(0x86d064), 0, 0.25);
    addSnow(joints[2], dome(0.46), 0, 0.3, 0);
    trees.push(joints);
  }
  function addPalm(x, z, size) {
    const joints = [group(island, x, 0, z)];
    joints[0].scale.setScalar(size);
    let joint = joints[0];
    for (let i = 0; i < 4; i++) {
      add(joint, tube(0.1 - i * 0.01, 0.13 - i * 0.01, 0.56), paint(i % 2 ? 0xb08457 : 0xa3784d), 0, 0.26);
      joint = group(joint, 0.05, 0.5, 0);
      joints.push(joint);
    }
    const leaf = new THREE.SphereGeometry(0.5, 14, 8).scale(1.25, 0.1, 0.32).translate(0.55, 0, 0);
    for (let i = 0; i < 8; i++) {
      const turn = group(joint, 0, 0.05, 0);
      turn.rotation.y = i * Math.PI / 4;
      add(turn, leaf, paint(i % 2 ? 0x3fa65c : 0x55bb68)).rotation.z = i % 2 ? -0.5 : -0.2;
    }
    for (const [cx, cz] of [[0.12, 0.08], [-0.1, 0.1], [0, -0.13]]) add(joint, ball(0.09), wood, cx, -0.05, cz);
    trees.push(joints);
    palms.push(joints[0]);
  }
  for (const [x, z, size] of [[-4.05, 0.3, 1], [-3.2, -2.9, 1.15], [2.05, -3.75, 0.95]]) {
    addPine(x, z, size);
    addPalm(x, z, size * 1.1);
  }
  addRoundTree(-3.3, 2.3, 0.85);
  addRoundTree(4.15, 0.25, 0.72);

  const bushPaint = paint(0x5fae4c);
  for (const [x, z, r] of [[-3.15, 0.1, 0.27], [-0.2, -0.35, 0.24], [0.05, -0.15, 0.17], [1.95, -1.1, 0.24]]) {
    add(island, ball(r), bushPaint, x, r * 0.55, z);
    addSnow(island, dome(r * 1.08), x, r * 0.6, z);
  }
  const flowers = group(island);
  [0xff8fa3, 0xffd35c, 0xffffff, 0xc59bff].forEach((color, kind) => {
    for (let i = 0; i < 7; i++) {
      const angle = kind * 1.57 + i * 2.4;
      const far = 3.9 + ((i * 7 + kind * 3) % 5) * 0.16;
      add(flowers, ball(0.055), paint(color), Math.cos(angle) * far, 0.09, Math.sin(angle) * far);
    }
  });

  // ---------- Fence, pond and street lamp ----------
  for (let i = 0; i < 6; i++) {
    const angle = 2.02 + i * 0.13;
    const post = add(island, softBox(0.1, 0.46, 0.08, 0.03), white, Math.cos(angle) * 4.6, 0.2, Math.sin(angle) * 4.6);
    post.rotation.y = -angle + Math.PI / 2;
    if (i < 5) {
      const middle = angle + 0.065;
      const rail = add(island, box(0.62, 0.06, 0.04), white, Math.cos(middle) * 4.59, 0.27, Math.sin(middle) * 4.59);
      rail.rotation.y = -middle + Math.PI / 2;
    }
  }

  const pond = group(island, 2.3, 0, 1.8);
  add(pond, turned([[1.4, 0], [1.32, 0.09], [1.2, 0.08], [1.16, 0]], 48), stone);
  const water = paint(0x3fa9dc, { roughness: 0.12, metalness: 0.1 });
  add(pond, tube(1.2, 1.2, 0.05, 48), water, 0, 0.03).castShadow = false;
  const lily = paint(0x57b567);
  for (const [x, z] of [[-0.5, 0.45], [-0.25, 0.65], [0.6, -0.4]]) add(pond, tube(0.13, 0.13, 0.02), lily, x, 0.065, z);
  const ripples = [];
  for (let i = 0; i < RIPPLES; i++) {
    const ring = add(pond, new THREE.RingGeometry(0.86, 1, 28), glow(0xffffff, { transparent: true, depthWrite: false }),
      Math.cos(i * 2.4) * 0.7 * ((i % 3 + 1) / 3), 0.075, Math.sin(i * 2.4) * 0.7 * ((i % 3 + 1) / 3));
    ring.rotation.x = -Math.PI / 2;
    noShadow(ring);
    ripples.push(ring);
  }

  const lamp = group(island, 0.75, 0, 3.3);
  const iron = paint(0x33475b, { roughness: 0.5, metalness: 0.3 });
  add(lamp, tube(0.16, 0.2, 0.14), iron, 0, 0.07);
  add(lamp, tube(0.045, 0.06, 2.1), iron, 0, 1.1);
  const bulb = paint(0xfffaf0, { emissive: 0xffc65a, emissiveIntensity: 0 });
  add(lamp, ball(0.18), bulb, 0, 2.26).castShadow = false;
  add(lamp, cone(0.29, 0.2), iron, 0, 2.48);
  const lampGlow = sprite(0xffcf7a, 0.6);
  lampGlow.scale.setScalar(2.2);
  lampGlow.position.y = 2.26;
  lamp.add(lampGlow);
  const lampLight = new THREE.PointLight(0xffbf66, 0, 8);
  lampLight.position.set(0, 2.2, 0.3);
  lamp.add(lampLight);

  // ---------- Person ----------
  const person = group(island, -0.75, 0.02, 3.05);
  person.scale.setScalar(1.35);
  const skin = paint(0xf0b88c);
  const hair = paint(0x4d3023);
  const dark = paint(0x25323b);
  const shirt = paint(0xffffff);
  // clothes["coat"] is the list of 3D parts to show when the person wears a coat.
  const clothes = { "coat": [], "jacket": [], "scarf": [], "warm hat": [], "umbrella": [], "boots": [], "cap": [] };
  const wear = (name, ...parts) => clothes[name].push(...parts);

  for (const x of [-0.11, 0.11]) {
    add(person, tube(0.09, 0.082, 0.5), paint(0x44669a), x, 0.27);
    add(person, softBox(0.15, 0.1, 0.27, 0.04), white, x, 0.05, 0.04);
    const boot = paint(0xc9822f);
    wear("boots",
      add(person, tube(0.118, 0.112, 0.27), boot, x, 0.18),
      add(person, softBox(0.2, 0.13, 0.33, 0.05), boot, x, 0.065, 0.05));
  }
  add(person, pill(0.185, 0.2), shirt, 0, 0.76);
  const coatPaint = paint(0xe0b174);
  const jacketPaint = paint(0x2fb8a0);
  wear("coat",
    add(person, turned([[0.32, 0], [0.31, 0.03], [0.225, 0.52], [0.2, 0.66], [0.12, 0.74], [0, 0.75]], 24), coatPaint, 0, 0.28));
  wear("jacket",
    add(person, turned([[0.235, 0], [0.24, 0.03], [0.22, 0.34], [0.19, 0.42], [0.1, 0.48], [0, 0.49]], 24), jacketPaint, 0, 0.53));
  for (const y of [0.5, 0.64, 0.78]) wear("coat", add(person, ball(0.024), wood, 0, y, 0.305 - (y - 0.4) * 0.15));
  wear("jacket", add(person, box(0.025, 0.36, 0.02), white, 0, 0.73, 0.225));

  function addArm(side) {
    const arm = group(person, side * 0.21, 0.92, 0);
    add(arm, tube(0.055, 0.05, 0.42), skin, 0, -0.2);
    add(arm, ball(0.065), skin, 0, -0.43);
    add(arm, tube(0.075, 0.08, 0.16), shirt, 0, -0.06);
    wear("coat", add(arm, pill(0.088, 0.26), coatPaint, 0, -0.16));
    wear("jacket", add(arm, pill(0.082, 0.26), jacketPaint, 0, -0.16));
    return arm;
  }
  const leftArm = addArm(-1);
  const rightArm = addArm(1);

  const head = group(person, 0, 1.0, 0);
  add(head, ball(0.255), skin, 0, 0.21);
  add(head, dome(0.272), hair, 0, 0.23, -0.02).rotation.x = -0.35;
  for (const x of [-0.09, 0.09]) {
    add(head, ball(0.03), dark, x, 0.22, 0.237);
    add(head, ball(0.035), paint(0xf59a8b), x * 1.7, 0.14, 0.2).scale.z = 0.4;
  }
  const smile = add(head, new THREE.TorusGeometry(0.05, 0.011, 8, 16, Math.PI), paint(0xa14a3f), 0, 0.15, 0.248);
  smile.rotation.z = Math.PI;

  const scarfPaint = paint(0xf0435c);
  const scarfRing = add(person, new THREE.TorusGeometry(0.17, 0.07, 12, 24), scarfPaint, 0, 0.99);
  scarfRing.rotation.x = Math.PI / 2;
  wear("scarf", scarfRing, add(person, softBox(0.12, 0.36, 0.06, 0.03), scarfPaint, 0.1, 0.8, 0.26));

  const hatEdge = add(head, new THREE.TorusGeometry(0.24, 0.056, 12, 28), white, 0, 0.32);
  hatEdge.rotation.x = Math.PI / 2;
  wear("warm hat", hatEdge, add(head, dome(0.275), paint(0x8a6cf0), 0, 0.32), add(head, ball(0.085), white, 0, 0.63));

  const capPaint = paint(0x4a86f0);
  const visor = add(head, tube(0.2, 0.2, 0.035, 24), capPaint, 0, 0.33, 0.2);
  wear("cap", visor, add(head, dome(0.285), capPaint, 0, 0.29));

  const umbrella = group(person, 0.42, 0.98, 0.16);
  add(umbrella, tube(0.018, 0.018, 1.15), dark, 0, 0.4);
  const canopy = add(umbrella, new THREE.SphereGeometry(0.86, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    paint(0x8b5bd6, { side: THREE.DoubleSide, flatShading: true }), -0.12, 0.8);
  canopy.scale.y = 0.48;
  add(umbrella, cone(0.03, 0.14), dark, -0.12, 1.26);
  umbrella.rotation.z = 0.04;
  wear("umbrella", umbrella);

  // ---------- Clouds, smoke, mist, rain, snow and lightning ----------
  const cloudPaint = paint(0xffffff, { roughness: 1, fog: false, emissive: 0xffffff, emissiveIntensity: 0.12 });
  const puffShape = ball(1);
  const clouds = [];
  for (let i = 0; i < CLOUDS; i++) {
    const cloud = group(scene, 0, 4 + (i % 4) * 0.5, -4 + (i * 1.7) % 4);
    for (const [x, y, z, r] of [[0, 0.16, 0, 0.72], [-0.75, -0.06, 0.1, 0.5], [0.78, -0.02, 0, 0.55],
      [0.32, 0.02, 0.3, 0.5], [-0.34, -0.04, 0.34, 0.46], [1.25, -0.14, 0.05, 0.34], [-1.2, -0.16, 0, 0.3]]) {
      const puff = add(cloud, puffShape, cloudPaint, x, y, z);
      puff.scale.set(r, r * 0.8, r);
      noShadow(puff);
    }
    clouds.push({ cloud, x: ((i * 3) % CLOUDS) * (CLOUD_EDGE * 2 / CLOUDS) - CLOUD_EDGE + 1, size: 0.75 + (i % 3) * 0.2 });
  }

  const smoke = [];
  house.updateMatrixWorld(true);
  const chimney = house.localToWorld(new THREE.Vector3(0.6, 2.95, -0.35));
  for (let i = 0; i < PUFFS; i++) {
    const puff = sprite(0xffffff, 0);
    island.add(puff);
    smoke.push(puff);
  }

  const mist = group(scene);
  for (let i = 0; i < 8; i++) {
    const puff = sprite(0xffffff, 0.42);
    puff.position.set(-5 + i * 1.5, 0.4 + (i % 3) * 0.8, i % 2 ? 4 : 0.4);
    puff.scale.set(6, 1.7, 1);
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
  rain.mesh = new THREE.LineSegments(rain.geometry, new THREE.LineBasicMaterial({ color: 0xe6f3ff, transparent: true, opacity: 0.7, fog: false }));
  const snow = makeFalling(FLAKES, 1);
  snow.mesh = new THREE.Points(snow.geometry, new THREE.PointsMaterial({
    color: 0xffffff, map: dotTexture, size: 0.26, transparent: true, depthWrite: false, fog: false }));
  for (const mesh of [rain.mesh, snow.mesh]) {
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  const zigzag = new THREE.Shape();
  [[0.1, 0], [-0.5, -1.7], [-0.05, -1.6], [-0.45, -3.2], [0.55, -1.2], [0.1, -1.3], [0.55, 0]]
    .forEach(([x, y], i) => (i ? zigzag.lineTo(x, y) : zigzag.moveTo(x, y)));
  const bolt = add(scene, new THREE.ShapeGeometry(zigzag), glow(0xffe678, { side: THREE.DoubleSide }), 2.2, 5.6, -3.5);
  noShadow(bolt);

  // ---------- Change the weather ----------
  let look = LOOKS.clear;
  let words = "clear";
  let isDay = true;
  let golden = false;     // near sunrise or sunset
  let smoking = false;
  let wind = 0;           // the wind we want
  let windNow = 0;        // moves smoothly to the wind we want
  let path = 0.5;         // where the sun or moon is: 0 rises, 1 sets
  let pathNow = 0.5;
  let first = true;
  const fogWanted = new THREE.Color();
  const cloudWanted = new THREE.Color();
  const lightWanted = new THREE.Color();

  // weather: words, wind, precipitation, temperature, isDay, golden, path, tropical, horizon (a CSS colour)
  function update(weather, clothesList) {
    words = LOOKS[weather.words] ? weather.words : "some clouds";
    look = LOOKS[words];
    if (isDay !== weather.isDay) pathNow = weather.path;  // the sun must not fly back over the sky
    isDay = weather.isDay;
    golden = weather.golden;
    path = weather.path;
    wind = Math.min(Math.max(weather.wind || 0, 0), 90);
    smoking = weather.temperature < 12;
    const isRain = words === "rain" || words === "storm";
    const isSnow = words === "snow";

    fogWanted.set(weather.horizon);
    cloudWanted.setHex(look.cloud);
    if (!isDay) cloudWanted.multiply(new THREE.Color(0x8c9bc8));
    else if (golden) cloudWanted.multiply(new THREE.Color(0xffd9c4));
    sun.visible = isDay && (words === "clear" || words === "some clouds");
    moon.visible = !isDay && look.clouds <= 4 && words !== "fog";
    stars.visible = moon.visible;
    clouds.forEach(({ cloud }, i) => { cloud.visible = i < look.clouds; });
    mist.visible = words === "fog";

    // More rain or snow in the forecast means more drops or flakes.
    const amount = Math.min(1, 0.35 + (weather.precipitation || 0) * 0.2);
    rain.mesh.visible = isRain;
    rain.geometry.setDrawRange(0, Math.round(DROPS * amount) * 2);
    snow.mesh.visible = isSnow;
    snow.geometry.setDrawRange(0, Math.round(FLAKES * amount));
    ripples.forEach((ring) => { ring.visible = isRain && !calm; });
    snowParts.forEach((part) => { part.visible = isSnow; });
    flowers.visible = !isSnow && weather.temperature > 5;
    coolTrees.forEach((tree) => { tree.visible = !weather.tropical; });
    palms.forEach((tree) => { tree.visible = weather.tropical; });
    grass.color.setHex(isSnow ? 0xf1f6fa : weather.temperature < 3 ? 0xa3bf7c : 0x86c95f);
    water.color.setHex(isSnow ? 0xc3e4f1 : 0x3fa9dc);

    skyLight.color.setHex(isDay ? 0xffffff : 0xa9bcf5);
    skyLight.groundColor.setHex(isDay ? 0x9aa68c : 0x5a6aa0);
    lightWanted.setHex(!isDay ? 0xa9c0ff : golden ? 0xffb272 : 0xfff3dc);
    glass.emissiveIntensity = isDay && !golden ? 0 : 1.5;
    bulb.emissiveIntensity = isDay && !golden ? 0 : 1.8;
    lampLight.intensity = isDay ? 0 : 14;
    lampGlow.visible = !isDay || golden;

    for (const [name, parts] of Object.entries(clothes)) {
      for (const part of parts) part.visible = clothesList.includes(name);
    }
    const holding = clothesList.includes("umbrella");
    rightArm.rotation.set(holding ? -1.75 : 0, 0, holding ? 0.45 : 0.22);

    if (first) {
      first = false;
      windNow = wind;
      pathNow = path;
      scene.fog.color.copy(fogWanted);
      cloudPaint.color.copy(cloudWanted);
      sunLight.color.copy(lightWanted);
      start();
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
  let running = 0;        // the number of the next frame, or 0 when stopped
  let paused = false;
  let onScreen = true;

  // Draw only when somebody can see the town. This saves the battery.
  function start() {
    if (running || first || paused || !onScreen || document.hidden) return;
    before = 0;
    running = requestAnimationFrame(frame);
  }
  function stop() {
    cancelAnimationFrame(running);
    running = 0;
  }
  function setPaused(value) {
    paused = value;
    if (paused) stop(); else start();
  }
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) start(); else stop();
  }).observe(holder);

  function frame(now) {
    running = requestAnimationFrame(frame);
    const step = before ? Math.min((now - before) / 1000, 0.05) : 0;
    before = now;
    time += step;
    const ease = 1 - Math.exp(-step * 4);

    windNow += (wind - windNow) * ease;
    pathNow += (path - pathNow) * ease;
    scene.fog.color.lerp(fogWanted, ease);
    scene.fog.density += (look.fog - scene.fog.density) * ease;
    cloudPaint.color.lerp(cloudWanted, ease);
    sunLight.color.lerp(lightWanted, ease);
    island.rotation.y += (turnWanted - island.rotation.y) * (1 - Math.exp(-step * 12));
    if (!calm) island.position.y = Math.sin(time * 0.7) * 0.09;
    moveSun();

    // Trees bend to the right of the screen, even when the island is turned.
    bendAxis.set(0, 0, -1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -island.rotation.y);
    trees.forEach((joints, i) => {
      const sway = calm ? 0 : Math.sin(time * (1.5 + windNow * 0.05) + i * 1.7) * (0.015 + windNow * 0.0018);
      const bend = Math.min(windNow, 70) * 0.012 + sway;
      for (const joint of joints) joint.quaternion.setFromAxisAngle(bendAxis, bend / joints.length);
    });
    if (!calm) {
      sails.rotation.z -= step * Math.min(windNow, 60) * 0.075;
      leftArm.rotation.z = -0.22 + Math.sin(time * 1.6) * 0.04;
      head.rotation.z = Math.sin(time * 0.9) * 0.05;
    }

    for (const item of clouds) {
      if (!calm) item.x += step * (0.1 + windNow * 0.025);
      if (item.x > CLOUD_EDGE) item.x -= CLOUD_EDGE * 2;
      item.cloud.position.x = item.x;
      // Clouds shrink away at the edges, so they do not pop in and out.
      item.cloud.scale.setScalar(Math.max(0.001, item.size * Math.min(1, (CLOUD_EDGE - Math.abs(item.x)) / 1.5)));
    }
    if (mist.visible && !calm) mist.position.x = Math.sin(time * 0.25) * 0.8;

    moveSmoke();
    if (rain.mesh.visible) moveRain();
    if (snow.mesh.visible) moveSnow();
    flash(step);
    renderer.render(scene, camera);
  }

  // The sun and the moon rise on the left and set on the right. They stay under the text of the page.
  function moveSun() {
    const angle = Math.PI * (1 - pathNow);
    const body = isDay ? sun : moon;
    body.position.set(Math.cos(angle) * reach, 3.1 + Math.sin(angle) * 1.6, -7);
    sunLight.position.set(Math.cos(angle) * 9, 4.5 + Math.sin(angle) * 7, 8);
    if (!calm) sunGlow.scale.setScalar(6 + Math.sin(time * 1.3) * 0.35);
  }

  function moveSmoke() {
    smoke.forEach((puff, i) => {
      puff.visible = smoking && !calm;
      if (!puff.visible) return;
      const age = (time * 0.22 + i / PUFFS) % 1;
      const push = age * age * (0.4 + Math.min(windNow, 50) * 0.06);
      puff.position.set(chimney.x + push * Math.cos(island.rotation.y), chimney.y + age * 1.7,
        chimney.z + push * Math.sin(island.rotation.y));
      puff.scale.setScalar(0.3 + age * 1.1);
      puff.material.opacity = Math.sin(age * Math.PI) * 0.5;
    });
    for (const [i, ring] of ripples.entries()) {
      if (!ring.visible) break;
      const age = (time * 0.9 + i * 0.37) % 1;
      ring.scale.setScalar(0.04 + age * 0.26);
      ring.material.opacity = (1 - age) * 0.6;
    }
  }

  function moveRain() {
    const places = rain.geometry.attributes.position;
    const lean = Math.min(windNow, 70) * 0.014;
    rain.items.forEach((drop, i) => {
      const fallen = (drop.start + time * 1.4 * drop.pace) % 1;
      const y = SKY_TOP * (1 - fallen);
      const x = drop.x + lean * (SKY_TOP / 2 - y);
      places.setXYZ(i * 2, x, y, drop.z);
      places.setXYZ(i * 2 + 1, x - lean * 0.36, y + 0.36, drop.z);
    });
    places.needsUpdate = true;
  }

  function moveSnow() {
    const places = snow.geometry.attributes.position;
    const lean = Math.min(windNow, 70) * 0.022;
    snow.items.forEach((flake, i) => {
      const fallen = (flake.start + time * 0.14 * flake.pace) % 1;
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
    const light = storm && !calm ? Math.max(0, 1 - boltAge / 0.6) : 0;
    bolt.visible = storm && (calm || boltAge < 0.45);
    sunLight.intensity = (isDay ? look.sun : Math.min(look.sun, 1.1)) + light * 1.2;
    skyLight.intensity = (isDay ? look.sky * (golden ? 0.75 : 1) : 1.9) + light * 1.2;
  }

  // ---------- Size ----------
  let reach = 4;          // how far left and right the sun goes
  function resize() {
    const width = holder.clientWidth;
    const height = holder.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    // Go far enough back to fit the whole island on narrow phones too.
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = Math.max(6.6 / half, 5.3 / (half * camera.aspect) + 1);
    const seen = half * distance;  // half of the height we can see
    const middle = seen * 0.52;    // look above the island, so it stands low in the picture
    camera.position.set(0, middle + distance * 0.2, distance * 0.98);
    camera.lookAt(0, middle, 0);
    camera.updateProjectionMatrix();
    reach = Math.min(seen * camera.aspect * 0.95, 9);
    if (running) renderer.render(scene, camera);  // setSize clears the picture
  }
  new ResizeObserver(resize).observe(holder);
  resize();

  return { update, setPaused };
}
