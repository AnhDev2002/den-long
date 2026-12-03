// Hệ thống VFX chiến đấu low-poly toon (T31) lấy cảm hứng từ thư viện pixelfx
// (https://github.com/patch-gg/pixelfx — MIT License, Copyright (c) 2026 Patch & Hugo Duprez; xem assets/vfx/LICENSE-pixelfx.txt).
// Bao phủ toàn bộ hiệu ứng chiến đấu mới & nâng cấp:
//   - Quái trúng đòn theo hướng dir + đòn nặng heavy (impacts/hit-flash, impacts/crit-hit)
//   - Quái chết theo hướng dir + bốc sáng khi byBurst (spawn/dissolve-burn, spawn/poof)
//   - Quái hiện hình 0,6 s từ vũng tối với móng/tua bóng tối trồi lên (shadow/grasping-hands)
//   - Bùng sáng: vòm kinh tuyến ánh kim, chùm tia đứng, bụi vàng (holy/blessing, holy/divine-shield)
//   - Bóng Nổ: vụ nổ lõi đen hư vô + mảnh hắc diện thạch + sóng khói sát đất (shadow/dark-explosion)
//   - Đạn Bóng Phun: đuôi cầu hư vô + tóe giọt khi chạm đích/tường (shadow/void-orb, nature/acid-splash)
//   - Người Nuốt Đèn hút ánh sáng: dải sáng cong từ đèn về hốc ngực Boss (shadow/soul-drain, shadow/life-steal)
//   - Người Nuốt Đèn đập đất: vết nứt sàn nguội dần + đá tảng nảy sàn tung bụi (impacts/ground-slam)
//   - Cột Bóng Tối & khiên Boss: phù văn xoay 7 cánh, vỡ thành mảnh phù văn khi bossExposed (shadow/hex-sigil)
//   - Tro thu thập: hạt tro bay cong về đèn lồng + loé sao nhỏ khi chạm (pickups/collect-burst)
//   - dashReady (lóe sao đèn lồng), playerBumped (bụi đá nhỏ), không khí phòng (weather/fireflies).
// Quy tắc bất biến: không sửa state, không cấp phát object trong vòng lặp vẽ, dừng toàn bộ hạt khi state.hitStop > 0.

import * as THREE from 'three';
import { createParticlePools } from './particle-pools.js';
import {
  createShadowClawMaterial,
  createShadowPoolMaterial,
  createGroundCrackMaterial,
  createHexSigilMaterial,
  createHolyDomeMaterial,
  createHolyRaysMaterial,
  createStarGlintMaterial,
} from './vfx-shaders.js';

const MAX_SPAWN_ANCHORS = 12;
const CLAWS_PER_SPAWN = 6;
const MAX_CLAWS = MAX_SPAWN_ANCHORS * CLAWS_PER_SPAWN; // 72
const SPAWN_FX_DURATION = 0.6;

const MAX_CRACKS = 3;
const MAX_SIGILS = 8;
const MAX_AMBIENT = 36;
const MAX_TRACKED_PROJ = 64;

/** Dựng hình học low-poly cho một móng/tua bóng tối uốn cong nhọn đầu (gốc y = 0, đỉnh y = 1). */
function createCurvedClawGeometry() {
  const geo = new THREE.CylinderGeometry(0.015, 0.14, 1.0, 5, 4, false);
  geo.translate(0, 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Uốn cong phần ngọn vào trong (-z) tạo dáng bàn tay/móng vuốt đang bấu lấy con mồi.
    const bend = y * y * 0.34;
    const taper = 1.0 - y * 0.25;
    pos.setXYZ(i, x * taper, y, z * taper - bend);
  }
  geo.computeVertexNormals();
  return geo;
}

function easeOutBack(t, s = 1.7) {
  const u = t - 1;
  return 1 + (s + 1) * u * u * u + s * u * u;
}

/**
 * Khởi tạo hệ thống VFX chiến đấu gắn vào scene.
 * @param {THREE.Scene} scene
 * @param {object} sharedUniforms
 */
