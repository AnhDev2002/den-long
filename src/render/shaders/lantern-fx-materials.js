// Các vật liệu hiệu ứng gắn với đèn lồng: lõi lửa lập loè, quầng sáng mềm, vệt chém và vòng bùng sáng.

import * as THREE from 'three';
import { bindSharedUniforms } from './lantern-uniforms.js';

const FLAME_SHARED_KEYS = ['uTime', 'uFlicker', 'uLightRadius', 'uLightColor'];

const FLAME_VERTEX = /* glsl */ `
uniform float uTime;

varying vec3 vLocalPos;
varying vec3 vNormalDir;
varying vec3 vViewDir;

#include <skinning_pars_vertex>

void main() {
  vLocalPos = position;

  vec3 objectNormal = vec3(normal);
  #include <skinbase_vertex>
  #include <skinnormal_vertex>

  vec3 transformed = vec3(position);
  #include <skinning_vertex>

  vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
  // Dao động ngọn lửa liếm nhẹ theo chiều gió để nhìn sống động từ camera chéo trên cao.
  float lick = sin(uTime * 14.0 + worldPos.y * 16.0) * 0.012;
  worldPos.x += lick;
  worldPos.z += cos(uTime * 11.5 + worldPos.y * 14.0) * 0.010;

  vNormalDir = normalize(mat3(modelMatrix) * objectNormal);
  vViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const FLAME_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uFlicker;
uniform float uLightRadius;
uniform vec3 uLightColor;

varying vec3 vLocalPos;
varying vec3 vNormalDir;
varying vec3 vViewDir;

void main() {
  float alive = smoothstep(0.0, 0.35, uLightRadius);
  float viewDot = clamp(dot(normalize(vNormalDir), normalize(vViewDir)), 0.0, 1.0);
  float heightGrad = clamp((vLocalPos.y - 0.90) * 3.0, 0.0, 1.0);

  // Tâm trắng vàng nóng rực nổi bật hẳn trên nền hầm tối, viền chuyển cam hổ phách rực lửa.
  vec3 whiteHot = vec3(1.0, 0.98, 0.86);
  vec3 goldenMid = vec3(1.0, 0.78, 0.28);
  vec3 warmEdge = uLightColor * 1.35;
  vec3 emberDead = vec3(0.012, 0.006, 0.008);

  float pulse = 0.93 + 0.07 * sin(uTime * 18.0 + vLocalPos.y * 14.0);
  vec3 flameCol = mix(warmEdge, goldenMid, smoothstep(0.08, 0.55, viewDot));
  flameCol = mix(flameCol, whiteHot, pow(viewDot, 1.2) * 0.82 + (1.0 - heightGrad) * 0.18);
  flameCol *= (2.35 * uFlicker * pulse);

  vec3 color = mix(emberDead, flameCol, alive);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Lõi lửa đèn lồng phát sáng cam ấm, tự tắt khi hết sáng. */
export function createLanternFlameMaterial(sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: FLAME_VERTEX,
    fragmentShader: FLAME_FRAGMENT,
    uniforms: {
      uTime: { value: sharedUniforms.uTime.value },
      uFlicker: { value: sharedUniforms.uFlicker.value },
      uLightRadius: { value: sharedUniforms.uLightRadius.value },
      uLightColor: { value: sharedUniforms.uLightColor.value },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, FLAME_SHARED_KEYS);
  return mat;
}

const HALO_VERTEX = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const HALO_FRAGMENT = /* glsl */ `
uniform float uFlicker;
uniform float uLightRadius;
uniform vec3 uLightColor;

varying vec2 vUv;

