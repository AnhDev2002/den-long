// Các shader chuyên biệt cho quái, boss Người Nuốt Đèn, đạn bóng và hiệu ứng chiến đấu (T08).
// Hỗ trợ SkinnedMesh cho mắt/lõi tự phát sáng trong bóng tối, khiên tím, vòng hút sáng,
// cảnh báo đập đất ĐỎ lớn dần, tia nối cột -> boss và ô lửa Lướt Cháy.

import * as THREE from 'three';
import { bindSharedUniforms } from './lantern-uniforms.js';

const FOG_KEYS = ['uDarknessColor', 'uFogNear', 'uFogFar', 'uTime'];

const SELF_LIT_VERTEX = /* glsl */ `
varying float vCamDist;
varying vec3 vWorldNormal;
varying vec3 vViewDir;

#include <skinning_pars_vertex>

void main() {
  vec3 objectNormal = vec3(normal);
  #include <skinbase_vertex>
  #include <skinnormal_vertex>

  vec3 transformed = vec3(position);
  #include <skinning_vertex>

  vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
  vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
  vViewDir = normalize(cameraPosition - worldPos.xyz);

  vec4 mvPos = viewMatrix * worldPos;
  vCamDist = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`;

const SELF_LIT_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uRimColor;
uniform float uIntensity;
uniform float uPulseAmp;
uniform float uPulseSpeed;
uniform float uTime;
uniform vec3 uDarknessColor;
uniform float uFogNear;
uniform float uFogFar;

varying float vCamDist;
varying vec3 vWorldNormal;
varying vec3 vViewDir;

