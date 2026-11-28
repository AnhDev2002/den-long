// Shader chuyên dụng cho hoa văn phẳng trên mặt sàn vùng chơi (state.arena) và mặt nước/vực ngầm bên ngoài.
// Hoạt động đồng bộ với vùng sáng đèn lồng (uLightPos, uLightRadius, uBurst*) và tốn đúng 1 draw call mỗi lớp.

import * as THREE from 'three';
import { bindSharedUniforms } from './lantern-uniforms.js';

const SHARED_KEYS = [
  'uLightPos',
  'uLightRadius',
  'uTime',
  'uFlicker',
  'uLightColor',
  'uShadowTint',
  'uDarknessColor',
  'uFogNear',
  'uFogFar',
  'uBurstPos',
  'uBurstRadius',
  'uBurstIntensity',
  'uArenaBounds',
];

const MOTIF_VERTEX_SHADER = /* glsl */ `
varying vec3 vWorldPos;
varying float vCamDist;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  vec4 mvPos = viewMatrix * worldPos;
  vCamDist = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`;

const MOTIF_FRAGMENT_SHADER = /* glsl */ `
uniform float uRoomTheme; // 1 = Cổng thành, 2 = Chợ, 3 = Kênh nước, 4 = Đền thờ, 5 = Điện Boss
uniform vec3 uMotifTint;
uniform vec3 uMotifGlow;

uniform vec3 uLightPos;
uniform float uLightRadius;
uniform float uTime;
uniform float uFlicker;
uniform vec3 uLightColor;
uniform vec3 uShadowTint;
uniform vec3 uDarknessColor;
uniform float uFogNear;
uniform float uFogFar;
uniform vec3 uBurstPos;
uniform float uBurstRadius;
uniform float uBurstIntensity;
uniform vec4 uArenaBounds;

varying vec3 vWorldPos;
varying float vCamDist;

float ringMask(float r, float radius, float halfWidth) {
  return 1.0 - smoothstep(halfWidth * 0.55, halfWidth, abs(r - radius));
}

float lineMask(float d, float halfWidth) {
  return 1.0 - smoothstep(halfWidth * 0.55, halfWidth, abs(d));
}

void main() {
  vec2 p = vWorldPos.xz;
  float r = length(p);
  float ang = atan(p.y, p.x);

  // Giới hạn mềm bên trong vùng chơi state.arena để không lem ra ngoài mép.
  float edgeDist = min(
    min(p.x - uArenaBounds.x, uArenaBounds.y - p.x),
    min(p.y - uArenaBounds.z, uArenaBounds.w - p.y)
  );
  float insideMask = smoothstep(0.05, 0.55, edgeDist);

  float pattern = 0.0;
  float emberHint = 0.0;

  if (uRoomTheme < 1.5) {
    // Phòng 1: Cổng thành ngầm - đại lộ Bắc-Nam + Ấn Hộ Thành bát giác ở tâm.
    float roadBorder = lineMask(abs(p.x) - 2.85, 0.10) * step(2.6, abs(p.y));
    float wheelRut = lineMask(abs(p.x) - 1.15, 0.06) * (0.55 + 0.45 * sin(p.y * 3.14159));
    float sealOuter = ringMask(r, 3.6, 0.12);
    float sealInner = ringMask(r, 2.1, 0.09);
    float octWave = ringMask(r + 0.14 * cos(ang * 8.0), 2.85, 0.08);
    float crossSpoke = (lineMask(p.x, 0.07) + lineMask(p.y, 0.07)) * step(r, 3.6) * step(1.1, r);
    pattern = clamp(roadBorder * 0.85 + wheelRut * 0.45 + sealOuter + sealInner + octWave * 0.8 + crossSpoke * 0.7, 0.0, 1.0);
    emberHint = sealInner * 0.25;
  } else if (uRoomTheme < 2.5) {
    // Phòng 2: Chợ bỏ hoang - kẻ ô phân lô sạp hàng + đồng tiền cổ vuông-tròn giữa quảng trường.
    float coinOuter = ringMask(r, 3.1, 0.13);
    float coinRim = ringMask(r, 2.75, 0.06);
    float sqHole = max(abs(p.x), abs(p.y));
    float coinSquare = ringMask(sqHole, 0.95, 0.11);
    // 4 ô phân lô gian hàng ở 4 góc sân chợ (vẽ phẳng hoàn toàn).
    vec2 q = abs(p) - vec2(5.4, 5.4);
    float stallBox = ringMask(max(abs(q.x), abs(q.y)), 2.15, 0.07) * step(2.8, min(abs(p.x), abs(p.y)));
    float crossAisle = (lineMask(abs(p.x) - 2.2, 0.06) + lineMask(abs(p.y) - 2.2, 0.06)) * step(3.2, r);
    pattern = clamp(coinOuter + coinRim * 0.7 + coinSquare + stallBox * 0.85 + crossAisle * 0.55, 0.0, 1.0);
    emberHint = coinSquare * 0.22;
  } else if (uRoomTheme < 3.5) {
    // Phòng 3: Kênh nước ngầm - vòng thuỷ văn đồng tâm & vệt rêu ẩm quanh mép bến đá.
    float waveR1 = ringMask(r + 0.16 * sin(ang * 6.0), 2.5, 0.09);
    float waveR2 = ringMask(r + 0.20 * cos(ang * 6.0), 5.2, 0.09);
    float sluiceLine = lineMask(abs(p.x) - 5.0, 0.11);
    float wetRim = 1.0 - smoothstep(0.2, 2.2, edgeDist);
    pattern = clamp(waveR1 + waveR2 * 0.85 + sluiceLine * 0.65 + wetRim * 0.42, 0.0, 1.0);
    emberHint = waveR1 * 0.30;
  } else if (uRoomTheme < 4.5) {
    // Phòng 4: Đền thờ đổ nát - Liên Hoa Đăng Trận 8 cánh rạn vỡ.
    float petal = ringMask(r - 0.65 * abs(cos(ang * 4.0)), 3.2, 0.11);
    float petalOuter = ringMask(r + 0.45 * cos(ang * 8.0), 5.8, 0.10);
    float coreRing = ringMask(r, 1.45, 0.10);
    // Vết nứt xuyên tâm phá gãy pháp trận cổ.
    float crack = lineMask(p.y - 0.58 * p.x + 0.22 * sin(p.x * 1.9), 0.07) * step(r, 7.5);
    pattern = clamp(petal + petalOuter * 0.85 + coreRing + crack * 0.75, 0.0, 1.0);
    emberHint = (petal * 0.35 + coreRing * 0.45) * (0.8 + 0.2 * sin(uTime * 2.2));
  } else {
    // Phòng 5: Điện của Thôn Đăng Ma - Đại Ấn Thôn Đăng 16m uy nghi đối xứng 4 trục Ám Trụ.
    float grandOuter = ringMask(r, 8.1, 0.16);
    float grandRuneBand = ringMask(r, 7.35, 0.08) + ringMask(r + 0.18 * sin(ang * 16.0), 7.72, 0.06);
    float midSeal = ringMask(r, 4.5, 0.13); // Khớp đúng bán kính hút sáng drainRadius (4.5m) của Boss!
    float innerVortex = ringMask(r + 0.28 * sin(ang * 6.0 - uTime * 0.8), 2.25, 0.11);
    vec2 diag = vec2(p.x + p.y, p.x - p.y) * 0.7071;
    float spokes = (lineMask(p.x, 0.09) + lineMask(p.y, 0.09) + lineMask(diag.x, 0.07) + lineMask(diag.y, 0.07))
      * step(1.4, r) * step(r, 8.1);
    pattern = clamp(grandOuter + grandRuneBand * 0.85 + midSeal + innerVortex + spokes * 0.68, 0.0, 1.0);
    emberHint = (grandOuter * 0.42 + midSeal * 0.55 + innerVortex * 0.65) * (0.78 + 0.22 * sin(uTime * 2.8 - r * 0.5));
  }

  pattern *= insideMask;
  if (pattern < 0.01) discard;

  // Ánh sáng đèn lồng chiếu lên hoa văn phẳng trên sàn.
  float distXZ = length(vWorldPos.xz - uLightPos.xz);
  float poolMask = 0.0;
  if (uLightRadius > 0.001) {
    poolMask = (1.0 - smoothstep(uLightRadius * 0.58, uLightRadius * 1.04, distXZ))
      * smoothstep(0.0, 0.35, uLightRadius);
  }

  vec3 litCol = uMotifTint * (uLightColor * 1.55 + vec3(0.15)) * uFlicker;
  vec3 darkCol = uDarknessColor + uMotifTint * uShadowTint * 0.08;
  vec3 col = mix(darkCol, litCol, poolMask);

  // Ánh cổ ngữ âm ỉ rất nhẹ (đặc biệt ở Đền thờ & Điện Thôn Đăng Ma) nhưng không bao giờ át đèn lồng.
  col += uMotifGlow * emberHint * (0.28 + 0.52 * poolMask);

  if (uBurstIntensity > 0.001) {
    float bDist = length(vWorldPos.xz - uBurstPos.xz);
    float bBand = 1.0 - smoothstep(0.0, 1.35, abs(bDist - uBurstRadius));
    col += uLightColor * bBand * uBurstIntensity * 0.9;
  }

  float fogFactor = smoothstep(uFogNear, uFogFar, vCamDist);
  col = mix(col, uDarknessColor, fogFactor);

  float alpha = clamp(pattern * (0.12 + 0.34 * poolMask + emberHint * 0.24), 0.0, 0.48) * (1.0 - fogFactor);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
uniform float uWaterMode; // 0 = nền đá vực sâu (Phòng 1,2,4,5), 1 = mặt kênh nước ngầm gợn sóng (Phòng 3)
uniform vec3 uDeepColor;
uniform vec3 uRippleColor;

uniform vec3 uLightPos;
uniform float uLightRadius;
uniform float uTime;
uniform float uFlicker;
uniform vec3 uLightColor;
uniform vec3 uDarknessColor;
uniform float uFogNear;
uniform float uFogFar;
uniform vec4 uArenaBounds;

varying vec3 vWorldPos;
varying float vCamDist;

void main() {
  vec2 p = vWorldPos.xz;
  float distXZ = length(p - uLightPos.xz);
  float poolMask = 0.0;
  if (uLightRadius > 0.001) {
    poolMask = (1.0 - smoothstep(uLightRadius * 0.50, uLightRadius * 1.08, distXZ))
      * smoothstep(0.0, 0.35, uLightRadius);
  }

  vec3 col = uDeepColor;

  if (uWaterMode > 0.5) {
    // Sóng kênh nước ngầm trôi chậm dọc dòng chảy + lấp lánh ánh đèn lồng cam ấm.
    float w1 = sin(p.x * 2.6 + uTime * 1.35 + sin(p.y * 1.7) * 0.8);
    float w2 = cos(p.y * 2.9 - uTime * 1.10 + cos(p.x * 1.5) * 0.7);
    float ripple = smoothstep(0.68, 0.96, (w1 + w2) * 0.5);

    // Gợn bọt nước trắng-lam mảnh sát chân bờ kè vùng chơi.
    float bankDist = max(
      max(uArenaBounds.x - p.x, p.x - uArenaBounds.y),
      max(uArenaBounds.z - p.y, p.y - uArenaBounds.w)
    );
    float bankFoam = (1.0 - smoothstep(0.15, 1.15, abs(bankDist - 0.50)))
      * (0.50 + 0.50 * sin(p.x * 3.5 + p.y * 3.5 - uTime * 2.1));

    vec3 waterLit = uDeepColor * 1.75 + uRippleColor * (0.22 + ripple * 0.52) + uLightColor * ripple * 0.35 * uFlicker;
    waterLit += uRippleColor * bankFoam * 0.36;
    col = mix(uDarknessColor + uDeepColor * 0.32 + uRippleColor * ripple * 0.04, waterLit, poolMask);
  } else {
    // Nền vực đá tối trầm ở đại điện Thôn Đăng Ma & ngoài thành, bắt ánh đèn lồng mờ ảo dưới sâu.
    float grid = smoothstep(0.94, 0.99, max(cos(p.x * 1.5708), cos(p.y * 1.5708)));
    vec3 abyssLit = (uDeepColor * 1.85 + uRippleColor * grid * 0.35) * (0.55 + 0.65 * uLightColor * uFlicker);
    col = mix(uDarknessColor * 0.96 + uDeepColor * 0.18, abyssLit, poolMask * 0.72);
  }

  float fogFactor = smoothstep(uFogNear, uFogFar, vCamDist);
  col = mix(col, uDarknessColor, fogFactor);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createFloorMotifMaterial(sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: MOTIF_VERTEX_SHADER,
    fragmentShader: MOTIF_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uRoomTheme: { value: 1.0 },
      uMotifTint: { value: new THREE.Color(0x6e6287) },
      uMotifGlow: { value: new THREE.Color(0x52788c) },
      uLightPos: { value: sharedUniforms.uLightPos.value },
      uLightRadius: { value: sharedUniforms.uLightRadius.value },
      uTime: { value: sharedUniforms.uTime.value },
      uFlicker: { value: sharedUniforms.uFlicker.value },
      uLightColor: { value: sharedUniforms.uLightColor.value },
      uShadowTint: { value: sharedUniforms.uShadowTint.value },
      uDarknessColor: { value: sharedUniforms.uDarknessColor.value },
      uFogNear: { value: sharedUniforms.uFogNear.value },
      uFogFar: { value: sharedUniforms.uFogFar.value },
      uBurstPos: { value: sharedUniforms.uBurstPos.value },
      uBurstRadius: { value: sharedUniforms.uBurstRadius.value },
      uBurstIntensity: { value: sharedUniforms.uBurstIntensity.value },
      uArenaBounds: { value: sharedUniforms.uArenaBounds.value },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, SHARED_KEYS);
  return mat;
}

export function createSubterraneanWaterMaterial(sharedUniforms) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: MOTIF_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    uniforms: {
      uWaterMode: { value: 0.0 },
      uDeepColor: { value: new THREE.Color(0x101824) },
      uRippleColor: { value: new THREE.Color(0x3b7a8c) },
      uLightPos: { value: sharedUniforms.uLightPos.value },
      uLightRadius: { value: sharedUniforms.uLightRadius.value },
      uTime: { value: sharedUniforms.uTime.value },
      uFlicker: { value: sharedUniforms.uFlicker.value },
      uLightColor: { value: sharedUniforms.uLightColor.value },
      uDarknessColor: { value: sharedUniforms.uDarknessColor.value },
      uFogNear: { value: sharedUniforms.uFogNear.value },
      uFogFar: { value: sharedUniforms.uFogFar.value },
      uArenaBounds: { value: sharedUniforms.uArenaBounds.value },
    },
  });
  bindSharedUniforms(mat, sharedUniforms, [
    'uLightPos',
    'uLightRadius',
    'uTime',
    'uFlicker',
    'uLightColor',
    'uDarknessColor',
    'uFogNear',
    'uFogFar',
    'uArenaBounds',
  ]);
  return mat;
}
