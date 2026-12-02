// Bộ điều khiển chuyển cảnh đồng nhất bằng ngôn ngữ ống kính vùng sáng đèn lồng (T25).
// Mọi bảng màu chuyển cảnh chỉ dùng: đen nền (#050408), cam đèn lồng (#ff8b2e..#ffa644) và kem ấm (#fff0cf).
// Không chớp trắng màn hình, không dùng màu tím cho hiệu ứng người chơi/đèn lồng,
// không bao giờ ghi vào state hay state.lightRadius, và không cấp phát object trong vòng lặp vẽ.

import * as THREE from 'three';
import { PALETTE } from './shaders/index.js';

const CLOSE_LANTERN_RADIUS = 0.6;
const BOSS_HALL_FULL_RADIUS = 48.0;
const BASE_FOG_NEAR = 20.0;
const BASE_FOG_FAR = 44.0;
const HALL_FOG_NEAR = 58.0;
const HALL_FOG_FAR = 98.0;

const RECENT_KILL_CAPACITY = 12;
const MAX_MOTES = 48;

// Thông số góc nhìn, vùng sáng và đốm tro bay cho cảnh sảnh chính ('menu' - T27).
export const MENU_FACING = 0.54;
const MENU_LIGHT_RADIUS = 4.6;
const MENU_FOG_NEAR = 8.5;
const MENU_FOG_FAR = 15.5;
const MENU_CAM_ADD_X = -6.15;
const MENU_CAM_ADD_Y = -11.15;
const MENU_CAM_ADD_Z = -6.15;
const MENU_LOOK_ADD_Y = 0.28;
const MENU_MOTE_COUNT = 16;

const MOTE_VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;

void main() {
  vUv = uv;
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(1.0, 0.62, 0.24);
  #endif

  // Luôn hướng mặt phẳng hạt đốm sáng về phía camera (billboard trong view space) mà không tốn CPU quaternion.
  vec4 centerWorld = vec4(0.0, 0.0, 0.0, 1.0);
  float sx = 1.0;
  float sy = 1.0;
  #ifdef USE_INSTANCING
    centerWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    sx = length(instanceMatrix[0].xyz);
    sy = length(instanceMatrix[1].xyz);
  #else
    centerWorld = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  #endif

  vec4 mvCenter = viewMatrix * centerWorld;
  mvCenter.xy += position.xy * vec2(sx, sy);
  gl_Position = projectionMatrix * mvCenter;
}
`;

const MOTE_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;

void main() {
  float intensity = max(max(vColor.r, vColor.g), vColor.b);
  if (intensity <= 0.005) discard;

  float d = length(vUv * 2.0 - 1.0);
  if (d >= 1.0) discard;

  // Vầng ngoài cam đèn lồng mềm + tâm kem ấm dịu, tuyệt đối không chói trắng gắt.
  float outerGlow = pow(clamp(1.0 - d, 0.0, 1.0), 2.1);
  float creamCore = pow(clamp(1.0 - d * 2.15, 0.0, 1.0), 1.8);

  vec3 baseWarm = vColor / max(0.001, intensity);
  vec3 creamTint = vec3(1.0, 0.94, 0.81);
  vec3 col = mix(baseWarm, creamTint, creamCore * 0.78) * intensity;
  float alpha = clamp((outerGlow * 0.68 + creamCore * 0.82) * min(1.0, intensity), 0.0, 0.96);

  gl_FragColor = vec4(col, alpha);
}
`;

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t) {
  const k = 1 - clamp01(t);
  return 1 - k * k * k;
}

function easeInCubic(t) {
  const k = clamp01(t);
  return k * k * k;
}

function easeInOutCubic(t) {
  const k = clamp01(t);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) * 0.5;
}

/**
 * Khởi tạo bộ điều khiển hiệu ứng chuyển cảnh gắn vào scene và camera.
 * @param {THREE.Scene} scene
 * @param {THREE.PerspectiveCamera} camera
 */