export function createCombatVfx(scene, sharedUniforms) {
  const pools = createParticlePools(scene, sharedUniforms);
  const { rand, range } = pools;

  // Biến tạm dùng lại hoàn toàn trong update() để không sinh rác GC.
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpScale = new THREE.Vector3();
  const tmpMat4 = new THREE.Matrix4();
  const tmpColor = new THREE.Color();
  const bossHollow = { active: false, x: 0, y: 1.56, z: 0 };

  const unitPlaneGeo = new THREE.PlaneGeometry(2, 2);

  // -------------------------------------------------------------------------
  // 1. Vũng tối & móng/tua bóng tối cho sự kiện enemySpawned (2 draw call khi hoạt động)
  // -------------------------------------------------------------------------
  const spawnPoolMat = createShadowPoolMaterial(sharedUniforms);
  const spawnPoolIM = new THREE.InstancedMesh(unitPlaneGeo, spawnPoolMat, MAX_SPAWN_ANCHORS);
  spawnPoolIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  spawnPoolIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPAWN_ANCHORS * 3), 3);
  spawnPoolIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
  spawnPoolIM.frustumCulled = false;
  spawnPoolIM.count = 0;
  spawnPoolIM.visible = false;
  spawnPoolIM.renderOrder = 1;
  scene.add(spawnPoolIM);

  const clawGeo = createCurvedClawGeometry();
  const clawMat = createShadowClawMaterial();
  const spawnClawIM = new THREE.InstancedMesh(clawGeo, clawMat, MAX_CLAWS);
  spawnClawIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  spawnClawIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CLAWS * 3), 3);
  spawnClawIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
  spawnClawIM.frustumCulled = false;
  spawnClawIM.count = 0;
  spawnClawIM.visible = false;
  spawnClawIM.renderOrder = 2;
  scene.add(spawnClawIM);

  const spawnAnchors = [];
  for (let i = 0; i < MAX_SPAWN_ANCHORS; i++) {
    const clawSpecs = [];
    for (let k = 0; k < CLAWS_PER_SPAWN; k++) {
      clawSpecs.push({
        angle: (k / CLAWS_PER_SPAWN) * Math.PI * 2 + (k % 2 ? 0.22 : -0.18),
        radRatio: 0.72 + (k % 3) * 0.14,
        height: 0.72 + (k % 2) * 0.26,
        delay: (k % 3) * 0.035,
        lean: 0.24 + (k % 2) * 0.14,
      });
    }
    spawnAnchors.push({
      active: false,
      x: 0,
      z: 0,
      radius: 0.75,
      age: 0,
      duration: SPAWN_FX_DURATION,
      seed: 0,
      claws: clawSpecs,
      clenched: false,
      tintHex: 0x9b5cff,
    });
  }
  let spawnCursor = 0;

  // -------------------------------------------------------------------------
  // 2. Vòm sáng & cột tia sáng Bùng sáng (2 draw call chỉ khi đang Bùng sáng)
  // -------------------------------------------------------------------------
  const holyDomeMat = createHolyDomeMaterial();
  const holyDomeMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    holyDomeMat,
  );
  holyDomeMesh.visible = false;
  holyDomeMesh.renderOrder = 2;
  scene.add(holyDomeMesh);

  const holyRaysMat = createHolyRaysMaterial();
  const holyRaysMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 1.0, 3.4, 20, 1, true), holyRaysMat);
  holyRaysMesh.visible = false;
  holyRaysMesh.renderOrder = 2;
  scene.add(holyRaysMesh);

  const holyBurst = { active: false, age: 0, duration: 0.52, x: 0, z: 0, radius: 4.0 };

  // -------------------------------------------------------------------------
  // 3. Vết nứt sàn khi Người Nuốt Đèn đập đất (tối đa 3 decal, y = 0.026 dưới bossWindup)
  // -------------------------------------------------------------------------
  const cracks = [];
  for (let i = 0; i < MAX_CRACKS; i++) {
    const mat = createGroundCrackMaterial();
    const mesh = new THREE.Mesh(unitPlaneGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.026;
    mesh.visible = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
    cracks.push({
      active: false,
      mesh,
      mat,
      age: 0,
      duration: 2.4,
      radius: 2.6,
    });
  }
  let crackCursor = 0;

  // -------------------------------------------------------------------------
  // 4. Phù văn xoay 7 cánh cho Cột Bóng Tối & lớp che chắn Boss (1 draw call InstancedMesh)
  // -------------------------------------------------------------------------
  const hexSigilMat = createHexSigilMaterial(sharedUniforms);
  const hexSigilIM = new THREE.InstancedMesh(unitPlaneGeo, hexSigilMat, MAX_SIGILS);
  hexSigilIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  hexSigilIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SIGILS * 3), 3);
  hexSigilIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
  hexSigilIM.frustumCulled = false;
  hexSigilIM.count = 0;
  hexSigilIM.visible = false;
  hexSigilIM.renderOrder = 1;
  scene.add(hexSigilIM);

  // -------------------------------------------------------------------------
  // 5. Không khí trong phòng: tro và đốm lửa/đom đóm lơ lửng (1 draw call InstancedMesh)
  // -------------------------------------------------------------------------
  const ambientGeo = new THREE.PlaneGeometry(1, 1);
  const ambientMat = createStarGlintMaterial();
  const ambientIM = new THREE.InstancedMesh(ambientGeo, ambientMat, MAX_AMBIENT);
  ambientIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ambientIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_AMBIENT * 3), 3);
  ambientIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
  ambientIM.frustumCulled = false;
  ambientIM.count = 0;
  ambientIM.visible = false;
  ambientIM.renderOrder = 2;
  scene.add(ambientIM);

  const ambientSpecs = [];
  for (let i = 0; i < MAX_AMBIENT; i++) {
    ambientSpecs.push({
      fx: rand(),
      fz: rand(),
      yBase: 0.35 + rand() * 2.15,
      ampX: 0.35 + rand() * 0.75,
      ampY: 0.16 + rand() * 0.34,
      ampZ: 0.35 + rand() * 0.75,
      freqX: 0.25 + rand() * 0.45,
      freqY: 0.32 + rand() * 0.52,
      phase: rand() * Math.PI * 2,
      pulsePeriod: 2.8 + rand() * 3.8,
      pulseOffset: rand(),
      size: 0.085 + rand() * 0.095,
      isWarm: rand() < 0.72,
    });
  }
  let ambientClock = 0;

  // -------------------------------------------------------------------------
  // 6. Theo dõi đạn Bóng Phun để kéo đuôi void-orb & nổ tóe acid-splash khi đạn chạm
  // -------------------------------------------------------------------------
  const trackedProjPool = [];
  for (let i = 0; i < MAX_TRACKED_PROJ; i++) {
    trackedProjPool.push({
      id: -1,
      x: 0,
      z: 0,
      vx: 0,
      vz: 0,
      radius: 0.22,
      trailAcc: 0,
      stamp: 0,
    });
  }
  const trackedProjs = new Map();
  let projSyncStamp = 0;
  let suppressProjSplash = false;
  let drainEmitAcc = 0;
  let fuseEmitAcc = 0;
  let windupEmitAcc = 0;
  let lastStateRef = null;

  function clearTrackedProjectiles() {
    for (const slot of trackedProjs.values()) {
      slot.id = -1;
      trackedProjPool.push(slot);
    }
    trackedProjs.clear();
  }

  // =========================================================================
  // CÁC HÀM BIÊN ĐẠO HIỆU ỨNG CHIẾN ĐẤU (LẤY CẢM HỨNG PIXELFX)
  // =========================================================================

  /** Quái trúng đòn (T31b): chớp sáng rõ >= 40 px (>= 0,12 s) + quầng sáng cộng dồn + tia lửa dày >= 0,09 m theo dir; đòn nặng lớn >= 1,8x kèm loé sàn. */
  function triggerEnemyDamaged(x, y, z, dir, heavy) {
    const dx = dir && Number.isFinite(dir.x) ? dir.x : 0;
    const dz = dir && Number.isFinite(dir.z) ? dir.z : 1;
    const len = Math.hypot(dx, dz);
    const nx = len > 1e-4 ? dx / len : 0;
    const nz = len > 1e-4 ? dz / len : 1;
    const baseAngle = Math.atan2(nx, nz);

    // 1. Chớp sao chính + lớp quầng sáng cộng dồn bao quanh điểm trúng (nhẹ ~1,5 m >= 40 px; nặng ~2,85 m >= 1,8x!).
    pools.spawnStar(
      x - nx * 0.14,
      y,
      z - nz * 0.14,
      heavy ? 0xfff8cc : 0xfff0b2,
      heavy ? 2.85 : 1.50,
      heavy ? 0.24 : 0.18,
      nx * 0.65,
      0.35,
      nz * 0.65,
      heavy ? 2.25 : 1.85,
      heavy ? 1.35 : 1.25,
      0,
    );
    // Quầng sáng cam-vàng cộng dồn mềm quanh điểm trúng để tách rõ khỏi nền tối.
    pools.spawnStar(
      x - nx * 0.10,
      y,
      z - nz * 0.10,
      heavy ? 0xff8c24 : 0xff9d38,
      heavy ? 3.45 : 1.85,
      heavy ? 0.28 : 0.20,
      nx * 0.35,
      0.20,
      nz * 0.35,
      heavy ? 1.45 : 1.15,
      heavy ? 1.30 : 1.20,
      0,
    );
    pools.spawnRing(
      x,
      0.06,
      z,
      heavy ? 0.28 : 0.22,
      heavy ? 2.15 : 1.22,
      heavy ? 0.28 : 0.22,
      heavy ? 0xffb347 : 0xffe498,
      heavy ? 0.96 : 0.88,
      0,
    );

    // 2. Tia lửa dày (>= 0,09 m) văng mạnh theo hướng đòn dir, sống 0,24..0,44 s (nhẹ) / 0,30..0,50 s (nặng).
    const sparkCount = heavy ? 28 : 16;
    for (let i = 0; i < sparkCount; i++) {
      const recoil = rand() < 0.20;
      const spread = recoil ? 0.55 : heavy ? 0.84 : 0.68;
      const a = (recoil ? baseAngle + Math.PI : baseAngle) + range(-spread, spread);
      const speed = (heavy ? range(5.2, 11.4) : range(4.0, 8.4)) * (recoil ? 0.56 : 1.0);
      const vy = range(1.4, heavy ? 5.2 : 3.4);
      const col = i % 3 === 0 ? 0xfff8d6 : i % 2 === 0 ? 0xffc852 : 0xff7824;
      pools.spawnStreak(
        x + range(-0.10, 0.10),
        y + range(-0.10, 0.14),
        z + range(-0.10, 0.10),
        Math.sin(a) * speed,
        vy,
        Math.cos(a) * speed,
        col,
        heavy ? range(0.30, 0.50) : range(0.24, 0.44),
        heavy ? range(0.13, 0.165) : range(0.098, 0.122),
        heavy ? 0.62 : 0.44,
        11.5,
        2.0,
        0.38,
        heavy ? 1.95 : 1.65,
      );
    }

    // 3. Trúng nặng (heavy, đòn 4, Bùng sáng): loé sáng rực trên sàn quanh quái + vòng sóng kép + mảnh vỡ + sao phụ!
    if (heavy) {
      pools.spawnFloorFlash(x, z, 0.48, 2.25, 0.28, 0xffb84d, 0.94);
      pools.spawnRing(x, 0.09, z, 0.36, 2.70, 0.36, 0xfff2ba, 0.86, 0.03);
      for (let i = 0; i < 10; i++) {
        const a = baseAngle + range(-0.98, 0.98);
        const sp = range(3.2, 7.2);
        pools.spawnShard(
          x,
          y,
          z,
          Math.sin(a) * sp,
          range(2.6, 5.4),
          Math.cos(a) * sp,
          i % 2 === 0 ? 0xffdc78 : 0xff7e30,
          range(0.12, 0.20),
          range(0.16, 0.26),
          range(0.09, 0.15),
          range(0.48, 0.78),
          14.5,
          0.85,
          0.38,
          false,
        );
      }
      for (let i = 0; i < 4; i++) {
        const a = rand() * Math.PI * 2;
        const r = range(0.42, 0.95);
        pools.spawnStar(
          x + Math.cos(a) * r,
          y + range(-0.15, 0.45),
          z + Math.sin(a) * r,
          0xfff0aa,
          range(0.55, 0.85),
          range(0.22, 0.36),
          Math.cos(a) * 0.9,
          0.9,
          Math.sin(a) * 0.9,
          1.55,
          1.25,
          24,
        );
      }
    }
  }

  /** Quái chết (T31b): chớp sáng ngắn lúc chết + khói viền tro cháy cam sáng tách khỏi nền tối (0,65..0,90 s); byBurst vàng rực hẳn! */
  function triggerEnemyKilled(x, z, enemyType, dir, byBurst) {
    const isBoss = enemyType === 'boss';
    const isPillar = enemyType === 'pillar';
    const baseY = isBoss ? 1.15 : isPillar ? 1.1 : 0.50;
    const dx = dir && Number.isFinite(dir.x) ? dir.x : 0;
    const dz = dir && Number.isFinite(dir.z) ? dir.z : 1;
    const len = Math.hypot(dx, dz);
    const nx = len > 1e-4 ? dx / len : 0;
    const nz = len > 1e-4 ? dz / len : 1;
    const dirAngle = Math.atan2(nx, nz);

    if (byBurst) {
      // Chết do Bùng sáng: vàng rực hẳn — chớp trắng-vàng lớn, loé sàn vàng, khói tro vàng rực và mưa tia sáng 0,68..0,90 s!
      pools.spawnStar(x, baseY, z, 0xfff8cc, isBoss ? 3.4 : 2.55, 0.22, 0, 0.4, 0, 2.25, 1.4, 0);
      pools.spawnFloorFlash(x, z, 0.45, isBoss ? 3.8 : 2.35, 0.36, 0xffe066, 0.96);
      pools.spawnRing(x, 0.07, z, 0.26, isBoss ? 3.4 : 2.05, 0.36, 0xffe47a, 0.95, 0);

      const puffCount = isBoss ? 22 : 15;
      for (let i = 0; i < puffCount; i++) {
        const a = rand() * Math.PI * 2;
        const sp = range(0.9, 2.8);
        pools.spawnSmoke(
          x + range(-0.28, 0.28),
          baseY * 0.6 + range(0, 0.40),
          z + range(-0.28, 0.28),
          Math.cos(a) * sp,
          range(1.8, 3.8),
          Math.sin(a) * sp,
          i % 2 === 0 ? 0xffeb8c : 0xffcf4d,
          range(0.32, 0.46),
          range(0.88, 1.32),
          range(0.68, 0.90),
          3.0,
          1.45,
          0.92,
        );
      }

      const emberCount = isBoss ? 28 : 20;
      for (let i = 0; i < emberCount; i++) {
        const a = rand() * Math.PI * 2;
        const sp = range(1.4, 4.2);
        pools.spawnStreak(
          x + range(-0.22, 0.22),
          baseY + range(-0.18, 0.35),
          z + range(-0.22, 0.22),
          Math.cos(a) * sp,
          range(2.6, 5.8),
          Math.sin(a) * sp,
          i % 3 === 0 ? 0xfffbe0 : 0xffd24d,
          range(0.56, 0.88),
          0.11,
          0.44,
          4.2,
          1.7,
          0.2,
          1.85,
        );
      }

      for (let i = 0; i < 5; i++) {
        const a = rand() * Math.PI * 2;
        const dist = range(0.25, 0.85);
        pools.spawnStar(
          x + Math.cos(a) * dist,
          baseY + range(0.0, 0.55),
          z + Math.sin(a) * dist,
          0xfff6c2,
          range(0.58, 0.92),
          range(0.52, 0.82),
          Math.cos(a) * 0.7,
          range(1.2, 2.4),
          Math.sin(a) * 0.7,
          1.65,
          1.25,
          20,
        );
      }
    } else {
      // Quái chết thường: chớp sáng ngắn lúc chết + khói than viền tro cháy cam sáng tách hẳn nền tối (0,65..0,88 s)!
      pools.spawnStar(
        x,
        baseY,
        z,
        isPillar ? 0xdcb4ff : 0xffd27a,
        isBoss ? 3.1 : 1.78,
        0.17,
        nx * 1.1,
        0.35,
        nz * 1.1,
        1.9,
        1.35,
        0,
      );
      pools.spawnFloorFlash(
        x,
        z,
        0.34,
        isBoss ? 3.2 : 1.52,
        0.25,
        isPillar ? 0xb57aff : 0xff8428,
        0.82,
      );
      pools.spawnRing(
        x,
        0.07,
        z,
        0.24,
        isBoss ? 3.2 : 1.58,
        0.32,
        isPillar ? 0xc894ff : 0xff9e3d,
        0.88,
        0,
      );

      const smokeCount = isBoss ? 24 : isPillar ? 15 : 14;
      for (let i = 0; i < smokeCount; i++) {
        const a = dirAngle + range(-0.92, 0.92);
        const sp = isBoss ? range(1.6, 4.8) : range(1.4, 4.0);
        // Màu viền tro cháy cam sáng rực (hoặc tím sáng cho Cột) để cụm khói nổi bật rõ trên nền tối!
        const col = isPillar
          ? i % 2 === 0
            ? 0xc88cff
            : 0x995cff
          : i % 3 === 0
            ? 0xffb347
            : i % 3 === 1
              ? 0xff7b24
              : 0xff5a1f;
        pools.spawnSmoke(
          x + range(-0.28, 0.28),
          baseY * 0.55 + range(0, 0.45),
          z + range(-0.28, 0.28),
          Math.sin(a) * sp,
          range(0.95, 2.45),
          Math.cos(a) * sp,
          col,
          isBoss ? range(0.38, 0.56) : range(0.30, 0.44),
          isBoss ? range(1.05, 1.55) : range(0.82, 1.24),
          isBoss ? range(0.75, 0.95) : range(0.65, 0.88),
          3.2,
          1.25,
          0.92,
        );
      }

      // Tàn tro cháy & tia lửa dày bay theo hướng đòn kết liễu (0,55..0,85 s).
      const emberCount = isBoss ? 30 : isPillar ? 20 : 16;
      for (let i = 0; i < emberCount; i++) {
        const a = dirAngle + range(-0.82, 0.82);
        const sp = isBoss ? range(3.2, 8.2) : range(2.8, 6.6);
        const col = isPillar
          ? i % 2 === 0
            ? 0xe2c2ff
            : 0x9b5cff
          : i % 3 === 0
            ? 0xfff0b2
            : i % 2 === 0
              ? 0xff8424
              : 0xffb84d;
        pools.spawnStreak(
          x + range(-0.18, 0.18),
          baseY + range(-0.15, 0.28),
          z + range(-0.18, 0.18),
          Math.sin(a) * sp,
          range(1.8, 4.6),
          Math.cos(a) * sp,
          col,
          range(0.52, 0.84),
          0.102,
          0.42,
          6.8,
          1.7,
          0.32,
          1.65,
        );
      }

      // Riêng Cột Bóng Tối vỡ thêm mảng đá tím-đen nảy sàn.
      if (isPillar) {
        pools.spawnRing(x, 0.08, z, 0.34, 2.25, 0.38, 0xc28aff, 0.92, 0);
        for (let i = 0; i < 14; i++) {
          const a = rand() * Math.PI * 2;
          const sp = range(2.5, 5.8);
          pools.spawnShard(
            x + Math.cos(a) * 0.25,
            range(0.5, 1.9),
            z + Math.sin(a) * 0.25,
            Math.cos(a) * sp,
            range(2.6, 5.6),
            Math.sin(a) * sp,
            i % 3 === 0 ? 0xd29eff : 0x4b356e,
            range(0.14, 0.24),
            range(0.18, 0.30),
            range(0.12, 0.20),
            range(0.70, 1.15),
            15.5,
            0.55,
            0.36,
            true,
          );
        }
      }
    }

    // Tro bay cong về đèn lồng người chơi (pickups/collect-burst) — trừ Cột không rơi Tro.
    if (!isPillar) {
      const ashCount = isBoss ? 10 : 5;
      for (let i = 0; i < ashCount; i++) {
        const a = (i / ashCount) * Math.PI * 2 + range(-0.35, 0.35);
        const burstSp = range(1.8, 3.6);
        pools.spawnStreak(
          x + Math.cos(a) * 0.18,
          baseY * 0.8 + range(0.08, 0.28),
          z + Math.sin(a) * 0.18,
          Math.cos(a) * burstSp,
          range(1.8, 3.3),
          Math.sin(a) * burstSp,
          i % 2 === 0 ? 0xffe896 : 0xffaa38,
          1.45,
          0.095,
          0.40,
          0,
          2.1,
          0,
          1.65,
          1, // homing -> đèn lồng người chơi
          range(0.14, 0.30),
          35.0,
          i === 0 ? 1 : 0,
        );
      }
    }
  }

  /** Quái hiện hình: vũng tối sáng viền và 6 móng/tua bóng tối trồi lên rõ nét trong 0,6 s (shadow/grasping-hands). */
  function triggerEnemySpawned(x, z, enemyType) {
    const slot = spawnAnchors[spawnCursor];
    spawnCursor = (spawnCursor + 1) % MAX_SPAWN_ANCHORS;
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.radius = enemyType === 'boss' ? 1.72 : enemyType === 'pillar' ? 1.08 : 0.86;
    slot.age = 0;
    slot.duration = SPAWN_FX_DURATION;
    slot.seed = rand() * Math.PI * 2;
    slot.clenched = false;
    slot.tintHex = enemyType === 'bomber' ? 0xe05cff : 0xb374ff;

    pools.spawnRing(x, 0.04, z, slot.radius * 0.45, slot.radius * 1.25, 0.34, slot.tintHex, 0.82, 0);

    // Bắn 8 giọt bóng tối viền sáng ngay lúc mặt sàn nứt mở.
    for (let i = 0; i < 8; i++) {
      const a = rand() * Math.PI * 2;
      const sp = range(1.0, 2.6);
      pools.spawnOrb(
        x + Math.cos(a) * slot.radius * 0.48,
        0.10,
        z + Math.sin(a) * slot.radius * 0.48,
        Math.cos(a) * sp,
        range(2.2, 4.2),
        Math.sin(a) * sp,
        slot.tintHex,
        0.14,
        0.05,
        range(0.32, 0.50),
        12.0,
        1.1,
        0.22,
        false,
      );
    }
  }

  /** Bùng sáng: vòm sáng Fresnel kinh tuyến + chùm tia sáng đứng + loé sàn vàng + vòng sáng kép + bụi vàng. */
  function triggerLightBurst(x, z, radius) {
    const r = radius || 4.0;
    holyBurst.active = true;
    holyBurst.age = 0;
    holyBurst.duration = 0.56;
    holyBurst.x = x;
    holyBurst.z = z;
    holyBurst.radius = r;

    holyDomeMesh.visible = true;
    holyDomeMesh.position.set(x, 0.04, z);
    holyRaysMesh.visible = true;
    holyRaysMesh.position.set(x, 1.72, z);

    pools.spawnFloorFlash(x, z, 0.65, r * 1.05, 0.42, 0xffd266, 0.88);
    pools.spawnRing(x, 0.08, z, 0.38, r * 1.04, 0.38, 0xfff2b8, 0.98, 0);
    pools.spawnRing(x, 0.11, z, 0.28, r * 0.84, 0.46, 0xffb242, 0.82, 0.05);
    pools.spawnStar(x, 1.05, z, 0xfff8d6, 2.45, 0.24, 0, 0.3, 0, 1.95, 1.4, 0);

    // Tia sáng & bụi vàng nở tỏa kèm lấp lánh hướng lên trên.
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + range(-0.14, 0.14);
      const sp = range(r * 1.15, r * 2.15);
      pools.spawnStreak(
        x + Math.cos(a) * 0.35,
        range(0.25, 1.15),
        z + Math.sin(a) * 0.35,
        Math.cos(a) * sp,
        range(1.4, 3.8),
        Math.sin(a) * sp,
        i % 2 === 0 ? 0xfff6c8 : 0xffbe4f,
        range(0.32, 0.58),
        0.105,
        0.42,
        3.5,
        2.8,
        0.2,
        1.65,
      );
    }
    for (let i = 0; i < 18; i++) {
      const a = rand() * Math.PI * 2;
      const dist = range(0.5, r * 0.94);
      pools.spawnStar(
        x + Math.cos(a) * dist,
        range(0.18, 1.5),
        z + Math.sin(a) * dist,
        i % 3 === 0 ? 0xfffbe0 : 0xffda6e,
        range(0.45, 0.78),
        range(0.46, 0.80),
        Math.cos(a) * 0.65,
        range(1.0, 2.4),
        Math.sin(a) * 0.65,
        1.55,
        1.25,
        22,
      );
    }
  }

  /** Bóng Nổ phát nổ: cầu hư vô lõi đen viền cháy + loé sàn + 3 vòng sóng + mảnh hắc diện thạch + khói viền cháy sát sàn. */
  function triggerDarkExplosion(x, z, radius) {
    const r = radius || 2.2;
    pools.spawnOrb(x, 0.68, z, 0, 0, 0, 0xd966ff, 0.35, r * 1.12, 0.56, 0, 0, 0, true);
    pools.spawnStar(x, 0.72, z, 0xffe2ff, 2.75, 0.22, 0, 0, 0, 2.1, 1.5, 0);
    pools.spawnFloorFlash(x, z, 0.45, r * 1.24, 0.38, 0xff4d36, 0.92);

    pools.spawnRing(x, 0.08, z, 0.32, r * 1.08, 0.38, 0xff4b33, 0.98, 0);
    pools.spawnRing(x, 0.12, z, 0.24, r * 0.90, 0.30, 0xd885ff, 0.92, 0.03);
    pools.spawnRing(x, 0.06, z, 0.38, r * 1.25, 0.50, 0x994dff, 0.76, 0.07);

    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2;
      const sp = range(3.0, 7.6);
      pools.spawnShard(
        x + Math.cos(a) * 0.28,
        0.55 + range(-0.15, 0.25),
        z + Math.sin(a) * 0.28,
        Math.cos(a) * sp,
        range(2.8, 6.4),
        Math.sin(a) * sp,
        i % 3 === 0 ? 0xd47aff : i % 2 === 0 ? 0xff6b38 : 0x2c1642,
        range(0.14, 0.24),
        range(0.18, 0.32),
        range(0.11, 0.19),
        range(0.68, 1.15),
        15.0,
        0.85,
        0.38,
        true,
      );
    }

    for (let i = 0; i < 18; i++) {
      const groundWave = i < 11;
      const a = (i / 11) * Math.PI * 2 + range(-0.2, 0.2);
      const sp = groundWave ? range(2.6, 5.6) : range(0.5, 2.0);
      pools.spawnSmoke(
        x + Math.cos(a) * (groundWave ? 0.40 : 0.20),
        groundWave ? 0.20 : 0.60,
        z + Math.sin(a) * (groundWave ? 0.40 : 0.20),
        Math.cos(a) * sp,
        groundWave ? range(0.30, 0.90) : range(1.8, 3.4),
        Math.sin(a) * sp,
        i % 2 === 0 ? 0xff5e36 : 0xc266ff,
        groundWave ? 0.30 : 0.36,
        groundWave ? 0.84 : 1.16,
        range(0.65, 0.92),
        3.2,
        groundWave ? 0.55 : 1.2,
        0.92,
      );
    }

    for (let i = 0; i < 28; i++) {
      const a = rand() * Math.PI * 2;
      const sp = range(4.0, 9.5);
      pools.spawnStreak(
        x,
        0.58,
        z,
        Math.cos(a) * sp,
        range(1.8, 5.6),
        Math.sin(a) * sp,
        i % 3 === 0 ? 0xffe8ba : i % 2 === 0 ? 0xff5a36 : 0xd085ff,
        range(0.30, 0.56),
        0.125,
        0.48,
        12.5,
        1.7,
        0.35,
        1.8,
      );
    }
  }

  /** Người Nuốt Đèn đập đất: vết nứt sàn phát sáng nguội dần + loé sàn + 22 tảng đá nảy tung bụi + sóng bụi. */
  function triggerGroundSlam(x, z, radius) {
    const r = radius || 2.6;
    const crack = cracks[crackCursor];
    crackCursor = (crackCursor + 1) % MAX_CRACKS;
    crack.active = true;
    crack.age = 0;
    crack.duration = 2.6;
    crack.radius = r * 1.08;
    crack.mesh.position.set(x, 0.026, z);
    crack.mesh.scale.set(crack.radius, crack.radius, 1);
    crack.mesh.visible = true;
    crack.mat.uniforms.uSeed.value = rand() * 10.0;
    crack.mat.uniforms.uProgress.value = 0.08;
    crack.mat.uniforms.uHeat.value = 1.0;
    crack.mat.uniforms.uFade.value = 1.0;

    pools.spawnStar(x, 0.36, z, 0xffe096, 2.55, 0.22, 0, 0.1, 0, 2.0, 1.4, 0);
    pools.spawnFloorFlash(x, z, 0.55, r * 1.18, 0.36, 0xff702b, 0.90);
    pools.spawnRing(x, 0.08, z, 0.38, r * 1.12, 0.44, 0xff5529, 0.96, 0);
    pools.spawnRing(x, 0.12, z, 0.28, r * 0.88, 0.36, 0xffc65c, 0.88, 0.04);

    for (let i = 0; i < 22; i++) {
      const heavyRock = i < 6;
      const a = rand() * Math.PI * 2;
      const sp = heavyRock ? range(1.6, 3.6) : range(3.0, 7.2);
      pools.spawnShard(
        x + Math.cos(a) * range(0.18, 0.72),
        0.14,
        z + Math.sin(a) * range(0.18, 0.72),
        Math.cos(a) * sp,
        heavyRock ? range(3.6, 5.6) : range(4.2, 8.0),
        Math.sin(a) * sp,
        i % 3 === 0 ? 0x8575a8 : 0x564873,
        heavyRock ? range(0.24, 0.34) : range(0.12, 0.21),
        heavyRock ? range(0.22, 0.30) : range(0.13, 0.22),
        heavyRock ? range(0.22, 0.30) : range(0.11, 0.20),
        range(0.95, 1.65),
        16.5,
        0.45,
        0.38,
        true,
      );
    }

    for (let i = 0; i < 18; i++) {
      const floorRoll = i < 11;
      const a = (i / 11) * Math.PI * 2 + range(-0.2, 0.2);
      const sp = floorRoll ? range(3.4, 6.6) : range(0.5, 1.8);
      pools.spawnSmoke(
        x + Math.cos(a) * (floorRoll ? 0.60 : 0.28),
        floorRoll ? 0.18 : 0.34,
        z + Math.sin(a) * (floorRoll ? 0.60 : 0.28),
        Math.cos(a) * sp,
        floorRoll ? range(0.25, 0.80) : range(2.2, 4.0),
        Math.sin(a) * sp,
        i % 2 === 0 ? 0xff9a4d : 0xa596c4,
        floorRoll ? 0.30 : 0.36,
        floorRoll ? 0.88 : 1.18,
        range(0.68, 1.05),
        3.0,
        floorRoll ? 0.45 : 1.1,
        0.86,
      );
    }

    for (let i = 0; i < 28; i++) {
      const a = rand() * Math.PI * 2;
      const lowSkim = i < 12;
      const sp = lowSkim ? range(4.8, 9.6) : range(3.5, 8.0);
      pools.spawnStreak(
        x + Math.cos(a) * 0.28,
        0.16,
        z + Math.sin(a) * 0.28,
        Math.cos(a) * sp,
        lowSkim ? range(0.5, 1.8) : range(2.8, 6.4),
        Math.sin(a) * sp,
        i % 3 === 0 ? 0xfff4c2 : 0xff7e30,
        range(0.32, 0.60),
        0.125,
        0.52,
        13.5,
        1.5,
        0.42,
        1.8,
      );
    }
  }

  /** Khiên & phù văn Boss vỡ vụn khi bossExposed (shadow/hex-sigil shatter). */
  function triggerShieldShatter(x, z) {
    pools.spawnStar(x, 1.45, z, 0xa8fff6, 2.85, 0.28, 0, 0.1, 0, 2.1, 1.5, 0);
    pools.spawnFloorFlash(x, z, 0.7, 3.2, 0.40, 0x7affea, 0.90);
    pools.spawnRing(x, 1.15, z, 1.1, 4.1, 0.44, 0x7affea, 0.96, 0);
    pools.spawnRing(x, 0.10, z, 0.8, 3.6, 0.50, 0xd096ff, 0.88, 0.04);

    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2 + range(-0.12, 0.12);
      const yStart = 0.55 + (i % 5) * 0.42;
      const rStart = 1.15 + range(-0.2, 0.25);
      const sp = range(2.6, 6.6);
      pools.spawnShard(
        x + Math.cos(a) * rStart,
        yStart,
        z + Math.sin(a) * rStart,
        Math.cos(a) * sp,
        range(1.8, 5.2),
        Math.sin(a) * sp,
        i % 3 === 0 ? 0x7affea : i % 2 === 0 ? 0xe0beff : 0xa566ff,
        range(0.11, 0.19),
        range(0.20, 0.34),
        range(0.08, 0.14),
        range(0.80, 1.30),
        12.5,
        0.62,
        0.40,
        false,
      );
    }

    for (let i = 0; i < 24; i++) {
      const a = rand() * Math.PI * 2;
      const sp = range(3.4, 7.8);
      pools.spawnStreak(
        x + Math.cos(a) * 0.9,
        range(0.6, 2.0),
        z + Math.sin(a) * 0.9,
        Math.cos(a) * sp,
        range(1.4, 4.6),
        Math.sin(a) * sp,
        i % 2 === 0 ? 0xa8fff6 : 0xd6a6ff,
        range(0.34, 0.60),
        0.11,
        0.46,
        8.5,
        1.6,
        0.3,
        1.75,
      );
    }
  }

  /** Tóe vỡ đạn Bóng Phun khi chạm mục tiêu hoặc tường (nature/acid-splash + shadow/void-orb). */
  function triggerProjectileSplash(x, z, vx, vz) {
    pools.spawnStar(x, 0.74, z, 0xa8fff0, 1.08, 0.16, 0, 0.15, 0, 1.7, 1.3, 0);
    pools.spawnRing(x, 0.06, z, 0.16, 1.05, 0.24, 0xb874ff, 0.85, 0);

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + range(-0.25, 0.25);
      const sp = range(1.6, 4.0);
      pools.spawnOrb(
        x,
        0.70,
        z,
        Math.cos(a) * sp - vx * 0.15,
        range(1.8, 4.0),
        Math.sin(a) * sp - vz * 0.15,
        i % 2 === 0 ? 0x6ef7e8 : 0xc078ff,
        range(0.13, 0.19),
        0.06,
        range(0.28, 0.46),
        12.5,
        1.4,
        0.25,
        false,
      );
    }
    for (let i = 0; i < 8; i++) {
      const a = rand() * Math.PI * 2;
      const sp = range(2.4, 5.2);
      pools.spawnStreak(
        x,
        0.70,
        z,
        Math.cos(a) * sp,
        range(1.0, 2.8),
        Math.sin(a) * sp,
        i % 2 === 0 ? 0x8afff2 : 0xd294ff,
        range(0.22, 0.36),
        0.088,
        0.32,
        10.0,
        1.9,
        0.25,
        1.55,
      );
    }
    for (let i = 0; i < 5; i++) {
      pools.spawnSmoke(
        x + range(-0.18, 0.18),
        0.24,
        z + range(-0.18, 0.18),
        range(-0.5, 0.5),
        range(0.9, 1.8),
        range(-0.5, 0.5),
        i % 2 === 0 ? 0x6ef7e8 : 0xb57aff,
        0.16,
        0.44,
        range(0.38, 0.58),
        3.0,
        0.9,
        0.74,
      );
    }
  }

  /** dashReady: lóe sáng sao ấm rõ nét ngay tại tâm đèn lồng. */
  function triggerDashReady(lanternPos) {
    pools.spawnStar(lanternPos.x, lanternPos.y, lanternPos.z, 0xfff5c2, 1.18, 0.26, 0, 0.25, 0, 1.85, 1.4, 18);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + range(-0.2, 0.2);
      pools.spawnStreak(
        lanternPos.x,
        lanternPos.y,
        lanternPos.z,
        Math.cos(a) * range(1.6, 2.8),
        range(0.5, 1.8),
        Math.sin(a) * range(1.6, 2.8),
        0xffdc7a,
        range(0.20, 0.32),
        0.078,
        0.28,
        3.0,
        3.4,
        0,
        1.55,
      );
    }
  }

  /** playerBumped: cụm bụi đá sáng viền & mảnh vụn nhỏ dễ thấy tại vị trí va tường/cột. */
  function triggerPlayerBumped(x, z) {
    for (let i = 0; i < 7; i++) {
      const a = rand() * Math.PI * 2;
      const sp = range(1.0, 2.5);
      pools.spawnSmoke(
        x + Math.cos(a) * 0.14,
        0.18,
        z + Math.sin(a) * 0.14,
        Math.cos(a) * sp,
        range(0.4, 1.1),
        Math.sin(a) * sp,
        0xc2b4d4,
        0.16,
        0.44,
        range(0.34, 0.52),
        4.2,
        0.5,
        0.78,
      );
    }
    for (let i = 0; i < 5; i++) {
      const a = rand() * Math.PI * 2;
      const sp = range(1.4, 3.2);
      pools.spawnShard(
        x,
        0.20,
        z,
        Math.cos(a) * sp,
        range(1.4, 2.8),
        Math.sin(a) * sp,
        0x82759c,
        0.09,
        0.09,
        0.09,
        range(0.34, 0.52),
        14.0,
        1.1,
        0.32,
        false,
      );
    }
  }

  /** Bắt toàn bộ sự kiện gameplay từ stepGame (không sửa state). */
  function handleEvents(events, lanternPos, slashDirection = 1) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.type) {
        case 'roomStarted':
          suppressProjSplash = true;
          clearTransient();
          break;
        case 'bossDefeated':
          suppressProjSplash = true;
          break;
        case 'attack': {
          if (ev.origin) {
            const step = ev.comboStep || (ev.finisher ? 4 : 1);
            const rangeM = ev.range || (step === 3 ? 2.4 : step === 4 ? 2.2 : 1.8);
            if (step === 3) {
              // Đòn 3 (đâm mũi lửa 2,4 m): dải tia lửa lao thẳng dọc đường giáo + loé sáng ở mũi đâm!
              const fx = Math.sin(ev.facing);
              const fz = Math.cos(ev.facing);
              const px = fz;
              const pz = -fx;
              pools.spawnStar(
                ev.origin.x + fx * (rangeM * 0.78),
                0.72,
                ev.origin.z + fz * (rangeM * 0.78),
                0xfff4c2,
                1.35,
                0.18,
                fx * 2.4,
                0.15,
                fz * 2.4,
                1.75,
                1.3,
                0,
              );
              for (let k = 0; k < 14; k++) {
                const along = range(0.35, rangeM * 0.98);
                const lat = range(-0.24, 0.24) * (1.0 - along / (rangeM * 1.3));
                const sp = range(5.5, 10.5);
                pools.spawnStreak(
                  ev.origin.x + fx * along + px * lat,
                  0.66 + range(-0.14, 0.16),
                  ev.origin.z + fz * along + pz * lat,
                  fx * sp + px * lat * 2.4,
                  range(0.4, 1.8),
                  fz * sp + pz * lat * 2.4,
                  k % 3 === 0 ? 0xfff8d6 : 0xffaa38,
                  range(0.22, 0.38),
                  0.095,
                  0.52,
                  5.5,
                  2.2,
                  0.2,
                  1.75,
                );
              }
            } else if (step === 4 || ev.finisher) {
              // Đòn 4 (quét sóng lửa 180° bán kính 2,2 m): quạt tia lửa dày + loé sàn + sóng vòng rộng!
              const fx = Math.sin(ev.facing);
              const fz = Math.cos(ev.facing);
              pools.spawnFloorFlash(
                ev.origin.x + fx * (rangeM * 0.42),
                ev.origin.z + fz * (rangeM * 0.42),
                0.65,
                rangeM * 1.05,
                0.34,
                0xff9c38,
                0.85,
              );
              pools.spawnRing(ev.origin.x, 0.08, ev.origin.z, 0.45, rangeM * 1.08, 0.34, 0xffd266, 0.90, 0);
              const half = Math.PI * 0.52;
              for (let k = 0; k < 24; k++) {
                const frac = k / 23;
                const a = ev.facing + (frac * 2 - 1) * half * slashDirection;
                const r = rangeM * range(0.55, 1.04);
                const tangA = a + Math.PI * 0.5 * slashDirection;
                const sp = range(4.8, 8.6);
                pools.spawnStreak(
                  ev.origin.x + Math.sin(a) * r,
                  0.56 + Math.sin(frac * Math.PI) * 0.38,
                  ev.origin.z + Math.cos(a) * r,
                  Math.sin(tangA) * sp + Math.sin(a) * 2.8,
                  range(1.4, 3.6),
                  Math.cos(tangA) * sp + Math.cos(a) * 2.8,
                  k % 3 === 0 ? 0xfff8d6 : k % 2 === 0 ? 0xffc852 : 0xff7024,
                  range(0.28, 0.46),
                  0.118,
                  0.54,
                  8.5,
                  1.9,
                  0.3,
                  1.85,
                );
              }
            } else {
              // Đòn 1–2 (liềm lửa): tia lửa sượt theo chiều vung.
              const rEff = rangeM * 0.86;
              const half = ((ev.arcDegrees || 100) * Math.PI) / 360;
              for (let k = 0; k < 9; k++) {
                const frac = k / 8;
                const a = ev.facing + (frac * 2 - 1) * half * slashDirection;
                const r = rEff * (0.68 + 0.32 * Math.sin(frac * Math.PI));
                const tangA = a + Math.PI * 0.5 * slashDirection;
                pools.spawnStreak(
                  ev.origin.x + Math.sin(a) * r,
                  0.58 + Math.sin(frac * Math.PI) * 0.28,
                  ev.origin.z + Math.cos(a) * r,
                  Math.sin(tangA) * 4.2 + Math.sin(a) * 1.8,
                  range(1.2, 2.8),
                  Math.cos(tangA) * 4.2 + Math.cos(a) * 1.8,
                  k % 2 === 0 ? 0xffe498 : 0xffa036,
                  range(0.22, 0.36),
                  0.088,
                  0.34,
                  7.5,
                  2.0,
                  0.25,
                  1.55,
                );
              }
            }
          }
          break;
        }
        case 'finisherWindup':
          if (lanternPos || ev.pos) {
            const wx = lanternPos ? lanternPos.x : ev.pos.x;
            const wy = lanternPos ? lanternPos.y : 0.95;
            const wz = lanternPos ? lanternPos.z : ev.pos.z;
            pools.spawnRing(ev.pos ? ev.pos.x : wx, 0.08, ev.pos ? ev.pos.z : wz, 1.35, 0.26, ev.duration || 0.15, 0xffd266, 0.92, 0);
            pools.spawnStar(wx, wy, wz, 0xfff4c2, 1.25, ev.duration || 0.15, 0, 0, 0, 1.65, 1.35, 24);
          }
          break;
        case 'enemySpawned':
          if (ev.pos) triggerEnemySpawned(ev.pos.x, ev.pos.z, ev.enemyType);
          break;
        // Lưu ý: sự kiện 'enemyDamaged' được enemies.js chuyển sang triggerEnemyDamaged(...)
        // sau khi tra cứu rig.type để có đúng độ cao hitY cho boss/cột/quái thường.
        case 'enemyBlocked':
          if (ev.pos) {
            pools.spawnStar(ev.pos.x, 1.35, ev.pos.z, 0xd8b4ff, 0.72, 0.14, 0, 0, 0, 1.35, 1.3, 0);
            pools.spawnRing(ev.pos.x, 1.05, ev.pos.z, 0.9, 2.2, 0.24, 0xa86bff, 0.82, 0);
            for (let k = 0; k < 10; k++) {
              const a = rand() * Math.PI * 2;
              const sp = range(2.5, 5.5);
              pools.spawnStreak(
                ev.pos.x,
                1.35,
                ev.pos.z,
                Math.cos(a) * sp,
                range(0.6, 2.8),
                Math.sin(a) * sp,
                0xc896ff,
                range(0.18, 0.32),
                0.055,
                0.22,
                7.0,
                2.0,
                0.25,
                1.2,
              );
            }
          }
          break;
        case 'enemyKilled':
          if (ev.pos) {
            triggerEnemyKilled(ev.pos.x, ev.pos.z, ev.enemyType, ev.dir, Boolean(ev.byBurst));
          }
          break;
        case 'lightBurst':
          if (ev.pos) triggerLightBurst(ev.pos.x, ev.pos.z, ev.radius);
          break;
        case 'fuseStarted':
          if (ev.pos) {
            pools.spawnRing(ev.pos.x, 0.08, ev.pos.z, 0.24, 1.18, 0.28, 0xff3b24, 0.85, 0);
            for (let k = 0; k < 8; k++) {
              const a = rand() * Math.PI * 2;
              const sp = range(1.6, 3.6);
              pools.spawnStreak(
                ev.pos.x,
                0.55,
                ev.pos.z,
                Math.cos(a) * sp,
                range(1.2, 2.8),
                Math.sin(a) * sp,
                0xff4b24,
                range(0.18, 0.30),
                0.052,
                0.20,
                8.0,
                2.2,
                0.25,
                1.2,
              );
            }
          }
          break;
        case 'explosion':
          if (ev.pos) triggerDarkExplosion(ev.pos.x, ev.pos.z, ev.radius);
          break;
        case 'bossSlam':
          if (ev.pos) triggerGroundSlam(ev.pos.x, ev.pos.z, ev.radius);
          break;
        case 'bossExposed':
          if (ev.pos) triggerShieldShatter(ev.pos.x, ev.pos.z);
          break;
        case 'bossEnraged':
          if (ev.pos) {
            pools.spawnRing(ev.pos.x, 0.10, ev.pos.z, 0.5, 4.2, 0.48, 0xff38b8, 0.9, 0);
            for (let k = 0; k < 18; k++) {
              const a = rand() * Math.PI * 2;
              const sp = range(3.0, 6.8);
              pools.spawnStreak(
                ev.pos.x,
                1.55,
                ev.pos.z,
                Math.cos(a) * sp,
                range(1.4, 4.2),
                Math.sin(a) * sp,
                0xff4ad8,
                range(0.28, 0.50),
                0.065,
                0.28,
                7.5,
                1.8,
                0.3,
                1.35,
              );
            }
          }
          break;
        case 'bossVolley':
          if (ev.pos) {
            pools.spawnRing(ev.pos.x, 1.15, ev.pos.z, 0.65, 3.4, 0.36, 0xd45cff, 0.85, 0);
            pools.spawnRing(ev.pos.x, 0.08, ev.pos.z, 0.55, 2.8, 0.32, 0x9b5cff, 0.72, 0);
            for (let k = 0; k < 14; k++) {
              const a = (k / 14) * Math.PI * 2;
              const sp = range(2.8, 5.8);
              pools.spawnStreak(
                ev.pos.x,
                1.35,
                ev.pos.z,
                Math.cos(a) * sp,
                range(0.6, 2.2),
                Math.sin(a) * sp,
                0xe085ff,
                range(0.22, 0.38),
                0.055,
                0.24,
                5.0,
                1.8,
                0.2,
                1.2,
              );
            }
          }
          break;
        case 'enemyAttack':
          if (ev.pos) {
            const fxX = ev.pos.x + Math.sin(ev.facing ?? 0) * 0.52;
            const fxZ = ev.pos.z + Math.cos(ev.facing ?? 0) * 0.52;
            for (let k = 0; k < 6; k++) {
              const a = (ev.facing ?? 0) + range(-0.7, 0.7);
              const sp = range(1.8, 3.8);
              pools.spawnStreak(
                fxX,
                0.38,
                fxZ,
                Math.sin(a) * sp,
                range(0.6, 1.8),
                Math.cos(a) * sp,
                0x9b6bff,
                range(0.14, 0.24),
                0.048,
                0.18,
                6.5,
                2.2,
                0.2,
                1.1,
              );
            }
          }
          break;
        case 'projectileFired':
          if (ev.owner === 'enemy' && ev.pos) {
            for (let k = 0; k < 5; k++) {
              const a = rand() * Math.PI * 2;
              const sp = range(1.4, 3.0);
              pools.spawnStreak(
                ev.pos.x,
                0.95,
                ev.pos.z,
                Math.cos(a) * sp,
                range(0.4, 1.6),
                Math.sin(a) * sp,
                0x7df9ff,
                range(0.14, 0.24),
                0.045,
                0.16,
                3.5,
                2.5,
                0.2,
                1.15,
              );
            }
          }
          break;
        case 'dashReady':
          if (lanternPos) triggerDashReady(lanternPos);
          break;
        case 'playerBumped':
          if (ev.pos) triggerPlayerBumped(ev.pos.x, ev.pos.z);
          break;
        default:
          break;
      }
    }
  }

  /**
   * Cập nhật toàn bộ hiệu ứng chiến đấu mỗi khung hình.
   * Khi simDt === 0 (state.hitStop > 0), mọi hạt, móng tối, vết nứt và đom đóm phòng đều ĐÓNG BĂNG đồng bộ với mixer!
   */
  function update(state, alpha, simDt, elapsedTime, lanternPos, bossWindingUp, isMenu, reducedMotion) {
    if (lastStateRef !== null && state !== lastStateRef) {
      suppressProjSplash = true;
      clear();
    }
    lastStateRef = state;

    if (isMenu) {
      holyDomeMesh.visible = false;
      holyRaysMesh.visible = false;
      spawnPoolIM.visible = false;
      spawnClawIM.visible = false;
      hexSigilIM.visible = false;
      ambientIM.visible = false;
      return;
    }

    const frozen = simDt <= 0;
    const otherDim = bossWindingUp ? 0.16 : 1.0;

    // 1. Cập nhật vũng tối & móng/tua bóng tối (enemySpawned, 0,6 s).
    let livePools = 0;
    let liveClaws = 0;
    for (let i = 0; i < MAX_SPAWN_ANCHORS; i++) {
      const a = spawnAnchors[i];
      if (!a.active) continue;
      if (!frozen) a.age += simDt;
      const u = a.age / a.duration;
      if (u >= 1) {
        a.active = false;
        continue;
      }

      // Vũng tối mở ra nhanh ở 24% đầu và khép lại ở 22% cuối.
      const openK = Math.min(1, u / 0.24);
      const shutK = u > 0.78 ? 1 - (u - 0.78) / 0.22 : 1;
      const poolScale = a.radius * (1 - (1 - openK) * (1 - openK) * (1 - openK)) * shutK;
      const poolAlpha = Math.max(0.01, shutK * otherDim);

      tmpPos.set(a.x, 0.032, a.z);
      tmpEuler.set(-Math.PI * 0.5, 0, a.seed + a.age * 0.8);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(Math.max(0.02, poolScale), Math.max(0.02, poolScale), 1);
      tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
      spawnPoolIM.setMatrixAt(livePools, tmpMat4);
      tmpColor.setHex(a.tintHex).multiplyScalar(poolAlpha);
      spawnPoolIM.setColorAt(livePools, tmpColor);
      livePools++;

      // Bắn tia sáng rõ khi móng bấu lại giữa nhịp (~0,36 s).
      if (!frozen && !a.clenched && u >= 0.58) {
        a.clenched = true;
        pools.spawnStar(a.x, 0.62, a.z, 0xd8a8ff, 1.05, 0.18, 0, 0.2, 0, 1.6, 1.25, 0);
      }

      // 6 móng/tua bóng tối trồi lên, bấu vào trong rồi tụt xuống mặt sàn.
      for (let k = 0; k < CLAWS_PER_SPAWN && liveClaws < MAX_CLAWS; k++) {
        const c = a.claws[k];
        const localT = a.age - c.delay;
        const riseU = Math.max(0, Math.min(1, localT / 0.20));
        const sinkU = Math.max(0, Math.min(1, (localT - 0.36) / 0.20));
        if (riseU <= 0 || sinkU >= 1) continue;

        const rise = easeOutBack(riseU, 1.4) * (1 - sinkU * sinkU);
        const clench = u > 0.42 && u < 0.78 ? Math.sin(((u - 0.42) / 0.36) * Math.PI) * 0.28 : 0;
        const ang = c.angle + a.seed;
        const dist = a.radius * c.radRatio * (1 - clench * 0.24);
        const cx = a.x + Math.cos(ang) * dist;
        const cz = a.z + Math.sin(ang) * dist;
        const h = c.height * (0.85 + a.radius * 0.52) * Math.max(0.02, rise);
        const w = 0.88 + a.radius * 0.40;

        // Xoay móng hướng phần cong vào tâm (a.x, a.z).
        const yawToCenter = Math.atan2(cx - a.x, cz - a.z);
        tmpPos.set(cx, -0.04, cz);
        tmpEuler.set(c.lean + clench, yawToCenter, 0, 'YXZ');
        tmpQuat.setFromEuler(tmpEuler);
        tmpScale.set(w, h, w);
        tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
        spawnClawIM.setMatrixAt(liveClaws, tmpMat4);

        const clawLum = Math.max(0.02, (1 - sinkU) * otherDim);
        tmpColor.setHex(a.tintHex).multiplyScalar(clawLum);
        spawnClawIM.setColorAt(liveClaws, tmpColor);
        liveClaws++;
      }
    }
    spawnPoolIM.count = livePools;
    spawnPoolIM.visible = livePools > 0;
    if (livePools > 0) {
      spawnPoolIM.instanceMatrix.needsUpdate = true;
      if (spawnPoolIM.instanceColor) spawnPoolIM.instanceColor.needsUpdate = true;
    }
    spawnClawIM.count = liveClaws;
    spawnClawIM.visible = liveClaws > 0;
    if (liveClaws > 0) {
      spawnClawIM.instanceMatrix.needsUpdate = true;
      if (spawnClawIM.instanceColor) spawnClawIM.instanceColor.needsUpdate = true;
    }

    // 2. Cập nhật vòm sáng & chùm tia Bùng sáng.
    if (holyBurst.active) {
      if (!frozen) holyBurst.age += simDt;
      const u = holyBurst.age / holyBurst.duration;
      if (u >= 1) {
        holyBurst.active = false;
        holyDomeMesh.visible = false;
        holyRaysMesh.visible = false;
      } else {
        const easeOut = 1 - (1 - u) * (1 - u) * (1 - u);
        const r = 0.55 + (holyBurst.radius * 1.02 - 0.55) * easeOut;
        holyDomeMesh.visible = true;
        holyDomeMesh.scale.set(r, Math.min(2.6, r * 0.55), r);
        holyDomeMat.uniforms.uProgress.value = u;
        holyDomeMat.uniforms.uOpacity.value = (1 - u) * (1 - u * 0.35);
        holyDomeMat.uniforms.uDimFactor.value = otherDim;

        const raysR = 0.45 + holyBurst.radius * 0.42 * easeOut;
        holyRaysMesh.visible = true;
        holyRaysMesh.scale.set(raysR, 1.0 + u * 0.35, raysR);
        holyRaysMat.uniforms.uProgress.value = u;
        holyRaysMat.uniforms.uOpacity.value = Math.sin(Math.min(1, u * 3.5) * Math.PI * 0.5) * (1 - u);
        holyRaysMat.uniforms.uDimFactor.value = otherDim;
      }
    }

    // 3. Cập nhật vết nứt sàn Boss đập đất.
    for (let i = 0; i < MAX_CRACKS; i++) {
      const cr = cracks[i];
      if (!cr.active) continue;
      if (!frozen) cr.age += simDt;
      const u = cr.age / cr.duration;
      if (u >= 1) {
        cr.active = false;
        cr.mesh.visible = false;
        continue;
      }
      const expand = Math.min(1, cr.age / 0.12);
      const heat = Math.pow(Math.max(0, 1 - cr.age / 0.95), 1.35);
      const fade = u < 0.65 ? 1.0 : (1 - u) / 0.35;
      cr.mat.uniforms.uProgress.value = 1 - (1 - expand) * (1 - expand) * (1 - expand);
      cr.mat.uniforms.uHeat.value = heat;
      cr.mat.uniforms.uFade.value = fade;
      cr.mat.uniforms.uDimFactor.value = bossWindingUp ? 0.25 : 1.0;
    }

    // 4. Cập nhật phù văn xoay quanh Cột Bóng Tối & lớp che chắn Boss + dải sáng hút Boss + hạt tụ nổ Bóng Nổ.
    let liveSigils = 0;
    bossHollow.active = false;
    const enemies = state.enemies;
    if (Array.isArray(enemies)) {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        const ix = e.prevPos.x + (e.pos.x - e.prevPos.x) * alpha;
        const iz = e.prevPos.z + (e.pos.z - e.prevPos.z) * alpha;

        if (e.type === 'pillar' && e.spawnTime <= 0 && liveSigils < MAX_SIGILS) {
          // Phù văn 7 cánh xoay mượt quanh chân Cột Bóng Tối (shadow/hex-sigil).
          tmpPos.set(ix, 0.055, iz);
          tmpEuler.set(-Math.PI * 0.5, 0, elapsedTime * 0.85 + e.id * 1.1);
          tmpQuat.setFromEuler(tmpEuler);
          const s = (e.radius || 0.72) * 1.68;
          tmpScale.set(s, s, 1);
          tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
          hexSigilIM.setMatrixAt(liveSigils, tmpMat4);
          tmpColor.setHex(0xa86bff).multiplyScalar(0.88);
          hexSigilIM.setColorAt(liveSigils, tmpColor);
          liveSigils++;
        } else if (e.type === 'boss' && e.spawnTime <= 0) {
          bossHollow.active = true;
          bossHollow.x = ix;
          bossHollow.y = 1.56;
          bossHollow.z = iz;

          if (e.shielded && liveSigils < MAX_SIGILS) {
            tmpPos.set(ix, 0.068, iz);
            tmpEuler.set(-Math.PI * 0.5, 0, -elapsedTime * 0.62);
            tmpQuat.setFromEuler(tmpEuler);
            const s = (e.radius || 1.25) * 1.62;
            tmpScale.set(s, s, 1);
            tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
            hexSigilIM.setMatrixAt(liveSigils, tmpMat4);
            tmpColor.setHex(0xc28aff).multiplyScalar(0.95);
            hexSigilIM.setColorAt(liveSigils, tmpColor);
            liveSigils++;
          }

          // Dải ánh sáng bị rút từ đèn lồng chảy cong về hốc ngực Boss (shadow/soul-drain + life-steal).
          if (!frozen && e.draining && state.lightRadius > 0.05 && lanternPos && !bossWindingUp) {
            drainEmitAcc += simDt * 28;
            while (drainEmitAcc >= 1) {
              drainEmitAcc -= 1;
              const toBx = ix - lanternPos.x;
              const toBz = iz - lanternPos.z;
              const dist = Math.max(0.2, Math.hypot(toBx, toBz));
              const perpX = -toBz / dist;
              const perpZ = toBx / dist;
              const side = rand() < 0.5 ? 1 : -1;
              const sway = side * range(1.6, 3.6);
              pools.spawnStreak(
                lanternPos.x + range(-0.14, 0.14),
                lanternPos.y + range(-0.12, 0.16),
                lanternPos.z + range(-0.14, 0.14),
                perpX * sway + (toBx / dist) * 1.5,
                range(0.7, 2.1),
                perpZ * sway + (toBz / dist) * 1.5,
                rand() < 0.62 ? 0xffd266 : 0xd69eff,
                0.88,
                0.105,
                0.56,
                0,
                1.5,
                0,
                1.75,
                2, // homing -> hốc ngực Boss
                0.04,
                38.0,
                rand() < 0.40 ? 2 : 0,
              );
            }
          }
        } else if (!frozen && e.type === 'bomber' && e.fuse >= 0) {
          // Hạt đỏ-tím xoáy tụ vào Bóng Nổ lúc đang châm ngòi (nhịp charge của dark-explosion).
          fuseEmitAcc += simDt * 22;
          while (fuseEmitAcc >= 1) {
            fuseEmitAcc -= 1;
            const a = rand() * Math.PI * 2;
            const dist = range(0.85, 1.55);
            pools.spawnStreak(
              ix + Math.cos(a) * dist,
              0.46 + range(-0.15, 0.35),
              iz + Math.sin(a) * dist,
              -Math.cos(a) * 3.8 - Math.sin(a) * 1.4,
              range(-0.3, 0.5),
              -Math.sin(a) * 3.8 + Math.cos(a) * 1.4,
              rand() < 0.55 ? 0xff4b2b : 0xd085ff,
              0.26,
              0.088,
              0.34,
              0,
              0.4,
              0,
              1.65,
            );
          }
        }
      }
    }
    hexSigilMat.uniforms.uDimFactor.value = otherDim;
    hexSigilIM.count = liveSigils;
    hexSigilIM.visible = liveSigils > 0;
    if (liveSigils > 0) {
      hexSigilIM.instanceMatrix.needsUpdate = true;
      if (hexSigilIM.instanceColor) hexSigilIM.instanceColor.needsUpdate = true;
    }

    // 4b. Lửa xoáy gom mạnh quanh đèn lồng trong 0,15 s gồng đòn 4 (state.player.attack.windup > 0; tự tắt nếu lướt huỷ).
    const isWindup = !frozen && state.player?.attack?.windup > 0 && state.player?.dash?.time <= 0 && lanternPos;
    if (isWindup) {
      windupEmitAcc += simDt * 58;
      while (windupEmitAcc >= 1) {
        windupEmitAcc -= 1;
        const a = elapsedTime * 16.0 + rand() * Math.PI * 2;
        const dist = range(0.52, 1.05);
        const tangX = -Math.sin(a) * 3.8 - Math.cos(a) * 4.4;
        const tangZ = Math.cos(a) * 3.8 - Math.sin(a) * 4.4;
        pools.spawnStreak(
          lanternPos.x + Math.cos(a) * dist,
          lanternPos.y + range(-0.24, 0.26),
          lanternPos.z + Math.sin(a) * dist,
          tangX,
          range(-0.4, 0.6),
          tangZ,
          rand() < 0.45 ? 0xfff4c2 : 0xff982e,
          0.16,
          0.086,
          0.36,
          0,
          1.2,
          0,
          1.8,
        );
      }
    } else {
      windupEmitAcc = 0;
    }

    // 5. Theo dõi đạn Bóng Phun: tạo đuôi cầu hư vô + phát hiện đạn vừa chạm đích/tường để nổ tóe!
    projSyncStamp = (projSyncStamp + 1) | 0;
    const projs = state.projectiles;
    if (Array.isArray(projs)) {
      for (let i = 0; i < projs.length; i++) {
        const p = projs[i];
        if (p.owner !== 'enemy') continue;
        const px = p.prevPos.x + (p.pos.x - p.prevPos.x) * alpha;
        const pz = p.prevPos.z + (p.pos.z - p.prevPos.z) * alpha;
        let slot = trackedProjs.get(p.id);
        if (!slot) {
          slot = trackedProjPool.pop();
          if (slot) {
            slot.id = p.id;
            slot.x = px;
            slot.z = pz;
            slot.vx = 0;
            slot.vz = 0;
            slot.radius = p.radius || 0.22;
            slot.trailAcc = 0;
            trackedProjs.set(p.id, slot);
          }
        }
        if (slot) {
          if (!frozen && simDt > 0) {
            const dx = px - slot.x;
            const dz = pz - slot.z;
            if (Math.abs(dx) + Math.abs(dz) > 1e-4) {
              slot.vx = dx / simDt;
              slot.vz = dz / simDt;
            }
            slot.trailAcc += simDt * 34;
            while (slot.trailAcc >= 1) {
              slot.trailAcc -= 1;
              pools.spawnStreak(
                px + range(-0.08, 0.08),
                0.86 + range(-0.08, 0.08),
                pz + range(-0.08, 0.08),
                -slot.vx * 0.16 + range(-0.5, 0.5),
                range(-0.2, 0.4),
                -slot.vz * 0.16 + range(-0.5, 0.5),
                rand() < 0.48 ? 0x7afff0 : 0xb366ff,
                range(0.22, 0.34),
                0.086,
                0.32,
                0.6,
                3.2,
                0,
                1.55,
              );
            }
          }
          slot.x = px;
          slot.z = pz;
          slot.stamp = projSyncStamp;
        }
      }
    }
    for (const [id, slot] of trackedProjs) {
      if (slot.stamp !== projSyncStamp) {
        trackedProjs.delete(id);
        if (!suppressProjSplash) {
          triggerProjectileSplash(slot.x, slot.z, slot.vx, slot.vz);
        }
        slot.id = -1;
        trackedProjPool.push(slot);
      }
    }
    suppressProjSplash = false;

    // 6. Không khí trong phòng: tro và đốm lửa trôi lơ lửng mật độ thấp (weather/fireflies), đứng yên khi hitStop > 0.
    if (!frozen) ambientClock += simDt;
    const arena = state.arena;
    const roomIdx = state.room?.index ?? 1;
    const isCanal = roomIdx === 3;
    const isBossRoom = Boolean(state.room?.isBoss) || roomIdx === 5;
    const ambCount = reducedMotion ? 12 : MAX_AMBIENT;
    let liveAmb = 0;

    if (arena) {
      const spanX = arena.maxX - arena.minX;
      const spanZ = arena.maxZ - arena.minZ;
      for (let i = 0; i < ambCount; i++) {
        const sp = ambientSpecs[i];
        const driftScale = reducedMotion ? 0.15 : 1.0;
        const ax = arena.minX + sp.fx * spanX + Math.sin(ambientClock * sp.freqX + sp.phase) * sp.ampX * driftScale;
        const az = arena.minZ + sp.fz * spanZ + Math.cos(ambientClock * sp.freqX * 0.85 + sp.phase * 1.3) * sp.ampZ * driftScale;
        const ay = sp.yBase + Math.sin(ambientClock * sp.freqY + sp.phase) * sp.ampY * driftScale;

        // Nhịp sáng tắt dịu từng đốm như đom đóm/tàn lửa hầm ngầm (weather/fireflies).
        const u = (((ambientClock / sp.pulsePeriod + sp.pulseOffset) % 1) + 1) % 1;
        const glow = u < 0.15 ? u / 0.15 : u < 0.35 ? 1.0 : u < 0.72 ? 1 - (u - 0.35) / 0.37 : 0.08;
        const distToLamp = lanternPos ? Math.hypot(ax - lanternPos.x, az - lanternPos.z) : 5.0;
        const visibility = distToLamp < Math.max(4.5, state.lightRadius + 2.8) ? 1.0 : 0.35;
        const intensity = glow * visibility * (bossWindingUp ? 0.25 : 0.72);
        if (intensity <= 0.04) continue;

        const curSize = sp.size * (0.75 + 0.45 * glow);
        tmpPos.set(ax, ay, az);
        tmpQuat.identity();
        tmpScale.set(curSize, curSize, 1);
        tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
        ambientIM.setMatrixAt(liveAmb, tmpMat4);

        const colHex = sp.isWarm
          ? 0xffa644
          : isCanal
            ? 0x6ee7f5
            : isBossRoom
              ? 0xb57aff
              : 0xd99b66;
        tmpColor.setHex(colHex).multiplyScalar(intensity);
        ambientIM.setColorAt(liveAmb, tmpColor);
        liveAmb++;
      }
    }
    ambientIM.count = liveAmb;
    ambientIM.visible = liveAmb > 0;
    if (liveAmb > 0) {
      ambientIM.instanceMatrix.needsUpdate = true;
      if (ambientIM.instanceColor) ambientIM.instanceColor.needsUpdate = true;
    }

    // 7. Cập nhật toàn bộ 5 pool hạt + vòng sóng (đóng băng hoàn toàn nếu simDt === 0).
    pools.update(simDt, lanternPos, bossHollow, otherDim);
  }

  function clearTransient() {
    for (let i = 0; i < MAX_SPAWN_ANCHORS; i++) spawnAnchors[i].active = false;
    spawnPoolIM.count = 0;
    spawnPoolIM.visible = false;
    spawnClawIM.count = 0;
    spawnClawIM.visible = false;

    holyBurst.active = false;
    holyDomeMesh.visible = false;
    holyRaysMesh.visible = false;

    for (let i = 0; i < MAX_CRACKS; i++) {
      cracks[i].active = false;
      cracks[i].mesh.visible = false;
    }

    clearTrackedProjectiles();
    pools.clear();
  }

  function clear() {
    clearTransient();
    hexSigilIM.count = 0;
    hexSigilIM.visible = false;
    ambientIM.count = 0;
    ambientIM.visible = false;
    drainEmitAcc = 0;
    fuseEmitAcc = 0;
    windupEmitAcc = 0;
  }

  return {
    handleEvents,
    update,
    clear,
    clearTransient,
    triggerEnemyDamaged,
    spawnSmoke: pools.spawnSmoke,
  };
}
