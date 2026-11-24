// Quản lý các uniform dùng chung cho toàn bộ shader toon và vùng sáng đèn lồng.
// Mọi vật liệu dùng chung tham chiếu tới các object { value } ở đây để chỉ cập nhật 1 lần/khung hình.

import * as THREE from 'three';

// Bảng màu chung phù hợp GDD: cảnh rất tối, ánh đèn cam ấm là điểm nhấn chính.
export const PALETTE = Object.freeze({
  background: 0x050408,
  lightWarm: 0xff8b2e,
  lightHot: 0xffc66d,
  // Sắc bóng lạnh tím lam (đã tính theo không gian tuyến tính để bậc tối toon rõ nét và tách khỏi viền đen).
  shadowTint: 0x6a5a8a,
  outline: 0x050408,
  floor: 0x3b3446,
  wall: 0x564c66,
  playerCloak: 0xd4bf99,
  playerAccent: 0x7c4f3e,
  playerTrim: 0x34293d,
  lanternMetal: 0x2a2230,
  lanternCore: 0xffb347,
  attack: 0xffa644,
  burst: 0xffd27a,
});

const _tmpWarm = new THREE.Color(PALETTE.lightWarm);
const _tmpHot = new THREE.Color(PALETTE.lightHot);

/**
 * Tạo tập uniform dùng chung cho các shader đọc vùng sáng đèn lồng.
 * @param {{ minX: number, maxX: number, minZ: number, maxZ: number }} arena
 * @param {number} [tileSize=2]
 */
export function createLanternUniforms(arena, tileSize = 2) {
  return {
    uLightPos: { value: new THREE.Vector3(0, 1.1, 0) },
    uLightRadius: { value: 9.0 },
    uTime: { value: 0.0 },
    uFlicker: { value: 1.0 },
    uLightColor: { value: new THREE.Color(PALETTE.lightWarm) },
    uShadowTint: { value: new THREE.Color(PALETTE.shadowTint) },
    uDarknessColor: { value: new THREE.Color(PALETTE.background) },
    uFogNear: { value: 20.0 },
    uFogFar: { value: 44.0 },
    uBurstPos: { value: new THREE.Vector3(0, 0.2, 0) },
    uBurstRadius: { value: 0.0 },
    uBurstIntensity: { value: 0.0 },
    uArenaBounds: { value: new THREE.Vector4(arena.minX, arena.maxX, arena.minZ, arena.maxZ) },
    uTileSize: { value: tileSize },
  };
}

/**
 * Gắn trực tiếp các uniform dùng chung vào ShaderMaterial (Three.js clone uniform khi khởi tạo).
 * @param {THREE.ShaderMaterial} material
 * @param {ReturnType<typeof createLanternUniforms>} shared
 * @param {string[]} keys
 */
export function bindSharedUniforms(material, shared, keys) {
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (shared[key] !== undefined) {
      material.uniforms[key] = shared[key];
    }
  }
}

/**
 * Tính dao động lập loè hữu cơ giống ngọn lửa đèn lồng (không tạo object mới mỗi khung hình).
 * @param {number} time Thời gian tích luỹ (giây)
 * @param {number} radiusScale Hệ số độ mạnh (0 khi đèn tắt, 1 khi đèn sáng)
 * @param {{ radiusFactor: number, intensity: number, warmth: number }} out
 */
export function computeFlicker(time, radiusScale, out) {
  const wave =
    Math.sin(time * 6.8) * 0.42 +
    Math.sin(time * 13.3 + 1.3) * 0.28 +
    Math.sin(time * 21.7 + 2.9) * 0.18 +
    Math.sin(time * 3.7 + 0.6) * 0.12;

  const subtle = wave * radiusScale;
  // Bán kính chỉ dao động rất nhẹ (±2.5%) để trung bình luôn đúng state.lightRadius.
  out.radiusFactor = 1.0 + subtle * 0.025;
  // Cường độ sáng và sắc độ lửa lập loè rõ hơn một chút cho cảm giác lửa sống động.
  out.intensity = 1.0 + subtle * 0.11;
  out.warmth = 0.35 + subtle * 0.22;
}

/**
 * Cập nhật màu ánh sáng cam ấm theo độ lập loè (không cấp phát mới).
 * @param {THREE.Color} targetColor
 * @param {number} warmth Giá trị trong [0, 1]
 */
export function applyFlameColor(targetColor, warmth) {
  const t = Math.max(0, Math.min(1, warmth));
  targetColor.copy(_tmpWarm).lerp(_tmpHot, t);
}
