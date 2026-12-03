// Các shader hiệu ứng chiến đấu low-poly toon & lớp phát sáng cộng dồn (T31).
// Lấy cảm hứng về nhịp thời gian, phân tách lớp màu/ánh sáng và hình khối từ thư viện pixelfx
// (https://github.com/patch-gg/pixelfx — MIT License, Copyright (c) 2026 Patch & Hugo Duprez; xem assets/vfx/LICENSE-pixelfx.txt).
// Viết lại hoàn toàn bằng GLSL / Three.js 3D, không dùng ảnh pixel art và không cấp phát object trong vòng lặp vẽ.

import * as THREE from 'three';
import { bindSharedUniforms } from '../shaders/lantern-uniforms.js';

// ---------------------------------------------------------------------------
// 1. Hạt sao / loé sáng 4 cánh hướng camera (AdditiveBlending, InstancedMesh)
// ---------------------------------------------------------------------------
const STAR_BILLBOARD_VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;

void main() {
  vUv = uv;
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(1.0, 0.85, 0.45);
  #endif

  vec4 centerWorld = vec4(0.0, 0.0, 0.0, 1.0);
  float sx = 1.0;
  float sy = 1.0;
  float rot = 0.0;
  #ifdef USE_INSTANCING
    centerWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    sx = length(instanceMatrix[0].xyz);
    sy = length(instanceMatrix[1].xyz);
    // Tận dụng thành phần Z của cột 2 (hoặc trục X xoay) làm góc xoay nhỏ nhẹ nếu cần.
    rot = atan(instanceMatrix[0].z, max(1e-4, abs(instanceMatrix[0].x))) * 0.5;
  #else
    centerWorld = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  #endif

  float c = cos(rot);
  float s = sin(rot);
  vec2 p = vec2(position.x * sx, position.y * sy);
  vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);

  vec4 mvCenter = viewMatrix * centerWorld;
  mvCenter.xy += rp;
  gl_Position = projectionMatrix * mvCenter;
}
`;

const STAR_BILLBOARD_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vColor;

void main() {
  float intensity = max(max(vColor.r, vColor.g), vColor.b);
  if (intensity <= 0.005) discard;

  vec2 q = vUv * 2.0 - 1.0;
  float d = length(q);
  if (d >= 1.0) discard;

  // Sao 4 cánh sắc gọn + quầng tròn mềm + tâm kem nóng (phong cách sparkle / crit-hit của pixelfx).
  float armH = exp(-abs(q.y) * 9.5) * pow(clamp(1.0 - abs(q.x), 0.0, 1.0), 1.35);
  float armV = exp(-abs(q.x) * 9.5) * pow(clamp(1.0 - abs(q.y), 0.0, 1.0), 1.35);
  float diag = exp(-abs(q.x - q.y) * 11.0) * exp(-abs(q.x + q.y) * 2.2) * 0.35
             + exp(-abs(q.x + q.y) * 11.0) * exp(-abs(q.x - q.y) * 2.2) * 0.35;
  float softGlow = pow(clamp(1.0 - d, 0.0, 1.0), 2.5) * 0.55;
  float core = pow(clamp(1.0 - d * 2.6, 0.0, 1.0), 1.8);

  float shape = clamp(armH + armV + diag + softGlow + core * 0.9, 0.0, 1.35);
  if (shape <= 0.015) discard;

  vec3 baseTint = vColor / max(0.001, intensity);
  vec3 hotCore = vec3(1.0, 0.97, 0.88);
  vec3 col = mix(baseTint, hotCore, clamp(core * 0.85 + (armH + armV) * 0.35, 0.0, 1.0)) * intensity;
  float alpha = clamp(shape * min(1.0, intensity), 0.0, 0.98);

  gl_FragColor = vec4(col, alpha);
}
`;

/** Vật liệu sao loé 4 cánh (hỗ trợ InstancedMesh + instanceColor, AdditiveBlending). */
export function createStarGlintMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: STAR_BILLBOARD_VERTEX,
    fragmentShader: STAR_BILLBOARD_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