void main() {
  float pulse = 1.0 + uPulseAmp * sin(uTime * uPulseSpeed);
  float viewDot = clamp(dot(normalize(vWorldNormal), normalize(vViewDir)), 0.0, 1.0);
  vec3 col = mix(uRimColor, uColor, smoothstep(0.1, 0.75, viewDot)) * (uIntensity * pulse);

  float fogFactor = smoothstep(uFogNear, uFogFar, vCamDist);
  col = mix(col, uDarknessColor, fogFactor);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Vật liệu tự phát sáng (mắt xanh ngọc của quái, mắt đỏ Bóng Nổ, lõi tím Cột Bóng Tối, hốc tối Boss).
 * Không phụ thuộc uLightRadius nên luôn nhìn rõ ngay cả ngoài vùng đèn lồng.
 */
export function createSelfLitMaterial(options, sharedUniforms) {
  const baseCol = new THREE.Color(options.color ?? 0x5ff5e6);
  const rimCol = new THREE.Color(options.rimColor ?? options.color ?? 0x5ff5e6);
  const mat = new THREE.ShaderMaterial({
    vertexShader: SELF_LIT_VERTEX,
    fragmentShader: SELF_LIT_FRAGMENT,
    uniforms: {
      uColor: { value: baseCol },
      uRimColor: { value: rimCol },
      uIntensity: { value: options.intensity ?? 1.55 },
      uPulseAmp: { value: options.pulseAmp ?? 0.08 },
      uPulseSpeed: { value: options.pulseSpeed ?? 5.0 },
      uTime: { value: sharedUniforms.uTime.value },
      uDarknessColor: { value: sharedUniforms.uDarknessColor.value },
      uFogNear: { value: sharedUniforms.uFogNear.value },
      uFogFar: { value: sharedUniforms.uFogFar.value },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, FOG_KEYS);
  return mat;
}

const SHIELD_VERTEX = /* glsl */ `
varying vec3 vWorldNormal;
varying vec3 vViewDir;
varying vec3 vLocalPos;

void main() {
  vLocalPos = position;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const SHIELD_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uHitPulse;
uniform float uDimFactor;
uniform vec3 uColor;

varying vec3 vWorldNormal;
varying vec3 vViewDir;
varying vec3 vLocalPos;

void main() {
  // Cắt phần cầu chìm dưới mặt sàn để vòm khiên bám gọn xuống đất.
  if (vLocalPos.y < -0.58) discard;

  float ndv = abs(dot(normalize(vWorldNormal), normalize(vViewDir)));
  float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.1);

  // Vân sóng năng lượng chạy dọc vòm khiên tím.
  float bands = 0.5 + 0.5 * sin(vLocalPos.y * 14.0 - uTime * 4.5);
  float hexWave = 0.5 + 0.5 * sin(vLocalPos.x * 12.0 + vLocalPos.z * 12.0 + uTime * 3.2);
  float groundRim = smoothstep(-0.42, -0.56, vLocalPos.y);

  float alpha = (fresnel * (0.42 + 0.18 * bands) + groundRim * 0.52 + hexWave * 0.05 + uHitPulse * 0.42) * uDimFactor;
  vec3 rimHighlight = vec3(0.92, 0.80, 1.0);
  vec3 col = mix(uColor, rimHighlight, clamp(fresnel * 0.65 + uHitPulse * 0.7 + groundRim * 0.4, 0.0, 1.0));

  gl_FragColor = vec4(col * (1.25 + uHitPulse * 0.9) * uDimFactor, clamp(alpha, 0.0, 0.92));
}
`;

/** Vòm khiên tím bao quanh Boss khi còn Cột Bóng Tối che chắn. */
export function createBossShieldMaterial(sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SHIELD_VERTEX,
    fragmentShader: SHIELD_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: sharedUniforms.uTime.value },
      uHitPulse: { value: 0.0 },
      uDimFactor: { value: 1.0 },
      uColor: { value: new THREE.Color(0x945cff) },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, ['uTime']);
  return mat;
}

const DISC_VERTEX = /* glsl */ `
varying vec2 vLocal;

void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const DRAIN_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uDraining;
uniform float uDimFactor;

varying vec2 vLocal;

void main() {
  float r = length(vLocal);
  if (r > 1.0) discard;

  float angle = atan(vLocal.y, vLocal.x);
  // Viền ranh giới vùng hút sáng rõ nét.
  float outerRim = smoothstep(0.92, 0.985, r) * (1.0 - smoothstep(0.985, 1.0, r));
  float dashed = 0.65 + 0.35 * sin(angle * 16.0 - uTime * 3.0);

  // Xoáy hút vào tâm khi người chơi đứng trong vùng drainRadius.
  float spiral = 0.5 + 0.5 * sin(angle * 6.0 + r * 14.0 + uTime * 7.5);
  float inwardPulse = fract(r * 2.5 + uTime * 1.35);
  float inwardRing = smoothstep(0.75, 0.95, inwardPulse) * (1.0 - r * 0.45);

  float idleAlpha = outerRim * dashed * 0.34 + smoothstep(0.85, 1.0, r) * 0.05;
  float activeAlpha = outerRim * 0.85 + (spiral * 0.22 + inwardRing * 0.34) * (1.0 - r * 0.25);
  float alpha = mix(idleAlpha, activeAlpha, uDraining) * uDimFactor;
  if (alpha <= 0.004) discard;

  vec3 violetCol = vec3(0.64, 0.36, 1.0);
  vec3 stolenGold = vec3(1.0, 0.76, 0.36);
  vec3 col = mix(violetCol, stolenGold, uDraining * inwardRing * 0.65);

  gl_FragColor = vec4(col * (1.1 + uDraining * 0.45) * uDimFactor, alpha);
}
`;

/** Vòng hút ánh sáng quanh Boss (tím mờ khi chờ, xoáy mạnh hút ánh sáng khi draining === true). */
export function createBossDrainMaterial(sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: DISC_VERTEX,
    fragmentShader: DRAIN_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: sharedUniforms.uTime.value },
      uDraining: { value: 0.0 },
      uDimFactor: { value: 1.0 },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, ['uTime']);
  return mat;
}

const BOSS_SLAM_WINDUP_FRAGMENT = /* glsl */ `
uniform float uProgress;
uniform float uBlink;

varying vec2 vLocal;

void main() {
  float r = length(vLocal);
  if (r > 1.0) discard;

  // Khử răng cưa sắc gọn đúng biên r = 1.0 (tương ứng chính xác slamRadius trên mặt đất).
  float discEdge = 1.0 - smoothstep(0.985, 1.0, r);
  float outerRim = smoothstep(0.91, 0.965, r) * discEdge;

  // Vòng sóng nội lực chạy từ tâm ra mép theo tiến trình gồng để cảm nhận thời điểm nổ đòn,
  // nhưng TOÀN BỘ đĩa r <= 1.0 luôn là đĩa đặc màu đỏ đậm!
  float pulseR = clamp(uProgress, 0.04, 1.0);
  float innerPulseBand = smoothstep(pulseR - 0.09, pulseR - 0.01, r)
                       * (1.0 - smoothstep(pulseR - 0.01, pulseR + 0.025, r));

  // Đỏ huyết dụ đậm làm nền đặc + nhấp nháy nhanh dần sang đỏ tươi rực cảnh báo khẩn cấp!
  vec3 darkCrimson = vec3(0.58, 0.018, 0.024);
  vec3 vividCrimson = vec3(0.96, 0.06, 0.05);
  vec3 brightRimCol = vec3(1.0, 0.28, 0.14);

  vec3 baseDisc = mix(darkCrimson, vividCrimson, uBlink * (0.55 + 0.45 * uProgress));
  vec3 col = mix(baseDisc, brightRimCol, clamp(outerRim * 0.85 + innerPulseBand * 0.55, 0.0, 1.0));

  // Độ đặc cao (0.76 -> 0.94) dùng NormalBlending để đè hẳn lên nền sàn và nổi bật nhất cảnh!
  float alpha = mix(0.74, 0.93, uBlink * (0.5 + 0.5 * uProgress) + outerRim * 0.25) * discEdge;

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
  #include <colorspace_fragment>
}
`;

