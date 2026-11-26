// Renderer phong cách toon 3 bậc sáng, viền outline mảnh, shader vùng sáng đèn lồng (T05),
// mô hình người giữ đèn kèm Hỏa Trảm 2 chiều trái/phải + Ảnh Bộ kéo bóng mờ + rung camera (anim-dep-hon).
// Quy tắc: file này chỉ ĐỌC state, không bao giờ sửa state, không tạo object mới trong vòng lặp vẽ.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { CAMERA_OFFSET } from '../core/constants.js';
import { createEnemyRenderer } from './enemies.js';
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
  createAfterimageMaterial,
  createBurstRingMaterial,
  createContactShadowMaterial,
} from './shaders/index.js';

// Tốc độ làm mượt bán kính vùng sáng (hàm mũ theo dt, không phụ thuộc FPS).
const RADIUS_SMOOTH_SPEED = 10.0;
const MAX_FRAME_DT = 0.05;
const DASH_GHOST_COUNT = 5;

// Đường dẫn model nhân vật người giữ đèn nén Draco (.glb).
const KEEPER_MODEL_URL = new URL('../../assets/models/player/keeper.glb', import.meta.url).href;

// Toạ độ tâm đèn lồng mặc định theo tay phải nhân vật (cao ~1.02m, đưa ra trước +z ~0.38m).
const DEFAULT_LANTERN_OFFSET = Object.freeze({ x: -0.3, y: 1.02, z: 0.38 });

// Tập tên clip dùng một lần (không lặp vô hạn).
const ONE_SHOT_CLIPS = new Set(['attack', 'attack_alt', 'dash', 'hit', 'death']);