// ---------------------------------------------------------------------------
// 2. Tia lửa / vệt chuyển động kéo dài theo vận tốc (AdditiveBlending, InstancedMesh)
// ---------------------------------------------------------------------------
const STREAK_VERTEX = /* glsl */ `
varying vec3 vColor;
varying vec3 vLocalPos;

void main() {
  vLocalPos = position;
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(1.0, 0.78, 0.36);
  #endif

  vec4 localPos = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * localPos;
}
`;

const STREAK_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying vec3 vLocalPos;

void main() {
  float intensity = max(max(vColor.r, vColor.g), vColor.b);
  if (intensity <= 0.005) discard;

  // Đầu tia (vLocalPos.z > 0) sáng trắng-kem nóng, đuôi tia (vLocalPos.z < 0) chuyển dần về màu gốc.
  float headMix = smoothstep(-0.45, 0.55, vLocalPos.z);
  vec3 baseTint = vColor / max(0.001, intensity);
  vec3 hotTip = vec3(1.0, 0.97, 0.88);
  vec3 col = mix(baseTint * 0.9, hotTip, headMix * 0.62) * (1.28 * intensity);
  float alpha = clamp((0.35 + 0.65 * headMix) * min(1.0, intensity), 0.0, 0.98);

  gl_FragColor = vec4(col, alpha);
}
`;

/** Vật liệu tia lửa / vệt năng lượng 2 tông màu (đầu nóng, đuôi sẫm dần, AdditiveBlending). */
export function createStreakMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: STREAK_VERTEX,
    fragmentShader: STREAK_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

// ---------------------------------------------------------------------------
// 3. Mảnh vỡ toon 3 bậc (đá đập đất, mảnh phù văn, mảnh hắc diện thạch — NormalBlending)
// ---------------------------------------------------------------------------
const SHARD_VERTEX = /* glsl */ `
varying vec3 vNormalDir;
varying vec3 vColor;
varying float vCamDist;