export function createTransitionController(scene, camera) {
  // Kiểm tra cài đặt giảm chuyển động một lần duy nhất (không gọi matchMedia lặp lại mỗi khung hình).
  const reducedMotionQuery =
    typeof globalThis.matchMedia === 'function'
      ? globalThis.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  function isReducedMotion() {
    if (reducedMotionQuery) return Boolean(reducedMotionQuery.matches);
    if (typeof globalThis.matchMedia === 'function') {
      return Boolean(globalThis.matchMedia('(prefers-reduced-motion: reduce)')?.matches);
    }
    return false;
  }

  // Màn che tối đen thuần (#050408) gắn sát trước ống kính camera: ẩn hoàn toàn (0 draw call) khi chơi thường.
  const veilGeo = new THREE.PlaneGeometry(2.4, 2.4);
  const veilMat = new THREE.MeshBasicMaterial({
    color: PALETTE.background,
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
  });
  const veilMesh = new THREE.Mesh(veilGeo, veilMat);
  veilMesh.position.set(0, 0, -0.22);
  veilMesh.renderOrder = 999;
  veilMesh.frustumCulled = false;
  veilMesh.visible = false;
  camera.add(veilMesh);
  if (!camera.parent) {
    scene.add(camera);
  }

  // InstancedMesh duy nhất (1 draw call khi hiện, 0 draw call khi ẩn) cho:
  // - Đốm tro lửa cam nhỏ bay từ chỗ quái chết về đèn lồng ('roomClear')
  // - Dòng ánh sáng cam-kem trào từ hốc ngực Người Nuốt Đèn chảy về đèn lồng ('bossVictory')
  const moteGeo = new THREE.PlaneGeometry(1, 1);
  const moteMat = new THREE.ShaderMaterial({
    vertexShader: MOTE_VERTEX,
    fragmentShader: MOTE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const moteIM = new THREE.InstancedMesh(moteGeo, moteMat, MAX_MOTES);
  moteIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  moteIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_MOTES * 3), 3);
  moteIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
  moteIM.frustumCulled = false;
  moteIM.count = 0;
  moteIM.visible = false;
  moteIM.renderOrder = 5;
  scene.add(moteIM);

  // Vòng đệm cố định lưu toạ độ các quái vừa bị tiêu diệt trong phòng để bay đốm lửa lúc 'roomClear'.
  const recentKills = [];
  for (let i = 0; i < RECENT_KILL_CAPACITY; i++) {
    recentKills.push({ active: false, x: 0, z: 0 });
  }
  let killCursor = 0;
  let killCount = 0;

  // Pool hạt đốm sáng cố định (không tạo mới trong vòng lặp).
  const motes = [];
  for (let i = 0; i < MAX_MOTES; i++) {
    motes.push({
      active: false,
      sx: 0,
      sy: 0,
      sz: 0,
      cx: 0,
      cy: 0,
      cz: 0,
      delay: 0,
      span: 0.5,
      size: 0.22,
      warmth: 0.5,
    });
  }

  // Biến tạm dùng lại để tính ma trận hạt mà không tạo rác GC.
  const tmpMat4 = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  const orangeCol = new THREE.Color(0xff9234);
  const creamCol = new THREE.Color(0xfff0cf);

  // Trạng thái nội bộ theo dõi chuyển pha.
  let activePhase = null;
  let phaseElapsedSec = 0;
  let roomClearMotesSpawned = false;
  let bossStreamInitialized = false;
  let victoryHallLitLatch = false;
  let introFromMenu = false;
  let roomIntroAfterGameIntro = false;
  let menuExitCamX = MENU_CAM_ADD_X;
  let menuExitCamY = MENU_CAM_ADD_Y;
  let menuExitCamZ = MENU_CAM_ADD_Z;
  let menuExitLookY = MENU_LOOK_ADD_Y;
  let menuExitRadius = MENU_LIGHT_RADIUS;
  let menuExitElapsed = 0;
  let liveCamAddX = 0;
  let liveCamAddY = 0;
  let liveCamAddZ = 0;
  let liveLookAddY = 0;
  let residualCamX = 0;
  let residualCamY = 0;
  let residualCamZ = 0;
  let residualLookY = 0;
  let capturedRadius = 9.0;
  let lastLiveRadius = 9.0;
  let lastNonZeroRadius = 9.0;
  let hasBossPos = false;
  let bossHollowX = 0;
  let bossHollowY = 1.48;
  let bossHollowZ = -3.2;
  let lastStateRef = null;
  let prng = 0x51f2a9c3;

  // Cấu hình cố định cho các đốm tro cam bay chậm lên ở sảnh chính (tính trước 1 lần, 0 cấp phát mỗi khung hình).
  const menuMoteSpecs = [];
  for (let i = 0; i < MENU_MOTE_COUNT; i++) {
    const u1 = ((i * 0.61803398875) % 1);
    const u2 = (((i * 7 + 3) % MENU_MOTE_COUNT) / MENU_MOTE_COUNT);
    menuMoteSpecs.push({
      angle: u1 * Math.PI * 2,
      radius: 0.55 + u2 * 2.25,
      yStart: 0.08 + ((i * 0.37) % 0.26),
      rise: 1.65 + ((i * 0.29) % 0.65),
      period: 5.8 + ((i * 0.83) % 3.4),
      phaseOffset: (i * 0.417) % 1.0,
      swayAmp: 0.09 + ((i * 0.19) % 0.14),
      swayFreq: 0.75 + ((i * 0.23) % 0.65),
      size: 0.055 + ((i * 0.31) % 0.055),
      warmth: 0.30 + ((i * 0.43) % 0.55),
    });
  }

  // Kết quả xuất ra mỗi khung hình (tái sử dụng 1 object duy nhất).
  const out = {
    hasOverride: false,
    phase: null,
    displayRadius: 9.0,
    fogNear: BASE_FOG_NEAR,
    fogFar: BASE_FOG_FAR,
    timeScale: 1.0,
    camAddX: 0.0,
    camAddY: 0.0,
    camAddZ: 0.0,
    lookAddY: 0.0,
    flickerOverride: -1.0, // < 0 nghĩa là dùng lập loè mặc định
    menuFlameBoost: 0.0,
    warmthBoost: 0.0,
    flameVisibility: 1.0,
    forceDeathClip: false,
    reducedMotion: false,
    hasYawOverride: false,
    yawOverride: 0.0,
  };

  function nextRand() {
    prng = (Math.imul(prng, 1664525) + 1013904223) >>> 0;
    return prng / 4294967296;
  }

  function resetKillBuffer() {
    killCursor = 0;
    killCount = 0;
    for (let i = 0; i < RECENT_KILL_CAPACITY; i++) {
      recentKills[i].active = false;
    }
  }

  function clearMotes() {
    for (let i = 0; i < MAX_MOTES; i++) {
      motes[i].active = false;
    }
    moteIM.count = 0;
    moteIM.visible = false;
  }

  function setVeilOpacity(alpha) {
    const a = clamp01(alpha);
    if (a <= 0.002) {
      veilMesh.visible = false;
      veilMat.opacity = 0;
    } else {
      veilMesh.visible = true;
      veilMat.opacity = a;
    }
  }

  /** Ghi nhận vị trí quái chết và vị trí Boss từ luồng sự kiện gameplay (chỉ đọc events). */
  function handleEvents(events) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'roomStarted') {
        resetKillBuffer();
        clearMotes();
        victoryHallLitLatch = false;
        hasBossPos = false;
      } else if (ev.type === 'enemyKilled') {
        if (ev.pos) {
          if (ev.enemyType === 'boss') {
            bossHollowX = ev.pos.x;
            bossHollowY = 1.48;
            bossHollowZ = ev.pos.z;
            hasBossPos = true;
          } else if (ev.enemyType !== 'pillar') {
            const slot = recentKills[killCursor];
            killCursor = (killCursor + 1) % RECENT_KILL_CAPACITY;
            slot.active = true;
            slot.x = ev.pos.x;
            slot.z = ev.pos.z;
            if (killCount < RECENT_KILL_CAPACITY) killCount++;
          }
        }
      }
    }
  }

  function spawnRoomClearMotes(playerX, playerZ, lanternPos) {
    roomClearMotesSpawned = true;
    const moteTotal = Math.min(20, Math.max(10, killCount * 3));
    for (let i = 0; i < MAX_MOTES; i++) {
      const m = motes[i];
      if (i >= moteTotal) {
        m.active = false;
        continue;
      }
      m.active = true;
      let sx = 0;
      let sz = 0;
      if (killCount > 0) {
        // Lấy ưu tiên các vị trí quái vừa ngã xuống gần cuối đợt.
        const backIdx = (killCursor - 1 - (i % killCount) + RECENT_KILL_CAPACITY * 2) % RECENT_KILL_CAPACITY;
        const kSlot = recentKills[backIdx];
        sx = kSlot.x + (nextRand() - 0.5) * 0.55;
        sz = kSlot.z + (nextRand() - 0.5) * 0.55;
      } else {
        const ang = (i / moteTotal) * Math.PI * 2 + nextRand() * 0.35;
        const dist = 2.4 + nextRand() * 2.2;
        sx = playerX + Math.cos(ang) * dist;
        sz = playerZ + Math.sin(ang) * dist;
      }
      m.sx = sx;
      m.sy = 0.22 + nextRand() * 0.24;
      m.sz = sz;

      // Điểm uốn cong nâng cao và lệch ngang nhẹ tạo quỹ đạo bay mềm như đom đóm lửa hút về đèn.
      const midX = (sx + lanternPos.x) * 0.5;
      const midZ = (sz + lanternPos.z) * 0.5;
      const dx = lanternPos.x - sx;
      const dz = lanternPos.z - sz;
      const sideSign = i % 2 === 0 ? 1 : -1;
      const curveOffset = (0.35 + nextRand() * 0.55) * sideSign;
      const len = Math.max(0.2, Math.hypot(dx, dz));
      m.cx = midX + (-dz / len) * curveOffset;
      m.cy = 1.45 + nextRand() * 0.85;
      m.cz = midZ + (dx / len) * curveOffset;

      m.delay = 0.10 + (i / moteTotal) * 0.28 + nextRand() * 0.05;
      m.span = 0.44 + nextRand() * 0.14;
      m.size = 0.22 + nextRand() * 0.12;
      m.warmth = 0.35 + nextRand() * 0.55;
    }
  }

  function initBossStreamMotes(playerX, playerZ) {
    bossStreamInitialized = true;
    if (!hasBossPos) {
      bossHollowX = playerX;
      bossHollowY = 1.48;
      bossHollowZ = playerZ - 3.4;
    }
    for (let i = 0; i < MAX_MOTES; i++) {
      const m = motes[i];
      m.active = true;
      m.sx = bossHollowX + (nextRand() - 0.5) * 0.28;
      m.sy = bossHollowY + (nextRand() - 0.5) * 0.26;
      m.sz = bossHollowZ + (nextRand() - 0.5) * 0.28;
      // Lưu độ lệch xoắn ngang trong cx/cy/cz để tính trực tiếp với vị trí đèn lồng thực mỗi khung hình.
      m.cx = ((i % 2 === 0 ? 1 : -1) * (0.42 + nextRand() * 0.48));
      m.cy = 2.05 + nextRand() * 0.75;
      m.cz = (nextRand() - 0.5) * 0.4;
      m.delay = 0.05 + (i / MAX_MOTES) * 0.42;
      m.span = 0.26 + nextRand() * 0.08;
      m.size = 0.34 + nextRand() * 0.22;
      m.warmth = 0.45 + nextRand() * 0.55;
    }
  }

  function renderHomingMotes(progress, lanternPos, isBossStream) {
    let liveCount = 0;

    // Riêng 'bossVictory': hạt đầu tiên đóng vai quầng sáng ấm trào ra ngay tại hốc ngực Người Nuốt Đèn.
    if (isBossStream && progress > 0.03 && progress < 0.68) {
      const wellIn = smoothstep(0.03, 0.18, progress);
      const wellOut = 1 - smoothstep(0.46, 0.68, progress);
      const wellStrength = wellIn * wellOut;
      if (wellStrength > 0.01) {
        const wellSize = 0.95 + 0.55 * wellStrength;
        tmpPos.set(bossHollowX, bossHollowY, bossHollowZ);
        tmpScale.set(wellSize, wellSize, 1);
        tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
        moteIM.setMatrixAt(liveCount, tmpMat4);
        tmpColor.copy(orangeCol).lerp(creamCol, 0.65).multiplyScalar(1.35 * wellStrength);
        moteIM.setColorAt(liveCount, tmpColor);
        liveCount++;
      }
    }

    const startIdx = liveCount;
    for (let i = startIdx; i < MAX_MOTES; i++) {
      const m = motes[i];
      if (!m.active) continue;
      const localT = (progress - m.delay) / Math.max(0.05, m.span);
      if (localT <= 0 || localT >= 1) continue;

      const t = easeInOutCubic(localT);
      const inv = 1 - t;

      let ctrlX = m.cx;
      let ctrlY = m.cy;
      let ctrlZ = m.cz;
      if (isBossStream) {
        const dx = lanternPos.x - m.sx;
        const dz = lanternPos.z - m.sz;
        const len = Math.max(0.2, Math.hypot(dx, dz));
        ctrlX = (m.sx + lanternPos.x) * 0.5 + (-dz / len) * m.cx;
        ctrlY = m.cy;
        ctrlZ = (m.sz + lanternPos.z) * 0.5 + (dx / len) * m.cx + m.cz * 0.25;
      }

      // Đường cong Bezier bậc 2 từ điểm xuất phát -> đỉnh vòng cung -> tâm đèn lồng.
      const px = inv * inv * m.sx + 2 * inv * t * ctrlX + t * t * lanternPos.x;
      const py = inv * inv * m.sy + 2 * inv * t * ctrlY + t * t * lanternPos.y;
      const pz = inv * inv * m.sz + 2 * inv * t * ctrlZ + t * t * lanternPos.z;

      const env = Math.sin(localT * Math.PI);
      const curSize = m.size * (0.45 + 0.75 * env);
      tmpPos.set(px, py, pz);
      tmpScale.set(curSize, curSize, 1);
      tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
      moteIM.setMatrixAt(liveCount, tmpMat4);

      const brightness = (isBossStream ? 1.32 : 1.18) * Math.min(1, env * 1.35);
      tmpColor.copy(orangeCol).lerp(creamCol, m.warmth).multiplyScalar(brightness);
      moteIM.setColorAt(liveCount, tmpColor);
      liveCount++;
    }

    moteIM.count = liveCount;
    moteIM.visible = liveCount > 0;
    if (liveCount > 0) {
      moteIM.instanceMatrix.needsUpdate = true;
      if (moteIM.instanceColor) moteIM.instanceColor.needsUpdate = true;
    }
  }

  /** Vẽ vài đốm tro cam nhỏ bay chậm lên trong vùng sáng sảnh chính ('menu'), không cấp phát bộ nhớ. */
  function renderMenuAshMotes(menuElapsed, fadeScale = 1.0) {
    if (fadeScale <= 0.005) {
      clearMotes();
      return;
    }
    let liveCount = 0;
    for (let i = 0; i < MENU_MOTE_COUNT; i++) {
      const s = menuMoteSpecs[i];
      const rawCycle = (menuElapsed / s.period + s.phaseOffset) % 1.0;
      const localT = rawCycle < 0 ? rawCycle + 1.0 : rawCycle;
      const env = Math.sin(localT * Math.PI);
      if (env <= 0.01) continue;

      const driftAngle = s.angle + localT * 0.35;
      const swayX = Math.sin(menuElapsed * s.swayFreq + i * 1.7) * s.swayAmp;
      const swayZ = Math.cos(menuElapsed * (s.swayFreq * 0.85) + i * 2.3) * s.swayAmp;
      const px = Math.cos(driftAngle) * s.radius + swayX;
      const py = s.yStart + localT * s.rise;
      const pz = Math.sin(driftAngle) * s.radius + swayZ;

      const curSize = s.size * (0.65 + 0.55 * env);
      tmpPos.set(px, py, pz);
      tmpScale.set(curSize, curSize, 1);
      tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
      moteIM.setMatrixAt(liveCount, tmpMat4);

      const brightness = 0.88 * env * fadeScale;
      tmpColor.copy(orangeCol).lerp(creamCol, s.warmth).multiplyScalar(brightness);
      moteIM.setColorAt(liveCount, tmpColor);
      liveCount++;
    }

    moteIM.count = liveCount;
    moteIM.visible = liveCount > 0;
    if (liveCount > 0) {
      moteIM.instanceMatrix.needsUpdate = true;
      if (moteIM.instanceColor) moteIM.instanceColor.needsUpdate = true;
    }
  }

  function shortestAngleDelta(fromRad, toRad) {
    let d = (toRad - fromRad) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    else if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  /**
   * Bước 1 đầu mỗi khung hình: cập nhật đồng hồ pha và trả về hệ số tốc độ mixer/hạt (timeScale) + cờ chạy clip 'death'
   * trước khi cập nhật xương nhân vật (nhằm lấy toạ độ thực lanternWorldPos mới nhất cho bước 2).
   * @param {object} state
   * @param {{ phase: string | null, progress: number, elapsed?: number } | null | undefined} presentation
   * @param {number} frameDt
   */
  function stepTiming(state, presentation, frameDt) {
    const prevPhaseBeforeReset = activePhase;
    if (lastStateRef !== null && state !== lastStateRef) {
      resetKillBuffer();
      clearMotes();
      activePhase = null;
      phaseElapsedSec = 0;
      victoryHallLitLatch = false;
      hasBossPos = false;
      lastLiveRadius = Math.max(0, state.lightRadius);
      lastNonZeroRadius = Math.max(2.5, state.lightRadius || 9.0);
    }
    lastStateRef = state;

    const reducedMotion = isReducedMotion();
    const phase = presentation?.phase ?? null;

    if (phase !== activePhase) {
      if (phase === 'menu') {
        introFromMenu = false;
        victoryHallLitLatch = false;
        clearMotes();
      } else if (phase === 'gameIntro') {
        introFromMenu = prevPhaseBeforeReset === 'menu';
        roomIntroAfterGameIntro = false;
        if (!introFromMenu) {
          clearMotes();
        }
      } else if (phase === 'roomIntro') {
        introFromMenu = false;
        roomIntroAfterGameIntro = prevPhaseBeforeReset === 'gameIntro';
        residualCamX = roomIntroAfterGameIntro ? liveCamAddX : 0;
        residualCamY = roomIntroAfterGameIntro ? liveCamAddY : 0;
        residualCamZ = roomIntroAfterGameIntro ? liveCamAddZ : 0;
        residualLookY = roomIntroAfterGameIntro ? liveLookAddY : 0;
        capturedRadius = lastLiveRadius;
        clearMotes();
      } else if (phase === 'roomClear') {
        introFromMenu = false;
        capturedRadius = lastLiveRadius;
        roomClearMotesSpawned = false;
        clearMotes();
      } else if (phase === 'cardOutro') {
        introFromMenu = false;
        capturedRadius = Math.max(CLOSE_LANTERN_RADIUS, lastLiveRadius);
        clearMotes();
      } else if (phase === 'bossVictory') {
        introFromMenu = false;
        capturedRadius = Math.max(2.2, lastNonZeroRadius);
        bossStreamInitialized = false;
        victoryHallLitLatch = true;
        clearMotes();
      } else if (phase === 'defeat') {
        introFromMenu = false;
        capturedRadius = Math.max(2.2, lastNonZeroRadius);
        clearMotes();
      } else {
        introFromMenu = false;
        clearMotes();
      }
      activePhase = phase;
      phaseElapsedSec = 0;
    } else if (phase !== null) {
      phaseElapsedSec += frameDt;
    }

    out.timeScale = 1.0;
    out.forceDeathClip = phase === 'defeat';
    out.reducedMotion = reducedMotion;

    if (!reducedMotion) {
      if (phase === 'roomClear' && phaseElapsedSec < 0.10) {
        out.timeScale = 0.0;
      } else if (phase === 'bossVictory') {
        if (phaseElapsedSec < 0.15) {
          out.timeScale = 0.0;
        } else if (phaseElapsedSec < 1.15) {
          out.timeScale = 0.35;
        } else if (phaseElapsedSec < 1.40) {
          out.timeScale = 0.35 + 0.65 * ((phaseElapsedSec - 1.15) / 0.25);
        }
      }
    }

    return out;
  }

  /**
   * Bước 2 sau khi đã có lanternWorldPos: tính bán kính hiển thị (displayRadius), sương mù, camera, màn che và hạt đốm sáng.
   * Tuyệt đối không ghi vào state hay state.lightRadius.
   * @param {object} state
   * @param {{ phase: string | null, progress: number } | null | undefined} presentation
   * @param {number} elapsedTime
   * @param {number} playerX
   * @param {number} playerZ
   * @param {THREE.Vector3} lanternWorldPos
   * @param {number} smoothedGameplayRadius
   */
  function update(
    state,
    presentation,
    elapsedTime,
    playerX,
    playerZ,
    lanternWorldPos,
    smoothedGameplayRadius,
  ) {
    // Luôn theo dõi vị trí Boss khi còn sống để nhớ chính xác toạ độ hốc ngực lúc Boss ngã xuống.
    const enemies = state.enemies;
    if (Array.isArray(enemies)) {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.type === 'boss') {
          bossHollowX = e.pos.x;
          bossHollowY = 1.48;
          bossHollowZ = e.pos.z;
          hasBossPos = true;
          break;
        }
      }
    }

    const reducedMotion = isReducedMotion();
    const phase = presentation?.phase ?? null;
    const progress = clamp01(presentation?.progress ?? 0);

    // Đặt lại giá trị mặc định của struct xuất (giữ nguyên timeScale và forceDeathClip từ stepTiming).
    out.hasOverride = false;
    out.phase = phase;
    out.displayRadius = smoothedGameplayRadius;
    out.fogNear = BASE_FOG_NEAR;
    out.fogFar = BASE_FOG_FAR;
    out.camAddX = 0.0;
    out.camAddY = 0.0;
    out.camAddZ = 0.0;
    out.lookAddY = 0.0;
    out.flickerOverride = -1.0;
    out.menuFlameBoost = 0.0;
    out.warmthBoost = 0.0;
    out.flameVisibility = 1.0;
    out.hasYawOverride = false;
    out.yawOverride = 0.0;

    const stateTargetR = Math.max(0, state.lightRadius);
    const presElapsed = Number.isFinite(presentation?.elapsed) ? presentation.elapsed : phaseElapsedSec;

    // Khi vừa xong 'bossVictory' và đang ở màn chiến thắng (state.status === 'won'): giữ đại điện sáng rực tới hết cảnh!
    if (phase === null) {
      clearMotes();
      setVeilOpacity(0);
      if (victoryHallLitLatch && state.status === 'won') {
        out.hasOverride = true;
        out.displayRadius = BOSS_HALL_FULL_RADIUS;
        out.fogNear = HALL_FOG_NEAR;
        out.fogFar = HALL_FOG_FAR;
        out.warmthBoost = 0.45;
        return out;
      }
      victoryHallLitLatch = false;
      lastLiveRadius = smoothedGameplayRadius;
      if (smoothedGameplayRadius > 0.4) {
        lastNonZeroRadius = smoothedGameplayRadius;
      }
      return out;
    }

    out.hasOverride = true;

    switch (phase) {
      case 'menu': {
        // Cảnh 3D sảnh chính (T27 + T28): camera gần & thấp đặt Người giữ đèn chính giữa màn hình trên sàn Phòng 1,
        // ngọn lửa và vùng sáng đạt đỉnh ấm áp khi presentation.cycle ≈ 0,5 (lúc tay khum che lửa, lệch tối đa ~14% <= 15%).
        setVeilOpacity(0);
        const menuCycleVal = clamp01(presentation?.cycle ?? 0);
        const halfWave = 0.5 * (1 - Math.cos(menuCycleVal * Math.PI * 2));
        const cupPulse = halfWave * halfWave;

        const breatheX = reducedMotion ? 0 : Math.sin(presElapsed * 0.55) * 0.06;
        const breatheY = reducedMotion ? 0 : Math.sin(presElapsed * 0.42 + 0.8) * 0.035;
        const breatheZ = reducedMotion ? 0 : Math.cos(presElapsed * 0.55) * 0.06;

        out.camAddX = MENU_CAM_ADD_X + breatheX;
        out.camAddY = MENU_CAM_ADD_Y + breatheY;
        out.camAddZ = MENU_CAM_ADD_Z + breatheZ;
        out.lookAddY = MENU_LOOK_ADD_Y;
        out.fogNear = MENU_FOG_NEAR;
        out.fogFar = MENU_FOG_FAR;
        out.hasYawOverride = true;
        out.yawOverride = MENU_FACING;

        if (reducedMotion) {
          clearMotes();
          // prefers-reduced-motion: tắt tro bay, chỉ để ngọn lửa và vùng sáng thở sáng tối nhẹ theo cycle (tối đa ~13%).
          out.displayRadius = MENU_LIGHT_RADIUS * (0.97 + 0.13 * cupPulse);
          out.flickerOverride = 0.94 + 0.14 * cupPulse;
          out.warmthBoost = 0.08 + 0.12 * cupPulse;
        } else {
          out.displayRadius = MENU_LIGHT_RADIUS * (0.98 + 0.14 * cupPulse);
          out.menuFlameBoost = 0.14 * cupPulse;
          out.warmthBoost = 0.10 + 0.14 * cupPulse;
          renderMenuAshMotes(presElapsed, 1.0);
        }

        // Lưu lại toạ độ ống kính của sảnh để khi bấm 'Vào game' chuyển liền mạch sang 'gameIntro'.
        menuExitCamX = out.camAddX;
        menuExitCamY = out.camAddY;
        menuExitCamZ = out.camAddZ;
        menuExitLookY = out.lookAddY;
        menuExitRadius = out.displayRadius;
        menuExitElapsed = presElapsed;
        lastLiveRadius = out.displayRadius;
        lastNonZeroRadius = out.displayRadius;
        break;
      }

      case 'gameIntro': {
        if (introFromMenu) {
          // Chuyển từ sảnh chính ('menu') vào trận:
          // - Máy thường: camera đi liền mạch từ góc sảnh tới góc chơi chuẩn, không cắt cảnh, không mờ màn hình.
          // - prefers-reduced-motion: tắt tro bay và tắt chuyển động camera, chỉ mờ dần vào cảnh chơi.
          if (reducedMotion) {
            clearMotes();
            out.displayRadius = stateTargetR;
            setVeilOpacity(1 - smoothstep(0.0, 0.88, progress));
          } else {
            const t = easeInOutCubic(progress);
            const remain = 1 - t;
            out.camAddX = menuExitCamX * remain;
            out.camAddY = menuExitCamY * remain;
            out.camAddZ = menuExitCamZ * remain;
            out.lookAddY = menuExitLookY * remain;
            out.displayRadius = menuExitRadius + (stateTargetR - menuExitRadius) * t;
            out.fogNear = MENU_FOG_NEAR + (BASE_FOG_NEAR - MENU_FOG_NEAR) * t;
            out.fogFar = MENU_FOG_FAR + (BASE_FOG_FAR - MENU_FOG_FAR) * t;
            out.warmthBoost = 0.12 * remain;
            out.hasYawOverride = true;
            const targetFacing = state.player?.facing ?? 0;
            out.yawOverride =
              targetFacing + shortestAngleDelta(targetFacing, MENU_FACING) * remain;
            setVeilOpacity(0);

            const moteFade = 1 - smoothstep(0.0, 0.42, progress);
            if (moteFade > 0.005) {
              renderMenuAshMotes(menuExitElapsed + presElapsed, moteFade);
            } else {
              clearMotes();
            }
          }
        } else if (reducedMotion) {
          clearMotes();
          out.displayRadius = stateTargetR;
          setVeilOpacity(1 - smoothstep(0.0, 0.92, progress));
        } else {
          clearMotes();
          const lift = 1 - easeOutCubic(progress);
          out.camAddX = 3.6 * lift;
          out.camAddY = 10.5 * lift;
          out.camAddZ = 3.6 * lift;
          out.lookAddY = 0.9 * lift;
          out.fogNear = BASE_FOG_NEAR + 14.0 * lift;
          out.fogFar = BASE_FOG_FAR + 22.0 * lift;

          // Châm bấc từ 0 -> 0,6 m rồi mở ống kính mượt tới state.lightRadius.
          const sparkOpen = smoothstep(0.02, 0.22, progress) * CLOSE_LANTERN_RADIUS;
          const irisOpen = smoothstep(0.16, 1.0, progress) * Math.max(0, stateTargetR - CLOSE_LANTERN_RADIUS);
          out.displayRadius = Math.min(stateTargetR, sparkOpen + irisOpen);
          out.flameVisibility = smoothstep(0.0, 0.16, progress);
          setVeilOpacity(1 - smoothstep(0.0, 0.24, progress));
        }
        lastLiveRadius = out.displayRadius;
        if (out.displayRadius > 0.4) lastNonZeroRadius = out.displayRadius;
        break;
      }

      case 'roomIntro': {
        // Mở vùng sáng mượt từ sát đèn (~0,6 m) tới state.lightRadius (riêng Phòng 1 ngay sau gameIntro giữ nguyên độ mở & trượt nốt camera nếu bỏ qua sớm).
        if (roomIntroAfterGameIntro) {
          out.displayRadius = capturedRadius + (stateTargetR - capturedRadius) * easeOutCubic(progress);
          if (!reducedMotion) {
            const settleRemain = 1 - easeOutCubic(clamp01(progress / 0.55));
            out.camAddX = residualCamX * settleRemain;
            out.camAddY = residualCamY * settleRemain;
            out.camAddZ = residualCamZ * settleRemain;
            out.lookAddY = residualLookY * settleRemain;
          }
          setVeilOpacity(0);
        } else if (reducedMotion) {
          out.displayRadius = stateTargetR;
          setVeilOpacity(1 - smoothstep(0.0, 0.90, progress));
        } else {
          const startR = Math.min(CLOSE_LANTERN_RADIUS, stateTargetR);
          out.displayRadius = startR + (stateTargetR - startR) * easeOutCubic(progress);
          setVeilOpacity((1 - smoothstep(0.0, 0.20, progress)) * 0.45);
        }
        lastLiveRadius = out.displayRadius;
        if (out.displayRadius > 0.4) lastNonZeroRadius = out.displayRadius;
        break;
      }

      case 'roomClear': {
        // Khựng hình ~0,1 s ở đầu, sau đó tro quái bay thành đốm lửa cam nhỏ về đèn, vùng sáng nở tới bán kính mới.
        setVeilOpacity(0);
        if (!reducedMotion) {
          if (!roomClearMotesSpawned) {
            spawnRoomClearMotes(playerX, playerZ, lanternWorldPos);
          }
          renderHomingMotes(progress, lanternWorldPos, false);
        } else {
          clearMotes();
        }
        const bloom = smoothstep(0.18, 0.95, progress);
        out.displayRadius = capturedRadius + (stateTargetR - capturedRadius) * bloom;
        out.warmthBoost = Math.sin(bloom * Math.PI) * 0.28;
        lastLiveRadius = out.displayRadius;
        if (out.displayRadius > 0.4) lastNonZeroRadius = out.displayRadius;
        break;
      }

      case 'cardOutro': {
        // Vùng sáng khép về sát đèn (0,6 m) rồi tối hẳn (0 m + màn đen thuần).
        clearMotes();
        if (reducedMotion) {
          out.displayRadius = stateTargetR;
          setVeilOpacity(smoothstep(0.0, 0.95, progress));
        } else {
          if (progress < 0.72) {
            const k = easeInOutCubic(progress / 0.72);
            const targetNear = Math.min(CLOSE_LANTERN_RADIUS, capturedRadius);
            out.displayRadius = capturedRadius + (targetNear - capturedRadius) * k;
            setVeilOpacity(0);
          } else {
            const k2 = easeInCubic((progress - 0.72) / 0.28);
            const targetNear = Math.min(CLOSE_LANTERN_RADIUS, capturedRadius);
            out.displayRadius = targetNear * (1 - k2);
            out.flameVisibility = 1 - k2;
            setVeilOpacity(smoothstep(0.74, 0.99, progress));
          }
        }
        lastLiveRadius = out.displayRadius;
        break;
      }

      case 'bossVictory': {
        // Khựng hình 0,15 s -> chậm lại 35% trong ~1 s (bỏ khi reduced-motion);
        // dòng sáng ấm trào từ hốc ngực Boss về đèn lồng; vùng sáng lan phủ kín đại điện và giữ sáng tới hết cảnh.
        setVeilOpacity(0);
        if (!reducedMotion) {
          if (!bossStreamInitialized) {
            initBossStreamMotes(playerX, playerZ);
          }
          renderHomingMotes(progress, lanternWorldPos, true);
        } else {
          clearMotes();
        }

        const absorbR = Math.max(capturedRadius, stateTargetR) + 1.8 * smoothstep(0.08, 0.42, progress);
        const expandK = easeInOutCubic(smoothstep(0.38, 0.88, progress));
        out.displayRadius = absorbR + (BOSS_HALL_FULL_RADIUS - absorbR) * expandK;
        out.fogNear = BASE_FOG_NEAR + (HALL_FOG_NEAR - BASE_FOG_NEAR) * expandK;
        out.fogFar = BASE_FOG_FAR + (HALL_FOG_FAR - BASE_FOG_FAR) * expandK;
        out.warmthBoost = 0.20 + 0.35 * expandK;
        lastLiveRadius = out.displayRadius;
        break;
      }

      case 'defeat': {
        // Lửa đèn lập loè mạnh dần rồi tắt, vùng sáng co về 0, nhân vật chạy clip 'death'.
        clearMotes();
        out.forceDeathClip = true;
        const shrinkPhase = clamp01(progress / 0.84);
        const baseShrink = capturedRadius * Math.pow(1 - shrinkPhase, 1.35);

        if (reducedMotion) {
          out.displayRadius = baseShrink;
          out.flameVisibility = 1 - shrinkPhase;
          out.flickerOverride = 1 - shrinkPhase * 0.85;
          setVeilOpacity(smoothstep(0.55, 1.0, progress) * 0.45);
        } else {
          // Biên độ lập loè tăng mạnh khi bấc cạn dầu rồi lịm tắt hẳn ở cuối pha (không bao giờ loé trắng).
          const sputterEnv = Math.sin(shrinkPhase * Math.PI);
          const wave =
            Math.sin(elapsedTime * 31.0) * 0.46 +
            Math.sin(elapsedTime * 53.0 + 1.3) * 0.34 +
            Math.cos(elapsedTime * 19.0 + 0.7) * 0.20;
          const radiusJolt = 1 + wave * 0.34 * sputterEnv;
          out.displayRadius = progress >= 0.84 ? 0 : Math.max(0, baseShrink * radiusJolt);
          out.flameVisibility = progress >= 0.84 ? 0 : Math.max(0, (1 - shrinkPhase * 0.92) * (0.72 + 0.38 * wave * sputterEnv));
          out.flickerOverride =
            progress >= 0.84
              ? 0
              : Math.max(0.12, Math.min(1.28, (1 - shrinkPhase * 0.55) + wave * 0.52 * sputterEnv));
          setVeilOpacity(smoothstep(0.72, 1.0, progress) * 0.38);
        }
        lastLiveRadius = out.displayRadius;
        break;
      }

      default: {
        out.hasOverride = false;
        clearMotes();
        setVeilOpacity(0);
        break;
      }
    }

    liveCamAddX = out.camAddX;
    liveCamAddY = out.camAddY;
    liveCamAddZ = out.camAddZ;
    liveLookAddY = out.lookAddY;
    return out;
  }

  return { handleEvents, stepTiming, update };
}
