// Bộ dựng và điều khiển mô hình nhân vật dùng lại được (T27).
// Phục vụ cả nhân vật người chơi trong trận lẫn cảnh trưng bày nhân vật / vũ khí ở sảnh chính về sau.
// Quy tắc bất biến: không sửa state, không cấp phát object mới trong vòng lặp vẽ.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import {
  PALETTE,
  createToonLanternMaterial,
  createOutlineMaterial,
  attachOutline,
  createLanternFlameMaterial,
  createLanternHaloMaterial,
  createAfterimageMaterial,
  createContactShadowMaterial,
} from './shaders/index.js';

export const KEEPER_MODEL_URL = new URL('../../assets/models/player/keeper.glb', import.meta.url).href;

// Toạ độ tâm đèn lồng mặc định theo tay phải nhân vật (cao ~1.02m, đưa ra trước +z ~0.38m).
export const DEFAULT_LANTERN_OFFSET = Object.freeze({ x: -0.3, y: 1.02, z: 0.38 });

const DEFAULT_DASH_GHOST_COUNT = 5;
const ONE_SHOT_CLIPS = new Set(['attack', 'attack_alt', 'attack_thrust', 'attack_finisher', 'dash', 'hit', 'death']);

let sharedCharacterLoader = null;

/**
 * Trả về bộ nạp GLTF kèm giải mã Draco dùng chung cho toàn phiên.
 * @returns {GLTFLoader}
 */
export function getSharedCharacterLoader() {
  if (!sharedCharacterLoader) {
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(import.meta.env.BASE_URL + 'draco/');
    sharedCharacterLoader = new GLTFLoader();
    sharedCharacterLoader.setDRACOLoader(dracoLoader);
  }
  return sharedCharacterLoader;
}

/**
 * Chuyển clip hoạt ảnh mượt bằng crossfade, không tạo object mới trong vòng lặp vẽ.
 * @param {ReturnType<typeof createCharacterRig>} rig
 * @param {string} nextName
 * @param {number} fadeDuration
 * @param {boolean} forceRestart
 */