void main() {
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(0.55, 0.48, 0.72);
  #endif

  vec4 localPos = vec4(position, 1.0);
  vec3 localNorm = normal;
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
    localNorm = mat3(instanceMatrix) * localNorm;
  #endif

  vec4 worldPos = modelMatrix * localPos;
  vNormalDir = normalize(mat3(modelMatrix) * localNorm);
  vec4 mvPos = viewMatrix * worldPos;
  vCamDist = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`;

const SHARD_FRAGMENT = /* glsl */ `
uniform vec3 uDarknessColor;
uniform float uFogNear;
uniform float uFogFar;

varying vec3 vNormalDir;
varying vec3 vColor;
varying float vCamDist;

void main() {
  vec3 n = normalize(vNormalDir);
  // Chiếu sáng toon 3 bậc hướng trên-chéo giúp cạnh mảnh đá/hắc diện thạch/phù văn sắc gọn low-poly.
  float ndl = dot(n, normalize(vec3(0.42, 0.82, 0.38)));
  float band = ndl > 0.35 ? 1.24 : (ndl > -0.15 ? 0.82 : 0.46);
  float peak = max(max(vColor.r, vColor.g), vColor.b);
  // Các mảnh tinh thể/phù văn màu sáng có thêm độ tự phát nhẹ để nổi bật trong bóng tối.
  vec3 col = vColor * band + vColor * smoothstep(0.45, 0.95, peak) * 0.28;

  float fogFactor = smoothstep(uFogNear, uFogFar, vCamDist);
  col = mix(col, uDarknessColor, fogFactor);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Vật liệu mảnh vỡ toon cứng (đá, hắc diện thạch, tinh thể phù văn; InstancedMesh + instanceColor). */
export function createToonShardMaterial(sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SHARD_VERTEX,
    fragmentShader: SHARD_FRAGMENT,
    transparent: false,
    depthWrite: true,
    uniforms: {
      uDarknessColor: { value: sharedUniforms.uDarknessColor.value },
      uFogNear: { value: sharedUniforms.uFogNear.value },
      uFogFar: { value: sharedUniforms.uFogFar.value },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, ['uDarknessColor', 'uFogNear', 'uFogFar']);
  return mat;
}

// ---------------------------------------------------------------------------
// 4. Quả cầu / giọt bóng tối lõi đen viền phát sáng (dark-explosion, void-orb, acid-splash)
// ---------------------------------------------------------------------------
const VOID_ORB_VERTEX = /* glsl */ `
varying vec3 vNormalDir;
varying vec3 vViewDir;
varying vec3 vColor;

void main() {
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(0.65, 0.32, 1.0);
  #endif

  vec4 localPos = vec4(position, 1.0);
  vec3 localNorm = normal;
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
    localNorm = mat3(instanceMatrix) * localNorm;
  #endif

  vec4 worldPos = modelMatrix * localPos;
  vNormalDir = normalize(mat3(modelMatrix) * localNorm);
  vViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const VOID_ORB_FRAGMENT = /* glsl */ `
varying vec3 vNormalDir;
varying vec3 vViewDir;
varying vec3 vColor;

void main() {
  float lifeAlpha = clamp(max(max(vColor.r, vColor.g), vColor.b), 0.0, 1.0);
  if (lifeAlpha <= 0.02) discard;

  vec3 rimTint = vColor / max(0.001, lifeAlpha);
  float ndv = clamp(abs(dot(normalize(vNormalDir), normalize(vViewDir))), 0.0, 1.0);
  float fresnel = pow(1.0 - ndv, 2.0);
  float hotEdge = smoothstep(0.62, 0.94, fresnel);

  // Lõi đen hư vô sâu thẳm + viền rực cháy sáng sắc (phong cách dark-explosion / void-orb của pixelfx).
  vec3 voidCenter = vec3(0.025, 0.012, 0.048);
  vec3 col = mix(voidCenter, rimTint * 1.65, fresnel);
  col = mix(col, vec3(1.0, 0.94, 0.98) * 1.45, hotEdge * 0.58);

  float alpha = smoothstep(0.02, 0.18, lifeAlpha) * 0.94;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Vật liệu quả cầu/giọt bóng tối lõi đen viền Fresnel phát sáng (InstancedMesh + instanceColor). */
export function createVoidOrbMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: VOID_ORB_VERTEX,
    fragmentShader: VOID_ORB_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
}

// ---------------------------------------------------------------------------
// 5. Tua / móng bóng tối trồi lên từ sàn (enemySpawned — shadow/grasping-hands)
// ---------------------------------------------------------------------------
const CLAW_VERTEX = /* glsl */ `
varying vec3 vNormalDir;
varying vec3 vViewDir;
varying float vHeight;
varying vec3 vColor;

void main() {
  vHeight = clamp(position.y, 0.0, 1.0);
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(0.68, 0.36, 1.0);
  #endif

  vec4 localPos = vec4(position, 1.0);
  vec3 localNorm = normal;
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
    localNorm = mat3(instanceMatrix) * localNorm;
  #endif

  vec4 worldPos = modelMatrix * localPos;
  vNormalDir = normalize(mat3(modelMatrix) * localNorm);
  vViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const CLAW_FRAGMENT = /* glsl */ `
varying vec3 vNormalDir;
varying vec3 vViewDir;
varying float vHeight;
varying vec3 vColor;

void main() {
  float lifeAlpha = clamp(max(max(vColor.r, vColor.g), vColor.b), 0.0, 1.0);
  if (lifeAlpha <= 0.02) discard;

  vec3 rimTint = vColor / max(0.001, lifeAlpha);
  float ndv = clamp(abs(dot(normalize(vNormalDir), normalize(vViewDir))), 0.0, 1.0);
  float rim = pow(1.0 - ndv, 1.85);
  float tipGlow = smoothstep(0.62, 1.0, vHeight);

  vec3 darkBody = vec3(0.04, 0.02, 0.08);
  vec3 col = mix(darkBody, rimTint * 1.45, clamp(rim * 0.85 + tipGlow * 0.55, 0.0, 1.0));
  col = mix(col, vec3(0.96, 0.90, 1.0), tipGlow * rim * 0.65);

  float alpha = smoothstep(0.02, 0.16, lifeAlpha) * (0.88 - 0.15 * (1.0 - vHeight));
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Vật liệu móng/tua bóng tối trồi lên từ mặt sàn khi quái hiện hình (InstancedMesh). */
export function createShadowClawMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: CLAW_VERTEX,
    fragmentShader: CLAW_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
}

// ---------------------------------------------------------------------------
// 6. Vũng tối dưới sàn khi quái hiện hình (enemySpawned — floorPool)
// ---------------------------------------------------------------------------
const SHADOW_POOL_VERTEX = /* glsl */ `
varying vec2 vLocal;
varying vec3 vColor;

void main() {
  vLocal = position.xy;
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(0.65, 0.35, 1.0);
  #endif

  vec4 localPos = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * localPos;
}
`;

const SHADOW_POOL_FRAGMENT = /* glsl */ `
uniform float uTime;

varying vec2 vLocal;
varying vec3 vColor;

void main() {
  float lifeAlpha = clamp(max(max(vColor.r, vColor.g), vColor.b), 0.0, 1.0);
  if (lifeAlpha <= 0.01) discard;

  float r = length(vLocal);
  float ang = atan(vLocal.y, vLocal.x);
  float wobble = 0.06 * sin(ang * 5.0 + uTime * 8.0) + 0.04 * cos(ang * 9.0 - uTime * 11.0);
  float effR = r + wobble;
  if (effR > 1.0) discard;

  vec3 rimTint = vColor / max(0.001, lifeAlpha);
  float rim = smoothstep(0.76, 0.94, effR) * (1.0 - smoothstep(0.95, 1.0, effR));
  float ripple = smoothstep(0.45, 0.56, fract(effR * 2.0 - uTime * 1.8)) * (1.0 - effR) * 0.4;
  float inner = 1.0 - smoothstep(0.82, 0.98, effR);

  vec3 darkPool = vec3(0.025, 0.012, 0.055);
  vec3 col = mix(darkPool, rimTint * 1.45, clamp(rim * 0.95 + ripple, 0.0, 1.0));
  float alpha = (inner * 0.78 + rim * 0.9) * lifeAlpha;

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
}
`;

/** Vật liệu vũng tối gợn sóng dưới sàn khi quái hiện hình (InstancedMesh). */
export function createShadowPoolMaterial(sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SHADOW_POOL_VERTEX,
    fragmentShader: SHADOW_POOL_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: sharedUniforms.uTime.value },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, ['uTime']);
  return mat;
}

