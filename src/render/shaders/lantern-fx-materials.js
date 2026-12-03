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
uniform float uHalfSpan;
uniform float uDirection;
uniform float uSwingPhase;
uniform float uTime;
uniform float uInnerR;
uniform float uOuterR;
uniform float uArchLift;

varying vec2 vLocalPos;
varying float vSweepCoord;
varying float vRadial;

void main() {
  vec3 pos = position;
  float r = length(pos.xy);
  float radial = clamp((r - uInnerR) / max(0.001, uOuterR - uInnerR), 0.0, 1.0);
  // Góc quanh hướng nhìn +z (sau khi xoay mesh -PI/2 quanh X: -y là +z trước mặt, +x là bên trái).
  float ang = atan(pos.x, -pos.y);
  float normA = clamp(ang / max(0.01, uHalfSpan), -1.0, 1.0);
  // toạ độ dọc chiều vung: 0 = đầu lấy đà, 1 = cuối đường chém.
  float s = clamp(normA * uDirection * 0.5 + 0.5, 0.0, 1.0);

  // Uốn cong dải lửa trong không gian 3D: vút từ ngang hông lên tầm đèn rồi vòng chéo xuống theo đà chém!
  float archLift = sin(s * 3.14159265) * uArchLift;
  float diagonalTilt = (0.5 - s) * 0.24;
  float flameWave = sin(s * 14.0 - uTime * 28.0) * 0.048 * radial;
  pos.z += (0.52 + archLift + diagonalTilt) * mix(0.45, 1.0, radial) + flameWave;

  // Uốn bán kính theo đường xoắn lưỡi liềm để vệt lửa ôm cong tự nhiên quanh quỹ đạo đèn lồng.
  float spiralCurve = 1.0 + 0.12 * sin((s - 0.35) * 3.14159265) * radial;
  pos.xy *= spiralCurve;

  vLocalPos = pos.xy;
  vSweepCoord = s;
  vRadial = radial;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const SLASH_FRAGMENT = /* glsl */ `
uniform float uSwingPhase;
uniform float uTime;
uniform vec3 uColor;
uniform float uIntensity;

varying vec2 vLocalPos;
varying float vSweepCoord;
varying float vRadial;

void main() {
  if (uSwingPhase <= 0.001 || uSwingPhase >= 0.999) discard;

  // Phần chém chính quét nhanh từ s = 0 -> 1, đuôi lửa uốn cong cháy rực rồi tan dần phía sau.
  float head = smoothstep(0.02, 0.52, uSwingPhase) * 1.06;
  float tail = smoothstep(0.24, 0.98, uSwingPhase) * 0.96;

  float alongLead = 1.0 - smoothstep(head - 0.07, head + 0.02, vSweepCoord);
  float alongTail = smoothstep(tail - 0.14, tail + 0.22, vSweepCoord);
  float arcWindow = alongLead * alongTail;
  if (arcWindow <= 0.003) discard;

  // Tỉ lệ từ đuôi (0) tới mũi lưỡi lửa (1) để vuốt nhọn hình lưỡi liềm uốn lượn.
  float bodyPos = clamp((vSweepCoord - tail + 0.12) / max(0.12, head - tail + 0.14), 0.0, 1.0);
  float licks = 0.085 * sin(vSweepCoord * 24.0 - uTime * 34.0)
              + 0.055 * cos(vSweepCoord * 39.0 + vRadial * 11.0 - uTime * 24.0);

  // Mép ngoài phình rộng ở mũi chém và vuốt thon về phía đuôi lửa.
  float outerLimit = mix(0.66, 0.98, pow(bodyPos, 0.55)) + licks * (1.0 - bodyPos * 0.5);
  float innerLimit = mix(0.46, 0.08, sin(bodyPos * 3.14159265)) + licks * 0.45;

  float radialMask = smoothstep(innerLimit, innerLimit + 0.16, vRadial)
                   * (1.0 - smoothstep(outerLimit - 0.08, outerLimit + 0.03, vRadial));

  float razorCrest = smoothstep(outerLimit - 0.18, outerLimit - 0.02, vRadial)
                   * (1.0 - smoothstep(outerLimit - 0.01, outerLimit + 0.03, vRadial));
  float tipFlare = smoothstep(0.68, 0.98, bodyPos) * razorCrest;

  float fadeOut = 1.0 - smoothstep(0.62, 1.0, uSwingPhase);
  float alpha = (radialMask * 0.72 + razorCrest * 0.92 + tipFlare * 0.65) * arcWindow * fadeOut;
  if (alpha <= 0.004) discard;

  vec3 deepEmber = vec3(0.95, 0.22, 0.05);
  vec3 warmFlame = uColor * 1.25;
  vec3 whiteHot = vec3(1.0, 0.97, 0.84);

  vec3 col = mix(deepEmber, warmFlame, clamp(bodyPos * 0.85 + razorCrest * 0.5, 0.0, 1.0));
  col = mix(col, whiteHot, clamp(razorCrest * 0.72 + tipFlare * 0.85, 0.0, 1.0));

  gl_FragColor = vec4(col * (1.45 * uIntensity), clamp(alpha * uIntensity, 0.0, 0.98));
}
`;

/** Vệt lửa Hỏa Trảm uốn cong 3D theo chiều chém trái/phải xen kẽ (hoặc sóng lửa 180° cho đòn 4). */
export function createAttackArcMaterial(
  innerR,
  outerR,
  halfSpan,
  color,
  sharedUniforms,
  options = {},
) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SLASH_VERTEX,
    fragmentShader: SLASH_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uSwingPhase: { value: 0.0 },
      uDirection: { value: 1.0 },
      uHalfSpan: { value: halfSpan },
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uArchLift: { value: options.archLift ?? 0.34 },
      uIntensity: { value: options.intensity ?? 1.0 },
      uTime: { value: sharedUniforms ? sharedUniforms.uTime.value : 0.0 },
      uColor: { value: new THREE.Color(color) },
    },
  });
  if (sharedUniforms) {
    bindSharedUniforms(mat, sharedUniforms, ['uTime']);
  }
  return mat;
}

