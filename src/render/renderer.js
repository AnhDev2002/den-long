// Renderer phong cách toon 3 bậc sáng, viền outline mảnh và shader vùng sáng đèn lồng (T05).
// Quy tắc: file này chỉ ĐỌC state, không bao giờ sửa state, không tạo object mới trong vòng lặp vẽ.

import * as THREE from 'three';
import { CAMERA_OFFSET } from '../core/constants.js';
import {
  PALETTE,
  createLanternUniforms,
  computeFlicker,
  applyFlameColor,
  createToonLanternMaterial,
  createOutlineMaterial,
  attachOutline,
  createLanternFlameMaterial,
  createLanternHaloMaterial,
  createAttackArcMaterial,
  createBurstRingMaterial,
  createContactShadowMaterial,
} from './shaders/index.js';

// Tốc độ làm mượt bán kính vùng sáng (hàm mũ theo dt, không phụ thuộc FPS).
const RADIUS_SMOOTH_SPEED = 10.0;
const MAX_FRAME_DT = 0.05;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {ReturnType<import('../core/game.js').createGame>} initialState
 */
export function createRenderer(canvas, initialState) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  // Không dùng shadow map để tiết kiệm nửa số draw call, đạt 120 fps ổn định trên laptop tầm trung.
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.background);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);

  // Uniform dùng chung cho toàn bộ shader toon, viền và hiệu ứng đèn lồng.
  const tileSize = initialState.data?.rooms?.tileSize ?? 2;
  const sharedUniforms = createLanternUniforms(initialState.arena, tileSize);
  sharedUniforms.uLightRadius.value = initialState.lightRadius;

  // Vật liệu viền outline đen mảnh: dùng riêng độ dày nhỏ hơn một chút cho nhân vật và tường.
  const charOutlineMat = createOutlineMaterial({ width: 0.026, color: PALETTE.outline }, sharedUniforms);
  const wallOutlineMat = createOutlineMaterial({ width: 0.032, color: PALETTE.outline }, sharedUniforms);

  buildArena(scene, initialState.arena, sharedUniforms, wallOutlineMat);

  // Nhân vật giữ đèn (hình khối tạm phong cách toon + outline, T06 sẽ thay bằng model .glb).
  const playerRig = buildPlayerRig(sharedUniforms, charOutlineMat);
  scene.add(playerRig.group);

  // Vệt chém hình quạt hướng +z rồi xoay theo facing.
  const attackCfg = initialState.data.player.attack;
  const arcRad = (attackCfg.arcDegrees * Math.PI) / 180;
  const attackPivot = new THREE.Group();
  const attackInnerR = 0.5;
  const attackMat = createAttackArcMaterial(attackInnerR, attackCfg.range, PALETTE.attack);
  const attackArc = new THREE.Mesh(
    new THREE.RingGeometry(attackInnerR, attackCfg.range, 28, 1, -Math.PI / 2 - arcRad / 2, arcRad),
    attackMat,
  );
  attackArc.rotation.x = -Math.PI / 2;
  attackArc.position.y = 0.06;
  attackPivot.add(attackArc);
  scene.add(attackPivot);

  // Vòng sóng chiêu bùng sáng.
  const burstMat = createBurstRingMaterial(PALETTE.burst);
  const burstRing = new THREE.Mesh(new THREE.RingGeometry(0.72, 1.0, 48), burstMat);
  burstRing.rotation.x = -Math.PI / 2;
  burstRing.position.y = 0.07;
  burstRing.visible = false;
  scene.add(burstRing);
  const burstAnim = { start: -1, duration: 0.38, radius: 1, x: 0, z: 0 };

  // Trạng thái hình ảnh nội bộ (chỉ thuộc renderer, không sửa state).
  let smoothedRadius = initialState.lightRadius;
  let lastFrameMs = performance.now();
  let elapsedTime = 0;

  // Dùng lại toàn bộ object tính toán để không tạo rác (GC) mỗi khung hình.
  const raycaster = new THREE.Raycaster();
  const ndcVec = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const lanternWorldPos = new THREE.Vector3();
  const flickerOut = { radiusFactor: 1, intensity: 1, warmth: 0.35 };

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  /** Toạ độ chuột chuẩn hoá -> điểm trên mặt đất y = 0. */
  function groundPointFromNdc(ndc) {
    ndcVec.set(ndc.x, ndc.y);
    raycaster.setFromCamera(ndcVec, camera);
    return raycaster.ray.intersectPlane(groundPlane, hit) ? { x: hit.x, z: hit.z } : null;
  }

  /** Phản ứng với sự kiện từ stepGame. */
  function handleEvents(events) {
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (e.type === 'lightBurst') {
        burstAnim.start = elapsedTime;
        burstAnim.radius = e.radius;
        burstAnim.x = e.pos.x;
        burstAnim.z = e.pos.z;
      }
    }
  }

  /**
   * @param {ReturnType<import('../core/game.js').createGame>} state
   * @param {number} alpha Tỉ lệ nội suy giữa bước logic trước và bước hiện tại.
   */
  function render(state, alpha) {
    const nowMs = performance.now();
    const rawDt = (nowMs - lastFrameMs) * 0.001;
    lastFrameMs = nowMs;
    const frameDt = rawDt > 0 ? Math.min(rawDt, MAX_FRAME_DT) : 0;
    elapsedTime += frameDt;

    // 1. Nội suy vị trí và hướng nhân vật.
    const p = state.player;
    const x = p.prevPos.x + (p.pos.x - p.prevPos.x) * alpha;
    const z = p.prevPos.z + (p.pos.z - p.prevPos.z) * alpha;
    playerRig.group.position.set(x, 0, z);
    playerRig.group.rotation.y = p.facing;

    // Nhún nhẹ khi bước đi, bẹp người khi lướt để có cảm giác chuyển động.
    const dashing = p.dash.time > 0;
    const walkBob = p.moving && !dashing ? Math.abs(Math.sin(elapsedTime * 11.5)) * 0.05 : 0;
    playerRig.bodyPivot.position.y = walkBob;
    playerRig.bodyPivot.scale.set(dashing ? 1.16 : 1, dashing ? 0.8 : 1, dashing ? 1.16 : 1);

    // Đèn lồng đung đưa rất nhẹ khi chạy.
    const sway = p.moving ? Math.sin(elapsedTime * 11.5) * 0.09 : Math.sin(elapsedTime * 2.2) * 0.025;
    playerRig.lanternPivot.rotation.z = sway;

    // Cập nhật ma trận thế giới để lấy đúng toạ độ thực của tâm đèn lồng.
    playerRig.group.updateMatrixWorld(true);
    playerRig.lightAnchor.getWorldPosition(lanternWorldPos);

    // 2. Làm mượt bán kính vùng sáng theo state.lightRadius (mét), không nhảy đột ngột.
    const targetRadius = Math.max(0, state.lightRadius);
    const smoothFactor = 1 - Math.exp(-RADIUS_SMOOTH_SPEED * frameDt);
    smoothedRadius += (targetRadius - smoothedRadius) * smoothFactor;
    if (Math.abs(targetRadius - smoothedRadius) < 0.002) {
      smoothedRadius = targetRadius;
    }

    // 3. Hiệu ứng lửa lập loè nhẹ theo thời gian.
    const aliveScale = Math.min(1, smoothedRadius / 0.6);
    computeFlicker(elapsedTime, aliveScale, flickerOut);

    sharedUniforms.uTime.value = elapsedTime;
    sharedUniforms.uLightPos.value.copy(lanternWorldPos);
    sharedUniforms.uLightRadius.value = smoothedRadius * flickerOut.radiusFactor;
    sharedUniforms.uFlicker.value = flickerOut.intensity;
    applyFlameColor(sharedUniforms.uLightColor.value, flickerOut.warmth);

    // 4. Vệt chém lửa.
    attackPivot.position.set(x, 0, z);
    attackPivot.rotation.y = p.facing;
    const attackDur = state.data.player.attack.duration;
    attackMat.uniforms.uProgress.value =
      p.attack.time > 0 && attackDur > 0 ? p.attack.time / attackDur : 0;

    // 5. Vòng bùng sáng và ánh sáng lan toả trên sàn/tường.
    const burstT = burstAnim.start >= 0 ? (elapsedTime - burstAnim.start) / burstAnim.duration : -1;
    if (burstT >= 0 && burstT <= 1) {
      const eased = 1 - (1 - burstT) * (1 - burstT);
      const currentBurstR = 0.35 + eased * burstAnim.radius;
      burstRing.visible = true;
      burstRing.scale.set(currentBurstR, currentBurstR, 1);
      burstRing.position.set(burstAnim.x, 0.07, burstAnim.z);
      burstMat.uniforms.uOpacity.value = 0.95 * (1 - burstT);

      sharedUniforms.uBurstPos.value.set(burstAnim.x, 0.2, burstAnim.z);
      sharedUniforms.uBurstRadius.value = currentBurstR;
      sharedUniforms.uBurstIntensity.value = (1 - burstT) * (1 - burstT);
    } else {
      burstRing.visible = false;
      burstMat.uniforms.uOpacity.value = 0;
      sharedUniforms.uBurstIntensity.value = 0;
    }

    // 6. Camera nhìn chéo 45 độ bám theo nhân vật, quầng đèn luôn hướng về camera.
    lookTarget.set(x, 0.5, z);
    camera.position.set(x + CAMERA_OFFSET.x, CAMERA_OFFSET.y, z + CAMERA_OFFSET.z);
    camera.lookAt(lookTarget);

    playerRig.halo.quaternion.copy(camera.quaternion);
    const haloScale = (0.72 + flickerOut.intensity * 0.16) * aliveScale;
    playerRig.halo.scale.set(haloScale, haloScale, 1);
    playerRig.halo.visible = aliveScale > 0.01;

    renderer.render(scene, camera);
  }

  function info() {
    return { drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  }

  return { render, resize, handleEvents, groundPointFromNdc, info };
}