/**
 * Đĩa đặc màu ĐỎ ĐẬM rộng đúng slamRadius, nhấp nháy nhanh dần khi Boss gồng đập đất (windup > 0).
 * Dùng NormalBlending (không cộng màu) để màu đỏ đậm đặc, sắc nét và nổi bật nhất toàn cảnh.
 */
export function createBossWindupDiscMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: DISC_VERTEX,
    fragmentShader: BOSS_SLAM_WINDUP_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uProgress: { value: 0.0 },
      uBlink: { value: 0.0 },
    },
  });
}

const WINDUP_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uProgress;
uniform float uIntensity;

varying vec2 vLocal;

void main() {
  float r = length(vLocal);
  if (r > 1.0 || uIntensity <= 0.001) discard;

  // Vòng biên ĐỎ cố định ở r = 1.0 để biết chính xác tầm sát thương + vòng ĐỎ đặc lớn dần từ tâm ra biên!
  float outerBorder = smoothstep(0.93, 0.98, r) * (1.0 - smoothstep(0.985, 1.0, r));
  float growR = clamp(0.08 + 0.92 * uProgress, 0.08, 1.0);
  float fillMask = 1.0 - smoothstep(growR - 0.035, growR + 0.01, r);
  float growLeadRim = smoothstep(growR - 0.07, growR - 0.01, r) * fillMask;

  float urgentFlash = 0.82 + 0.18 * sin(uTime * (22.0 + uProgress * 28.0));
  float hazardRings = 0.85 + 0.15 * sin(r * 24.0 - uTime * 16.0);

  float alpha = (outerBorder * 0.92 + fillMask * (0.28 + 0.38 * uProgress) * hazardRings + growLeadRim * 0.65)
    * urgentFlash * uIntensity;
  if (alpha <= 0.004) discard;

  vec3 deepRed = vec3(1.0, 0.10, 0.10);
  vec3 hotCore = vec3(1.0, 0.58, 0.32);
  vec3 col = mix(deepRed, hotCore, clamp(growLeadRim * 0.8 + outerBorder * 0.45 + uProgress * 0.25, 0.0, 1.0));

  gl_FragColor = vec4(col * 1.45, clamp(alpha, 0.0, 0.95));
}
`;

/** Cảnh báo vùng ĐỎ lớn dần trên sàn (dùng cho Boss gồng đập đất windup > 0 và Bóng Nổ sắp nổ). */
export function createDangerTelegraphMaterial(sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: DISC_VERTEX,
    fragmentShader: WINDUP_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: sharedUniforms.uTime.value },
      uProgress: { value: 0.0 },
      uIntensity: { value: 0.0 },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, ['uTime']);
  return mat;
}

const BEAM_VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalDir;
varying vec3 vViewDir;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vNormalDir = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const BEAM_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uDimFactor;
uniform vec3 uColorA;
uniform vec3 uColorB;

varying vec2 vUv;
varying vec3 vNormalDir;
varying vec3 vViewDir;

void main() {
  float core = pow(abs(dot(normalize(vNormalDir), normalize(vViewDir))), 0.8);
  // Luồng xung năng lượng chạy dọc từ cột (vUv.y = 0) vào khiên boss (vUv.y = 1).
  float pulse = 0.55 + 0.45 * sin(vUv.y * 18.0 - uTime * 10.0);
  float endFade = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
  float alpha = (0.35 + 0.65 * core) * (0.65 + 0.35 * pulse) * endFade * uDimFactor;
  vec3 col = mix(uColorA, uColorB, core * pulse);
  gl_FragColor = vec4(col * 1.5 * uDimFactor, alpha);
}
`;