// ---------------------------------------------------------------------------
// 7. Vết nứt sàn phát sáng nguội dần khi Boss đập đất (impacts/ground-slam)
// ---------------------------------------------------------------------------
const CRACK_VERTEX = /* glsl */ `
varying vec2 vLocal;

void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CRACK_FRAGMENT = /* glsl */ `
uniform float uProgress;
uniform float uHeat;
uniform float uFade;
uniform float uDimFactor;
uniform float uSeed;

varying vec2 vLocal;

void main() {
  if (uFade <= 0.005) discard;
  float r = length(vLocal);
  if (r > 1.0) discard;

  float ang = atan(vLocal.y, vLocal.x);
  // 8 đường nứt tỏa tia có độ gãy khúc tự nhiên + nhánh phụ mở ra nhanh trong 0,12 s đầu.
  float reach = clamp(uProgress, 0.05, 1.0);
  if (r > reach) discard;

  float warp = 0.20 * sin(r * 13.0 + uSeed * 5.0) + 0.11 * cos(r * 25.0 - uSeed * 3.1);
  float rayPhase = sin((ang + warp) * 4.0 + uSeed);
  float rayDist = abs(rayPhase) * (0.28 + 0.72 * r);
  float mainCrack = 1.0 - smoothstep(0.018, 0.052, rayDist);

  float forkPhase = sin((ang - warp * 1.4) * 7.0 + uSeed * 2.3);
  float forkDist = abs(forkPhase) * (0.35 + 0.65 * r);
  float forkCrack = (1.0 - smoothstep(0.012, 0.036, forkDist)) * smoothstep(0.22, 0.42, r) * (1.0 - smoothstep(0.68, 0.92, r));

  // Hố trũng tròn nhỏ giữa tâm va chạm.
  float crater = 1.0 - smoothstep(0.14, 0.24, r);
  float craterRim = smoothstep(0.16, 0.22, r) * (1.0 - smoothstep(0.22, 0.29, r));

  float radialFade = 1.0 - smoothstep(reach * 0.72, reach, r);
  float mask = clamp(max(max(mainCrack, forkCrack), crater * 0.9), 0.0, 1.0) * radialFade;
  if (mask <= 0.02 && craterRim <= 0.02) discard;

  float localHeat = uHeat * clamp(1.15 - r * 0.85, 0.0, 1.0);
  vec3 soot = vec3(0.035, 0.025, 0.055);
  vec3 emberOrange = vec3(1.0, 0.45, 0.14);
  vec3 hotCore = vec3(1.0, 0.90, 0.62);
  vec3 stoneLip = vec3(0.32, 0.26, 0.42);

  vec3 crackCol = mix(soot, emberOrange, clamp(localHeat * 1.35, 0.0, 1.0));
  crackCol = mix(crackCol, hotCore, smoothstep(0.55, 0.95, localHeat) * (0.4 + 0.6 * mainCrack));
  vec3 col = mix(crackCol, stoneLip, craterRim * (1.0 - localHeat * 0.7));

  float alpha = clamp((mask * 0.92 + craterRim * 0.55) * uFade * uDimFactor, 0.0, 0.92);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Vật liệu vết nứt sàn tỏa tia phát sáng nguội dần khi Người Nuốt Đèn đập đất. */
export function createGroundCrackMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: CRACK_VERTEX,
    fragmentShader: CRACK_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uProgress: { value: 0.0 },
      uHeat: { value: 1.0 },
      uFade: { value: 0.0 },
      uDimFactor: { value: 1.0 },
      uSeed: { value: 1.0 },
    },
  });
}