// Dùng chung một bộ giải mã Draco cho toàn phiên làm việc.
let sharedGltfLoader = null;
function getGltfLoader() {
  if (!sharedGltfLoader) {
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(import.meta.env.BASE_URL + 'draco/');
    sharedGltfLoader = new GLTFLoader();
    sharedGltfLoader.setDRACOLoader(dracoLoader);
  }
  return sharedGltfLoader;
}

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

  // Vật liệu viền outline đen mảnh cho nhân vật, khung sắt đèn lồng và tường đá.
  const charOutlineMat = createOutlineMaterial({ width: 0.022, color: PALETTE.outline }, sharedUniforms);
  const cageOutlineMat = createOutlineMaterial({ width: 0.012, color: PALETTE.outline }, sharedUniforms);
  const wallOutlineMat = createOutlineMaterial({ width: 0.032, color: PALETTE.outline }, sharedUniforms);

  const arenaRig = buildArena(scene, initialState.arena, sharedUniforms, wallOutlineMat);

  // Trạng thái rung camera nhẹ (dùng cho Thôn Đăng Ma đập đất, Bạo Ảnh nổ, Bùng sáng).
  const camShake = { timer: 0, duration: 0.3, amp: 0 };
  function triggerCameraShake(amp, duration) {
    if (amp >= camShake.amp * (camShake.timer / Math.max(0.01, camShake.duration))) {
      camShake.amp = amp;
      camShake.duration = duration;
      camShake.timer = duration;
    }
  }

  // Nhân vật người giữ đèn (nạp model keeper.glb nén Draco + pool 5 vệt bóng mờ Ảnh Bộ).
  const playerRig = buildPlayerRig(scene, sharedUniforms, charOutlineMat, cageOutlineMat);
  scene.add(playerRig.group);

  // Hệ thống vẽ quái, Thôn Đăng Ma, Trụ Hắc Ám, đạn, ô lửa, khói tan biến và hiệu ứng sự kiện.
  const enemyRenderer = createEnemyRenderer(scene, sharedUniforms, getGltfLoader(), triggerCameraShake);

  // Vệt lửa Hỏa Trảm uốn cong 3D theo đường chém trái/phải xen kẽ (chuẩn hoá theo bán kính 1.0 rồi scale theo range).
  const attackCfg = initialState.data.player.attack;
  const halfSpan = ((attackCfg.arcDegrees * Math.PI) / 180) * 0.62;
  const attackPivot = new THREE.Group();
  const unitInnerR = 0.24;
  const unitOuterR = 1.04;
  const attackMat = createAttackArcMaterial(unitInnerR, unitOuterR, halfSpan, PALETTE.attack, sharedUniforms);
  const attackArc = new THREE.Mesh(
    new THREE.RingGeometry(unitInnerR, unitOuterR, 52, 5, -Math.PI / 2 - halfSpan, halfSpan * 2),
    attackMat,
  );
  attackArc.rotation.x = -Math.PI / 2;
  attackArc.position.y = 0.04;
  attackArc.renderOrder = 3;
  attackPivot.add(attackArc);
  attackPivot.visible = false;
  scene.add(attackPivot);

  // Vệt ánh lửa sượt sát mặt sàn đồng bộ cùng nhát chém để đọc rõ tầm đánh 1,8 m.
  const floorSlashMat = createAttackArcMaterial(0.32, 1.0, halfSpan * 0.92, 0xff7b24, sharedUniforms);
  const floorSlashArc = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 1.0, 40, 2, -Math.PI / 2 - halfSpan * 0.92, halfSpan * 1.84),
    floorSlashMat,
  );
  floorSlashArc.rotation.x = -Math.PI / 2;
  floorSlashArc.scale.set(1, 1, 0.08);
  floorSlashArc.position.y = 0.03;
  floorSlashArc.renderOrder = 2;
  attackPivot.add(floorSlashArc);

  const slashAnim = {
    active: false,
    age: 0,
    // Cả vệt lửa uốn lượn gói gọn trong 0.26s (< 0.35s hồi đòn), quét chính trong 0.12s đầu!
    duration: 0.26,
    direction: 1.0,
    range: attackCfg.range,
  };

  // Vòng sóng chiêu bùng sáng.
  const burstMat = createBurstRingMaterial(PALETTE.burst);
  const burstRing = new THREE.Mesh(new THREE.RingGeometry(0.72, 1.0, 48), burstMat);
  burstRing.rotation.x = -Math.PI / 2;
  burstRing.position.y = 0.07;
  burstRing.visible = false;
  scene.add(burstRing);
  const burstAnim = { start: -1, duration: 0.38, radius: 1, x: 0, z: 0 };

  // Trạng thái hình ảnh nội bộ (chỉ thuộc renderer, không bao giờ sửa state).
  let smoothedRadius = initialState.lightRadius;
  let lastFrameMs = performance.now();
  let elapsedTime = 0;
  let prevLightValue = initialState.light.value;
  let burstSpentThisFrame = false;

  // Dùng lại toàn bộ object tính toán để không tạo rác (GC) mỗi khung hình.
  const raycaster = new THREE.Raycaster();
  const ndcVec = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const lanternWorldPos = new THREE.Vector3();
  const effectiveLightPos = new THREE.Vector3();
  const toCamVec = new THREE.Vector3();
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
        burstSpentThisFrame = true;
      } else if (e.type === 'attack') {
        // Đảo xen kẽ 2 biến thể chém phải -> trái (+1) và trái -> phải (-1).
        playerRig.slashVariant = 1 - playerRig.slashVariant;
        playerRig.pendingAttackRestart = true;

        slashAnim.active = true;
        slashAnim.age = 0;
        slashAnim.direction = playerRig.slashVariant === 0 ? 1.0 : -1.0;
        slashAnim.range = e.range || attackCfg.range;
      } else if (e.type === 'dash') {
        playerRig.pendingDashRestart = true;
        if (e.dir) {
          playerRig.dashYaw = Math.atan2(e.dir.x, e.dir.z);
          playerRig.hasDashYaw = true;
        } else {
          playerRig.hasDashYaw = false;
        }
        playerRig.ghostEmitTimer = 0;
      }
    }
    enemyRenderer.handleEvents(events, slashAnim.direction);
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
    // Khi đang lướt Ảnh Bộ (0.15s), xoay thân về hướng lướt để nghiêng và kéo giãn đúng phương chuyển động.
    const activeYaw = p.dash.time > 0 && playerRig.hasDashYaw ? playerRig.dashYaw : p.facing;
    playerRig.group.rotation.y = activeYaw;

    // Nhận biết mất ánh sáng do trúng đòn (không phải do tự dùng chiêu lightBurst) để bật animation hit.
    const curLightVal = state.light.value;
    if (curLightVal < prevLightValue - 0.5 && !burstSpentThisFrame && state.status === 'playing') {
      playerRig.hitHoldTimer = 0.25;
      playerRig.pendingHitRestart = true;
    } else if (curLightVal > prevLightValue + 1.0) {
      playerRig.hitHoldTimer = 0;
    }
    prevLightValue = curLightVal;
    burstSpentThisFrame = false;

    // 2. Chọn và cập nhật animation + co giãn (squash & stretch) + vệt bóng mờ Ảnh Bộ.
    updatePlayerAnimation(playerRig, state, frameDt, x, z);
    updateDashAfterimages(playerRig, frameDt);

    // Nhấp nháy riêng phần THÂN nhân vật khi miễn sát thương sau khi trúng đòn; lõi lửa đèn lồng luôn hiện!
    const bodyVisible =
      !(p.invulnerable > 0 && p.dash.time <= 0 && state.status === 'playing') ||
      Math.sin(elapsedTime * 38.0) > -0.25;
    for (let i = 0; i < playerRig.bodyBlinkMeshes.length; i++) {
      playerRig.bodyBlinkMeshes[i].visible = bodyVisible;
    }

    // Cập nhật ma trận thế giới để lấy đúng toạ độ thực của tâm đèn lồng.
    playerRig.group.updateMatrixWorld(true);
    const activeAnchor = playerRig.lanternBone || playerRig.fallbackAnchor;
    activeAnchor.getWorldPosition(lanternWorldPos);

    // Giữ độ cao nguồn sáng tối thiểu để góc chiếu toon 3 bậc trên tường/sàn luôn rõ nét.
    effectiveLightPos.set(lanternWorldPos.x, Math.max(0.68, lanternWorldPos.y), lanternWorldPos.z);

    // 3. Làm mượt bán kính vùng sáng theo state.lightRadius (mét), không nhảy đột ngột.
    const targetRadius = Math.max(0, state.lightRadius);
    const smoothFactor = 1 - Math.exp(-RADIUS_SMOOTH_SPEED * frameDt);
    smoothedRadius += (targetRadius - smoothedRadius) * smoothFactor;
    if (Math.abs(targetRadius - smoothedRadius) < 0.002) {
      smoothedRadius = targetRadius;
    }

    // 4. Hiệu ứng lửa lập loè nhẹ theo thời gian.
    const aliveScale = Math.min(1, smoothedRadius / 0.6);
    computeFlicker(elapsedTime, aliveScale, flickerOut);

    sharedUniforms.uTime.value = elapsedTime;
    sharedUniforms.uLightPos.value.copy(effectiveLightPos);
    sharedUniforms.uLightRadius.value = smoothedRadius * flickerOut.radiusFactor;
    sharedUniforms.uFlicker.value = flickerOut.intensity;
    applyFlameColor(sharedUniforms.uLightColor.value, flickerOut.warmth);
    syncArenaBounds(arenaRig, state.arena, sharedUniforms);

    // Cập nhật quái, Boss, đạn, ô lửa, khói tan biến và hiệu ứng sau khi uLightPos đã cập nhật.
    enemyRenderer.update(state, alpha, frameDt, elapsedTime);

    // 5. Vệt lửa Hỏa Trảm uốn cong theo chiều chém trái/phải.
    if (slashAnim.active) {
      slashAnim.age += frameDt;
      const swingDur = Math.min(0.27, (state.data?.player?.attack?.cooldown ?? 0.35) * 0.80);
      const phase = slashAnim.age / Math.max(0.16, swingDur);
      if (phase >= 1) {
        slashAnim.active = false;
        attackPivot.visible = false;
        attackMat.uniforms.uSwingPhase.value = 0;
        floorSlashMat.uniforms.uSwingPhase.value = 0;
      } else {
        attackPivot.visible = true;
        attackPivot.position.set(x, 0, z);
        attackPivot.rotation.y = p.facing;
        const rScale = state.data?.player?.attack?.range ?? slashAnim.range;
        attackPivot.scale.set(rScale, 1, rScale);

        attackMat.uniforms.uDirection.value = slashAnim.direction;
        attackMat.uniforms.uSwingPhase.value = phase;
        floorSlashMat.uniforms.uDirection.value = slashAnim.direction;
        floorSlashMat.uniforms.uSwingPhase.value = phase;
      }
    } else {
      attackPivot.visible = false;
    }

    // 6. Vòng bùng sáng và ánh sáng lan toả trên sàn/tường (làm mờ vòng nếu Boss đang gồng đập đất).
    const burstT = burstAnim.start >= 0 ? (elapsedTime - burstAnim.start) / burstAnim.duration : -1;
    if (burstT >= 0 && burstT <= 1) {
      const eased = 1 - (1 - burstT) * (1 - burstT);
      const currentBurstR = 0.35 + eased * burstAnim.radius;
      const ringDim = enemyRenderer.isBossWindingUp() ? 0.20 : 1.0;
      burstRing.visible = true;
      burstRing.scale.set(currentBurstR, currentBurstR, 1);
      burstRing.position.set(burstAnim.x, 0.07, burstAnim.z);
      burstMat.uniforms.uOpacity.value = 0.95 * (1 - burstT) * ringDim;

      sharedUniforms.uBurstPos.value.set(burstAnim.x, 0.2, burstAnim.z);
      sharedUniforms.uBurstRadius.value = currentBurstR;
      sharedUniforms.uBurstIntensity.value = (1 - burstT) * (1 - burstT);
    } else {
      burstRing.visible = false;
      burstMat.uniforms.uOpacity.value = 0;
      sharedUniforms.uBurstIntensity.value = 0;
    }

    // 7. Camera nhìn chéo 45 độ bám theo nhân vật + rung nhẹ tắt dần khi Boss đập đất / nổ.
    let shakeX = 0;
    let shakeY = 0;
    let shakeZ = 0;
    if (camShake.timer > 0) {
      camShake.timer = Math.max(0, camShake.timer - frameDt);
      const decay = camShake.timer / Math.max(0.01, camShake.duration);
      const curAmp = camShake.amp * decay * decay;
      shakeX = Math.sin(elapsedTime * 52.0) * curAmp;
      shakeY = Math.cos(elapsedTime * 67.0) * curAmp * 0.75;
      shakeZ = Math.sin(elapsedTime * 43.0 + 1.4) * curAmp;
    }

    lookTarget.set(x + shakeX * 0.6, 0.5 + shakeY * 0.5, z + shakeZ * 0.6);
    camera.position.set(
      x + CAMERA_OFFSET.x + shakeX,
      CAMERA_OFFSET.y + shakeY,
      z + CAMERA_OFFSET.z + shakeZ,
    );
    camera.lookAt(lookTarget);

    // Đặt quầng sáng ngay tại lõi lửa đèn lồng và nhích nhẹ về phía camera để khung sắt không che khuất.
    toCamVec.subVectors(camera.position, lanternWorldPos).normalize();
    playerRig.halo.position.copy(lanternWorldPos).addScaledVector(toCamVec, 0.22);
    playerRig.halo.quaternion.copy(camera.quaternion);
    const haloScale = (1.08 + flickerOut.intensity * 0.24) * aliveScale;
    playerRig.halo.scale.set(haloScale, haloScale, 1);
    playerRig.halo.visible = aliveScale > 0.01;

    // Ẩn nhẹ bóng tiếp xúc khi đèn đã tắt hoàn toàn.
    playerRig.shadowMesh.visible = aliveScale > 0.01;

    renderer.render(scene, camera);
  }

  function info() {
    return { drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  }

  return { render, resize, handleEvents, groundPointFromNdc, info, scene, sharedUniforms };
}

