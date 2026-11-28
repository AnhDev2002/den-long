// Không gian âm thanh 3D HRTF (PannerNode), vang hầm đá / đại điện (ConvolverNode tự sinh Impulse Response),
// lọc thấp & tỉ lệ dry/wet theo khoảng cách, và bộ chọn biến thể ngẫu nhiên không trùng lần trước (T16b).

import { CAMERA_OFFSET } from '../core/constants.js';
import { autoDisconnect } from './synth-sfx.js';

// Vector hướng nhìn và hướng lên chuẩn hoá của camera chéo 45° từ (+10, +14, +10) nhìn về (0, 0.5, 0).
const CAM_DX = -CAMERA_OFFSET.x;
const CAM_DY = 0.5 - CAMERA_OFFSET.y;
const CAM_DZ = -CAMERA_OFFSET.z;
const CAM_LEN = Math.hypot(CAM_DX, CAM_DY, CAM_DZ) || 1;

export const CAMERA_FORWARD = Object.freeze({
  x: CAM_DX / CAM_LEN,
  y: CAM_DY / CAM_LEN,
  z: CAM_DZ / CAM_LEN,
});

// Right = normalize(Forward x WorldUp(0,1,0)) = (+SQRT1_2, 0, -SQRT1_2); Up = Right x Forward.
const RIGHT_X = Math.SQRT1_2;
const RIGHT_Z = -Math.SQRT1_2;
export const CAMERA_UP = Object.freeze({
  x: -CAMERA_FORWARD.y * RIGHT_Z,
  y: RIGHT_Z * CAMERA_FORWARD.x - RIGHT_X * CAMERA_FORWARD.z,
  z: RIGHT_X * CAMERA_FORWARD.y,
});

// Đặt AudioListener trên tia nối từ người chơi lên camera để định vị trái/phải chuẩn góc nhìn
// mà vẫn bảo toàn tỉ lệ khoảng cách gần/xa tự nhiên trong phòng 20x20 m.
const LISTENER_RAY_FRAC = 0.24;

/**
 * Bộ chọn chỉ số biến thể ngẫu nhiên đảm bảo KHÔNG BAO GIỜ trùng với lần phát ngay trước đó
 * của cùng nhóm âm (khi số biến thể >= 2).
 * @param {() => number} [rng]
 */
export function createVariantPicker(rng = Math.random) {
  const lastPicked = new Map();

  return function pickVariant(groupKey, count) {
    if (!Number.isInteger(count) || count <= 1) {
      lastPicked.set(groupKey, 0);
      return 0;
    }
    const prev = lastPicked.has(groupKey) ? lastPicked.get(groupKey) : -1;
    if (prev < 0 || prev >= count) {
      const idx = Math.min(count - 1, Math.max(0, Math.floor(rng() * count)));
      lastPicked.set(groupKey, idx);
      return idx;
    }
    const offset = Math.min(count - 2, Math.max(0, Math.floor(rng() * (count - 1))));
    const next = offset >= prev ? offset + 1 : offset;
    lastPicked.set(groupKey, next);
    return next;
  };
}

/**
 * Tự sinh Impulse Response stereo cho ConvolverNode:
 * gồm cụm phản xạ sớm trên vách đá + đuôi nhiễu suy giảm hàm mũ kèm lọc thông thấp tối dần theo thời gian.
 * @param {BaseAudioContext} ctx
 * @param {{ duration: number, decay: number, startCutoff: number, endCutoff: number, preDelayMs?: number, seed?: number }} cfg
 * @returns {AudioBuffer}
 */