/** Tia năng lượng nối từ Cột Bóng Tối tới Boss (hoặc tia hút sáng từ đèn vào ngực Boss). */
export function createEnergyBeamMaterial(colorA, colorB, sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERTEX,
    fragmentShader: BEAM_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: sharedUniforms.uTime.value },
      uDimFactor: { value: 1.0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, ['uTime']);
  return mat;
}

const HAZARD_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uLife;

varying vec2 vLocal;

void main() {
  float r = length(vLocal);
  if (r > 1.0 || uLife <= 0.001) discard;

  float angle = atan(vLocal.y, vLocal.x);
  float tongues = 0.08 * sin(angle * 7.0 + uTime * 9.0) + 0.05 * cos(angle * 11.0 - uTime * 13.0);
  float effR = r + tongues * r;
  if (effR > 1.0) discard;

  float rim = smoothstep(0.62, 0.92, effR) * (1.0 - smoothstep(0.92, 1.0, effR));
  float inner = (1.0 - smoothstep(0.0, 0.88, effR)) * 0.58;
  float flicker = 0.88 + 0.12 * sin(uTime * 19.0 + r * 8.0);
  float alpha = (rim * 0.95 + inner) * clamp(uLife * 1.25, 0.0, 1.0) * flicker;

  vec3 orangeFlame = vec3(1.0, 0.42, 0.08);
  vec3 yellowCore = vec3(1.0, 0.88, 0.38);
  vec3 col = mix(orangeFlame, yellowCore, clamp(rim * 0.7 + (1.0 - effR) * 0.5, 0.0, 1.0));
  gl_FragColor = vec4(col * 1.35, alpha);
}
`;

/** Ô lửa trên sàn của nâng cấp Lướt Cháy (state.hazards). */
export function createFireHazardMaterial(sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: DISC_VERTEX,
    fragmentShader: HAZARD_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: sharedUniforms.uTime.value },
      uLife: { value: 1.0 },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, ['uTime']);
  return mat;
}

const SMOKE_VERTEX = /* glsl */ `
varying vec3 vNormalDir;
varying vec3 vViewDir;
varying vec3 vColor;
varying float vCamDist;

void main() {
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(0.45, 0.32, 0.65);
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

  vec4 mvPos = viewMatrix * worldPos;
  vCamDist = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`;

const SMOKE_FRAGMENT = /* glsl */ `
uniform vec3 uDarknessColor;
uniform float uFogNear;
uniform float uFogFar;

varying vec3 vNormalDir;
varying vec3 vViewDir;
varying vec3 vColor;
varying float vCamDist;

void main() {
  // Độ sáng lưu trong độ lớn vColor để mỗi cụm khói tự mờ dần độc lập mà chỉ tốn 1 draw call InstancedMesh!
  float alphaLife = clamp(max(max(vColor.r, vColor.g), vColor.b), 0.0, 1.0);
  if (alphaLife <= 0.01) discard;

  vec3 normTint = vColor / max(0.001, alphaLife);
  float ndv = clamp(dot(normalize(vNormalDir), normalize(vViewDir)), 0.0, 1.0);
  float softPuff = pow(ndv, 0.85);
  float topHighlight = smoothstep(-0.2, 0.85, normalize(vNormalDir).y);

  // Thân khói tím than sẫm viền sương mờ theo phong cách toon.
  vec3 darkAsh = vec3(0.07, 0.045, 0.11);
  vec3 wispRim = normTint * (0.48 + 0.42 * topHighlight);
  vec3 col = mix(darkAsh, wispRim, clamp((1.0 - ndv) * 0.65 + topHighlight * 0.45, 0.0, 1.0));

  float fogFactor = smoothstep(uFogNear, uFogFar, vCamDist);
  col = mix(col, uDarknessColor, fogFactor);

  float alpha = softPuff * alphaLife * 0.78;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Vật liệu đám khói toon tối bốc lên khi quái chết tan biến (hỗ trợ InstancedMesh + instanceColor). */
export function createSmokePuffMaterial(sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SMOKE_VERTEX,
    fragmentShader: SMOKE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uDarknessColor: { value: sharedUniforms.uDarknessColor.value },
      uFogNear: { value: sharedUniforms.uFogNear.value },
      uFogFar: { value: sharedUniforms.uFogFar.value },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, ['uDarknessColor', 'uFogNear', 'uFogFar']);
  return mat;
}