// ---------------------------------------------------------------------------
// 8. Phù văn xoay quanh Cột Bóng Tối & lớp che chắn Boss (shadow/hex-sigil)
// ---------------------------------------------------------------------------
const HEX_SIGIL_VERTEX = /* glsl */ `
varying vec2 vLocal;
varying vec3 vColor;

void main() {
  vLocal = position.xy;
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(0.68, 0.38, 1.0);
  #endif

  vec4 localPos = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * localPos;
}
`;

const HEX_SIGIL_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uDimFactor;

varying vec2 vLocal;
varying vec3 vColor;

void main() {
  float intensity = max(max(vColor.r, vColor.g), vColor.b);
  if (intensity <= 0.005 || uDimFactor <= 0.01) discard;

  float r = length(vLocal);
  if (r > 1.0) discard;
  float ang = atan(vLocal.y, vLocal.x);

  // Vòng ngoài (r ~ 0.92), vòng trong (r ~ 0.72), vành ký tự 7 ô ở giữa, và sao 7 cánh xoay ngược chiều.
  float outerRing = smoothstep(0.89, 0.93, r) * (1.0 - smoothstep(0.95, 0.985, r));
  float innerRing = smoothstep(0.69, 0.725, r) * (1.0 - smoothstep(0.745, 0.775, r));

  // Vành phù văn 7 khối giữa vòng trong và vòng ngoài.
  float glyphBand = smoothstep(0.75, 0.78, r) * (1.0 - smoothstep(0.87, 0.90, r));
  float sector = fract((ang + 3.14159265) / 6.2831853 * 7.0);
  float glyphTick = (smoothstep(0.28, 0.36, sector) * (1.0 - smoothstep(0.64, 0.72, sector)))
                  * (0.55 + 0.45 * sin(sector * 25.0 + r * 32.0));

  // Hình sao 7 cánh đa giác nối cạnh trong vòng r <= 0.72.
  float starAng = abs(mod(ang + 3.14159265, 6.2831853 / 7.0) - 3.14159265 / 7.0);
  float starR = 0.44 / max(0.32, cos(starAng * 1.95));
  float starLine = (1.0 - smoothstep(0.014, 0.044, abs(r - starR))) * step(r, 0.73);

  float pulse = 0.82 + 0.18 * sin(uTime * 5.2 + ang * 2.0);
  float shape = (outerRing + innerRing * 0.9 + glyphBand * glyphTick * 0.85 + starLine * 0.88) * pulse;
  if (shape <= 0.02) discard;

  vec3 baseTint = vColor / max(0.001, intensity);
  vec3 hotGlyph = vec3(0.96, 0.90, 1.0);
  vec3 col = mix(baseTint, hotGlyph, clamp((outerRing + starLine) * 0.45 + glyphTick * 0.35, 0.0, 1.0))
           * (1.35 * intensity * uDimFactor);
  float alpha = clamp(shape * min(1.0, intensity) * uDimFactor, 0.0, 0.95);

  gl_FragColor = vec4(col, alpha);
}
`;

/** Vật liệu phù văn xoay quanh Cột Bóng Tối & lớp che chắn Boss (InstancedMesh, AdditiveBlending). */
export function createHexSigilMaterial(sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: HEX_SIGIL_VERTEX,
    fragmentShader: HEX_SIGIL_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: sharedUniforms.uTime.value },
      uDimFactor: { value: 1.0 },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, ['uTime']);
  return mat;
}

// ---------------------------------------------------------------------------
// 9. Vòm sáng & cột tia sáng Bùng sáng (holy/divine-shield + holy/blessing)
// ---------------------------------------------------------------------------
const HOLY_DOME_VERTEX = /* glsl */ `
varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vViewDir;