// ---------------------------------------------------------------------------
// Mũi lửa đâm thẳng hẹp cho đòn 3 chuỗi Chém lửa (T24 — tầm 2,4 m, vòng cung 60°)
// ---------------------------------------------------------------------------
const THRUST_VERTEX = /* glsl */ `
uniform float uSwingPhase;
uniform float uTime;

varying vec2 vUv;

void main() {
  vUv = uv;
  vec3 pos = position;
  // Phóng vọt nhanh dọc trục +Z trong 30% đầu rồi giữ thân lửa sắc nhọn đang tan dần.
  float extend = 1.0 - pow(1.0 - clamp(uSwingPhase / 0.28, 0.0, 1.0), 3.0);
  float widthShrink = 1.0 - smoothstep(0.45, 1.0, uSwingPhase) * 0.62;
  float ripple = sin(uv.y * 18.0 - uTime * 38.0) * 0.035 * uv.y;
  pos.x = pos.x * widthShrink + ripple;
  pos.y = pos.y * widthShrink;
  pos.z *= mix(0.20, 1.04, extend);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const THRUST_FRAGMENT = /* glsl */ `
uniform float uSwingPhase;
uniform float uTime;
uniform vec3 uColor;
uniform float uDimFactor;

varying vec2 vUv;

void main() {
  if (uSwingPhase <= 0.001 || uSwingPhase >= 0.999) discard;

  // vUv.y: 0 = gốc tay đèn lồng, 1 = mũi giáo lửa ở 2,4 m; vUv.x: 0..1 ngang bề rộng mũi lửa.
  float along = vUv.y;
  float side = abs(vUv.x * 2.0 - 1.0);

  // Dáng mũi thương hẹp nhọn về phía trước, phình sắc gần phần đầu (along ~ 0.65) như giáo lửa.
  float flick = 0.09 * sin(along * 26.0 - uTime * 42.0) + 0.05 * cos(along * 41.0 + uTime * 31.0);
  float halfWidth = mix(0.28, 0.96, smoothstep(0.0, 0.56, along))
                  * pow(clamp(1.0 - max(0.0, along - 0.42) / 0.58, 0.0, 1.0), 0.72)
                  + flick * (1.0 - along * 0.45);

  float tailCut = smoothstep(0.18, 0.98, uSwingPhase) * 0.72;
  float alongMask = smoothstep(tailCut - 0.12, tailCut + 0.14, along)
                  * (1.0 - smoothstep(0.95, 1.0, along));

  float bodyMask = 1.0 - smoothstep(halfWidth - 0.16, halfWidth + 0.04, side);
  float spine = exp(-side * 7.5) * smoothstep(0.02, 0.25, along) * (1.0 - smoothstep(0.88, 1.0, along));
  float tipHot = smoothstep(0.55, 0.94, along) * bodyMask;

  float fadeOut = 1.0 - smoothstep(0.54, 1.0, uSwingPhase);
  float alpha = (bodyMask * 0.78 + spine * 0.95 + tipHot * 0.55) * alongMask * fadeOut * uDimFactor;
  if (alpha <= 0.005) discard;

  vec3 emberRed = vec3(1.0, 0.28, 0.06);
  vec3 goldFire = uColor * 1.35;
  vec3 whiteHot = vec3(1.0, 0.98, 0.86);

  vec3 col = mix(emberRed, goldFire, clamp(along * 0.75 + (1.0 - side) * 0.45, 0.0, 1.0));
  col = mix(col, whiteHot, clamp(spine * 0.85 + tipHot * 0.65, 0.0, 1.0));

  gl_FragColor = vec4(col * 1.65 * uDimFactor, clamp(alpha, 0.0, 0.98));
}
`;

/** Vật liệu mũi lửa hẹp dài 2,4 m cho đòn 3 chuỗi Chém lửa (T24, AdditiveBlending). */
export function createThrustLanceMaterial(color, sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: THRUST_VERTEX,
    fragmentShader: THRUST_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uSwingPhase: { value: 0.0 },
      uTime: { value: sharedUniforms ? sharedUniforms.uTime.value : 0.0 },
      uColor: { value: new THREE.Color(color) },
      uDimFactor: { value: 1.0 },
    },
  });
  if (sharedUniforms) {
    bindSharedUniforms(mat, sharedUniforms, ['uTime']);
  }
  return mat;
}

// ---------------------------------------------------------------------------
// Vệt cháy xém trên sàn sau đòn 4 (180°, bán kính 2,2 m, tan trong ~0,6 s)
// ---------------------------------------------------------------------------
const SCORCH_VERTEX = /* glsl */ `
varying vec2 vLocalPos;