/**
 * Khởi tạo cụm nhân vật người giữ đèn, nạp keeper.glb nén Draco và chuẩn bị pool bóng mờ Ảnh Bộ.
 */
function buildPlayerRig(scene, sharedUniforms, charOutlineMat, cageOutlineMat) {
  const group = new THREE.Group();
  const motionPivot = new THREE.Group();
  group.add(motionPivot);

  // Bóng tiếp xúc mềm dưới chân nhân vật.
  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.08, 1.08),
    createContactShadowMaterial(sharedUniforms),
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.015;
  group.add(shadowMesh);

  // Neo tâm đèn dự phòng đúng vị trí tay phải trước khi file .glb giải mã xong.
  const fallbackAnchor = new THREE.Object3D();
  fallbackAnchor.position.set(
    DEFAULT_LANTERN_OFFSET.x,
    DEFAULT_LANTERN_OFFSET.y,
    DEFAULT_LANTERN_OFFSET.z,
  );
  motionPivot.add(fallbackAnchor);

  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 1.45),
    createLanternHaloMaterial(sharedUniforms),
  );
  halo.renderOrder = 3;
  scene.add(halo);

  // Pool 5 vệt bóng mờ phía sau khi lướt Ảnh Bộ (0 draw call khi ẩn).
  const dashGhosts = [];
  for (let i = 0; i < DASH_GHOST_COUNT; i++) {
    const ghostGroup = new THREE.Group();
    ghostGroup.visible = false;
    ghostGroup.renderOrder = 2;
    scene.add(ghostGroup);
    dashGhosts.push({
      group: ghostGroup,
      mat: createAfterimageMaterial(),
      active: false,
      age: 0,
      life: 0.22,
    });
  }

  const cloakMat = createToonLanternMaterial(
    { color: PALETTE.playerCloak, lightHeightBias: 0.28, rimStrength: 0.78 },
    sharedUniforms,
  );
  const mantleMat = createToonLanternMaterial(
    { color: PALETTE.playerAccent, lightHeightBias: 0.28, rimStrength: 0.68 },
    sharedUniforms,
  );
  const trimMat = createToonLanternMaterial(
    { color: PALETTE.playerTrim, lightHeightBias: 0.28, rimStrength: 0.52 },
    sharedUniforms,
  );
  const cageMat = createToonLanternMaterial(
    { color: PALETTE.lanternMetal, lightHeightBias: 0.22, rimStrength: 0.72 },
    sharedUniforms,
  );
  const eyeMat = createToonLanternMaterial(
    {
      color: 0xffe29a,
      emissive: PALETTE.lanternCore,
      emissiveIntensity: 0.95,
      lightHeightBias: 0.2,
      rimStrength: 0.2,
    },
    sharedUniforms,
  );
  const flameMat = createLanternFlameMaterial(sharedUniforms);

  const rig = {
    group,
    motionPivot,
    shadowMesh,
    fallbackAnchor,
    lanternBone: null,
    bodyBlinkMeshes: [],
    halo,
    dashGhosts,
    ghostCursor: 0,
    ghostEmitTimer: 0,
    dashYaw: 0,
    hasDashYaw: false,
    dashLandingTimer: 0,
    wasDashing: false,
    slashVariant: 1, // Đảo ngay từ nhát đầu tiên thành 0 ('attack' phải -> trái), nhát sau 1 ('attack_alt' trái -> phải)
    mixer: null,
    actions: Object.create(null),
    clipDurations: Object.create(null),
    currentClip: null,
    attackHoldTimer: 0,
    dashHoldTimer: 0,
    hitHoldTimer: 0,
    prevAttackTime: 0,
    prevDashTime: 0,
    pendingAttackRestart: false,
    pendingDashRestart: false,
    pendingHitRestart: false,
  };

  getGltfLoader().load(
    KEEPER_MODEL_URL,
    (gltf) => {
      const modelRoot = gltf.scene;

      const meshes = [];
      modelRoot.traverse((node) => {
        if (node.isMesh) meshes.push(node);
      });

      // Tạo hình bóng áo choàng + khăn vai tĩnh siêu nhẹ gắn sẵn vào pool bóng mờ Ảnh Bộ.
      for (let g = 0; g < dashGhosts.length; g++) {
        const slot = dashGhosts[g];
        for (let m = 0; m < meshes.length; m++) {
          const src = meshes[m];
          const n = src.name || '';
          if (n.includes('Cloak') || n.includes('Mantle') || n.includes('Trim')) {
            const ghostPart = new THREE.Mesh(src.geometry, slot.mat);
            ghostPart.rotation.x = 0.44;
            ghostPart.scale.set(0.86, 0.86, 1.32);
            ghostPart.position.set(0, 0.04, -0.10);
            slot.group.add(ghostPart);
          }
        }
      }

      meshes.forEach((node) => {
        node.frustumCulled = false;

        const name = node.name || '';
        if (name.includes('Flame')) {
          node.material = flameMat;
          node.renderOrder = 1;
          return;
        }

        if (name.includes('LanternCage')) {
          node.material = cageMat;
          attachOutline(node, cageOutlineMat);
          return;
        }

        // Các mảng thuộc thân nhân vật sẽ nhấp nháy khi miễn sát thương, còn đèn lồng & lõi lửa luôn hiện.
        rig.bodyBlinkMeshes.push(node);

        if (name.includes('Eyes')) {
          node.material = eyeMat;
          return;
        }

        if (name.includes('Mantle')) {
          node.material = mantleMat;
          attachOutline(node, charOutlineMat);
          return;
        }

        if (name.includes('Trim')) {
          node.material = trimMat;
          attachOutline(node, charOutlineMat);
          return;
        }

        node.material = cloakMat;
        attachOutline(node, charOutlineMat);
      });

      rig.lanternBone = modelRoot.getObjectByName('lantern_core') || null;
      motionPivot.add(modelRoot);

      const mixer = new THREE.AnimationMixer(modelRoot);
      for (let i = 0; i < gltf.animations.length; i++) {
        const clip = gltf.animations[i];
        const action = mixer.clipAction(clip);
        if (ONE_SHOT_CLIPS.has(clip.name)) {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        } else {
          action.setLoop(THREE.LoopRepeat, Infinity);
        }
        rig.actions[clip.name] = action;
        rig.clipDurations[clip.name] = clip.duration;
      }

      rig.mixer = mixer;
      playClip(rig, 'idle', 0, false);
    },
    undefined,
    (err) => {
      console.error('Không nạp được model keeper.glb:', err);
    },
  );

  return rig;
}

