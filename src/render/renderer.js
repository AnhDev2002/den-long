// Renderer phong cách toon 3 bậc sáng, viền outline mảnh, shader vùng sáng đèn lồng (T05),
// cảnh 3D sảnh chính T27 ('menu'), chuyển cảnh ống kính T25 và mô hình nhân vật dùng lại được.
// Quy tắc: file này chỉ ĐỌC state, không bao giờ sửa state, không tạo object mới trong vòng lặp vẽ.

import * as THREE from 'three';
import { CAMERA_OFFSET } from '../core/constants.js';
import { createEnemyRenderer } from './enemies.js';
import { createEnvironmentRenderer } from './environment.js';
import { createTransitionController, MENU_FACING } from './transitions.js';
import { createCombatVfx } from './vfx/combat-vfx.js';
import {
  createCharacterRig,
  getSharedCharacterLoader,
  playCharacterClip,
  updateCharacterGameplay,
  updateCharacterShowcase,
  updateDashAfterimages,
} from './character-rig.js';
import { notifyPresentationAudio } from '../audio/transition-bridge.js';
import {
  PALETTE,
  createLanternUniforms,
  computeFlicker,
  applyFlameColor,
  createOutlineMaterial,
  createAttackArcMaterial,
  createThrustLanceMaterial,
  createFinisherScorchMaterial,
  createBurstRingMaterial,
} from './shaders/index.js';