export function playCharacterClip(rig, nextName, fadeDuration, forceRestart) {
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

function spawnDashAfterimage(rig, x, z, yaw) {
  if (rig.dashGhosts.length === 0) return;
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

/**
 * Cập nhật độ mờ dần của các bóng mờ Ảnh Bộ đang hoạt động.
 * @param {ReturnType<typeof createCharacterRig>} rig
 * @param {number} frameDt
 */
export function updateDashAfterimages(rig, frameDt) {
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
 * Đặt nhân vật ở tư thế trưng bày sảnh chính (đồng bộ clip 'lobby_loop' theo presentation.cycle 0..1,
 * hoặc giữ clip 'idle' khi bật prefers-reduced-motion; ẩn bóng mờ lướt, hiện đủ thân).
 * Dùng cho cảnh nền sảnh chính ('menu') và màn chọn nhân vật / vũ khí về sau.
 * @param {ReturnType<typeof createCharacterRig>} rig
 * @param {number} frameDt
 * @param {{ x?: number, z?: number, facing?: number, clip?: string, cycle?: number | null, reducedMotion?: boolean, instant?: boolean }} [pose]
 */
export function updateCharacterShowcase(rig, frameDt, pose) {
  const px = pose?.x ?? 0;
  const pz = pose?.z ?? 0;
  const yaw = pose?.facing ?? 0.54;
  const clipName = pose?.clip ?? 'idle';
  const snapImmediate = Boolean(pose?.instant) || rig.currentClip === 'death';

  rig.group.position.set(px, 0, pz);
  rig.group.rotation.y = yaw;
  rig.motionPivot.rotation.set(0, 0, 0);
  rig.motionPivot.scale.set(1, 1, 1);

  rig.attackHoldTimer = 0;
  rig.dashHoldTimer = 0;
  rig.hitHoldTimer = 0;
  rig.dashLandingTimer = 0;
  rig.wasDashing = false;
  rig.pendingAttackRestart = false;
  rig.pendingDashRestart = false;
  rig.pendingHitRestart = false;

  rig.hideAfterimages();
  rig.setBodyVisible(true);

  if (!rig.mixer) return;

  // Khi có presentation.cycle (0..1) và không bật prefers-reduced-motion:
  // đặt trực tiếp thời gian clip = cycle * độ dài clip mỗi khung hình, không tự cộng dồn thời gian.
  const cycleAction =
    !pose?.reducedMotion &&
    typeof pose?.cycle === 'number' &&
    Number.isFinite(pose.cycle)
      ? rig.actions[clipName]
      : null;

  if (cycleAction) {
    if (rig.currentClip !== clipName) {
      rig.mixer.stopAllAction();
      rig.currentClip = null;
      playCharacterClip(rig, clipName, 0, true);
    }
    const rawCycle = pose.cycle % 1;
    const normCycle = rawCycle < 0 ? rawCycle + 1 : rawCycle;
    const clipDur = rig.clipDurations[clipName] || 8.0;
    cycleAction.paused = false;
    cycleAction.enabled = true;
    cycleAction.setEffectiveWeight(1);
    cycleAction.timeScale = 1.0;
    cycleAction.time = normCycle * clipDur;
    rig.mixer.update(0);
    return;
  }

  const action = rig.actions[clipName] || rig.actions.idle;
  if (action) {
    const targetClip = action === rig.actions[clipName] ? clipName : 'idle';
    if (snapImmediate && rig.currentClip !== targetClip) {
      rig.mixer.stopAllAction();
      rig.currentClip = null;
    }
    action.timeScale = 1.0;
    playCharacterClip(rig, targetClip, snapImmediate ? 0 : 0.14, snapImmediate);
  }
  rig.mixer.update(frameDt);
}

/**
 * Chọn animation theo state.player + co giãn (squash & stretch) khi chơi trong trận.
 * Hỗ trợ đầy đủ chuỗi Chém lửa 4 đòn (T24):
 *   1 -> 'attack', 2 -> 'attack_alt', 3 -> 'attack_thrust', 4 -> 'attack_finisher' (gồm gồng 0,15 s theo windup).
 * @param {ReturnType<typeof createCharacterRig>} rig
 * @param {object} state
 * @param {number} frameDt
 * @param {number} worldX
 * @param {number} worldZ
 * @param {boolean} [forceDeathClip=false]
 * @param {boolean} [enhancedVfx=true]
 */
export function updateCharacterGameplay(
  rig,
  state,
  frameDt,
  worldX,
  worldZ,
  forceDeathClip = false,
  enhancedVfx = true,
) {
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
  const finisherWindupCfg = state.data?.player?.attack?.finisherWindup ?? 0.15;

  if (startedDash) {
    rig.dashHoldTimer = dashCfgDur + 0.05;
    rig.attackHoldTimer = 0;
    const activeYaw = rig.hasDashYaw ? rig.dashYaw : p.facing;
    spawnDashAfterimage(rig, worldX, worldZ, activeYaw);
    rig.ghostEmitTimer = 0.032;
  }
  if (startedAttack) {
    const step = enhancedVfx ? rig.activeComboStep || p.attack.combo || 1 : 1;
    if (step === 4) {
      rig.attackHoldTimer = 0.46;
      rig.attackHoldMax = 0.46;
    } else if (step === 3) {
      rig.attackHoldTimer = 0.33;
      rig.attackHoldMax = 0.33;
    } else {
      const win = Math.min(0.32, attackCooldown * 0.94);
      rig.attackHoldTimer = win;
      rig.attackHoldMax = win;
    }
  }

  // Biến dạng squash & stretch trên motionPivot cho Ảnh Bộ, gồng đòn 4 và bung lực đòn 3–4.
  const isActivelyDashing = p.dash.time > 0;
  const isWindingFinisher = enhancedVfx && !isActivelyDashing && p.attack.windup > 0;
  if (isActivelyDashing) {
    rig.wasDashing = true;
    const dashProgress = 1 - Math.min(1, p.dash.time / Math.max(0.05, dashCfgDur));
    const stretchEnv = Math.sin(Math.min(1, dashProgress * 1.15) * Math.PI);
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
    } else if (isWindingFinisher) {
      // Nén trọng tâm dần trong 0,15 s gồng đòn 4 để thấy rõ lực dồn trước khi quét 180°.
      const wProg = Math.max(0, Math.min(1, 1 - p.attack.windup / Math.max(0.05, finisherWindupCfg)));
      rig.motionPivot.scale.set(1 + 0.10 * wProg, 1 - 0.12 * wProg, 1 + 0.08 * wProg);
    } else if (enhancedVfx && rig.attackHoldTimer > 0 && rig.activeComboStep === 4) {
      // Squash & stretch rõ nét hơn 3 đòn trước ở đòn kết liễu 4: bung giãn đầu quét -> nén gọn khi ghìm đà.
      const prog = 1 - rig.attackHoldTimer / Math.max(0.1, rig.attackHoldMax || 0.46);
      if (prog < 0.26) {
        const k = Math.sin((prog / 0.26) * Math.PI);
        rig.motionPivot.scale.set(1 - 0.10 * k, 1 + 0.15 * k, 1 + 0.14 * k);
      } else if (prog < 0.52) {
        const k = Math.sin(((prog - 0.26) / 0.26) * Math.PI);
        rig.motionPivot.scale.set(1 + 0.11 * k, 1 - 0.11 * k, 1 + 0.05 * k);
      } else {
        rig.motionPivot.scale.set(1, 1, 1);
      }
    } else if (enhancedVfx && rig.attackHoldTimer > 0 && rig.activeComboStep === 3) {
      // Kéo giãn mũi lao về trước ở đòn 3 (đâm).
      const prog = 1 - rig.attackHoldTimer / Math.max(0.1, rig.attackHoldMax || 0.33);
      const k = prog < 0.42 ? Math.sin((prog / 0.42) * Math.PI) : 0;
      rig.motionPivot.scale.set(1 - 0.07 * k, 1 - 0.04 * k, 1 + 0.15 * k);
    } else {
      rig.motionPivot.scale.set(1, 1, 1);
    }
  }

  if (!rig.mixer) return;

  // 1. Thua cuộc (hết ánh sáng hoặc đang ở pha chuyển cảnh 'defeat') -> death.
  if (state.status === 'lost' || forceDeathClip) {
    rig.pendingHitRestart = false;
    if (rig.actions.death) {
      rig.actions.death.timeScale = 1.0;
      playCharacterClip(rig, 'death', 0.12, false);
    }
    rig.mixer.update(frameDt);
    return;
  }

  // 2. Đang lướt Ảnh Bộ (0,15 giây) -> dash (tự huỷ gồng đòn 4 nếu người chơi lướt giữa lúc gồng).
  if (isActivelyDashing || rig.dashHoldTimer > 0) {
    rig.pendingHitRestart = false;
    if (rig.actions.dash) {
      const clipDur = rig.clipDurations.dash || 0.217;
      const targetDur = Math.max(0.16, dashCfgDur + 0.05);
      rig.actions.dash.timeScale = clipDur / targetDur;
      playCharacterClip(rig, 'dash', 0.03, startedDash);
    }
    rig.mixer.update(frameDt);
    return;
  }

  // 3. Đang gồng đòn 4 (state.player.attack.windup > 0): đồng bộ trực tiếp đoạn 0,00..0,15 s của 'attack_finisher'.
  if (isWindingFinisher) {
    rig.pendingHitRestart = false;
    const finAction = rig.actions.attack_finisher;
    if (finAction) {
      const wProg = Math.max(0, Math.min(1, 1 - p.attack.windup / Math.max(0.05, finisherWindupCfg)));
      if (rig.currentClip !== 'attack_finisher') {
        playCharacterClip(rig, 'attack_finisher', 0.03, true);
      }
      finAction.paused = false;
      finAction.enabled = true;
      finAction.setEffectiveWeight(1);
      finAction.timeScale = 1.0;
      finAction.time = wProg * 0.15;
      rig.mixer.update(0);
    } else {
      rig.mixer.update(frameDt);
    }
    return;
  }

  // 4. Đang vung Hỏa Trảm: chọn clip theo comboStep (1: attack, 2: attack_alt, 3: attack_thrust, 4: attack_finisher).
  if (p.attack.time > 0 || rig.attackHoldTimer > 0) {
    rig.pendingHitRestart = false;
    const step = enhancedVfx ? rig.activeComboStep || p.attack.combo || 1 : 0;
    let slashClip;
    if (!enhancedVfx) {
      slashClip = rig.slashVariant === 1 && rig.actions.attack_alt ? 'attack_alt' : 'attack';
    } else if (step === 4) {
      slashClip = rig.actions.attack_finisher ? 'attack_finisher' : 'attack';
    } else if (step === 3) {
      slashClip = rig.actions.attack_thrust ? 'attack_thrust' : 'attack';
    } else if (step === 2) {
      slashClip = rig.actions.attack_alt ? 'attack_alt' : 'attack';
    } else {
      slashClip = 'attack';
    }

    const action = rig.actions[slashClip] || rig.actions.attack;
    if (action) {
      const clipDur = rig.clipDurations[slashClip] || 0.333;
      if (slashClip === 'attack_finisher') {
        // Nối liền mạch từ đúng mốc 0,15 s (hết gồng) sang phần quét 180° + theo đà 0,15..0,60 s!
        const remDur = Math.max(0.25, clipDur - 0.15);
        action.timeScale = remDur / Math.max(0.30, rig.attackHoldMax || 0.46);
        if (startedAttack) {
          playCharacterClip(rig, slashClip, 0.02, true);
          action.time = 0.15;
        } else if (rig.currentClip !== slashClip) {
          playCharacterClip(rig, slashClip, 0.03, false);
        }
      } else if (slashClip === 'attack_thrust') {
        action.timeScale = clipDur / Math.max(0.22, rig.attackHoldMax || 0.33);
        playCharacterClip(rig, slashClip, 0.025, startedAttack);
      } else {
        const swingWindow = Math.min(0.32, attackCooldown * 0.94);
        action.timeScale = clipDur / Math.max(0.18, swingWindow);
        playCharacterClip(rig, slashClip, 0.03, startedAttack);
      }
    }
    rig.mixer.update(frameDt);
    return;
  }

  // 5. Trúng đòn mất ánh sáng -> hit.
  if (rig.hitHoldTimer > 0 && rig.actions.hit) {
    const restartHit = rig.pendingHitRestart;
    rig.pendingHitRestart = false;
    const clipDur = rig.clipDurations.hit || 0.25;
    rig.actions.hit.timeScale = clipDur / 0.25;
    playCharacterClip(rig, 'hit', 0.04, restartHit);
    rig.mixer.update(frameDt);
    return;
  }
  rig.pendingHitRestart = false;

  // 6. Di chuyển -> run, đứng yên -> idle.
  if (p.moving) {
    if (rig.actions.run) rig.actions.run.timeScale = 1.05;
    playCharacterClip(rig, 'run', 0.10, false);
  } else {
    if (rig.actions.idle) rig.actions.idle.timeScale = 1.0;
    playCharacterClip(rig, 'idle', 0.14, false);
  }

  rig.mixer.update(frameDt);
}

/**
 * Khởi tạo cụm mô hình nhân vật (mặc định Người giữ đèn `keeper.glb` nén Draco), kèm socket gắn vũ khí/đèn
 * để dùng chung cho trận đấu và cho màn trưng bày nhân vật / vũ khí ở sảnh chính.
 *
 * @param {THREE.Scene} scene
 * @param {ReturnType<import('./shaders/index.js').createLanternUniforms>} sharedUniforms
 * @param {object} [options]
 * @param {GLTFLoader} [options.gltfLoader] Bộ nạp GLTF tuỳ chọn (mặc định dùng bộ nạp Draco dùng chung).
 * @param {string} [options.modelUrl] Đường dẫn file `.glb` nhân vật (mặc định `keeper.glb`).
 * @param {string} [options.weaponAnchorName='lantern_core'] Tên xương gắn đèn/vũ khí trên bộ xương.
 * @param {boolean} [options.enableAfterimages=true] Có khởi tạo pool bóng mờ Ảnh Bộ hay không.
 * @param {number} [options.afterimageCount=5] Số bóng mờ trong pool nếu bật.
 * @param {THREE.Material} [options.charOutlineMat] Vật liệu viền nhân vật dùng chung.
 * @param {THREE.Material} [options.cageOutlineMat] Vật liệu viền vũ khí/lồng đèn dùng chung.
 * @param {object} [options.palette] Bảng màu tuỳ biến cho trang phục/nhân vật khác về sau.
 */
export function createCharacterRig(scene, sharedUniforms, options = {}) {
  const loader = options.gltfLoader || getSharedCharacterLoader();
  const modelUrl = options.modelUrl || KEEPER_MODEL_URL;
  const weaponAnchorName = options.weaponAnchorName || 'lantern_core';
  const enableAfterimages = options.enableAfterimages !== false;
  const ghostCount = enableAfterimages ? (options.afterimageCount ?? DEFAULT_DASH_GHOST_COUNT) : 0;

  const charOutlineMat =
    options.charOutlineMat ||
    createOutlineMaterial({ width: 0.022, color: PALETTE.outline }, sharedUniforms);
  const cageOutlineMat =
    options.cageOutlineMat ||
    createOutlineMaterial({ width: 0.012, color: PALETTE.outline }, sharedUniforms);

  const pal = options.palette || {};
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

  // Neo tâm đèn/vũ khí dự phòng đúng vị trí tay phải trước khi file .glb giải mã xong.
  const fallbackAnchor = new THREE.Object3D();
  fallbackAnchor.position.set(
    DEFAULT_LANTERN_OFFSET.x,
    DEFAULT_LANTERN_OFFSET.y,
    DEFAULT_LANTERN_OFFSET.z,
  );
  motionPivot.add(fallbackAnchor);

  // Socket gắn vũ khí / đèn lồng đang chọn (tự chuyển sang xương lantern_core ngay khi .glb nạp xong).
  const weaponSocket = new THREE.Group();
  fallbackAnchor.add(weaponSocket);

  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 1.45),
    createLanternHaloMaterial(sharedUniforms),
  );
  halo.renderOrder = 3;
  scene.add(halo);
  scene.add(group);

  const dashGhosts = [];
  for (let i = 0; i < ghostCount; i++) {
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
    { color: pal.cloak ?? PALETTE.playerCloak, lightHeightBias: 0.28, rimStrength: 0.78 },
    sharedUniforms,
  );
  const mantleMat = createToonLanternMaterial(
    { color: pal.accent ?? PALETTE.playerAccent, lightHeightBias: 0.28, rimStrength: 0.68 },
    sharedUniforms,
  );
  const trimMat = createToonLanternMaterial(
    { color: pal.trim ?? PALETTE.playerTrim, lightHeightBias: 0.28, rimStrength: 0.52 },
    sharedUniforms,
  );
  const cageMat = createToonLanternMaterial(
    { color: pal.weaponMetal ?? PALETTE.lanternMetal, lightHeightBias: 0.22, rimStrength: 0.72 },
    sharedUniforms,
  );
  const eyeMat = createToonLanternMaterial(
    {
      color: pal.eyeColor ?? 0xffe29a,
      emissive: PALETTE.lanternCore,
      emissiveIntensity: 0.95,
      lightHeightBias: 0.2,
      rimStrength: 0.2,
    },
    sharedUniforms,
  );
  const flameMat = createLanternFlameMaterial(sharedUniforms);

  let disposed = false;
  let customWeapon = null;

  const rig = {
    group,
    motionPivot,
    shadowMesh,
    fallbackAnchor,
    weaponSocket,
    lanternBone: null,
    eyeMat,
    bodyBlinkMeshes: [],
    defaultWeaponMeshes: [],
    halo,
    dashGhosts,
    ghostCursor: 0,
    ghostEmitTimer: 0,
    dashYaw: 0,
    hasDashYaw: false,
    dashLandingTimer: 0,
    wasDashing: false,
    slashVariant: 1,
    activeComboStep: 1,
    mixer: null,
    actions: Object.create(null),
    clipDurations: Object.create(null),
    currentClip: null,
    attackHoldTimer: 0,
    attackHoldMax: 0.30,
    dashHoldTimer: 0,
    hitHoldTimer: 0,
    prevAttackTime: 0,
    prevDashTime: 0,
    pendingAttackRestart: false,
    pendingDashRestart: false,
    pendingHitRestart: false,

    /** Lấy neo xương vũ khí/đèn thực tế (hoặc neo dự phòng khi .glb đang giải mã). */
    getWeaponAnchor() {
      return rig.lanternBone || rig.fallbackAnchor;
    },

    /** Ghi toạ độ thế giới của tâm đèn/vũ khí vào vector đích (không cấp phát mới). */
    getLanternWorldPosition(outVec) {
      rig.group.updateMatrixWorld(true);
      const anchor = rig.lanternBone || rig.fallbackAnchor;
      return anchor.getWorldPosition(outVec);
    },

    /**
     * Gắn hoặc đổi mô hình vũ khí/đèn đang chọn vào tay nhân vật (truyền `null` để dùng lại đèn mặc định).
     * @param {THREE.Object3D | null} nextWeapon
     */
    setWeaponModel(nextWeapon) {
      if (customWeapon && customWeapon.parent === weaponSocket) {
        weaponSocket.remove(customWeapon);
      }
      customWeapon = nextWeapon || null;
      if (customWeapon) {
        weaponSocket.add(customWeapon);
      }
      const showDefault = customWeapon === null;
      for (let i = 0; i < rig.defaultWeaponMeshes.length; i++) {
        rig.defaultWeaponMeshes[i].visible = showDefault;
      }
    },

    /** Ẩn ngay toàn bộ bóng mờ Ảnh Bộ (0 draw call). */
    hideAfterimages() {
      for (let i = 0; i < rig.dashGhosts.length; i++) {
        const slot = rig.dashGhosts[i];
        slot.active = false;
        slot.age = 0;
        slot.group.visible = false;
        slot.mat.uniforms.uOpacity.value = 0;
      }
    },

    /** Bật/tắt hiển thị các mảng thân nhân vật (phục vụ nhấp nháy miễn sát thương). */
    setBodyVisible(visible) {
      for (let i = 0; i < rig.bodyBlinkMeshes.length; i++) {
        rig.bodyBlinkMeshes[i].visible = visible;
      }
    },

    /** Đồng bộ quầng sáng đèn, bóng tiếp xúc và độ tự sáng mắt theo camera (0 cấp phát). */
    syncHaloAndShadow(camera, lanternWorldPos, activeFlicker, aliveScale, scratchDir) {
      scratchDir.subVectors(camera.position, lanternWorldPos).normalize();
      rig.halo.position.copy(lanternWorldPos).addScaledVector(scratchDir, 0.22);
      rig.halo.quaternion.copy(camera.quaternion);
      const haloScale = (1.08 + activeFlicker * 0.24) * aliveScale;
      rig.halo.scale.set(haloScale, haloScale, 1);
      rig.halo.visible = aliveScale > 0.01;
      rig.shadowMesh.visible = aliveScale > 0.01;
      rig.eyeMat.uniforms.uEmissiveIntensity.value = 0.95 * aliveScale;
    },

    /** Gỡ toàn bộ node của nhân vật khỏi scene khi thay nhân vật trưng bày khác. */
    dispose() {
      disposed = true;
      scene.remove(group);
      scene.remove(halo);
      for (let i = 0; i < dashGhosts.length; i++) {
        scene.remove(dashGhosts[i].group);
      }
    },
  };

  loader.load(
    modelUrl,
    (gltf) => {
      if (disposed) return;
      const modelRoot = gltf.scene;

      const meshes = [];
      modelRoot.traverse((node) => {
        if (node.isMesh) meshes.push(node);
      });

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
          rig.defaultWeaponMeshes.push(node);
          node.visible = customWeapon === null;
          return;
        }

        if (name.includes('LanternCage')) {
          node.material = cageMat;
          attachOutline(node, cageOutlineMat);
          rig.defaultWeaponMeshes.push(node);
          node.visible = customWeapon === null;
          return;
        }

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

      rig.lanternBone = modelRoot.getObjectByName(weaponAnchorName) || null;
      if (rig.lanternBone) {
        rig.lanternBone.add(weaponSocket);
      }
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
      playCharacterClip(rig, 'idle', 0, false);
    },
    undefined,
    (err) => {
      console.error('Không nạp được model nhân vật:', err);
    },
  );

  return rig;
}