function spawnDashAfterimage(rig, x, z, yaw) {
  const slot = rig.dashGhosts[rig.ghostCursor];
  rig.ghostCursor = (rig.ghostCursor + 1) % rig.dashGhosts.length;
  slot.active = true;
  slot.age = 0;
  slot.life = 0.22;
  slot.group.position.set(x, 0, z);
  slot.group.rotation.set(0, yaw, 0);
  slot.mat.uniforms.uOpacity.value = 0.62;
  slot.group.visible = true;
}

function updateDashAfterimages(rig, frameDt) {
  for (let i = 0; i < rig.dashGhosts.length; i++) {
    const slot = rig.dashGhosts[i];
    if (!slot.active) continue;
    slot.age += frameDt;
    if (slot.age >= slot.life) {
      slot.active = false;
      slot.group.visible = false;
      slot.mat.uniforms.uOpacity.value = 0;
      continue;
    }
    const remain = 1 - slot.age / slot.life;
    slot.mat.uniforms.uOpacity.value = 0.62 * remain * remain;
    const shrink = 0.90 + 0.10 * remain;
    slot.group.scale.set(shrink, shrink, shrink + (1 - remain) * 0.18);
  }
}

/**
 * Chuyển clip mượt bằng crossfade, không tạo object mới trong vòng lặp vẽ.
 */
