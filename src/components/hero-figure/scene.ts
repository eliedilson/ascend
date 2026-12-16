import * as THREE from "three";

/**
 * The landing-page figures. Everything is modelled in code (no downloaded
 * models or textures), so there is nothing to license and nothing to load
 * besides this file.
 */

export type FigureKind = "man" | "woman";

type Spec = {
  scale: number;
  shoulderX: number;
  hipX: number;
  /** [height above hip joint, half-width] bottom to top */
  top: [number, number][];
  topDepth: number;
  pelvis: [number, number][];
  thigh: [number, number][];
  shin: [number, number][];
  upperArm: [number, number][];
  forearm: [number, number][];
  sleeve: number; // how far down the upper arm the sleeve reaches
  sleeveR: number;
  deltoid: [number, number, number];
  /** which hand rests on the hip: -1 is the figure's right */
  hipHand: -1 | 1;
  chest: { x: number; y: number; z: number; r: number; s: [number, number, number] };
  neckR: number;
  armOut: number;
  colors: { top: number; bottoms: number; stripe: number; lips: number };
};

const SKIN = 0x4b2a19;
const HAIR = 0x0b0908;

const MAN: Spec = {
  scale: 1,
  shoulderX: 0.25,
  hipX: 0.1,
  top: [
    [0.03, 0.15],
    [0.12, 0.152],
    [0.22, 0.172],
    [0.33, 0.208],
    [0.43, 0.234],
    [0.5, 0.218],
    [0.555, 0.145],
    [0.6, 0.078],
  ],
  topDepth: 0.64,
  pelvis: [
    [-0.1, 0.02],
    [-0.07, 0.125],
    [0, 0.166],
    [0.07, 0.163],
    [0.125, 0.16],
  ],
  thigh: [
    [-0.44, 0.072],
    [-0.3, 0.09],
    [-0.15, 0.105],
    [0, 0.105],
    [0.04, 0.04],
  ],
  shin: [
    [-0.43, 0.06],
    [-0.3, 0.066],
    [-0.15, 0.076],
    [-0.03, 0.072],
    [0.03, 0.066],
  ],
  upperArm: [
    [-0.31, 0.054],
    [-0.25, 0.064],
    [-0.15, 0.084],
    [-0.05, 0.08],
    [0.02, 0.035],
  ],
  forearm: [
    [-0.27, 0.037],
    [-0.18, 0.05],
    [-0.07, 0.064],
    [0.0, 0.056],
    [0.03, 0.035],
  ],
  sleeve: 0.13,
  sleeveR: 0.088,
  deltoid: [0.092, 0.092, 0.098],
  chest: { x: 0.098, y: 0.405, z: 0.1, r: 0.118, s: [1, 0.66, 0.4] },
  neckR: 0.066,
  armOut: 0.2,
  hipHand: -1,
  colors: { top: 0xe8ecf4, bottoms: 0x1a2130, stripe: 0x2f7bff, lips: 0x351811 },
};

const WOMAN: Spec = {
  scale: 0.945,
  shoulderX: 0.185,
  hipX: 0.092,
  top: [
    [0.03, 0.15],
    [0.1, 0.136],
    [0.19, 0.124],
    [0.29, 0.144],
    [0.39, 0.166],
    [0.48, 0.162],
    [0.535, 0.106],
    [0.58, 0.058],
  ],
  topDepth: 0.64,
  pelvis: [
    [-0.1, 0.02],
    [-0.07, 0.13],
    [0, 0.178],
    [0.07, 0.166],
    [0.125, 0.144],
  ],
  thigh: [
    [-0.44, 0.06],
    [-0.3, 0.076],
    [-0.15, 0.094],
    [0, 0.097],
    [0.04, 0.04],
  ],
  shin: [
    [-0.43, 0.04],
    [-0.3, 0.048],
    [-0.15, 0.062],
    [-0.03, 0.058],
    [0.03, 0.055],
  ],
  upperArm: [
    [-0.3, 0.036],
    [-0.23, 0.043],
    [-0.13, 0.052],
    [-0.03, 0.052],
    [0.02, 0.028],
  ],
  forearm: [
    [-0.26, 0.026],
    [-0.18, 0.035],
    [-0.07, 0.042],
    [0.0, 0.038],
    [0.03, 0.026],
  ],
  sleeve: 0.1,
  sleeveR: 0.059,
  deltoid: [0.062, 0.066, 0.068],
  chest: { x: 0.068, y: 0.38, z: 0.07, r: 0.066, s: [1.12, 0.92, 0.6] },
  neckR: 0.046,
  armOut: 0.16,
  hipHand: 1,
  colors: { top: 0x2f7bff, bottoms: 0x141a28, stripe: 0xe8ecf4, lips: 0x7a2c3a },
};

