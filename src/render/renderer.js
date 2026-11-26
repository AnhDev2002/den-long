// Renderer phong cách toon 3 bậc sáng, viền outline mảnh, shader vùng sáng đèn lồng (T05)
// và mô hình nhân vật người giữ đèn low-poly kèm 6 animation (T06).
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
  createBurstRingMaterial,
  createContactShadowMaterial,
} from './shaders/index.js';

// Tốc độ làm mượt bán kính vùng sáng (hàm mũ theo dt, không phụ thuộc FPS).
const RADIUS_SMOOTH_SPEED = 10.0;
const MAX_FRAME_DT = 0.05;

// Đường dẫn model nhân vật người giữ đèn nén Draco (.glb).
const KEEPER_MODEL_URL = new URL('../../assets/models/player/keeper.glb', import.meta.url).href;

// Toạ độ tâm đèn lồng mặc định theo tay phải nhân vật (cao ~1.02m, đưa ra trước +z ~0.38m).
const DEFAULT_LANTERN_OFFSET = Object.freeze({ x: -0.3, y: 1.02, z: 0.38 });

// Tập tên clip dùng một lần (không lặp vô hạn).
const ONE_SHOT_CLIPS = new Set(['attack', 'dash', 'hit', 'death']);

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

  // Nhân vật người giữ đèn (nạp model keeper.glb nén Draco, gắn shader toon + outline + 6 animation).
  const playerRig = buildPlayerRig(scene, sharedUniforms, charOutlineMat, cageOutlineMat);
  scene.add(playerRig.group);

  // Hệ thống vẽ quái, Boss Người Nuốt Đèn, Cột Bóng Tối, đạn, ô lửa và hiệu ứng sự kiện (T08).
  const enemyRenderer = createEnemyRenderer(scene, sharedUniforms, getGltfLoader());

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
    enemyRenderer.handleEvents(events);
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      if (e.type === 'lightBurst') {
        burstAnim.start = elapsedTime;
        burstAnim.radius = e.radius;
        burstAnim.x = e.pos.x;
        burstAnim.z = e.pos.z;
        burstSpentThisFrame = true;
      } else if (e.type === 'attack') {
        playerRig.pendingAttackRestart = true;
      } else if (e.type === 'dash') {
        playerRig.pendingDashRestart = true;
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

    // Nhận biết mất ánh sáng do trúng đòn (không phải do tự dùng chiêu lightBurst) để bật animation hit.
    const curLightVal = state.light.value;
    if (curLightVal < prevLightValue - 0.5 && !burstSpentThisFrame && state.status === 'playing') {
      playerRig.hitHoldTimer = 0.28;
      playerRig.pendingHitRestart = true;
    } else if (curLightVal > prevLightValue + 1.0) {
      // Khôi phục khi bắt đầu lượt mới (ví dụ nhấn R).
      playerRig.hitHoldTimer = 0;
    }
    prevLightValue = curLightVal;
    burstSpentThisFrame = false;

    // 2. Chọn và cập nhật animation theo state.player (moving, dash.time, attack.time) và state.status.
    updatePlayerAnimation(playerRig, state, frameDt);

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

    // Cập nhật quái, Boss, đạn, ô lửa và hiệu ứng sau khi uLightPos đã có toạ độ mới nhất.
    enemyRenderer.update(state, alpha, frameDt, elapsedTime);

    // 5. Vệt chém lửa.
    attackPivot.position.set(x, 0, z);
    attackPivot.rotation.y = p.facing;
    const attackDur = state.data.player.attack.duration;
    attackMat.uniforms.uProgress.value =
      p.attack.time > 0 && attackDur > 0 ? p.attack.time / attackDur : 0;

    // 6. Vòng bùng sáng và ánh sáng lan toả trên sàn/tường.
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

    // 7. Camera nhìn chéo 45 độ bám theo nhân vật; quầng sáng đèn lồng luôn hướng về camera.
    lookTarget.set(x, 0.5, z);
    camera.position.set(x + CAMERA_OFFSET.x, CAMERA_OFFSET.y, z + CAMERA_OFFSET.z);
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

  // scene và sharedUniforms: để hình tạm của quái (src/debug/placeholders.js) dùng chung vùng sáng đèn lồng
  // cho tới khi Gemini làm model quái thật (T08). Xem docs/HANDOFF.md.
  return { render, resize, handleEvents, groundPointFromNdc, info, scene, sharedUniforms };
}

/**
 * Khởi tạo cụm nhân vật người giữ đèn và nạp bất đồng bộ model keeper.glb nén Draco.
 * Tái sử dụng createToonLanternMaterial và attachOutline cho toàn bộ các phần áo choàng, mũ trùm, lồng đèn.
 */
