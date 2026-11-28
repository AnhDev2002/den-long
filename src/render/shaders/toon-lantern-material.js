// Shader toon shading 3 bậc sáng kết hợp vùng sáng đèn lồng chính xác theo state.lightRadius.
// Dùng cho nhân vật, tường, sàn và sẵn sàng tái sử dụng cho quái (T08) và môi trường (T10).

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
  'uTileSize',
];

const VERTEX_SHADER = /* glsl */ `
#ifdef USE_PART_COLOR
attribute vec3 aPartColor;
#endif

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vCamDist;
varying vec3 vColorMul;

#include <skinning_pars_vertex>

void main() {
  vec3 objectNormal = vec3(normal);
  #include <skinbase_vertex>
  #include <skinnormal_vertex>

  vec3 transformed = vec3(position);
  #include <skinning_vertex>

  vec3 colorMul = vec3(1.0);
  #ifdef USE_PART_COLOR
    colorMul *= aPartColor;
  #endif
  #ifdef USE_INSTANCING_COLOR
    colorMul *= instanceColor;
  #endif
  vColorMul = colorMul;

  #ifdef USE_INSTANCING
    mat3 im = mat3(instanceMatrix);
    objectNormal /= max(vec3(1e-6), vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])));
    objectNormal = im * objectNormal;
    vec4 localPos = instanceMatrix * vec4(transformed, 1.0);
  #else
    vec4 localPos = vec4(transformed, 1.0);
  #endif

  vec4 worldPos = modelMatrix * localPos;
  vWorldPos = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);

  vec4 mvPos = viewMatrix * worldPos;
  vCamDist = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uEmissive;
uniform float uEmissiveIntensity;
uniform float uAmbientOutside;
uniform float uLightHeightBias;
uniform float uRimStrength;
uniform float uSurfaceMode; // 0 = vật thể thường, 1 = sàn gạch ngầm, 2 = tường đá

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
uniform float uTileSize;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vCamDist;
varying vec3 vColorMul;

// Hàm băm nhẹ tạo sắc độ biến thiên tinh tế giữa các viên đá ngầm.
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Đổ bóng tiếp xúc sát mép biên phòng và hạt đá tự nhiên cho sàn lắp ghép 3D (floorMesh).
vec3 applyFloorMeshDetail(vec3 baseColor, vec3 worldPos) {
  vec2 tileId = floor(worldPos.xz / max(0.5, uTileSize));
  float grain = (hash21(floor(worldPos.xz * 3.0)) - 0.5) * 0.06;
  float tileVar = (hash21(tileId) - 0.5) * 0.08;

  float distToWall = min(
    min(worldPos.x - uArenaBounds.x, uArenaBounds.y - worldPos.x),
    min(worldPos.z - uArenaBounds.z, uArenaBounds.w - worldPos.z)
  );
  // Tối nhẹ sát biên vùng chơi để phân tách rõ sàn đấu với tường/kè bao quanh.
  float borderBand = 1.0 - smoothstep(0.0, 0.75, abs(distToWall));
  float wallAo = mix(1.0, 0.72, borderBand * 0.85);

  return baseColor * (1.0 + tileVar + grain) * wallAo;
}

// Hoạ tiết sàn gạch đá theo ô lưới tileSize (2m) + tối chân tường.
vec3 applyFloorDetail(vec3 baseColor, vec3 worldPos) {
  vec2 tileCoord = worldPos.xz / max(0.5, uTileSize);
  vec2 tileId = floor(tileCoord);
  vec2 tileUv = fract(tileCoord);

  // Rãnh mạch gạch mảnh quanh mép mỗi ô 2m và chia phụ 1m.
  vec2 edgeDist = min(tileUv, 1.0 - tileUv);
  float majorSeam = smoothstep(0.015, 0.045, min(edgeDist.x, edgeDist.y));

  vec2 subUv = fract(tileCoord * 2.0);
  vec2 subEdge = min(subUv, 1.0 - subUv);
  float minorSeam = smoothstep(0.012, 0.038, min(subEdge.x, subEdge.y));

  float toneVar = (hash21(tileId) - 0.5) * 0.14;
  float subVar = (hash21(floor(tileCoord * 2.0)) - 0.5) * 0.06;

  // Tối nhẹ sát mép tường phòng để tường bám chắc xuống sàn.
  float distToWall = min(
    min(worldPos.x - uArenaBounds.x, uArenaBounds.y - worldPos.x),
    min(worldPos.z - uArenaBounds.z, uArenaBounds.w - worldPos.z)
  );
  float wallAo = mix(0.58, 1.0, smoothstep(0.0, 0.85, distToWall));

  vec3 col = baseColor * (1.0 + toneVar + subVar);
  col *= mix(0.68, 1.0, majorSeam);
  col *= mix(0.86, 1.0, minorSeam);
  col *= wallAo;
  return col;
}

// Hoạ tiết đá xây nhẹ cho tường và làm tối nhẹ phần chân tường.
vec3 applyWallDetail(vec3 baseColor, vec3 worldPos, vec3 normal) {
  float h = clamp(worldPos.y / 1.2, 0.0, 1.0);
  float baseAo = mix(0.62, 1.0, smoothstep(0.0, 0.35, h));

  // Phân hàng gạch ngang trên mặt đứng.
  float isVertical = 1.0 - abs(normal.y);
  float row = fract(worldPos.y * 2.5);
  float rowSeam = smoothstep(0.04, 0.11, min(row, 1.0 - row));

  float horizCoord = abs(normal.x) > 0.5 ? worldPos.z : worldPos.x;
  float rowIndex = floor(worldPos.y * 2.5);
  float colCoord = fract(horizCoord * 0.8 + mod(rowIndex, 2.0) * 0.5);
  float colSeam = smoothstep(0.02, 0.06, min(colCoord, 1.0 - colCoord));

  float brickMask = mix(1.0, mix(0.80, 1.0, rowSeam * colSeam), isVertical);
  // Nóc tường tối trầm hơn một chút để mặt trong đón sáng nổi bật.
  float topShade = mix(1.0, 0.82, smoothstep(0.6, 0.9, normal.y));

  return baseColor * baseAo * brickMask * topShade;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(cameraPosition - vWorldPos);

  vec3 baseColor = uColor * vColorMul;
  if (uSurfaceMode > 0.5 && uSurfaceMode < 1.5) {
    baseColor = applyFloorDetail(baseColor, vWorldPos);
  } else if (uSurfaceMode >= 1.5 && uSurfaceMode < 2.5) {
    baseColor = applyWallDetail(baseColor, vWorldPos, N);
  } else if (uSurfaceMode >= 2.5) {
    baseColor = applyFloorMeshDetail(baseColor, vWorldPos);
  }

  // Khoảng cách ngang XZ tới tâm đèn lồng: đảm bảo bán kính trên sàn đúng bằng state.lightRadius (mét).
  vec2 deltaXZ = vWorldPos.xz - uLightPos.xz;
  float distXZ = length(deltaXZ);

  // Vùng sáng mép mềm, co giãn mượt và tắt êm khi bán kính về 0.
  float poolMask = 0.0;
  float radialGlow = 0.0;
  if (uLightRadius > 0.001) {
    float innerR = uLightRadius * 0.64;
    float outerR = uLightRadius * 1.04;
    poolMask = 1.0 - smoothstep(innerR, outerR, distXZ);
    // Giảm mượt khi tiến về 0 để không nhấp nháy ở sát đèn.
    float extinguish = smoothstep(0.0, 0.35, uLightRadius);
    poolMask *= extinguish;

    // Độ sáng suy giảm mềm nhẹ từ tâm ra mép vùng sáng.
    float normDist = clamp(distXZ / max(uLightRadius, 0.001), 0.0, 1.0);
    radialGlow = mix(1.0, 0.42, normDist * normDist) * poolMask;
  }

  // Hướng chiếu đèn lồng để tách 3 bậc sáng toon rõ ràng trên nhân vật, tường và sàn.
  vec3 lightDirPos = uLightPos + vec3(0.0, uLightHeightBias, 0.0);
  vec3 L = normalize(lightDirPos - vWorldPos);
  float nDotL = dot(N, L);

  // Toon shading 3 bậc sáng (tối / trung gian / sáng mạnh) với mép khử răng cưa mượt.
  float stepMid = smoothstep(0.14, 0.21, nDotL);
  float stepHigh = smoothstep(0.56, 0.63, nDotL);

  // Ánh sáng tối (bậc 1): bóng lạnh tím trầm tách khỏi viền đen; trung gian (bậc 2): màu gốc cam ấm; sáng (bậc 3): rực cam vàng.
  vec3 bandDark = baseColor * uShadowTint * 0.92;
  vec3 bandMid = baseColor * mix(vec3(1.0), uLightColor * 1.42, 0.72);
  vec3 bandHigh = baseColor * (uLightColor * 1.82 + vec3(0.18, 0.10, 0.03));

  vec3 toonLit = mix(bandDark, bandMid, stepMid);
  toonLit = mix(toonLit, bandHigh, stepHigh);

  // Viền bắt sáng ấm nhẹ dọc mép nhân vật/tường hướng về phía đèn.
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);
  float rimMask = smoothstep(0.40, 0.66, fresnel) * smoothstep(-0.20, 0.35, nDotL);
  toonLit += uLightColor * rimMask * uRimStrength * 0.52;

  // Áp dụng độ lập loè lửa và mặt nạ bán kính vùng sáng.
  vec3 litColor = toonLit * uFlicker * radialGlow;

  // Ngoài vùng sáng gần như tối hẳn và hoà liền mạch vào màu nền tối của cảnh.
  vec3 darkAmbient = uDarknessColor * 0.92 + baseColor * uShadowTint * uAmbientOutside;
  vec3 color = mix(darkAmbient, litColor + darkAmbient * 0.25, poolMask);

  // Ánh sáng bổ sung từ chiêu bùng sáng (lightBurst) lan toả trên sàn và tường.
  if (uBurstIntensity > 0.001) {
    float burstDist = length(vWorldPos.xz - uBurstPos.xz);
    float ringBand = 1.0 - smoothstep(0.0, 1.35, abs(burstDist - uBurstRadius));
    float innerFlash = (1.0 - smoothstep(0.0, max(0.2, uBurstRadius), burstDist)) * 0.25;
    float burstContrib = (ringBand + innerFlash) * uBurstIntensity;
    color += baseColor * vec3(1.0, 0.76, 0.38) * burstContrib * 1.45;
  }

  // Tự phát sáng (dùng cho chi tiết đèn hoặc mắt quái ở mép vùng tối sau này).
  color += uEmissive * uEmissiveIntensity;

  // Sương mù khoảng cách hoà vào bóng tối nền.
  float fogFactor = smoothstep(uFogNear, uFogFar, vCamDist);
  color = mix(color, uDarknessColor, fogFactor);

  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Tạo vật liệu toon 3 bậc sáng gắn liền vùng sáng đèn lồng.
 * @param {object} options
 * @param {number | THREE.Color} options.color Màu gốc bề mặt
 * @param {number | THREE.Color} [options.emissive=0x000000] Màu tự phát sáng
 * @param {number} [options.emissiveIntensity=0] Cường độ tự phát sáng
 * @param {number} [options.ambientOutside=0.055] Độ sáng tối thiểu ngoài vùng đèn
 * @param {number} [options.lightHeightBias=0.4] Độ nâng ảo của nguồn sáng khi tính góc NdotL
 * @param {number} [options.rimStrength=0.55] Độ mạnh viền bắt sáng ấm
 * @param {'default' | 'floor' | 'wall'} [options.surfaceMode='default'] Chế độ chi tiết bề mặt
 * @param {ReturnType<import('./lantern-uniforms.js').createLanternUniforms>} sharedUniforms
 */
export function createToonLanternMaterial(options, sharedUniforms) {
  const modeMap = { default: 0, floor: 1, wall: 2, floorMesh: 3 };
  const surfaceMode = modeMap[options.surfaceMode ?? 'default'] ?? 0;
  const defines = options.usePartColor ? { USE_PART_COLOR: '' } : {};

  const material = new THREE.ShaderMaterial({
    defines,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    uniforms: {
      uColor: { value: new THREE.Color(options.color ?? 0xffffff) },
      uEmissive: { value: new THREE.Color(options.emissive ?? 0x000000) },
      uEmissiveIntensity: { value: options.emissiveIntensity ?? 0.0 },
      uAmbientOutside: { value: options.ambientOutside ?? 0.016 },
      uLightHeightBias: { value: options.lightHeightBias ?? 0.4 },
      uRimStrength: { value: options.rimStrength ?? 0.55 },
      uSurfaceMode: { value: surfaceMode },
      // Các uniform dưới đây sẽ được nối trực tiếp vào sharedUniforms ngay sau khi khởi tạo.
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
      uTileSize: { value: sharedUniforms.uTileSize.value },
    },
  });

  bindSharedUniforms(material, sharedUniforms, SHARED_KEYS);
  return material;
}