function lathe(points: [number, number][], sx = 1, sz = 1) {
  const curve = new THREE.SplineCurve(points.map(([y, r]) => new THREE.Vector2(Math.max(r, 0.0001), y)));
  const geometry = new THREE.LatheGeometry(curve.getPoints(40), 36);
  geometry.scale(sx, 1, sz);
  return geometry;
}

function ball(r: number, s: [number, number, number] = [1, 1, 1]) {
  const geometry = new THREE.SphereGeometry(r, 28, 20);
  geometry.scale(...s);
  return geometry;
}

type Joints = {
  hips: THREE.Group;
  spine: THREE.Group;
  head: THREE.Group;
  arms: [THREE.Group, THREE.Group];
  elbows: [THREE.Group, THREE.Group];
  chest: THREE.Mesh[];
  armPose: { z: number; elbowX: number; elbowZ: number }[];
};

function buildFigure(kind: FigureKind) {
  const spec = kind === "man" ? MAN : WOMAN;
  const skin = new THREE.MeshPhysicalMaterial({
    color: SKIN,
    roughness: 0.5,
    sheen: 0.6,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0xb9764a),
  });
  const top = new THREE.MeshStandardMaterial({ color: spec.colors.top, roughness: 0.82 });
  const bottoms = new THREE.MeshStandardMaterial({ color: spec.colors.bottoms, roughness: 0.75 });
  const stripe = new THREE.MeshStandardMaterial({ color: spec.colors.stripe, roughness: 0.6 });
  const hair = new THREE.MeshStandardMaterial({ color: HAIR, roughness: 0.95 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf3f5fa, roughness: 0.55 });
  const sole = new THREE.MeshStandardMaterial({ color: 0x2f7bff, roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0b0e15, roughness: 0.35, metalness: 0.6 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xf2b84b, roughness: 0.3, metalness: 0.85 });
  const lips = new THREE.MeshStandardMaterial({ color: spec.colors.lips, roughness: 0.45 });
  const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xf4f1ec, roughness: 0.3 });
  const iris = new THREE.MeshStandardMaterial({ color: 0x1a0e08, roughness: 0.2 });

  const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  const woman = kind === "woman";
  const root = new THREE.Group();
  root.scale.setScalar(spec.scale);

  const hips = new THREE.Group();
  hips.position.y = 0.95;
  root.add(hips);

  // ---- legs
  add(hips, lathe(spec.pelvis, 1, 0.7), bottoms);
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * spec.hipX, 0, 0);
    leg.rotation.z = side * 0.035;
    hips.add(leg);
    add(leg, lathe(spec.thigh, 1, 1.06), bottoms);
    const knee = new THREE.Group();
    knee.position.y = -0.44;
    knee.rotation.z = -side * 0.02;
    leg.add(knee);
    add(knee, lathe(spec.shin, 1, 1.05), bottoms);
    const ankleR = spec.shin[0][1];
    add(knee, new THREE.CylinderGeometry(ankleR + 0.003, ankleR + 0.003, 0.03, 24), bottoms, 0, -0.42, 0);
    add(knee, new THREE.CylinderGeometry(0.03, 0.03, 0.06, 20), skin, 0, -0.45, 0);
    // trainer
    const shoe = new THREE.Group();
    shoe.position.set(0, -0.51, 0.035);
    shoe.rotation.y = side * 0.16;
    shoe.scale.setScalar(woman ? 1.05 : 1.2);
    knee.add(shoe);
    add(shoe, ball(0.05, [0.92, 0.82, 2.35]), white, 0, 0.055, 0.015);
    add(shoe, ball(0.046, [0.9, 1.05, 1.1]), white, 0, 0.075, -0.045);
    add(shoe, ball(0.05, [0.98, 0.34, 2.45]), sole, 0, 0.02, 0.015);
  }

  // belt
  const beltR = spec.pelvis[4][1] + 0.004;
  add(hips, new THREE.CylinderGeometry(beltR, beltR, 0.03, 40).scale(1, 1, 0.7), dark, 0, 0.115, 0);
  add(hips, new THREE.BoxGeometry(0.04, 0.034, 0.008), gold, 0, 0.115, beltR * 0.7);

  // ---- torso
  const spine = new THREE.Group();
  hips.add(spine);
  add(spine, lathe(spec.top, 1, spec.topDepth), top);
  const chest: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    chest.push(add(spine, ball(spec.chest.r, spec.chest.s), top, side * spec.chest.x, spec.chest.y, spec.chest.z));
  }

  // neck and head
  add(spine, new THREE.CylinderGeometry(spec.neckR - 0.005, spec.neckR, 0.13, 24), skin, 0, 0.62, -0.004);
  const head = new THREE.Group();
  head.position.set(0, 0.665, 0);
  spine.add(head);
  const skull: [number, number, number] = woman ? [0.086, 0.108, 0.098] : [0.091, 0.112, 0.102];
  add(head, ball(1, skull), skin, 0, 0.115, 0.004);
  add(head, ball(1, woman ? [0.066, 0.066, 0.074] : [0.076, 0.072, 0.08]), skin, 0, 0.062, 0.02);
  for (const side of [-1, 1]) {
    add(head, ball(0.02, [0.5, 1, 0.75]), skin, side * (skull[0] - 0.002), 0.105, 0.0);
    // eyes
    add(head, ball(0.0125, [1.3, 0.72, 0.5]), eyeWhite, side * 0.034, 0.122, 0.091);
    add(head, ball(0.0068, [1, 1, 0.5]), iris, side * 0.034, 0.122, 0.097);
    const brow = add(head, new THREE.BoxGeometry(0.032, woman ? 0.0045 : 0.007, 0.008), hair, side * 0.035, 0.143, 0.093);
    brow.rotation.z = side * -0.12;
    brow.rotation.y = side * 0.3;
  }
  add(head, ball(0.013, [1.25, 1.35, 1]), skin, 0, 0.094, 0.104);
  add(head, ball(1, [woman ? 0.024 : 0.027, 0.0075, 0.012]), lips, 0, 0.062, 0.092);

  // hair
  const cap = new THREE.SphereGeometry(1, 36, 24, 0, Math.PI * 2, 0, woman ? 1.5 : 1.38);
  cap.rotateX(-0.42);
  cap.scale(skull[0] * 1.045, skull[1] * 1.045, skull[2] * 1.06);
  add(head, cap, hair, 0, 0.116, 0.002);
  if (woman) {
    add(head, new THREE.IcosahedronGeometry(0.088, 3), hair, 0, 0.262, -0.035);
    add(head, new THREE.TorusGeometry(0.04, 0.008, 10, 28).rotateX(Math.PI / 2), stripe, 0, 0.2, -0.022).rotation.x = -0.3;
    for (const side of [-1, 1]) {
      add(head, new THREE.TorusGeometry(0.016, 0.0028, 8, 24).rotateY(Math.PI / 2), gold, side * (skull[0] + 0.002), 0.072, 0.002);
    }
  } else {
    // short beard along the jaw
    const beard = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 1.75, 1.0);
    beard.scale(0.078, 0.076, 0.083);
    add(head, beard, hair, 0, 0.066, 0.019);
  }

  // ---- arms
  const arms: THREE.Group[] = [];
  const elbows: THREE.Group[] = [];
  const armPose: { z: number; elbowX: number; elbowZ: number }[] = [];
  for (const side of [-1, 1]) {
    const onHip = side === spec.hipHand;
    const pose = onHip
      ? { z: side * 0.62, elbowX: 0, elbowZ: -side * 1.62 }
      : { z: side * spec.armOut, elbowX: -0.3, elbowZ: -side * 0.12 };
    armPose.push(pose);
    const arm = new THREE.Group();
    arm.position.set(side * spec.shoulderX, 0.49, 0);
    arm.rotation.z = pose.z;
    spine.add(arm);
    add(arm, ball(1, spec.deltoid), top, 0, -0.012, 0);
    add(arm, lathe(spec.upperArm, 1, 1.14), skin);
    add(
      arm,
      lathe(
        [
          [-spec.sleeve, spec.sleeveR - 0.006],
          [-spec.sleeve / 2, spec.sleeveR - 0.002],
          [0, spec.sleeveR],
          [0.04, 0.03],
        ],
        1,
        1.12,
      ),
      top,
    );
    const elbow = new THREE.Group();
    elbow.position.y = -0.31;
    elbow.rotation.x = pose.elbowX;
    elbow.rotation.z = pose.elbowZ;
    arm.add(elbow);
    add(elbow, lathe(spec.forearm), skin);
    const wrist = spec.forearm[0][1];
    add(elbow, ball(1, [wrist * 0.8, 0.052, wrist * 1.35]), skin, 0, -0.315, 0.004);
    add(elbow, ball(0.011, [1, 2.2, 1]), skin, -side * 0.012, -0.3, 0.03).rotation.x = 0.5;
    if (side === -spec.hipHand) {
      add(elbow, new THREE.CylinderGeometry(wrist + 0.004, wrist + 0.004, 0.018, 24), dark, 0, -0.25, 0);
      add(elbow, new THREE.CylinderGeometry(0.016, 0.016, 0.008, 20).rotateZ(Math.PI / 2), woman ? gold : stripe, side * (wrist + 0.005), -0.25, 0);
    }
    arms.push(arm);
    elbows.push(elbow);
  }

  const joints: Joints = {
    hips,
    spine,
    head,
    arms: arms as [THREE.Group, THREE.Group],
    elbows: elbows as [THREE.Group, THREE.Group],
    chest,
    armPose,
  };
  return { root, joints, spec };
}