function playClip(rig, nextName, fadeDuration, forceRestart) {
  const nextAction = rig.actions[nextName];
  if (!nextAction) return;

  if (rig.currentClip === nextName && !forceRestart) return;

  const prevAction = rig.currentClip ? rig.actions[rig.currentClip] : null;
  if (prevAction && prevAction !== nextAction) {
    prevAction.fadeOut(fadeDuration);
  }

  nextAction.enabled = true;
  nextAction.setEffectiveWeight(1);
  if (forceRestart || rig.currentClip !== nextName) {
    nextAction.reset();
  }
  if (fadeDuration > 0 && prevAction && prevAction !== nextAction) {
    nextAction.fadeIn(fadeDuration);
  }
  nextAction.play();
  rig.currentClip = nextName;
}

/**
 * Chọn animation theo state.player + áp dụng nguyên tắc co giãn (squash & stretch) cho Ảnh Bộ / Hỏa Trảm.
 */
function updatePlayerAnimation(rig, state, frameDt, worldX, worldZ) {
  const p = state.player;
  rig.attackHoldTimer = Math.max(0, rig.attackHoldTimer - frameDt);
  rig.dashHoldTimer = Math.max(0, rig.dashHoldTimer - frameDt);
  rig.hitHoldTimer = Math.max(0, rig.hitHoldTimer - frameDt);
  rig.dashLandingTimer = Math.max(0, rig.dashLandingTimer - frameDt);

  const startedAttack = rig.pendingAttackRestart || p.attack.time > rig.prevAttackTime + 1e-4;
  const startedDash = rig.pendingDashRestart || p.dash.time > rig.prevDashTime + 1e-4;
  rig.prevAttackTime = p.attack.time;
  rig.prevDashTime = p.dash.time;
  rig.pendingAttackRestart = false;
  rig.pendingDashRestart = false;

  const dashCfgDur = state.data?.player?.dash?.duration ?? 0.15;
  const attackCooldown = state.data?.player?.attack?.cooldown ?? 0.35;

  if (startedDash) {
    rig.dashHoldTimer = dashCfgDur + 0.05;
    const activeYaw = rig.hasDashYaw ? rig.dashYaw : p.facing;
    spawnDashAfterimage(rig, worldX, worldZ, activeYaw);
    rig.ghostEmitTimer = 0.032;
  }
  if (startedAttack) {
    // Tổng động tác dưới thời gian hồi đòn (0,35 giây), phần chém chính ~0,12 giây.
    rig.attackHoldTimer = Math.min(0.32, attackCooldown * 0.92);
  }

  // Biến dạng squash & stretch trên motionPivot cho Ảnh Bộ 0,15 giây + nhún đáp đất.
  const isActivelyDashing = p.dash.time > 0;
  if (isActivelyDashing) {
    rig.wasDashing = true;
    const dashProgress = 1 - Math.min(1, p.dash.time / Math.max(0.05, dashCfgDur));
    const stretchEnv = Math.sin(Math.min(1, dashProgress * 1.15) * Math.PI);
    // Nghiêng rạp người về trước và kéo dài thân dọc trục +z hướng lướt!
    rig.motionPivot.rotation.x = 0.24 * (0.4 + 0.6 * stretchEnv);
    rig.motionPivot.scale.set(
      1 - 0.15 * stretchEnv,
      1 - 0.16 * stretchEnv,
      1 + 0.32 * stretchEnv,
    );

    rig.ghostEmitTimer -= frameDt;
    if (rig.ghostEmitTimer <= 0) {
      rig.ghostEmitTimer = 0.032;
      const activeYaw = rig.hasDashYaw ? rig.dashYaw : p.facing;
      spawnDashAfterimage(rig, worldX, worldZ, activeYaw);
    }
  } else {
    if (rig.wasDashing) {
      rig.wasDashing = false;
      rig.dashLandingTimer = 0.08;
    }
    rig.motionPivot.rotation.x = 0;
    if (rig.dashLandingTimer > 0) {
      const k = rig.dashLandingTimer / 0.08;
      rig.motionPivot.scale.set(1 + 0.12 * k, 1 - 0.12 * k, 1 + 0.10 * k);
    } else {
      rig.motionPivot.scale.set(1, 1, 1);
    }
  }

  if (!rig.mixer) return;

  // 1. Thua cuộc (hết ánh sáng) -> death.
  if (state.status === 'lost') {
    rig.pendingHitRestart = false;
    if (rig.actions.death) {
      rig.actions.death.timeScale = 1.0;
      playClip(rig, 'death', 0.12, false);
    }
    rig.mixer.update(frameDt);
    return;
  }

  // 2. Đang lướt Ảnh Bộ (0,15 giây) -> dash.
  if (isActivelyDashing || rig.dashHoldTimer > 0) {
    rig.pendingHitRestart = false;
    if (rig.actions.dash) {
      const clipDur = rig.clipDurations.dash || 0.217;
      const targetDur = Math.max(0.16, dashCfgDur + 0.05);
      rig.actions.dash.timeScale = clipDur / targetDur;
      playClip(rig, 'dash', 0.03, startedDash);
    }
    rig.mixer.update(frameDt);
    return;
  }

  // 3. Đang vung Hỏa Trảm: xen kẽ biến thể chém phải -> trái ('attack') và trái -> phải ('attack_alt').
  if (p.attack.time > 0 || rig.attackHoldTimer > 0) {
    rig.pendingHitRestart = false;
    const slashClip =
      rig.slashVariant === 1 && rig.actions.attack_alt ? 'attack_alt' : 'attack';
    const action = rig.actions[slashClip];
    if (action) {
      const clipDur = rig.clipDurations[slashClip] || 0.333;
      const swingWindow = Math.min(0.32, attackCooldown * 0.92);
      action.timeScale = clipDur / Math.max(0.18, swingWindow);
      playClip(rig, slashClip, 0.03, startedAttack);
    }
    rig.mixer.update(frameDt);
    return;
  }

  // 4. Trúng đòn mất ánh sáng -> hit.
  if (rig.hitHoldTimer > 0 && rig.actions.hit) {
    const restartHit = rig.pendingHitRestart;
    rig.pendingHitRestart = false;
    const clipDur = rig.clipDurations.hit || 0.25;
    rig.actions.hit.timeScale = clipDur / 0.25;
    playClip(rig, 'hit', 0.04, restartHit);
    rig.mixer.update(frameDt);
    return;
  }
  rig.pendingHitRestart = false;

  // 5. Di chuyển -> run, đứng yên -> idle.
  if (p.moving) {
    if (rig.actions.run) rig.actions.run.timeScale = 1.05;
    playClip(rig, 'run', 0.10, false);
  } else {
    if (rig.actions.idle) rig.actions.idle.timeScale = 1.0;
    playClip(rig, 'idle', 0.14, false);
  }

  rig.mixer.update(frameDt);
}