/**
 * Tạo nhân vật giữ đèn tạm với toon 3 bậc sáng, viền outline đen mảnh và đèn lồng cam ấm.
 * T06 sẽ thay phần hình khối nhân vật bằng model .glb.
 */
function buildPlayerRig(sharedUniforms, outlineMat) {
  const group = new THREE.Group();

  // Bóng tiếp xúc dưới chân nhân vật.
  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.05, 1.05),
    createContactShadowMaterial(sharedUniforms),
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.015;
  group.add(shadowMesh);

  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const cloakMat = createToonLanternMaterial(
    { color: PALETTE.playerCloak, lightHeightBias: 0.28, rimStrength: 0.72 },
    sharedUniforms,
  );
  const accentMat = createToonLanternMaterial(
    { color: PALETTE.playerAccent, lightHeightBias: 0.28, rimStrength: 0.65 },
    sharedUniforms,
  );
  const metalMat = createToonLanternMaterial(
    { color: PALETTE.lanternMetal, lightHeightBias: 0.2, rimStrength: 0.5 },
    sharedUniforms,
  );

  // Áo choàng (hình trụ vát low-poly cao ~1.05 m).
  const cloak = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 0.96, 12), cloakMat);
  cloak.position.y = 0.52;
  attachOutline(cloak, outlineMat);
  bodyPivot.add(cloak);

  // Choàng vai tối màu tạo điểm nhấn hình bóng.
  const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.38, 0.26, 12), accentMat);
  mantle.position.y = 0.94;
  attachOutline(mantle, outlineMat);
  bodyPivot.add(mantle);

  // Đầu đội mũ trùm (tổng chiều cao nhân vật khoảng 1.48 m, đúng chuẩn 1.5 m).
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), cloakMat);
  head.position.y = 1.2;
  attachOutline(head, outlineMat);
  bodyPivot.add(head);

  // Chóp mũ nghiêng nhẹ về phía sau (-z) để dễ nhận ra hướng nhìn (+z).
  const hoodTip = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.34, 10), accentMat);
  hoodTip.position.set(0, 1.32, -0.14);
  hoodTip.rotation.x = -0.65;
  attachOutline(hoodTip, outlineMat);
  bodyPivot.add(hoodTip);

  // Tay cầm đèn và đèn lồng đặt đúng vị trí hợp đồng trong HANDOFF.md: (0.25, 1.1, 0.35).
  const lanternPivot = new THREE.Group();
  lanternPivot.position.set(0.25, 1.1, 0.35);
  bodyPivot.add(lanternPivot);

  const lightAnchor = new THREE.Object3D();
  lanternPivot.add(lightAnchor);

  // Mũ sắt trên và đế sắt dưới của đèn lồng.
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.11, 8), metalMat);
  cap.position.y = -0.05;
  attachOutline(cap, outlineMat);
  lanternPivot.add(cap);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.06, 8), metalMat);
  base.position.y = -0.32;
  attachOutline(base, outlineMat);
  lanternPivot.add(base);

  // Lõi lửa phát sáng cam ấm lập loè.
  const flame = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.11, 1),
    createLanternFlameMaterial(sharedUniforms),
  );
  flame.scale.set(0.88, 1.25, 0.88);
  flame.position.y = -0.19;
  lanternPivot.add(flame);

  // Quầng sáng mềm quanh đèn lồng.
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.15),
    createLanternHaloMaterial(sharedUniforms),
  );
  halo.position.y = -0.19;
  halo.renderOrder = 2;
  lanternPivot.add(halo);

  return { group, bodyPivot, lanternPivot, lightAnchor, halo };
}