void main() {
  vLocalPos = position;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const HOLY_DOME_FRAGMENT = /* glsl */ `
uniform float uProgress;
uniform float uOpacity;
uniform float uDimFactor;

varying vec3 vLocalPos;
varying vec3 vWorldNormal;
varying vec3 vViewDir;

void main() {
  if (uOpacity <= 0.004 || vLocalPos.y < 0.0) discard;

  float ndv = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
  float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.2);

  // Các đường kinh tuyến ánh sáng xoay nhẹ + dải ánh kim lướt chéo (kiểu holy/divine-shield).
  float lon = atan(vLocalPos.z, vLocalPos.x);
  float meridians = pow(abs(cos(lon * 4.0 + uProgress * 2.2)), 14.0);
  float groundBand = smoothstep(0.24, 0.02, vLocalPos.y);
  float sheen = exp(-pow((vLocalPos.y - (1.0 - uProgress * 1.15)) * 5.2, 2.0));

  float alpha = (fresnel * 0.56 + meridians * 0.24 + groundBand * 0.65 + sheen * 0.35)
              * uOpacity * uDimFactor;
  if (alpha <= 0.004) discard;

  vec3 goldMid = vec3(1.0, 0.68, 0.22);
  vec3 creamHot = vec3(1.0, 0.96, 0.80);
  vec3 col = mix(goldMid, creamHot, clamp(fresnel * 0.6 + sheen * 0.8 + groundBand * 0.5, 0.0, 1.0));

  gl_FragColor = vec4(col * 1.35 * uDimFactor, clamp(alpha, 0.0, 0.88));
}
`;

/** Vật liệu vòm sáng Bùng sáng kiểu Fresnel + kinh tuyến ánh kim (AdditiveBlending). */
export function createHolyDomeMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: HOLY_DOME_VERTEX,
    fragmentShader: HOLY_DOME_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uProgress: { value: 0.0 },
      uOpacity: { value: 0.0 },
      uDimFactor: { value: 1.0 },
    },
  });
}

const HOLY_RAYS_VERTEX = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const HOLY_RAYS_FRAGMENT = /* glsl */ `
uniform float uProgress;
uniform float uOpacity;
uniform float uDimFactor;

varying vec2 vUv;

void main() {
  if (uOpacity <= 0.004) discard;

  float vertFade = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
  float rays = pow(0.5 + 0.5 * sin(vUv.x * 6.2831853 * 6.0 + uProgress * 2.4), 3.0)
             + pow(0.5 + 0.5 * sin(vUv.x * 6.2831853 * 10.0 - uProgress * 1.8), 4.0) * 0.55;
  float alpha = vertFade * rays * 0.52 * uOpacity * uDimFactor;
  if (alpha <= 0.004) discard;

  vec3 gold = vec3(1.0, 0.72, 0.26);
  vec3 cream = vec3(1.0, 0.96, 0.82);
  vec3 col = mix(gold, cream, smoothstep(0.4, 1.2, rays) * (1.0 - vUv.y * 0.5));

  gl_FragColor = vec4(col * 1.25 * uDimFactor, clamp(alpha, 0.0, 0.85));
}
`;

/** Vật liệu chùm tia sáng đứng cho chiêu Bùng sáng (kiểu holy/blessing, AdditiveBlending). */
export function createHolyRaysMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: HOLY_RAYS_VERTEX,
    fragmentShader: HOLY_RAYS_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uProgress: { value: 0.0 },
      uOpacity: { value: 0.0 },
      uDimFactor: { value: 1.0 },
    },
  });
}