export function createReverbImpulseBuffer(ctx, cfg) {
  const sampleRate = ctx.sampleRate || 44100;
  const duration = Math.max(0.3, cfg.duration || 1.2);
  const length = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const preDelaySamples = Math.floor(((cfg.preDelayMs ?? 14) / 1000) * sampleRate);

  // Các phản xạ dội sớm đặc trưng của vách hầm đá / đại điện.
  const earlyTapsMs = [17, 29, 43, 61, 83, 109];
  const earlyGains = [0.52, 0.42, 0.34, 0.27, 0.21, 0.16];

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let s = ((cfg.seed ?? 0x51f2a9c3) ^ (ch * 0x9e3779b9)) >>> 0;
    let lpState = 0;

    for (let i = preDelaySamples; i < length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) | 0;
      const white = ((s >>> 8) / 8388608) - 1.0;

      const progress = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
      // Tần số cắt giảm dần từ sáng (phản xạ gần) sang trầm ấm (đuôi vang hầm đá hấp thụ âm cao).
      const cutoff = cfg.startCutoff * Math.pow(cfg.endCutoff / cfg.startCutoff, progress);
      const rc = 1.0 / (2.0 * Math.PI * Math.max(120, cutoff));
      const dt = 1.0 / sampleRate;
      const alpha = dt / (rc + dt);
      lpState += alpha * (white - lpState);

      const env = Math.exp(-progress * (cfg.decay || 5.5));
      const buildUp = Math.min(1.0, (i - preDelaySamples) / (sampleRate * 0.012));
      data[i] = lpState * env * buildUp * 0.55;
    }

    for (let t = 0; t < earlyTapsMs.length; t++) {
      const tapOffset = earlyTapsMs[t] + (ch === 0 ? -2.5 : 3.5) * (t % 2 === 0 ? 1 : -1);
      const idx = Math.floor((tapOffset / 1000) * sampleRate);
      if (idx >= 0 && idx < length) {
        data[idx] += (t % 2 === ch ? 1 : -1) * earlyGains[t] * 0.35;
      }
    }
  }

  return buffer;
}

/**
 * Cập nhật vị trí & hướng của AudioListener bám theo vị trí và góc nhìn camera 45°.
 * @param {BaseAudioContext} ctx
 * @param {{ x: number, z: number } | null | undefined} playerPos
 */
export function updateAudioListener(ctx, playerPos) {
  const listener = ctx?.listener;
  if (!listener) return;

  const px = Number.isFinite(playerPos?.x) ? playerPos.x : 0;
  const pz = Number.isFinite(playerPos?.z) ? playerPos.z : 0;
  const lx = px + CAMERA_OFFSET.x * LISTENER_RAY_FRAC;
  const ly = 0.5 + (CAMERA_OFFSET.y - 0.5) * LISTENER_RAY_FRAC;
  const lz = pz + CAMERA_OFFSET.z * LISTENER_RAY_FRAC;

  const t = ctx.currentTime;
  if (listener.positionX && typeof listener.positionX.setValueAtTime === 'function') {
    listener.positionX.setValueAtTime(lx, t);
    listener.positionY.setValueAtTime(ly, t);
    listener.positionZ.setValueAtTime(lz, t);
    listener.forwardX.setValueAtTime(CAMERA_FORWARD.x, t);
    listener.forwardY.setValueAtTime(CAMERA_FORWARD.y, t);
    listener.forwardZ.setValueAtTime(CAMERA_FORWARD.z, t);
    listener.upX.setValueAtTime(CAMERA_UP.x, t);
    listener.upY.setValueAtTime(CAMERA_UP.y, t);
    listener.upZ.setValueAtTime(CAMERA_UP.z, t);
  } else if (typeof listener.setPosition === 'function') {
    listener.setPosition(lx, ly, lz);
    if (typeof listener.setOrientation === 'function') {
      listener.setOrientation(
        CAMERA_FORWARD.x,
        CAMERA_FORWARD.y,
        CAMERA_FORWARD.z,
        CAMERA_UP.x,
        CAMERA_UP.y,
        CAMERA_UP.z,
      );
    }
  }
}

/**
 * Tính thông số lọc tần số cao và tỉ lệ dry/wet theo khoảng cách từ nguồn âm tới người chơi:
 * - Ở gần (0..2m): khô, sắc nét (cutoff ~16 kHz, wet thấp ~0.14).
 * - Ở xa (10..18m): giảm âm lượng, cắt bớt tần số cao (cutoff ~1.5–2.6 kHz) và tăng mạnh tỉ lệ vang (wet ~0.68).
 * @param {{ x: number, z: number } | null | undefined} sourcePos
 * @param {{ x: number, z: number } | null | undefined} playerPos
 */