void main() {
  vLocalPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SCORCH_FRAGMENT = /* glsl */ `
uniform float uProgress;
uniform float uDimFactor;

varying vec2 vLocalPos;

void main() {
  if (uProgress <= 0.001 || uProgress >= 0.999) discard;

  float r = length(vLocalPos);
  if (r < 0.24 || r > 1.02) discard;

  float ang = atan(vLocalPos.x, -vLocalPos.y);
  // Nửa vòng tròn 180° phía trước (+Z); mép hai đầu vuốt mềm tự nhiên.
  float edgeMask = 1.0 - smoothstep(1.32, 1.60, abs(ang));
  float radialBand = smoothstep(0.24, 0.42, r) * (1.0 - smoothstep(0.84, 1.02, r));
  if (edgeMask * radialBand <= 0.005) discard;

  // Vệt xước cháy xém & than hồng loang dọc theo cung quét 180°.
  float streaks = 0.55 + 0.45 * sin(r * 28.0 + sin(ang * 7.0) * 1.4);
  float emberVeins = smoothstep(0.58, 0.92, sin(ang * 11.0 + r * 14.0) * 0.5 + 0.5)
                   * smoothstep(0.36, 0.90, r);

  float heat = pow(clamp(1.0 - uProgress * 1.15, 0.0, 1.0), 1.45);
  float fade = 1.0 - smoothstep(0.45, 1.0, uProgress);

  vec3 charSoot = vec3(0.05, 0.025, 0.04);
  vec3 emberOrange = vec3(1.0, 0.44, 0.10);
  vec3 hotGold = vec3(1.0, 0.88, 0.48);

  vec3 col = mix(charSoot, emberOrange * 1.35, clamp(heat * (0.55 + emberVeins * 0.75), 0.0, 1.0));
  col = mix(col, hotGold * 1.45, smoothstep(0.48, 0.95, heat) * emberVeins);

  float alpha = (0.62 * streaks + 0.32 * emberVeins * heat) * edgeMask * radialBand * fade * uDimFactor;
  if (alpha <= 0.005) discard;

  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Vật liệu vệt cháy xém bán nguyệt 180° trên sàn cho đòn 4 chuỗi Chém lửa (tan trong ~0,6 s). */
export function createFinisherScorchMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: SCORCH_VERTEX,
    fragmentShader: SCORCH_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uProgress: { value: 1.0 },
      uDimFactor: { value: 1.0 },
    },
  });
}

const AFTERIMAGE_VERTEX = /* glsl */ `
varying vec3 vWorldNormal;
varying vec3 vViewDir;
varying float vHeight;

void main() {
  vHeight = position.y;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - worldPos.xyz);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const AFTERIMAGE_FRAGMENT = /* glsl */ `
uniform float uOpacity;
uniform vec3 uCoreColor;
uniform vec3 uRimColor;

varying vec3 vWorldNormal;
varying vec3 vViewDir;
varying float vHeight;

void main() {
  if (uOpacity <= 0.004) discard;
  float ndv = clamp(abs(dot(normalize(vWorldNormal), normalize(vViewDir))), 0.0, 1.0);
  float fresnel = pow(1.0 - ndv, 1.6);
  float heightMask = smoothstep(0.0, 0.35, vHeight);
  float alpha = (0.28 + fresnel * 0.72) * heightMask * uOpacity;
  vec3 col = mix(uCoreColor, uRimColor, fresnel);
  gl_FragColor = vec4(col * 1.35, alpha);
}
`;

/** Vật liệu vệt bóng mờ phía sau khi lướt Ảnh Bộ (0,15 giây). */
export function createAfterimageMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: AFTERIMAGE_VERTEX,
    fragmentShader: AFTERIMAGE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0.0 },
      uCoreColor: { value: new THREE.Color(0xff9436) },
      uRimColor: { value: new THREE.Color(0xffe699) },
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