/** Sàn đá ngầm và tường bao với toon shading 3 bậc + viền outline mảnh, hỗ trợ đổi kích thước theo phòng. */
function buildArena(scene, arena, sharedUniforms, wallOutlineMat) {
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
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), floorMat);
  floor.rotation.x = -Math.PI / 2;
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

  const rig = {
    scene,
    floor,
    wallMat,
    wallOutlineMat,
    wallMeshes: [],
    minX: NaN,
    maxX: NaN,
    minZ: NaN,
    maxZ: NaN,
  };
  syncArenaBounds(rig, arena, sharedUniforms);
  return rig;
}

/** Đồng bộ uArenaBounds và khung sàn/tường khi chuyển sang phòng có kích thước mới (không tạo object mỗi khung hình). */
function syncArenaBounds(rig, arena, sharedUniforms) {
  if (
    rig.minX === arena.minX &&
    rig.maxX === arena.maxX &&
    rig.minZ === arena.minZ &&
    rig.maxZ === arena.maxZ
  ) {
    return;
  }
  rig.minX = arena.minX;
  rig.maxX = arena.maxX;
  rig.minZ = arena.minZ;
  rig.maxZ = arena.maxZ;

  sharedUniforms.uArenaBounds.value.set(arena.minX, arena.maxX, arena.minZ, arena.maxZ);

  const w = arena.maxX - arena.minX;
  const d = arena.maxZ - arena.minZ;
  const cx = (arena.minX + arena.maxX) * 0.5;
  const cz = (arena.minZ + arena.maxZ) * 0.5;

  rig.floor.scale.set(w, d, 1);
  rig.floor.position.set(cx, 0, cz);

  for (let i = 0; i < rig.wallMeshes.length; i++) {
    const oldWall = rig.wallMeshes[i];
    rig.scene.remove(oldWall);
    oldWall.traverse((n) => {
      if (n.isMesh && n.geometry) n.geometry.dispose();
    });
  }
  rig.wallMeshes.length = 0;

  const h = 1.25;
  const t = 0.55;
  const specs = [
    [w + t * 2, t, cx, arena.minZ - t * 0.5],
    [w + t * 2, t, cx, arena.maxZ + t * 0.5],
    [t, d, arena.minX - t * 0.5, cz],
    [t, d, arena.maxX + t * 0.5, cz],
  ];
  for (let i = 0; i < specs.length; i++) {
    const [sx, sz, px, pz] = specs[i];
    const wall = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), rig.wallMat);
    wall.position.set(px, h * 0.5, pz);
    attachOutline(wall, rig.wallOutlineMat);
    rig.scene.add(wall);
    rig.wallMeshes.push(wall);
  }
}