void main() {
  float alive = smoothstep(0.0, 0.5, uLightRadius);
  float d = length(vUv * 2.0 - 1.0);
  float glow = pow(clamp(1.0 - d, 0.0, 1.0), 2.3);
  float core = pow(clamp(1.0 - d * 2.1, 0.0, 1.0), 1.9) * 0.92;
  float alpha = (glow * 0.54 + core) * alive * uFlicker;
  vec3 col = mix(uLightColor * 1.15, vec3(1.0, 0.95, 0.76), clamp(core, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
}
`;

/** Quầng sáng mềm bao quanh ngọn lửa đèn lồng (cộng màu additive). */
export function createLanternHaloMaterial(sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: HALO_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uFlicker: { value: sharedUniforms.uFlicker.value },
      uLightRadius: { value: sharedUniforms.uLightRadius.value },
      uLightColor: { value: sharedUniforms.uLightColor.value },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, ['uFlicker', 'uLightRadius', 'uLightColor']);
  return mat;
}

const SLASH_VERTEX = /* glsl */ `
varying vec2 vLocalPos;

void main() {
  vLocalPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SLASH_FRAGMENT = /* glsl */ `
uniform float uProgress;
uniform float uInnerR;
uniform float uOuterR;
uniform vec3 uColor;

varying vec2 vLocalPos;

void main() {
  if (uProgress <= 0.001) discard;
  float r = length(vLocalPos);
  float radial = clamp((r - uInnerR) / max(0.001, uOuterR - uInnerR), 0.0, 1.0);

  // Mép ngoài rực sáng sắc nét như lưỡi lửa, phía trong tan dần.
  float edgeBlade = smoothstep(0.55, 0.96, radial) * (1.0 - smoothstep(0.96, 1.0, radial));
  float trail = smoothstep(0.0, 0.85, radial) * 0.45;
  float alpha = (edgeBlade * 0.95 + trail) * uProgress;

  vec3 col = mix(uColor, vec3(1.0, 0.94, 0.72), edgeBlade);
  gl_FragColor = vec4(col, alpha);
}
`;

/** Vệt chém lửa hình quạt theo phong cách toon sáng rực ở mép ngoài. */
export function createAttackArcMaterial(innerR, outerR, color) {
  return new THREE.ShaderMaterial({
    vertexShader: SLASH_VERTEX,
    fragmentShader: SLASH_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uProgress: { value: 0.0 },
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uColor: { value: new THREE.Color(color) },
    },
  });
}

const BURST_VERTEX = /* glsl */ `
varying vec2 vLocalPos;

void main() {
  vLocalPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const BURST_FRAGMENT = /* glsl */ `
uniform float uOpacity;
uniform vec3 uColor;

varying vec2 vLocalPos;

void main() {
  if (uOpacity <= 0.001) discard;
  float r = length(vLocalPos);
  // Vòng sóng bùng sáng sắc ở viền ngoài (r ~ 0.96), mờ dần vào trong (r ~ 0.72).
  float rim = smoothstep(0.86, 0.98, r) * (1.0 - smoothstep(0.98, 1.0, r));
  float trail = smoothstep(0.72, 0.94, r) * 0.35;
  float alpha = (rim + trail) * uOpacity;
  vec3 col = mix(uColor, vec3(1.0, 0.96, 0.8), rim);
  gl_FragColor = vec4(col, alpha);
}
`;

/** Vòng sóng chiêu bùng sáng. */
export function createBurstRingMaterial(color) {
  return new THREE.ShaderMaterial({
    vertexShader: BURST_VERTEX,
    fragmentShader: BURST_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uOpacity: { value: 0.0 },
      uColor: { value: new THREE.Color(color) },
    },
  });
}

const SHADOW_VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const SHADOW_FRAGMENT = /* glsl */ `
uniform vec3 uLightPos;
uniform float uLightRadius;

varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  float d = length(vUv * 2.0 - 1.0);
  float mask = smoothstep(1.0, 0.2, d);
  // Ẩn bóng tiếp xúc ngoài vùng sáng để không lộ mảng tối giả trên nền tối.
  float inLight = 0.0;
  if (uLightRadius > 0.001) {
    float distXZ = length(vWorldPos.xz - uLightPos.xz);
    inLight = (1.0 - smoothstep(uLightRadius * 0.65, uLightRadius * 1.02, distXZ))
      * smoothstep(0.0, 0.35, uLightRadius);
  }
  float alpha = mask * 0.55 * inLight;
  if (alpha <= 0.004) discard;
  gl_FragColor = vec4(0.02, 0.015, 0.04, alpha);
}
`;

/** Bóng tiếp xúc mềm dưới chân nhân vật/quái (rất nhẹ, không cần shadow map). */
export function createContactShadowMaterial(sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SHADOW_VERTEX,
    fragmentShader: SHADOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uLightPos: { value: sharedUniforms.uLightPos.value },
      uLightRadius: { value: sharedUniforms.uLightRadius.value },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, ['uLightPos', 'uLightRadius']);
  return mat;
}