const PILLAR_COLORS = [0xf2b84b, 0xff7a66, 0xa48bff, 0x4fd1e8, 0xff7eb6, 0x4ade80];

function shadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(64, 64, 4, 64, 64, 64);
  gradient.addColorStop(0, "rgba(0,0,0,0.75)");
  gradient.addColorStop(0.55, "rgba(0,0,0,0.32)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export type HeroScene = {
  setKind(kind: FigureKind): void;
  turn(radians: number): void;
  dispose(): void;
};

export function createHeroScene(canvas: HTMLCanvasElement, options: { kind: FigureKind; still: boolean }): HeroScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(27, 1, 0.1, 30);
  camera.position.set(0, 1.1, 4.7);
  camera.lookAt(0, 0.93, 0);

  scene.add(new THREE.HemisphereLight(0xc6d6ff, 0x0a0f1c, 1.1));
  const key = new THREE.DirectionalLight(0xfff0de, 3.2);
  key.position.set(2.4, 3.4, 4);
  const fill = new THREE.DirectionalLight(0xa9c0ff, 1.1);
  fill.position.set(-3.2, 1.4, 3);
  const rimBlue = new THREE.DirectionalLight(0x2f7bff, 5);
  rimBlue.position.set(-3, 2.6, -3);
  const rimCyan = new THREE.DirectionalLight(0x4fd1e8, 2.6);
  rimCyan.position.set(3.2, 2, -3.4);
  scene.add(key, fill, rimBlue, rimCyan);

  // pedestal: one glowing arc per pillar
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 0.64, 0.05, 64),
    new THREE.MeshStandardMaterial({ color: 0x0f1728, roughness: 0.4, metalness: 0.5 }),
  );
  base.position.y = -0.026;
  scene.add(base);
  const ring = new THREE.Group();
  const arc = (Math.PI * 2) / 6;
  PILLAR_COLORS.forEach((color, i) => {
    const segment = new THREE.Mesh(
      new THREE.TorusGeometry(0.625, 0.009, 8, 40, arc - 0.14),
      new THREE.MeshBasicMaterial({ color }),
    );
    segment.rotation.set(Math.PI / 2, 0, i * arc);
    ring.add(segment);
  });
  ring.position.y = 0.004;
  scene.add(ring);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 40),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.003;
  scene.add(shadow);

  const turntable = new THREE.Group();
  scene.add(turntable);
  const figures = { man: buildFigure("man"), woman: buildFigure("woman") };
  turntable.add(figures.man.root, figures.woman.root);
  let kind = options.kind;
  const show = () => {
    figures.man.root.visible = kind === "man";
    figures.woman.root.visible = kind === "woman";
  };
  show();

  // ---- interaction
  let yaw = -0.4;
  let velocity = 0;
  let dragging = false;
  let lastX = 0;
  const look = { x: 0, y: 0 };

  const onDown = (event: PointerEvent) => {
    dragging = true;
    lastX = event.clientX;
    velocity = 0;
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = "grabbing";
  };
  const onMove = (event: PointerEvent) => {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    lastX = event.clientX;
    yaw += dx * 0.011;
    velocity = dx * 0.011;
    wake();
  };
  const onUp = (event: PointerEvent) => {
    dragging = false;
    canvas.style.cursor = "grab";
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  };
  const onLook = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    look.x = THREE.MathUtils.clamp((event.clientX - (rect.left + rect.width / 2)) / (window.innerWidth / 2), -1, 1);
    look.y = THREE.MathUtils.clamp((event.clientY - (rect.top + rect.height * 0.2)) / (window.innerHeight / 2), -1, 1);
  };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  window.addEventListener("pointermove", onLook, { passive: true });

  const resize = () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // keep the whole figure in view on narrow canvases
    camera.position.z = camera.aspect < 0.7 ? 4.7 * (0.7 / camera.aspect) : 4.7;
    camera.updateProjectionMatrix();
    wake();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);

  let visible = true;
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
  });
  intersection.observe(canvas);
  const onVisibility = () => wake();
  document.addEventListener("visibilitychange", onVisibility);

  const clock = new THREE.Clock();
  let frame = 0;
  let headYaw = 0;
  let headPitch = 0;
  let disposed = false;

  const render = () => {
    frame = 0;
    if (disposed) return;
    const t = options.still ? 0 : clock.getElapsedTime();
    if (!dragging) {
      yaw += velocity;
      velocity *= 0.93;
      if (Math.abs(velocity) < 0.0002) velocity = 0;
    }
    turntable.rotation.y = yaw;
    ring.rotation.y = t * 0.12;

    const { joints } = figures[kind];
    const breath = Math.sin(t * 1.5);
    const sway = Math.sin(t * 0.7);
    joints.hips.position.y = 0.95 + breath * 0.003;
    joints.hips.rotation.z = sway * 0.018;
    joints.hips.rotation.y = sway * 0.03;
    joints.spine.rotation.z = -sway * 0.026;
    joints.spine.rotation.x = breath * 0.008;
    joints.spine.scale.set(1 + breath * 0.008, 1, 1 + breath * 0.022);
    joints.arms.forEach((arm, i) => {
      const pose = joints.armPose[i];
      const free = pose.elbowX !== 0;
      arm.rotation.x = free ? Math.sin(t * 0.7 + i * Math.PI) * 0.045 : 0.1;
      arm.rotation.z = pose.z + (free ? 0 : breath * 0.012);
      joints.elbows[i].rotation.x = pose.elbowX + (free ? Math.sin(t * 0.7 + 0.6) * 0.04 : 0);
    });
    // the head follows the pointer while the figure faces the viewer
    const facing = Math.max(0, Math.cos(yaw));
    const wantYaw = options.still ? 0 : (look.x * 0.7 - Math.sin(yaw) * 0.35) * facing;
    const wantPitch = options.still ? 0 : look.y * 0.22 * facing;
    headYaw += (THREE.MathUtils.clamp(wantYaw, -0.65, 0.65) - headYaw) * 0.08;
    headPitch += (wantPitch - headPitch) * 0.08;
    joints.head.rotation.set(headPitch, headYaw + sway * 0.02, 0);

    renderer.render(scene, camera);
    if (!options.still || dragging || velocity !== 0) wake();
  };
  function wake() {
    if (frame || disposed || !visible || document.hidden) return;
    frame = requestAnimationFrame(render);
  }
  resize();

  return {
    setKind(next) {
      kind = next;
      show();
      wake();
    },
    turn(radians) {
      velocity = 0;
      yaw += radians;
      wake();
    },
    dispose() {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onLook);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material: THREE.Material & { map?: THREE.Texture | null }) => {
            material.map?.dispose();
            material.dispose();
          });
        }
      });
      renderer.dispose();
    },
  };
}
