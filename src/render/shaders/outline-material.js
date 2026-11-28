// Shader viền outline đen mảnh (inverted hull) không bị hở góc trên khối hộp và hình low-poly.

import * as THREE from 'three';
import { PALETTE, bindSharedUniforms } from './lantern-uniforms.js';

const SHARED_KEYS = ['uDarknessColor', 'uFogNear', 'uFogFar'];

const VERTEX_SHADER = /* glsl */ `
attribute vec3 aSmoothNormal;

uniform float uOutlineWidth;

varying float vCamDist;

#include <skinning_pars_vertex>

void main() {
  vec3 objectNormal = normalize(aSmoothNormal);
  #include <skinbase_vertex>
  #include <skinnormal_vertex>

  vec3 transformed = vec3(position);
  #include <skinning_vertex>

  // Đẩy đỉnh ra ngoài theo pháp tuyến đã làm mượt để góc tường vuông và khớp xương không bị tách hở.
  vec3 extrudedPos = transformed + normalize(objectNormal) * uOutlineWidth;
  #ifdef USE_INSTANCING
    vec4 worldPos = modelMatrix * instanceMatrix * vec4(extrudedPos, 1.0);
  #else
    vec4 worldPos = modelMatrix * vec4(extrudedPos, 1.0);
  #endif
  vec4 mvPos = viewMatrix * worldPos;
  vCamDist = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uOutlineColor;
uniform vec3 uDarknessColor;
uniform float uFogNear;
uniform float uFogFar;

varying float vCamDist;

void main() {
  float fogFactor = smoothstep(uFogNear, uFogFar, vCamDist);
  vec3 color = mix(uOutlineColor, uDarknessColor, fogFactor);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * Tạo vật liệu viền outline đen mảnh vẽ mặt sau (BackSide).
 * @param {{ width?: number, color?: number }} options
 * @param {ReturnType<import('./lantern-uniforms.js').createLanternUniforms>} sharedUniforms
 */
export function createOutlineMaterial(options, sharedUniforms) {
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: THREE.BackSide,
    uniforms: {
      uOutlineWidth: { value: options.width ?? 0.028 },
      uOutlineColor: { value: new THREE.Color(options.color ?? PALETTE.outline) },
      uDarknessColor: { value: sharedUniforms.uDarknessColor.value },
      uFogNear: { value: sharedUniforms.uFogNear.value },
      uFogFar: { value: sharedUniforms.uFogFar.value },
    },
  });

  bindSharedUniforms(material, sharedUniforms, SHARED_KEYS);
  return material;
}

/**
 * Tính pháp tuyến trung bình theo toạ độ đỉnh trùng nhau, lưu vào attribute aSmoothNormal.
 * Giúp đẩy viền outline cho BoxGeometry và model low-poly liền mạch tại mọi cạnh sắc.
 * @param {THREE.BufferGeometry} sourceGeometry
 * @returns {THREE.BufferGeometry}
 */
export function buildSmoothNormalGeometry(sourceGeometry) {
  const geom = sourceGeometry.clone();
  const posAttr = geom.getAttribute('position');
  let normAttr = geom.getAttribute('normal');
  if (!normAttr) {
    geom.computeVertexNormals();
    normAttr = geom.getAttribute('normal');
  }

  const count = posAttr.count;
  const accum = new Map();

  // Gom các đỉnh cùng vị trí (làm tròn tới 1e-4 m) để cộng pháp tuyến.
  for (let i = 0; i < count; i++) {
    const px = Math.round(posAttr.getX(i) * 10000);
    const py = Math.round(posAttr.getY(i) * 10000);
    const pz = Math.round(posAttr.getZ(i) * 10000);
    const key = `${px},${py},${pz}`;
    let sum = accum.get(key);
    if (!sum) {
      sum = [0, 0, 0];
      accum.set(key, sum);
    }
    sum[0] += normAttr.getX(i);
    sum[1] += normAttr.getY(i);
    sum[2] += normAttr.getZ(i);
  }

  const smoothNormals = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const px = Math.round(posAttr.getX(i) * 10000);
    const py = Math.round(posAttr.getY(i) * 10000);
    const pz = Math.round(posAttr.getZ(i) * 10000);
    const sum = accum.get(`${px},${py},${pz}`);
    const len = Math.hypot(sum[0], sum[1], sum[2]) || 1;
    smoothNormals[i * 3] = sum[0] / len;
    smoothNormals[i * 3 + 1] = sum[1] / len;
    smoothNormals[i * 3 + 2] = sum[2] / len;
  }

  geom.setAttribute('aSmoothNormal', new THREE.BufferAttribute(smoothNormals, 3));
  return geom;
}

/**
 * Tạo mesh viền outline gắn làm con của mesh gốc (hỗ trợ cả Mesh thường và SkinnedMesh có xương).
 * @param {THREE.Mesh} sourceMesh
 * @param {THREE.ShaderMaterial} outlineMaterial
 */
export function attachOutline(sourceMesh, outlineMaterial) {
  const outlineGeom = buildSmoothNormalGeometry(sourceMesh.geometry);
  let outlineMesh;
  if (sourceMesh.isSkinnedMesh) {
    outlineMesh = new THREE.SkinnedMesh(outlineGeom, outlineMaterial);
    outlineMesh.bindMode = sourceMesh.bindMode;
    outlineMesh.bind(sourceMesh.skeleton, sourceMesh.bindMatrix);
    outlineMesh.frustumCulled = false;
  } else {
    outlineMesh = new THREE.Mesh(outlineGeom, outlineMaterial);
  }
  outlineMesh.renderOrder = -1;
  sourceMesh.add(outlineMesh);
  return outlineMesh;
}