export { createCharacterRig, playCharacterClip, updateCharacterShowcase };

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

  // Vật liệu viền outline đen mảnh cho nhân vật và khung sắt đèn lồng.
  const charOutlineMat = createOutlineMaterial({ width: 0.022, color: PALETTE.outline }, sharedUniforms);
  const cageOutlineMat = createOutlineMaterial({ width: 0.012, color: PALETTE.outline }, sharedUniforms);

  const loader = getSharedCharacterLoader();

  // Hệ thống dựng 5 phòng môi trường thành phố ngầm bằng InstancedMesh (T10).
  const environmentRenderer = createEnvironmentRenderer(scene, initialState, sharedUniforms, loader);

  // Bộ điều khiển chuyển cảnh ống kính đèn lồng, sảnh chính 'menu' và dòng sáng đại điện (T25 + T27).
  const transitionCtrl = createTransitionController(scene, camera);

  // Trạng thái rung camera nhẹ (dùng cho Thôn Đăng Ma đập đất, Bạo Ảnh nổ, Bùng sáng).
  const camShake = { timer: 0, duration: 0.3, amp: 0 };
  function triggerCameraShake(amp, duration) {
    if (amp >= camShake.amp * (camShake.timer / Math.max(0.01, camShake.duration))) {
      camShake.amp = amp;
      camShake.duration = duration;
      camShake.timer = duration;
    }
  }

  // Nhân vật người giữ đèn khởi tạo từ hàm dùng lại createCharacterRig (phục vụ cả trận đấu và sảnh trưng bày).
  const playerRig = createCharacterRig(scene, sharedUniforms, {
    gltfLoader: loader,
    charOutlineMat,
    cageOutlineMat,
    enableAfterimages: true,
  });

  // Hệ thống VFX chiến đấu low-poly toon lấy cảm hứng pixelfx (T31), đóng băng đồng bộ khi state.hitStop > 0.
  const combatVfx = createCombatVfx(scene, sharedUniforms);

  // Hệ thống vẽ quái, Thôn Đăng Ma, Trụ Hắc Ám, đạn, ô lửa và đồng bộ hoạt ảnh sự kiện.
  const enemyRenderer = createEnemyRenderer(scene, sharedUniforms, loader, triggerCameraShake, combatVfx);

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
    duration: 0.26,
    direction: 1.0,
    range: attackCfg.range,
    step: 1,
    facing: 0,
  };

  // Mũi lửa đâm thẳng hẹp (đòn 3 chuỗi Chém lửa T24 — tầm 2,4 m, vòng cung 60°; 2 mặt chữ thập đọc rõ 3D).
  const thrustPivot = new THREE.Group();
  const thrustMat = createThrustLanceMaterial(PALETTE.attack, sharedUniforms);
  const thrustHorizGeo = new THREE.PlaneGeometry(1.12, 1.0, 6, 12);
  thrustHorizGeo.translate(0, 0.5, 0);
  thrustHorizGeo.rotateX(Math.PI / 2);
  const thrustHorizMesh = new THREE.Mesh(thrustHorizGeo, thrustMat);
  thrustHorizMesh.renderOrder = 3;
  thrustPivot.add(thrustHorizMesh);

  const thrustVertGeo = new THREE.PlaneGeometry(0.76, 1.0, 4, 12);
  thrustVertGeo.translate(0, 0.5, 0);
  thrustVertGeo.rotateX(Math.PI / 2);
  thrustVertGeo.rotateZ(Math.PI / 2);
  const thrustVertMesh = new THREE.Mesh(thrustVertGeo, thrustMat);
  thrustVertMesh.renderOrder = 3;
  thrustPivot.add(thrustVertMesh);
  thrustPivot.visible = false;
  scene.add(thrustPivot);

  // Sóng lửa quét rộng 180° bán kính 2,2 m cho đòn kết liễu 4 (T24 — to, dày và sáng rực hơn hẳn đòn 1–2).
  const finisherHalfSpan = Math.PI * 0.54;
  const finisherPivot = new THREE.Group();
  const finisherMat = createAttackArcMaterial(0.18, 1.08, finisherHalfSpan, 0xffad38, sharedUniforms, {
    archLift: 0.56,
    intensity: 1.48,
  });
  const finisherArc = new THREE.Mesh(
    new THREE.RingGeometry(0.18, 1.08, 64, 6, -Math.PI / 2 - finisherHalfSpan, finisherHalfSpan * 2),
    finisherMat,
  );
  finisherArc.rotation.x = -Math.PI / 2;
  finisherArc.position.y = 0.05;
  finisherArc.renderOrder = 3;
  finisherPivot.add(finisherArc);

  const finisherFloorMat = createAttackArcMaterial(
    0.26,
    1.04,
    finisherHalfSpan * 0.96,
    0xff7020,
    sharedUniforms,
    { archLift: 0.20, intensity: 1.35 },
  );
  const finisherFloorArc = new THREE.Mesh(
    new THREE.RingGeometry(0.26, 1.04, 48, 2, -Math.PI / 2 - finisherHalfSpan * 0.96, finisherHalfSpan * 1.92),
    finisherFloorMat,
  );
  finisherFloorArc.rotation.x = -Math.PI / 2;
  finisherFloorArc.scale.set(1, 1, 0.08);
  finisherFloorArc.position.y = 0.032;
  finisherFloorArc.renderOrder = 2;
  finisherPivot.add(finisherFloorArc);
  finisherPivot.visible = false;
  scene.add(finisherPivot);

  // Vệt cháy xém bán nguyệt 180° trên sàn sau đòn 4 (nằm dưới bossWindup, tan dần trong ~0,62 s).
  const scorchPivot = new THREE.Group();
  const scorchMat = createFinisherScorchMaterial();
  const scorchMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.24, 1.02, 48, 2, -Math.PI / 2 - Math.PI * 0.52, Math.PI * 1.04),
    scorchMat,
  );
  scorchMesh.rotation.x = -Math.PI / 2;
  scorchMesh.position.y = 0.028;
  scorchMesh.renderOrder = 1;
  scorchPivot.add(scorchMesh);
  scorchPivot.visible = false;
  scene.add(scorchPivot);
  const scorchAnim = { active: false, age: 0, duration: 0.62 };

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
  let wasMenuScene = false;
  let t31VfxEnabled = true;
  let lastReducedMotion =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;

  // Phím F4 (chỉ khi chạy dev — import.meta.env.DEV): bật/tắt toàn bộ hiệu ứng T31/T31b để so trước/sau ngay trong game.
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.code !== 'F4' || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        t31VfxEnabled = !t31VfxEnabled;
        enemyRenderer.setVfxEnabled(t31VfxEnabled);
        if (!t31VfxEnabled) {
          combatVfx.clear();
          thrustPivot.visible = false;
          finisherPivot.visible = false;
          scorchAnim.active = false;
          scorchPivot.visible = false;
        }
        console.info('[DEV] Hiệu ứng T31 (F4):', t31VfxEnabled ? 'BẬT' : 'TẮT');
      },
      true,
    );
  }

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
  const menuShowcasePose = {
    x: 0,
    z: 0,
    facing: MENU_FACING,
    clip: 'lobby_loop',
    cycle: 0,
    reducedMotion: false,
    instant: false,
  };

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
      if (e.type === 'roomStarted') {
        scorchAnim.active = false;
        scorchPivot.visible = false;
      } else if (e.type === 'lightBurst') {
        burstAnim.start = elapsedTime;
        burstAnim.radius = e.radius;
        burstAnim.x = e.pos.x;
        burstAnim.z = e.pos.z;
        burstSpentThisFrame = true;
      } else if (e.type === 'attack') {
        const step = e.comboStep || (e.finisher ? 4 : 1);
        playerRig.slashVariant = step === 2 ? 1 : step === 1 ? 0 : 1 - playerRig.slashVariant;
        playerRig.activeComboStep = step;
        playerRig.pendingAttackRestart = true;

        slashAnim.active = true;
        slashAnim.age = 0;
        slashAnim.step = step;
        slashAnim.facing = e.facing ?? 0;
        slashAnim.direction = step === 2 ? -1.0 : 1.0;
        slashAnim.range = e.range || attackCfg.range;
        slashAnim.duration = step === 4 ? 0.36 : step === 3 ? 0.26 : 0.25;

        if (t31VfxEnabled && (step === 4 || e.finisher)) {
          // Đòn kết liễu 4: để lại vệt cháy xém bán nguyệt 180° trên sàn tan dần trong ~0,62 s + rung camera nhẹ!
          scorchAnim.active = true;
          scorchAnim.age = 0;
          scorchAnim.duration = 0.62;
          if (e.origin) {
            scorchPivot.position.set(e.origin.x, 0, e.origin.z);
          }
          scorchPivot.rotation.y = e.facing ?? 0;
          const sr = e.range || 2.2;
          scorchPivot.scale.set(sr, 1, sr);
          scorchMat.uniforms.uProgress.value = 0.01;
          scorchPivot.visible = true;
          triggerCameraShake(lastReducedMotion ? 0.02 : 0.085, 0.16);
        }
      } else if (e.type === 'dash') {
        playerRig.pendingDashRestart = true;
        if (e.dir) {
          playerRig.dashYaw = Math.atan2(e.dir.x, e.dir.z);
          playerRig.hasDashYaw = true;
        } else {
          playerRig.hasDashYaw = false;
        }
        playerRig.ghostEmitTimer = 0;
      } else if (e.type === 'hitStop') {
        if (t31VfxEnabled) {
          // Rung camera nhẹ/nặng theo strength của sự kiện hitStop (nhẹ cho đòn thường, nặng cho đòn cuối/Bùng sáng/phá Cột).
          if (e.strength === 'heavy') {
            triggerCameraShake(lastReducedMotion ? 0.03 : 0.15, 0.22);
          } else {
            triggerCameraShake(lastReducedMotion ? 0.0 : 0.032, 0.08);
          }
        }
      }
    }
    environmentRenderer.handleEvents(events);
    enemyRenderer.handleEvents(events);
    if (t31VfxEnabled) {
      combatVfx.handleEvents(events, lanternWorldPos, slashAnim.direction);
    }
    transitionCtrl.handleEvents(events);
  }

  /**
   * @param {ReturnType<import('../core/game.js').createGame>} state
   * @param {number} alpha Tỉ lệ nội suy giữa bước logic trước và bước hiện tại.
   * @param {{ phase: string | null, progress: number, elapsed?: number } | null} [presentation] Trạng thái chuyển cảnh (chỉ đọc).
   */
  function render(state, alpha, presentation = null) {
    notifyPresentationAudio(state, presentation);

    const nowMs = performance.now();
    const rawDt = (nowMs - lastFrameMs) * 0.001;
    lastFrameMs = nowMs;
    const frameDt = rawDt > 0 ? Math.min(rawDt, MAX_FRAME_DT) : 0;

    const timing = transitionCtrl.stepTiming(state, presentation, frameDt);
    lastReducedMotion = timing.reducedMotion;
    const isMenu = presentation?.phase === 'menu';
    const simDt = !isMenu && state.hitStop > 0 ? 0 : frameDt * timing.timeScale;
    elapsedTime += simDt;

    let x = 0;
    let z = 0;

    if (isMenu) {
      // Cảnh sảnh chính ('menu'): đứng chính giữa (0, 0, 0), đồng bộ clip 'lobby_loop' theo presentation.cycle
      // (hoặc giữ clip 'idle' khi bật prefers-reduced-motion), xoá sạch mọi quái/đạn/vệt chém tồn dư.
      const enteringMenu = !wasMenuScene;
      if (enteringMenu) {
        wasMenuScene = true;
        enemyRenderer.clear();
        combatVfx.clear();
        slashAnim.active = false;
        attackPivot.visible = false;
        thrustPivot.visible = false;
        finisherPivot.visible = false;
        scorchAnim.active = false;
        scorchPivot.visible = false;
        burstAnim.start = -1;
        burstRing.visible = false;
        sharedUniforms.uBurstIntensity.value = 0;
        camShake.timer = 0;
      }
      menuShowcasePose.clip = timing.reducedMotion ? 'idle' : 'lobby_loop';
      menuShowcasePose.cycle = timing.reducedMotion
        ? null
        : Number.isFinite(presentation?.cycle)
          ? presentation.cycle
          : 0;
      menuShowcasePose.reducedMotion = timing.reducedMotion;
      menuShowcasePose.instant = enteringMenu;
      updateCharacterShowcase(playerRig, simDt, menuShowcasePose);
    } else {
      wasMenuScene = false;
      const p = state.player;
      x = p.prevPos.x + (p.pos.x - p.prevPos.x) * alpha;
      z = p.prevPos.z + (p.pos.z - p.prevPos.z) * alpha;
      playerRig.group.position.set(x, 0, z);
      const activeYaw = p.dash.time > 0 && playerRig.hasDashYaw ? playerRig.dashYaw : p.facing;
      playerRig.group.rotation.y = activeYaw;

      const curLightVal = state.light.value;
      if (curLightVal < prevLightValue - 0.5 && !burstSpentThisFrame && state.status === 'playing') {
        playerRig.hitHoldTimer = 0.25;
        playerRig.pendingHitRestart = true;
      } else if (curLightVal > prevLightValue + 1.0) {
        playerRig.hitHoldTimer = 0;
      }
      prevLightValue = curLightVal;
      burstSpentThisFrame = false;

      updateCharacterGameplay(playerRig, state, simDt, x, z, timing.forceDeathClip, t31VfxEnabled);
      updateDashAfterimages(playerRig, simDt);

      const bodyVisible =
        !(p.invulnerable > 0 && p.dash.time <= 0 && state.status === 'playing') ||
        Math.sin(elapsedTime * 38.0) > -0.25;
      playerRig.setBodyVisible(bodyVisible);
    }

    playerRig.getLanternWorldPosition(lanternWorldPos);

    // 3. Làm mượt bán kính vùng sáng gameplay theo state.lightRadius (chỉ tính nội bộ, không ghi vào state).
    const targetRadius = Math.max(0, state.lightRadius);
    const smoothFactor = 1 - Math.exp(-RADIUS_SMOOTH_SPEED * frameDt);
    smoothedRadius += (targetRadius - smoothedRadius) * smoothFactor;
    if (Math.abs(targetRadius - smoothedRadius) < 0.002) {
      smoothedRadius = targetRadius;
    }

    // Tính bán kính HIỂN THỊ, góc camera sảnh/chuyển cảnh và hạt từ presentation = { phase, progress, elapsed }.
    const tr = transitionCtrl.update(
      state,
      presentation,
      elapsedTime,
      x,
      z,
      lanternWorldPos,
      smoothedRadius,
    );

    // Khi nối liền mạch từ sảnh 'menu' sang 'gameIntro', xoay mượt hướng nhân vật từ góc sảnh về hướng chơi.
    if (!isMenu && tr.hasYawOverride) {
      playerRig.group.rotation.y = tr.yawOverride;
      playerRig.getLanternWorldPosition(lanternWorldPos);
    }

    // Giữ độ cao nguồn sáng tối thiểu để góc chiếu toon 3 bậc trên tường/sàn luôn rõ nét.
    effectiveLightPos.set(lanternWorldPos.x, Math.max(0.68, lanternWorldPos.y), lanternWorldPos.z);

    const displayRadius = tr.hasOverride ? tr.displayRadius : smoothedRadius;
    if (
      tr.hasOverride &&
      (tr.phase === 'menu' || tr.phase === 'gameIntro' || tr.phase === 'roomIntro' || tr.phase === 'roomClear')
    ) {
      smoothedRadius = displayRadius;
    }

    // 4. Hiệu ứng lửa lập loè nhẹ theo thời gian (hoặc lập loè cạn bấc khi 'defeat', sáng dần lúc gồng đòn 4).
    const aliveScale = Math.min(1, displayRadius / 0.6) * tr.flameVisibility;
    const menuClock = isMenu && Number.isFinite(presentation?.elapsed) ? presentation.elapsed : elapsedTime;
    computeFlicker(menuClock, aliveScale, flickerOut);
    const finisherWindupCfg = state.data?.player?.attack?.finisherWindup ?? 0.15;
    const windupBoost =
      t31VfxEnabled && !isMenu && state.player.attack.windup > 0 && state.player.dash.time <= 0
        ? Math.max(0, Math.min(1, 1 - state.player.attack.windup / Math.max(0.05, finisherWindupCfg)))
        : 0;
    const activeFlicker =
      tr.flickerOverride >= 0
        ? tr.flickerOverride
        : flickerOut.intensity + tr.menuFlameBoost + windupBoost * 0.58;

    // Cập nhật môi trường trước (sảnh 'menu' luôn hiển thị sàn Phòng 1 — Cổng thành ngầm),
    // sau đó mới ghi đè uFogNear/uFogFar của pha chuyển cảnh để không bị rebuildRoom ghi đè lại.
    environmentRenderer.update(state, isMenu);

    sharedUniforms.uTime.value = menuClock;
    sharedUniforms.uLightPos.value.copy(effectiveLightPos);
    sharedUniforms.uLightRadius.value =
      displayRadius * (tr.flickerOverride >= 0 ? 1.0 : flickerOut.radiusFactor * (1 + windupBoost * 0.08));
    sharedUniforms.uFlicker.value = activeFlicker;
    if (tr.hasOverride) {
      sharedUniforms.uFogNear.value = tr.fogNear;
      sharedUniforms.uFogFar.value = tr.fogFar;
    }
    applyFlameColor(
      sharedUniforms.uLightColor.value,
      Math.min(1, flickerOut.warmth + tr.warmthBoost + windupBoost * 0.25),
    );

    if (!isMenu) {
      // Cập nhật quái, Boss, đạn, ô lửa và hệ thống VFX chiến đấu (tự đóng băng toàn bộ hạt khi simDt === 0).
      enemyRenderer.update(state, alpha, simDt, elapsedTime);
      const bossWindingUp = enemyRenderer.isBossWindingUp();
      const fxDim = bossWindingUp ? 0.18 : 1.0;

      if (t31VfxEnabled) {
        combatVfx.update(
          state,
          alpha,
          simDt,
          elapsedTime,
          lanternWorldPos,
          bossWindingUp,
          false,
          timing.reducedMotion,
        );
      }

      // 5. Vệt lửa chuỗi Chém lửa 4 đòn (T24): đòn 1–2 liềm lửa, đòn 3 mũi giáo 2,4 m, đòn 4 sóng lửa 180°.
      attackPivot.visible = false;
      thrustPivot.visible = false;
      finisherPivot.visible = false;
      if (slashAnim.active) {
        slashAnim.age += simDt;
        const swingDur = Math.max(0.18, slashAnim.duration);
        const phase = slashAnim.age / swingDur;
        if (phase >= 1) {
          slashAnim.active = false;
          attackMat.uniforms.uSwingPhase.value = 0;
          floorSlashMat.uniforms.uSwingPhase.value = 0;
          thrustMat.uniforms.uSwingPhase.value = 0;
          finisherMat.uniforms.uSwingPhase.value = 0;
          finisherFloorMat.uniforms.uSwingPhase.value = 0;
        } else if (t31VfxEnabled && slashAnim.step === 3) {
          // Đòn 3: mũi lửa hẹp dài 2,4 m đâm thẳng về trước.
          thrustPivot.visible = true;
          thrustPivot.position.set(x, 0.72, z);
          thrustPivot.rotation.y = slashAnim.facing;
          thrustPivot.scale.set(1, 1, slashAnim.range || 2.4);
          thrustMat.uniforms.uSwingPhase.value = phase;
          thrustMat.uniforms.uDimFactor.value = fxDim;
        } else if (t31VfxEnabled && slashAnim.step === 4) {
          // Đòn 4: sóng lửa 180° bán kính 2,2 m to và rực hơn hẳn đòn 1–2.
          finisherPivot.visible = true;
          finisherPivot.position.set(x, 0, z);
          finisherPivot.rotation.y = slashAnim.facing;
          const rScale = slashAnim.range || 2.2;
          finisherPivot.scale.set(rScale, 1, rScale);
          finisherMat.uniforms.uDirection.value = 1.0;
          finisherMat.uniforms.uSwingPhase.value = phase;
          finisherFloorMat.uniforms.uDirection.value = 1.0;
          finisherFloorMat.uniforms.uSwingPhase.value = phase;
        } else {
          // Đòn 1–2 (hoặc chế độ tắt T31 bằng F4): vệt liềm lửa 100° trái/phải.
          attackPivot.visible = true;
          attackPivot.position.set(x, 0, z);
          attackPivot.rotation.y = state.player.facing;
          const rScale = state.data?.player?.attack?.range ?? slashAnim.range;
          attackPivot.scale.set(rScale, 1, rScale);

          attackMat.uniforms.uDirection.value = slashAnim.direction;
          attackMat.uniforms.uSwingPhase.value = phase;
          floorSlashMat.uniforms.uDirection.value = slashAnim.direction;
          floorSlashMat.uniforms.uSwingPhase.value = phase;
        }
      }

      // 5b. Vệt cháy xém sàn sau đòn 4 (tan trong ~0,62 s, đóng băng khi hitStop > 0, làm mờ khi bossWindup).
      if (t31VfxEnabled && scorchAnim.active) {
        scorchAnim.age += simDt;
        const sp = scorchAnim.age / scorchAnim.duration;
        if (sp >= 1) {
          scorchAnim.active = false;
          scorchPivot.visible = false;
          scorchMat.uniforms.uProgress.value = 1.0;
        } else {
          scorchPivot.visible = true;
          scorchMat.uniforms.uProgress.value = sp;
          scorchMat.uniforms.uDimFactor.value = fxDim;
        }
      } else {
        scorchPivot.visible = false;
      }

      // 6. Vòng bùng sáng và ánh sáng lan toả trên sàn/tường.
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
    }

    // 7. Camera: ở sảnh 'menu' đặt gần & thấp chính giữa nhân vật; sang 'gameIntro' trượt liền mạch lên CAMERA_OFFSET.
    let shakeX = 0;
    let shakeY = 0;
    let shakeZ = 0;
    if (!isMenu && camShake.timer > 0) {
      camShake.timer = Math.max(0, camShake.timer - frameDt);
      const decay = camShake.timer / Math.max(0.01, camShake.duration);
      const curAmp = camShake.amp * decay * decay;
      shakeX = Math.sin(nowMs * 0.052) * curAmp;
      shakeY = Math.cos(nowMs * 0.067) * curAmp * 0.75;
      shakeZ = Math.sin(nowMs * 0.043 + 1.4) * curAmp;
    }

    lookTarget.set(x + shakeX * 0.6, 0.5 + tr.lookAddY + shakeY * 0.5, z + shakeZ * 0.6);
    camera.position.set(
      x + CAMERA_OFFSET.x + tr.camAddX + shakeX,
      CAMERA_OFFSET.y + tr.camAddY + shakeY,
      z + CAMERA_OFFSET.z + tr.camAddZ + shakeZ,
    );
    camera.lookAt(lookTarget);

    playerRig.syncHaloAndShadow(camera, lanternWorldPos, activeFlicker, aliveScale, toCamVec);

    renderer.render(scene, camera);
  }

  function info() {
    return { drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  }

  return { render, resize, handleEvents, groundPointFromNdc, info, scene, sharedUniforms, playerRig };
}