export function computeDistanceAcoustics(sourcePos, playerPos) {
  if (
    !sourcePos ||
    !playerPos ||
    !Number.isFinite(sourcePos.x) ||
    !Number.isFinite(sourcePos.z) ||
    !Number.isFinite(playerPos.x) ||
    !Number.isFinite(playerPos.z)
  ) {
    return {
      isLocal: true,
      distance: 0,
      lowpassHz: 16500,
      dryGain: 0.94,
      wetSend: 0.16,
      worldX: (playerPos?.x ?? 0) + CAMERA_OFFSET.x * (LISTENER_RAY_FRAC * 0.55),
      worldY: 1.4,
      worldZ: (playerPos?.z ?? 0) + CAMERA_OFFSET.z * (LISTENER_RAY_FRAC * 0.55),
    };
  }

  const dx = sourcePos.x - playerPos.x;
  const dz = sourcePos.z - playerPos.z;
  const dist = Math.hypot(dx, dz);
  const norm = Math.min(1.0, dist / 16.0);

  const lowpassHz = Math.round(1350 + 15150 * Math.exp(-dist / 6.2));
  const dryGain = 0.95 - 0.42 * norm;
  const wetSend = 0.16 + 0.56 * Math.pow(norm, 0.85);

  return {
    isLocal: false,
    distance: dist,
    lowpassHz,
    dryGain,
    wetSend,
    worldX: sourcePos.x,
    worldY: 0.5,
    worldZ: sourcePos.z,
  };
}

/**
 * Tạo chuỗi định tuyến không gian 3D HRTF + lọc khoảng cách + gửi send/return Reverb cho 1 nguồn âm,
 * tự động ngắt kết nối toàn bộ node khi `primarySource` phát xong.
 */
export function routeVoice3D(ctx, primarySource, extraNodes, dryDest, reverbSendDest, acoustics, wetScale = 1.0) {
  const t = ctx.currentTime;
  const cleanupList = [...extraNodes];

  // 1. Lọc thông thấp mô phỏng hấp thụ âm cao theo khoảng cách.
  const distFilter = ctx.createBiquadFilter();
  distFilter.type = 'lowpass';
  distFilter.frequency.setValueAtTime(acoustics.lowpassHz, t);
  cleanupList.push(distFilter);

  // 2. PannerNode HRTF đặt tại toạ độ thế giới (x, 0.5, z) hoặc ngay sát trước mặt listener cho âm người chơi.
  let spatialOut = distFilter;
  if (typeof ctx.createPanner === 'function') {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = acoustics.isLocal ? 2.2 : 3.8;
    panner.maxDistance = 42;
    panner.rolloffFactor = acoustics.isLocal ? 0.35 : 0.88;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;

    if (panner.positionX && typeof panner.positionX.setValueAtTime === 'function') {
      panner.positionX.setValueAtTime(acoustics.worldX, t);
      panner.positionY.setValueAtTime(acoustics.worldY, t);
      panner.positionZ.setValueAtTime(acoustics.worldZ, t);
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(acoustics.worldX, acoustics.worldY, acoustics.worldZ);
    }

    distFilter.connect(panner);
    spatialOut = panner;
    cleanupList.push(panner);
  }

  // 3. Tách nhánh Dry (rõ, trực tiếp) và nhánh Wet (gửi sang ConvolverNode Reverb của phòng).
  const dryNode = ctx.createGain();
  dryNode.gain.setValueAtTime(acoustics.dryGain, t);
  spatialOut.connect(dryNode);
  dryNode.connect(dryDest);
  cleanupList.push(dryNode);

  if (reverbSendDest && wetScale > 0.01) {
    const wetNode = ctx.createGain();
    wetNode.gain.setValueAtTime(acoustics.wetSend * wetScale, t);
    spatialOut.connect(wetNode);
    wetNode.connect(reverbSendDest);
    cleanupList.push(wetNode);
  }

  autoDisconnect(primarySource, cleanupList);
  return distFilter;
}
