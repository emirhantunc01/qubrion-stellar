import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const pi = Math.PI;
function studio() {
  const pixels = new Float32Array(512 * 256 * 4);
  for (let i = 0; i < 512 * 256; i++) {
    const u = (i % 512) / 512,
      v = Math.floor(i / 512) / 256;
    const strip = (x: number, w: number) => Math.exp(-(((u - x) / w) ** 6));
    const light =
      0.08 +
      0.44 * v +
      (strip(0.15, 0.025) * 1.8 +
        strip(0.33, 0.02) * 5 +
        strip(0.6, 0.03) * 1.6 +
        strip(0.92, 0.032) * 3) *
        Math.exp(-(((v - 0.57) / 0.23) ** 6)) +
      4 * Math.exp(-(((v - 0.81) / 0.06) ** 2));
    pixels.set([light * 0.91, light * 0.96, light * 1.08, 1], 4 * i);
  }
  const env = new T.DataTexture(pixels, 512, 256, T.RGBAFormat, T.FloatType);
  env.mapping = T.EquirectangularReflectionMapping;
  env.needsUpdate = true;
  return env;
}
function grain(radial: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ddd";
  ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 1600; i++) {
    ctx.strokeStyle = "rgba(35,38,42," + Math.random() * 0.26 + ")";
    ctx.beginPath();
    if (radial) ctx.arc(512, 512, Math.random() * 512, 0, 2 * pi);
    else {
      const y = Math.random() * 1024;
      ctx.moveTo(0, y);
      ctx.lineTo(1024, y);
    }
    ctx.stroke();
  }
  const map = new T.CanvasTexture(canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  if (!radial) map.repeat.set(0.35, 0.42);
  return map;
}
function contour(r: number, b: number) {
  const p = new T.Shape();
  p.moveTo(-r + b, -r);
  p.lineTo(r - b, -r);
  p.quadraticCurveTo(r, -r, r, -r + b);
  p.lineTo(r, r - b);
  p.quadraticCurveTo(r, r, r - b, r);
  p.lineTo(-r + b, r);
  p.quadraticCurveTo(-r, r, -r, r - b);
  p.lineTo(-r, -r + b);
  p.quadraticCurveTo(-r, -r, -r + b, -r);
  return p;
}
export function vaultModel() {
  const scene = new T.Scene();
  scene.environment = studio();
  scene.environmentIntensity = 0.79;
  scene.add(new T.HemisphereLight(0xeaf3ff, 0x6b7c96, 1.05));
  const key = new T.DirectionalLight(0xfff6ed, 2.15);
  key.position.set(-1, 7, 4);
  scene.add(key);
  const rim = new T.DirectionalLight(0xb9d9ff, 2);
  rim.position.set(3, 5, -3);
  scene.add(rim);
  const brush = grain(false),
    rings = grain(true);
  const metal = (
    color: number,
    roughness = 0.28,
    metalness = 0.86,
    map: T.Texture | null = null,
  ) => new T.MeshStandardMaterial({ color, roughness, metalness, map });
  const steel = metal(0xb5b2b0, 0.29),
    lathe = metal(0xaaa7a4, 0.34, 0.88, rings),
    body = metal(0x617faa, 0.34, 0.76, brush);
  const slate = metal(0x354b67),
    dark = metal(0x080e19, 0.61, 0.04),
    blue = metal(0x1954bf, 0.28, 0.54),
    edge = metal(0x9aacc3, 0.27);
  function place<A extends T.Object3D>(
    parent: T.Object3D,
    item: A,
    x = 0,
    y = 0,
    z = 0,
  ) {
    item.position.set(x, y, z);
    parent.add(item);
    return item;
  }
  const mesh = (
    p: T.Object3D,
    g: T.BufferGeometry,
    m: T.Material,
    x = 0,
    y = 0,
    z = 0,
  ) => place(p, new T.Mesh(g, m), x, y, z);
  const box = (
    p: T.Object3D,
    m: T.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    b = 0.025,
  ) => mesh(p, new RoundedBoxGeometry(w, h, d, 3, b), m, x, y, z);
  function disc(
    p: T.Object3D,
    m: T.Material,
    r: number,
    d: number,
    z: number,
    x = 0,
    y = 0,
  ) {
    const disk = mesh(p, new T.CylinderGeometry(r, r, d, 96), m, x, y, z);
    disk.rotation.x = pi / 2;
    return disk;
  }
  const ring = (
    p: T.Object3D,
    m: T.Material,
    r: number,
    t: number,
    z: number,
  ) => mesh(p, new T.TorusGeometry(r, t, 10, 112), m, 0, 0, z);
  const safe = place(scene, new T.Group(), -0.68, 0.15, 0);
  safe.scale.x = 1.13;
  function frame(
    outer: number,
    inner: number,
    d: number,
    z: number,
    b: number,
    m: T.Material,
  ) {
    const shape = contour(outer, 0.48);
    shape.holes.push(contour(inner, 0.33));
    mesh(
      safe,
      new T.ExtrudeGeometry(shape, {
        depth: d,
        bevelThickness: b,
        bevelSize: b,
        bevelSegments: 14,
      }),
      m,
      0,
      0,
      z,
    );
  }
  frame(1.95, 1.82, 2.46, -1.23, 0.112, body);
  frame(1.74, 1.64, 2.42, -1.24, 0.035, slate);
  frame(1.65, 1.59, 2.24, -1.15, 0.02, dark);
  box(safe, body, 3.78, 3.78, 0.25, 0, 0, -1.23, 0.16);
  box(safe, dark, 3.32, 3.32, 0.1, 0, 0, -1.09);
  for (const x of [-1.57, 1.57])
    for (const z of [-0.9, 0.9]) {
      mesh(
        safe,
        new T.CylinderGeometry(0.32, 0.32, 0.24, 56),
        steel,
        x,
        -2.12,
        z,
      );
      mesh(
        safe,
        new T.CylinderGeometry(0.29, 0.29, 0.06, 56),
        slate,
        x,
        -2.24,
        z,
      );
    }
  for (const y of [-0.53, 0.53]) {
    box(safe, slate, 3.19, 0.105, 1.95, 0, y, -0.02);
    box(safe, edge, 3.14, 0.012, 0.02, 0, y + 0.045, 0.95);
  }
  box(safe, slate, 0.1, 3.16, 1.96, 0, 0, -0.02);
  function token(parent: T.Object3D, m: T.Material, r: number, d: number) {
    const group = place(parent, new T.Group());
    disc(group, m, r, d, 0);
    ring(group, m, r - 0.023, 0.024, d / 2);
    ring(group, m, r - 0.023, 0.024, -d / 2);
    const grooves = new T.InstancedMesh(
      new T.BoxGeometry(0.012, 0.012, d * 0.97),
      m,
      112,
    );
    for (let i = 0; i < 112; i++) {
      const a = (i * pi) / 56;
      grooves.setMatrixAt(
        i,
        new T.Matrix4()
          .makeRotationZ(a)
          .setPosition(Math.cos(a) * r, Math.sin(a) * r, 0),
      );
    }
    group.add(grooves);
    return group;
  }
  for (const y of [-1.055, 0, 1.055])
    for (const x of [-1.18, -0.72, 0.55, 1.02]) {
      const coin = token(safe, y === 0 ? blue : steel, 0.47, 0.205);
      coin.position.set(x, y, 0.45);
      coin.rotation.y = -1.31;
      disc(coin, dark, 0.421, 0.035, 0.11);
      ring(coin, slate, 0.36, 0.009, 0.133);
    }
  mesh(
    safe,
    new T.PlaneGeometry(3.06, 3.05),
    new T.MeshBasicMaterial({
      color: 0x071529,
      transparent: true,
      opacity: 0.19,
      depthWrite: false,
    }),
    0,
    0,
    1.04,
  );
  const pivot = place(safe, new T.Group(), -1.88, 0, 1.45);
  const door = place(pivot, new T.Group(), 1.88, 0, 0.09);
  door.scale.z = 1.14;
  const plate = contour(1.745, 0.42);
  mesh(
    door,
    new T.ExtrudeGeometry(plate, {
      depth: 0.09,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 6,
    }),
    slate,
    0,
    0,
    -0.168,
  );
  disc(door, steel, 1.922, 0.24, -0.046);
  disc(door, steel, 1.91, 0.26, 0.025);
  disc(door, lathe, 1.852, 0.09, 0.14);
  ring(door, steel, 1.866, 0.026, 0.167);
  ring(door, slate, 1.488, 0.038, 0.18);
  ring(door, steel, 1.45, 0.022, 0.191);
  for (const r of [0.49, 0.54, 0.89, 1.41]) ring(door, steel, r, 0.008, 0.19);
  for (let i = 0; i < 10; i++) {
    const a = (i * pi) / 5,
      x = 1.677 * Math.cos(a),
      y = 1.677 * Math.sin(a);
    disc(door, slate, 0.099, 0.023, 0.195, x, y);
    mesh(
      door,
      new T.CylinderGeometry(0.079, 0.089, 0.068, 6),
      steel,
      x,
      y,
      0.237,
    ).rotation.x = pi / 2;
  }
  for (const y of [-0.93, 0.93]) {
    box(safe, steel, 0.37, 0.54, 0.4, -1.94, y, 1.36);
    box(pivot, steel, 0.64, 0.48, 0.28, 0.19, y, -0.015);
    for (const offset of [-0.264, 0, 0.264])
      mesh(
        safe,
        new T.CylinderGeometry(0.155, 0.155, 0.256, 48),
        steel,
        -2.06,
        y + offset,
        1.56,
      );
  }
  const wheel = place(door, new T.Group(), 0, 0, 0.2);
  disc(wheel, slate, 0.474, 0.09, 0);
  disc(wheel, steel, 0.383, 0.31, 0.18);
  disc(wheel, lathe, 0.35, 0.13, 0.355);
  ring(wheel, steel, 0.33, 0.024, 0.42);
  for (let i = 0; i < 3; i++) {
    const spoke = place(wheel, new T.Group(), 0, 0, 0.235);
    spoke.rotation.z = (i * 2 * pi) / 3 - 0.63;
    mesh(spoke, new T.CylinderGeometry(0.118, 0.099, 0.86, 40), steel, 0, 0.75);
    mesh(
      spoke,
      new T.CylinderGeometry(0.121, 0.115, 0.043, 40),
      lathe,
      0,
      1.184,
    );
  }
  const flight = place(scene, new T.Group());
  const dollar = token(flight, blue, 0.56, 0.167);
  const white = metal(0xffffff, 0.32, 0.12);
  function line(
    parent: T.Group,
    points: T.Vector3[],
    thickness: number,
    material: T.Material,
  ) {
    mesh(
      parent,
      new T.TubeGeometry(new T.CatmullRomCurve3(points), 64, thickness, 8),
      material,
    );
  }
  for (const sign of [1, -1]) {
    const face = place(dollar, new T.Group(), 0, 0, 0.1 * sign);
    face.rotation.y = sign < 0 ? pi : 0;
    for (const side of [1, -1]) {
      line(
        face,
        Array.from(
          { length: 26 },
          (_, i) =>
            new T.Vector3(
              side * 0.402 * Math.cos(i * 0.09 - 1.125),
              0.402 * Math.sin(i * 0.09 - 1.125),
              0,
            ),
        ),
        0.029,
        white,
      );
      line(
        face,
        [new T.Vector3(0, side * 0.19, 0), new T.Vector3(0, side * 0.28, 0)],
        0.03,
        white,
      );
    }
    line(
      face,
      [
        [0.135, 0.115],
        [0.08, 0.184],
        [-0.07, 0.184],
        [-0.135, 0.095],
        [-0.082, 0.025],
        [0.087, -0.025],
        [0.14, -0.108],
        [0.06, -0.19],
        [-0.08, -0.187],
        [-0.14, -0.116],
      ].map(([x, y]) => new T.Vector3(x, y, 0)),
      0.033,
      white,
    );
  }
  const shield = place(flight, new T.Group(), 0, 0, -0.17);
  const shape = new T.Shape();
  shape.moveTo(0, 0.85);
  shape.bezierCurveTo(0.3, 0.68, 0.5, 0.64, 0.694, 0.598);
  shape.bezierCurveTo(0.72, -0.12, 0.57, -0.53, 0, -0.866);
  shape.bezierCurveTo(-0.57, -0.53, -0.72, -0.12, -0.694, 0.598);
  shape.bezierCurveTo(-0.5, 0.64, -0.3, 0.68, 0, 0.85);
  const glass = new T.MeshPhysicalMaterial({
    color: 0x8bbcff,
    roughness: 0.13,
    metalness: 0.32,
    transparent: true,
    opacity: 0.46,
    clearcoat: 1,
    depthWrite: false,
  });
  mesh(
    shield,
    new T.ExtrudeGeometry(shape, {
      depth: 0.045,
      bevelThickness: 0.038,
      bevelSize: 0.042,
      bevelSegments: 5,
    }),
    glass,
  );
  line(
    shield,
    shape.getPoints(30).map((p) => new T.Vector3(p.x, p.y, 0.078)),
    0.009,
    new T.MeshBasicMaterial({ color: 0xf6fcff, toneMapped: false }),
  );
  const trail = place(scene, new T.Group());
  const dot = new T.SphereGeometry(0.022, 10, 8),
    glow = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  for (let i = 0; i < 17; i++) mesh(trail, dot, glow);
  function dispose() {
    const textures = new Set<T.Texture>([scene.environment!, brush, rings]);
    scene.traverse((item) => {
      if (item instanceof T.Mesh) {
        item.geometry.dispose();
        item.material.dispose();
        if (item instanceof T.InstancedMesh) item.dispose();
      }
    });
    textures.forEach((t) => t.dispose());
  }
  return { scene, safe, pivot, wheel, flight, dollar, shield, trail, dispose };
}