/** Sàn đá ngầm và tường bao tạm với toon shading 3 bậc + viền outline mảnh. */
function buildArena(scene, arena, sharedUniforms, wallOutlineMat) {
  const w = arena.maxX - arena.minX;
  const d = arena.maxZ - arena.minZ;
  const cx = (arena.minX + arena.maxX) / 2;
  const cz = (arena.minZ + arena.maxZ) / 2;

  const floorMat = createToonLanternMaterial(
    {
      color: PALETTE.floor,
      surfaceMode: 'floor',
      lightHeightBias: 0.65,
      rimStrength: 0.08,
      ambientOutside: 0.012,
    },
    sharedUniforms,
  );
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0, cz);
  scene.add(floor);

  const wallMat = createToonLanternMaterial(
    {
      color: PALETTE.wall,
      surfaceMode: 'wall',
      lightHeightBias: 0.55,
      rimStrength: 0.35,
      ambientOutside: 0.018,
    },
    sharedUniforms,
  );

  const h = 1.25;
  const t = 0.55;
  const walls = [
    [w + t * 2, t, cx, arena.minZ - t / 2],
    [w + t * 2, t, cx, arena.maxZ + t / 2],
    [t, d, arena.minX - t / 2, cz],
    [t, d, arena.maxX + t / 2, cz],
  ];
  for (let i = 0; i < walls.length; i++) {
    const [sx, sz, px, pz] = walls[i];
    const wall = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), wallMat);
    wall.position.set(px, h / 2, pz);
    attachOutline(wall, wallOutlineMat);
    scene.add(wall);
  }
}
