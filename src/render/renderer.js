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
  let wasMenuScene = false;
  let lastReducedMotion =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;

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
      if (e.type === 'lightBurst') {
        burstAnim.start = elapsedTime;
        burstAnim.radius = e.radius;
        burstAnim.x = e.pos.x;
        burstAnim.z = e.pos.z;
        burstSpentThisFrame = true;
      } else if (e.type === 'attack') {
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
      } else if (e.type === 'hitStop') {
        // Rung camera nhẹ/nặng theo strength của sự kiện hitStop (nhẹ cho đòn thường, nặng cho đòn cuối/Bùng sáng/phá Cột).
        if (e.strength === 'heavy') {
          triggerCameraShake(lastReducedMotion ? 0.03 : 0.14, 0.22);
        } else {
          triggerCameraShake(lastReducedMotion ? 0.0 : 0.028, 0.075);
        }
      }
    }
    environmentRenderer.handleEvents(events);
    enemyRenderer.handleEvents(events);
    combatVfx.handleEvents(events, lanternWorldPos, slashAnim.direction);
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

      updateCharacterGameplay(playerRig, state, simDt, x, z, timing.forceDeathClip);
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

    // 4. Hiệu ứng lửa lập loè nhẹ theo thời gian (hoặc lập loè cạn bấc khi 'defeat').
    const aliveScale = Math.min(1, displayRadius / 0.6) * tr.flameVisibility;
    const menuClock = isMenu && Number.isFinite(presentation?.elapsed) ? presentation.elapsed : elapsedTime;
    computeFlicker(menuClock, aliveScale, flickerOut);
    const activeFlicker =
      tr.flickerOverride >= 0 ? tr.flickerOverride : flickerOut.intensity + tr.menuFlameBoost;

    // Cập nhật môi trường trước (sảnh 'menu' luôn hiển thị sàn Phòng 1 — Cổng thành ngầm),
    // sau đó mới ghi đè uFogNear/uFogFar của pha chuyển cảnh để không bị rebuildRoom ghi đè lại.
    environmentRenderer.update(state, isMenu);

    sharedUniforms.uTime.value = menuClock;
    sharedUniforms.uLightPos.value.copy(effectiveLightPos);
    sharedUniforms.uLightRadius.value =
      displayRadius * (tr.flickerOverride >= 0 ? 1.0 : flickerOut.radiusFactor);
    sharedUniforms.uFlicker.value = activeFlicker;
    if (tr.hasOverride) {
      sharedUniforms.uFogNear.value = tr.fogNear;
      sharedUniforms.uFogFar.value = tr.fogFar;
    }
    applyFlameColor(sharedUniforms.uLightColor.value, Math.min(1, flickerOut.warmth + tr.warmthBoost));

    if (!isMenu) {
      // Cập nhật quái, Boss, đạn, ô lửa và hệ thống VFX chiến đấu (tự đóng băng toàn bộ hạt khi simDt === 0).
      enemyRenderer.update(state, alpha, simDt, elapsedTime);
      combatVfx.update(
        state,
        alpha,
        simDt,
        elapsedTime,
        lanternWorldPos,
        enemyRenderer.isBossWindingUp(),
        false,
        timing.reducedMotion,
      );

      // 5. Vệt lửa Hỏa Trảm uốn cong theo chiều chém trái/phải.
      if (slashAnim.active) {
        slashAnim.age += simDt;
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
          attackPivot.rotation.y = state.player.facing;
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