function buildPlayerRig(scene, sharedUniforms, charOutlineMat, cageOutlineMat) {
  const group = new THREE.Group();

  // Bóng tiếp xúc mềm dưới chân nhân vật.
  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.08, 1.08),
    createContactShadowMaterial(sharedUniforms),
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.015;
  group.add(shadowMesh);

  // Neo tâm đèn dự phòng đúng vị trí tay phải trước khi file .glb giải mã xong (~vài ms đầu).
  const fallbackAnchor = new THREE.Object3D();
  fallbackAnchor.position.set(
    DEFAULT_LANTERN_OFFSET.x,
    DEFAULT_LANTERN_OFFSET.y,
    DEFAULT_LANTERN_OFFSET.z,
  );
  group.add(fallbackAnchor);

  // Quầng sáng mềm lớn và rực hơn quanh lõi lửa để đèn lồng luôn là điểm nhấn nổi bật nhất từ trên cao.
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 1.45),
    createLanternHaloMaterial(sharedUniforms),
  );
  halo.renderOrder = 3;
  scene.add(halo);

  // Vật liệu toon 3 bậc sáng tái sử dụng cho từng mảng màu của nhân vật.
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
    shadowMesh,
    fallbackAnchor,
    lanternBone: null,
    halo,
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

      // Gom mesh trước rồi mới xử lý: attachOutline thêm mesh viền làm con,
      // nếu xử lý ngay trong traverse thì sẽ gắn viền cho cả viền, đệ quy vô hạn.
      const meshes = [];
      modelRoot.traverse((node) => {
        if (node.isMesh) meshes.push(node);
      });
      meshes.forEach((node) => {
        node.frustumCulled = false;

        const name = node.name || '';
        if (name.includes('Flame')) {
          // Lõi lửa đèn lồng tự phát sáng rực, không bọc viền đen để nhìn sáng rõ từ trên cao.
          node.material = flameMat;
          node.renderOrder = 1;
          return;
        }

        if (name.includes('Eyes')) {
          node.material = eyeMat;
          return;
        }

        if (name.includes('LanternCage')) {
          node.material = cageMat;
          attachOutline(node, cageOutlineMat);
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

      // Lấy xương tâm lõi lửa đèn lồng để vùng sáng luôn khớp vị trí đèn thực tế.
      rig.lanternBone = modelRoot.getObjectByName('lantern_core') || null;

      group.add(modelRoot);

      // Thiết lập AnimationMixer cho 6 clip chuẩn: idle, run, attack, dash, hit, death.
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
 * Chọn animation theo state.player (moving, dash.time, attack.time) và trạng thái lượt chơi.
 */
function updatePlayerAnimation(rig, state, frameDt) {
  if (!rig.mixer) return;

  const p = state.player;
  rig.attackHoldTimer = Math.max(0, rig.attackHoldTimer - frameDt);
  rig.dashHoldTimer = Math.max(0, rig.dashHoldTimer - frameDt);
  rig.hitHoldTimer = Math.max(0, rig.hitHoldTimer - frameDt);

  // Phát hiện thời điểm bắt đầu vung đòn hoặc lướt mới ngay cả khi frame skip giữa các bước logic.
  const startedAttack = rig.pendingAttackRestart || p.attack.time > rig.prevAttackTime + 1e-4;
  const startedDash = rig.pendingDashRestart || p.dash.time > rig.prevDashTime + 1e-4;
  rig.prevAttackTime = p.attack.time;
  rig.prevDashTime = p.dash.time;
  rig.pendingAttackRestart = false;
  rig.pendingDashRestart = false;

  if (startedDash) {
    const dashCfgDur = state.data?.player?.dash?.duration ?? 0.15;
    rig.dashHoldTimer = Math.max(dashCfgDur + 0.08, 0.22);
  }
  if (startedAttack) {
    const attackCooldown = state.data?.player?.attack?.cooldown ?? 0.35;
    rig.attackHoldTimer = Math.min(0.28, attackCooldown * 0.82);
  }

  // 1. Thua cuộc (hết ánh sáng) -> death.
  if (state.status === 'lost') {
    rig.pendingHitRestart = false;
    if (rig.actions.death) {
      rig.actions.death.timeScale = 1.0;
      playClip(rig, 'death', 0.14, false);
    }
    rig.mixer.update(frameDt);
    return;
  }

  // 2. Đang lướt (state.player.dash.time > 0) -> dash.
  if (p.dash.time > 0 || rig.dashHoldTimer > 0) {
    rig.pendingHitRestart = false;
    if (rig.actions.dash) {
      const clipDur = rig.clipDurations.dash || 0.43;
      const targetDur = Math.max(0.2, (state.data?.player?.dash?.duration ?? 0.15) + 0.08);
      rig.actions.dash.timeScale = clipDur / targetDur;
      playClip(rig, 'dash', 0.05, startedDash);
    }
    rig.mixer.update(frameDt);
    return;
  }

  // 3. Đang vung đòn (state.player.attack.time > 0) -> attack.
  if (p.attack.time > 0 || rig.attackHoldTimer > 0) {
    rig.pendingHitRestart = false;
    if (rig.actions.attack) {
      const clipDur = rig.clipDurations.attack || 0.47;
      const swingWindow = Math.min(0.28, (state.data?.player?.attack?.cooldown ?? 0.35) * 0.82);
      rig.actions.attack.timeScale = clipDur / Math.max(0.2, swingWindow);
      playClip(rig, 'attack', 0.05, startedAttack);
    }
    rig.mixer.update(frameDt);
    return;
  }

  // 4. Trúng đòn mất ánh sáng -> hit.
  if (rig.hitHoldTimer > 0 && rig.actions.hit) {
    const restartHit = rig.pendingHitRestart;
    rig.pendingHitRestart = false;
    const clipDur = rig.clipDurations.hit || 0.43;
    rig.actions.hit.timeScale = clipDur / 0.28;
    playClip(rig, 'hit', 0.05, restartHit);
    rig.mixer.update(frameDt);
    return;
  }
  rig.pendingHitRestart = false;

  // 5. Di chuyển (state.player.moving) -> run, đứng yên -> idle.
  if (p.moving) {
    if (rig.actions.run) rig.actions.run.timeScale = 1.15;
    playClip(rig, 'run', 0.12, false);
  } else {
    if (rig.actions.idle) rig.actions.idle.timeScale = 1.0;
    playClip(rig, 'idle', 0.16, false);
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
