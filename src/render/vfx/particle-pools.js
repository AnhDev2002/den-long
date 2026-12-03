// Bộ pool hạt InstancedMesh tái sử dụng cho hệ thống VFX chiến đấu low-poly toon (T31).
// Lấy cảm hứng về vật lý hạt (tia kéo dài theo vận tốc, lực cản, nảy sàn, đá nảy tung bụi, khói nở dần)
// từ thư viện pixelfx (https://github.com/patch-gg/pixelfx — MIT License, Copyright (c) 2026 Patch & Hugo Duprez).
// Tổng giới hạn cứng: 1.620 hạt (< 2.000), dùng vòng đệm FIFO (vượt ngưỡng tự ghi đè hạt cũ nhất),
// 0 cấp phát object mỗi khung hình và tự đóng băng hoàn toàn khi simDt === 0 (state.hitStop > 0).

import * as THREE from 'three';
import { createBurstRingMaterial } from '../shaders/index.js';
import {
  createStarGlintMaterial,
  createStreakMaterial,
  createToonShardMaterial,
  createVoidOrbMaterial,
  createEmberSmokeMaterial,
  createFloorFlashMaterial,
} from './vfx-shaders.js';

export const MAX_STREAKS = 520;
export const MAX_STARS = 160;
export const MAX_SMOKE = 420;
export const MAX_SHARDS = 320;
export const MAX_ORBS = 200;
export const MAX_TOTAL_PARTICLES = MAX_STREAKS + MAX_STARS + MAX_SMOKE + MAX_SHARDS + MAX_ORBS; // 1620 <= 2000

const MAX_RINGS = 22;
const MAX_FLOOR_FLASHES = 12;
const FWD_AXIS = new THREE.Vector3(0, 0, 1);

/**
 * Tạo bộ pool hạt và vòng sóng dùng chung cho toàn bộ cảnh chiến đấu (5 InstancedMesh + pool vòng).
 * @param {THREE.Scene} scene
 * @param {object} sharedUniforms
 */
export function createParticlePools(scene, sharedUniforms) {
  // PRNG cục bộ cực nhanh cho biến thiên thị giác (tuyệt đối không đụng vào state.rng).
  let prng = 0x9e3779b9;
  function rand() {
    prng = (Math.imul(prng, 1664525) + 1013904223) >>> 0;
    return prng / 4294967296;
  }
  function range(min, max) {
    return min + (max - min) * rand();
  }

  // Biến tạm dùng lại hoàn toàn trong vòng lặp (0 cấp phát GC).
  const tmpPos = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpScale = new THREE.Vector3();
  const tmpMat4 = new THREE.Matrix4();
  const tmpColor = new THREE.Color();

  // -------------------------------------------------------------------------
  // 1. Tia lửa / vệt chuyển động / hạt dẫn hướng (AdditiveBlending, 1 draw call)
  // -------------------------------------------------------------------------
  const streakGeo = new THREE.OctahedronGeometry(0.5, 0);
  const streakMat = createStreakMaterial();
  const streakIM = new THREE.InstancedMesh(streakGeo, streakMat, MAX_STREAKS);
  streakIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  streakIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_STREAKS * 3), 3);
  streakIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
  streakIM.frustumCulled = false;
  streakIM.count = 0;
  streakIM.renderOrder = 3;
  scene.add(streakIM);

  const streaks = [];
  for (let i = 0; i < MAX_STREAKS; i++) {
    streaks.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 9.0,
      drag: 1.5,
      bounce: 0.35,
      width: 0.05,
      length: 0.24,
      stretch: 0.06,
      age: 0,
      life: 0.3,
      r: 1,
      g: 0.85,
      b: 0.45,
      brightness: 1.0,
      // Chế độ dẫn hướng cong: 0 = thường, 1 = bay về đèn người chơi (Tro), 2 = bay về hốc ngực Boss (hút sáng)
      homing: 0,
      homeDelay: 0,
      homeAccel: 26,
      popKind: 0, // 1 = loé vàng khi Tro chạm đèn, 2 = loé tím-vàng khi ánh sáng chạm Boss
    });
  }
  let streakCursor = 0;

  // -------------------------------------------------------------------------
  // 2. Sao loé 4 cánh & tia sáng điểm (AdditiveBlending, 1 draw call)
  // -------------------------------------------------------------------------
  const starGeo = new THREE.PlaneGeometry(2, 2);
  const starMat = createStarGlintMaterial();
  const starIM = new THREE.InstancedMesh(starGeo, starMat, MAX_STARS);
  starIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  starIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_STARS * 3), 3);
  starIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
  starIM.frustumCulled = false;
  starIM.count = 0;
  starIM.renderOrder = 3;
  scene.add(starIM);

  const stars = [];
  for (let i = 0; i < MAX_STARS; i++) {
    stars.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      drag: 2.5,
      size: 0.35,
      peakScale: 1.25,
      age: 0,
      life: 0.25,
      twinkle: 0,
      phase: 0,
      r: 1,
      g: 0.92,
      b: 0.72,
      brightness: 1.0,
    });
  }
  let starCursor = 0;

  // -------------------------------------------------------------------------
  // 3. Khói tro toon viền cam/vàng rực tự tách khỏi nền tối (NormalBlending, 1 draw call)
  // -------------------------------------------------------------------------
  const smokeGeo = new THREE.IcosahedronGeometry(0.58, 0);
  const smokeMat = createEmberSmokeMaterial(sharedUniforms);
  const smokeIM = new THREE.InstancedMesh(smokeGeo, smokeMat, MAX_SMOKE);
  smokeIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  smokeIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SMOKE * 3), 3);
  smokeIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
  smokeIM.frustumCulled = false;
  smokeIM.count = 0;
  smokeIM.renderOrder = 2;
  scene.add(smokeIM);

  const smokes = [];
  for (let i = 0; i < MAX_SMOKE; i++) {
    smokes.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      drag: 3.2,
      lift: 0.8,
      startSize: 0.16,
      endSize: 0.56,
      spin: 2.0,
      age: 0,
      life: 0.7,
      opacity: 0.85,
      r: 0.45,
      g: 0.32,
      b: 0.65,
    });
  }
  let smokeCursor = 0;

  // -------------------------------------------------------------------------
  // 4. Mảnh vỡ toon cứng: đá đập đất, mảnh phù văn, mảnh hắc diện thạch (1 draw call)
  // -------------------------------------------------------------------------
  const shardGeo = new THREE.OctahedronGeometry(0.5, 0);
  const shardMat = createToonShardMaterial(sharedUniforms);
  const shardIM = new THREE.InstancedMesh(shardGeo, shardMat, MAX_SHARDS);
  shardIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shardIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SHARDS * 3), 3);
  shardIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
  shardIM.frustumCulled = false;
  shardIM.count = 0;
  shardIM.renderOrder = 2;
  scene.add(shardIM);

  const shards = [];
  for (let i = 0; i < MAX_SHARDS; i++) {
    shards.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      gravity: 15.0,
      drag: 0.6,
      bounce: 0.36,
      sx: 0.14,
      sy: 0.22,
      sz: 0.12,
      dustOnBounce: false,
      age: 0,
      life: 1.0,
      r: 0.55,
      g: 0.45,
      b: 0.75,
    });
  }
  let shardCursor = 0;

  // -------------------------------------------------------------------------
  // 5. Quả cầu & giọt bóng tối lõi đen viền sáng (NormalBlending, 1 draw call)
  // -------------------------------------------------------------------------
  const orbGeo = new THREE.IcosahedronGeometry(0.5, 1);
  const orbMat = createVoidOrbMaterial();
  const orbIM = new THREE.InstancedMesh(orbGeo, orbMat, MAX_ORBS);
  orbIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  orbIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_ORBS * 3), 3);
  orbIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
  orbIM.frustumCulled = false;
  orbIM.count = 0;
  orbIM.renderOrder = 3;
  scene.add(orbIM);

  const orbs = [];
  for (let i = 0; i < MAX_ORBS; i++) {
    orbs.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 11.0,
      drag: 1.4,
      bounce: 0.22,
      startSize: 0.16,
      endSize: 0.16,
      collapse: false, // true = phồng nhanh rồi sụp gọn như quả cầu nổ bóng tối dark-explosion
      age: 0,
      life: 0.45,
      r: 0.75,
      g: 0.35,
      b: 1.0,
    });
  }
  let orbCursor = 0;

  // -------------------------------------------------------------------------
  // 6. Pool vòng sóng mặt đất / không gian (tối đa 20 vòng, ẩn khi rảnh = 0 draw call)
  // -------------------------------------------------------------------------
  const ringGeo = new THREE.RingGeometry(0.74, 1.0, 36);
  const ringPool = [];
  const activeRings = [];
  for (let i = 0; i < MAX_RINGS; i++) {
    const mat = createBurstRingMaterial(0xffc966);
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.renderOrder = 2;
    scene.add(mesh);
    ringPool.push({
      mesh,
      mat,
      age: 0,
      duration: 0.3,
      startR: 0.2,
      endR: 1.5,
      opacity: 0.9,
      delay: 0,
    });
  }

  // -------------------------------------------------------------------------
  // 7. Pool vầng loé sáng trên sàn (dùng cho trúng nặng, quái chết, nổ, đập đất — 0 draw call khi rảnh)
  // -------------------------------------------------------------------------
  const flashPlaneGeo = new THREE.PlaneGeometry(2, 2);
  const floorFlashPool = [];
  const activeFloorFlashes = [];
  for (let i = 0; i < MAX_FLOOR_FLASHES; i++) {
    const mat = createFloorFlashMaterial(0xffb84d);
    const mesh = new THREE.Mesh(flashPlaneGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.042;
    mesh.visible = false;
    mesh.renderOrder = 2;
    scene.add(mesh);
    floorFlashPool.push({
      mesh,
      mat,
      age: 0,
      duration: 0.24,
      startR: 0.4,
      endR: 2.0,
      opacity: 0.9,
    });
  }

  // -------------------------------------------------------------------------
  // Các hàm sinh hạt O(1) không cấp phát bộ nhớ
  // -------------------------------------------------------------------------
  function spawnStreak(
    x,
    y,
    z,
    vx,
    vy,
    vz,
    hexColor,
    life,
    width = 0.055,
    length = 0.22,
    gravity = 9.0,
    drag = 1.6,
    bounce = 0.35,
    brightness = 1.0,
    homing = 0,
    homeDelay = 0,
    homeAccel = 26,
    popKind = 0,
  ) {
    const s = streaks[streakCursor];
    streakCursor = (streakCursor + 1) % MAX_STREAKS;
    tmpColor.setHex(hexColor);
    s.active = true;
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.gravity = gravity;
    s.drag = drag;
    s.bounce = bounce;
    s.width = width;
    s.length = length;
    s.stretch = 0.055;
    s.age = 0;
    s.life = life;
    s.r = tmpColor.r;
    s.g = tmpColor.g;
    s.b = tmpColor.b;
    s.brightness = brightness;
    s.homing = homing;
    s.homeDelay = homeDelay;
    s.homeAccel = homeAccel;
    s.popKind = popKind;
  }

  function spawnStar(
    x,
    y,
    z,
    hexColor,
    size,
    life,
    vx = 0,
    vy = 0,
    vz = 0,
    brightness = 1.15,
    peakScale = 1.25,
    twinkle = 0,
  ) {
    const st = stars[starCursor];
    starCursor = (starCursor + 1) % MAX_STARS;
    tmpColor.setHex(hexColor);
    st.active = true;
    st.x = x;
    st.y = y;
    st.z = z;
    st.vx = vx;
    st.vy = vy;
    st.vz = vz;
    st.drag = 2.6;
    st.size = size;
    st.peakScale = peakScale;
    st.age = 0;
    st.life = life;
    st.twinkle = twinkle;
    st.phase = rand() * Math.PI * 2;
    st.r = tmpColor.r;
    st.g = tmpColor.g;
    st.b = tmpColor.b;
    st.brightness = brightness;
  }

  function spawnSmoke(
    x,
    y,
    z,
    vx,
    vy,
    vz,
    hexColor,
    startSize,
    endSize,
    life,
    drag = 3.2,
    lift = 0.9,
    opacity = 0.82,
  ) {
    const p = smokes[smokeCursor];
    smokeCursor = (smokeCursor + 1) % MAX_SMOKE;
    tmpColor.setHex(hexColor);
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.drag = drag;
    p.lift = lift;
    p.startSize = startSize;
    p.endSize = endSize;
    p.spin = (rand() - 0.5) * 6.0;
    p.age = 0;
    p.life = life;
    p.opacity = opacity;
    // Chuẩn hoá màu sắc về đỉnh 1.0 vì shader khói đọc max(vColor) làm độ trong suốt (fade).
    const maxC = Math.max(0.001, tmpColor.r, tmpColor.g, tmpColor.b);
    p.r = tmpColor.r / maxC;
    p.g = tmpColor.g / maxC;
    p.b = tmpColor.b / maxC;
  }

  function spawnShard(
    x,
    y,
    z,
    vx,
    vy,
    vz,
    hexColor,
    sx,
    sy,
    sz,
    life,
    gravity = 15.0,
    drag = 0.6,
    bounce = 0.36,
    dustOnBounce = false,
  ) {
    const sh = shards[shardCursor];
    shardCursor = (shardCursor + 1) % MAX_SHARDS;
    tmpColor.setHex(hexColor);
    sh.active = true;
    sh.x = x;
    sh.y = y;
    sh.z = z;
    sh.vx = vx;
    sh.vy = vy;
    sh.vz = vz;
    sh.rx = rand() * Math.PI * 2;
    sh.ry = rand() * Math.PI * 2;
    sh.rz = rand() * Math.PI * 2;
    sh.vrx = range(-14, 14);
    sh.vry = range(-14, 14);
    sh.vrz = range(-12, 12);
    sh.gravity = gravity;
    sh.drag = drag;
    sh.bounce = bounce;
    sh.sx = sx;
    sh.sy = sy;
    sh.sz = sz;
    sh.dustOnBounce = dustOnBounce;
    sh.age = 0;
    sh.life = life;
    sh.r = tmpColor.r;
    sh.g = tmpColor.g;
    sh.b = tmpColor.b;
  }

  function spawnOrb(
    x,
    y,
    z,
    vx,
    vy,
    vz,
    hexColor,
    startSize,
    endSize,
    life,
    gravity = 11.0,
    drag = 1.4,
    bounce = 0.22,
    collapse = false,
  ) {
    const o = orbs[orbCursor];
    orbCursor = (orbCursor + 1) % MAX_ORBS;
    tmpColor.setHex(hexColor);
    o.active = true;
    o.x = x;
    o.y = y;
    o.z = z;
    o.vx = vx;
    o.vy = vy;
    o.vz = vz;
    o.gravity = gravity;
    o.drag = drag;
    o.bounce = bounce;
    o.startSize = startSize;
    o.endSize = endSize;
    o.collapse = collapse;
    o.age = 0;
    o.life = life;
    // Chuẩn hoá màu viền về đỉnh 1.0 để shader void-orb dùng max(vColor) làm alpha chính xác.
    const maxC = Math.max(0.001, tmpColor.r, tmpColor.g, tmpColor.b);
    o.r = tmpColor.r / maxC;
    o.g = tmpColor.g / maxC;
    o.b = tmpColor.b / maxC;
  }

  function spawnRing(x, y, z, startR, endR, duration, hexColor, opacity = 0.92, delay = 0) {
    let slot = null;
    for (let i = 0; i < MAX_RINGS; i++) {
      if (!ringPool[i].mesh.visible && activeRings.indexOf(ringPool[i]) === -1) {
        slot = ringPool[i];
        break;
      }
    }
    if (!slot) {
      slot = activeRings.shift() || ringPool[0];
    }
    slot.age = -delay;
    slot.delay = delay;
    slot.duration = Math.max(0.08, duration);
    slot.startR = startR;
    slot.endR = endR;
    slot.opacity = opacity;
    slot.mat.uniforms.uColor.value.setHex(hexColor);
    slot.mat.uniforms.uOpacity.value = delay > 0 ? 0 : opacity;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.set(startR, startR, 1);
    slot.mesh.visible = delay <= 0;
    activeRings.push(slot);
  }

  function spawnFloorFlash(x, z, startR, endR, duration, hexColor, opacity = 0.88) {
    let slot = null;
    for (let i = 0; i < MAX_FLOOR_FLASHES; i++) {
      if (!floorFlashPool[i].mesh.visible && activeFloorFlashes.indexOf(floorFlashPool[i]) === -1) {
        slot = floorFlashPool[i];
        break;
      }
    }
    if (!slot) {
      slot = activeFloorFlashes.shift() || floorFlashPool[0];
    }
    slot.age = 0;
    slot.duration = Math.max(0.08, duration);
    slot.startR = startR;
    slot.endR = endR;
    slot.opacity = opacity;
    slot.mat.uniforms.uColor.value.setHex(hexColor);
    slot.mat.uniforms.uOpacity.value = opacity;
    slot.mesh.position.set(x, 0.042, z);
    slot.mesh.scale.set(startR, startR, 1);
    slot.mesh.visible = true;
    activeFloorFlashes.push(slot);
  }

  /**
   * Cập nhật toàn bộ các pool hạt. Khi simDt === 0 (state.hitStop > 0), mọi hạt tự đóng băng tại chỗ!
   * @param {number} simDt
   * @param {THREE.Vector3} playerLanternPos
   * @param {{ active: boolean, x: number, y: number, z: number }} bossHollow
   * @param {number} dimFactor
   */
  function update(simDt, playerLanternPos, bossHollow, dimFactor = 1.0) {
    const frozen = simDt <= 0;

    // 1. Cập nhật vòng sóng nở rộng.
    for (let i = activeRings.length - 1; i >= 0; i--) {
      const r = activeRings[i];
      if (!frozen) r.age += simDt;
      if (r.age < 0) {
        r.mesh.visible = false;
        continue;
      }
      const u = r.age / r.duration;
      if (u >= 1) {
        r.mesh.visible = false;
        r.mat.uniforms.uOpacity.value = 0;
        activeRings.splice(i, 1);
        continue;
      }
      r.mesh.visible = true;
      const eased = 1 - (1 - u) * (1 - u) * (1 - u);
      const rad = r.startR + (r.endR - r.startR) * eased;
      r.mesh.scale.set(rad, rad, 1);
      r.mat.uniforms.uOpacity.value = r.opacity * (1 - u) * dimFactor;
    }

    // 1b. Cập nhật vầng loé sáng trên sàn (trúng nặng, quái chết, nổ).
    for (let i = activeFloorFlashes.length - 1; i >= 0; i--) {
      const fl = activeFloorFlashes[i];
      if (!frozen) fl.age += simDt;
      const u = fl.age / fl.duration;
      if (u >= 1) {
        fl.mesh.visible = false;
        fl.mat.uniforms.uOpacity.value = 0;
        activeFloorFlashes.splice(i, 1);
        continue;
      }
      const easeOut = 1 - (1 - u) * (1 - u) * (1 - u);
      const rad = fl.startR + (fl.endR - fl.startR) * easeOut;
      fl.mesh.scale.set(rad, rad, 1);
      fl.mat.uniforms.uOpacity.value = fl.opacity * (1 - u) * (1 - u * 0.35) * dimFactor;
    }

    // 2. Cập nhật tia lửa & hạt dẫn hướng (streakIM).
    let liveStreaks = 0;
    for (let i = 0; i < MAX_STREAKS; i++) {
      const s = streaks[i];
      if (!s.active) continue;

      if (!frozen) {
        s.age += simDt;
        if (s.age >= s.life) {
          s.active = false;
          continue;
        }

        if (s.homing > 0 && s.age >= s.homeDelay) {
          const tx = s.homing === 1 ? playerLanternPos.x : bossHollow.x;
          const ty = s.homing === 1 ? playerLanternPos.y : bossHollow.y;
          const tz = s.homing === 1 ? playerLanternPos.z : bossHollow.z;
          const dx = tx - s.x;
          const dy = ty - s.y;
          const dz = tz - s.z;
          const dist = Math.hypot(dx, dy, dz);
          if (dist < 0.34) {
            s.active = false;
            // Loé thu thập rõ ràng khi hạt Tro chạm đèn lồng (collect-burst) hoặc ánh sáng chạm hốc Boss!
            if (s.popKind === 1) {
              spawnStar(tx, ty, tz, 0xffe896, 0.92, 0.22, 0, 0.35, 0, 1.65, 1.35, 0);
              spawnRing(tx, 0.05, tz, 0.16, 0.88, 0.24, 0xffd066, 0.72, 0);
            } else if (s.popKind === 2) {
              spawnStar(tx, ty, tz, 0xd49eff, 0.88, 0.20, 0, 0.1, 0, 1.55, 1.3, 0);
            }
            continue;
          }
          const ramp = Math.min(1.0, (s.age - s.homeDelay) * 4.0);
          const pull = s.homeAccel * (0.45 + 0.85 * ramp);
          const invD = 1 / Math.max(0.05, dist);
          s.vx += dx * invD * pull * simDt;
          s.vy += dy * invD * pull * simDt;
          s.vz += dz * invD * pull * simDt;
          const hDrag = Math.exp(-2.8 * simDt);
          s.vx *= hDrag;
          s.vy *= hDrag;
          s.vz *= hDrag;
        } else {
          const dFactor = Math.exp(-s.drag * simDt);
          s.vx *= dFactor;
          s.vz *= dFactor;
          s.vy = s.vy * dFactor - s.gravity * simDt;
        }

        s.x += s.vx * simDt;
        s.y += s.vy * simDt;
        s.z += s.vz * simDt;

        if (s.homing === 0 && s.y < 0.04) {
          s.y = 0.04;
          if (s.vy < -0.5) {
            s.vy *= -s.bounce;
            s.vx *= 0.68;
            s.vz *= 0.68;
          } else {
            s.vy = 0;
          }
        }
      }

      const lifeRatio = Math.max(0, 1 - s.age / s.life);
      const speed = Math.hypot(s.vx, s.vy, s.vz);
      tmpPos.set(s.x, s.y, s.z);
      if (speed > 0.08) {
        tmpDir.set(s.vx / speed, s.vy / speed, s.vz / speed);
        tmpQuat.setFromUnitVectors(FWD_AXIS, tmpDir);
      } else {
        tmpQuat.identity();
      }
      const w = s.width * (0.4 + 0.6 * lifeRatio);
      const len = (s.length + speed * s.stretch) * (0.35 + 0.65 * lifeRatio);
      tmpScale.set(w, w, len);
      tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
      streakIM.setMatrixAt(liveStreaks, tmpMat4);

      const lum = s.brightness * Math.min(1.0, lifeRatio * 1.45) * dimFactor;
      tmpColor.setRGB(s.r * lum, s.g * lum, s.b * lum);
      streakIM.setColorAt(liveStreaks, tmpColor);
      liveStreaks++;
    }
    streakIM.count = liveStreaks;
    streakIM.visible = liveStreaks > 0;
    if (liveStreaks > 0) {
      streakIM.instanceMatrix.needsUpdate = true;
      if (streakIM.instanceColor) streakIM.instanceColor.needsUpdate = true;
    }

    // 3. Cập nhật sao loé 4 cánh (starIM).
    let liveStars = 0;
    for (let i = 0; i < MAX_STARS; i++) {
      const st = stars[i];
      if (!st.active) continue;
      if (!frozen) {
        st.age += simDt;
        if (st.age >= st.life) {
          st.active = false;
          continue;
        }
        const dFactor = Math.exp(-st.drag * simDt);
        st.vx *= dFactor;
        st.vy *= dFactor;
        st.vz *= dFactor;
        st.x += st.vx * simDt;
        st.y += st.vy * simDt;
        st.z += st.vz * simDt;
      }
      const u = st.age / st.life;
      // Nở vọt tức thì trong 16% đầu rồi rút mượt về 0: rõ mắt >= 0,12 s nhưng không che thân quái quá 0,1 s.
      const pop =
        u < 0.16
          ? 0.62 + (st.peakScale - 0.62) * (u / 0.16)
          : st.peakScale * (1 - (u - 0.16) / 0.84);
      const tw = st.twinkle > 0 ? 0.68 + 0.32 * Math.sin(st.age * st.twinkle + st.phase) : 1.0;
      const curSize = Math.max(0.01, st.size * pop * tw);
      tmpPos.set(st.x, st.y, st.z);
      tmpQuat.identity();
      tmpScale.set(curSize, curSize, 1);
      tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
      starIM.setMatrixAt(liveStars, tmpMat4);

      const lum = st.brightness * (1 - u) * (1 - u * 0.45) * tw * dimFactor;
      tmpColor.setRGB(st.r * lum, st.g * lum, st.b * lum);
      starIM.setColorAt(liveStars, tmpColor);
      liveStars++;
    }
    starIM.count = liveStars;
    starIM.visible = liveStars > 0;
    if (liveStars > 0) {
      starIM.instanceMatrix.needsUpdate = true;
      if (starIM.instanceColor) starIM.instanceColor.needsUpdate = true;
    }

    // 4. Cập nhật khói toon & bụi đá (smokeIM).
    let liveSmokes = 0;
    for (let i = 0; i < MAX_SMOKE; i++) {
      const p = smokes[i];
      if (!p.active) continue;
      if (!frozen) {
        p.age += simDt;
        if (p.age >= p.life) {
          p.active = false;
          continue;
        }
        const dragF = Math.exp(-p.drag * simDt);
        p.vx *= dragF;
        p.vz *= dragF;
        p.vy = p.vy * Math.exp(-p.drag * 0.45 * simDt) + p.lift * simDt;
        p.x += p.vx * simDt + Math.sin(p.age * 6.5 + i) * 0.16 * simDt;
        p.y = Math.max(0.08, p.y + p.vy * simDt);
        p.z += p.vz * simDt;
      }
      const prog = p.age / p.life;
      const grow = 1 - (1 - prog) * (1 - prog);
      const curSize = p.startSize + (p.endSize - p.startSize) * grow;
      const fade = Math.sin(Math.min(1, prog * 4.0) * (Math.PI * 0.5)) * (1 - prog) * p.opacity * dimFactor;
      tmpPos.set(p.x, p.y, p.z);
      tmpEuler.set(p.age * p.spin, p.age * p.spin * 0.72, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(curSize, curSize * 0.86, curSize);
      tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
      smokeIM.setMatrixAt(liveSmokes, tmpMat4);

      tmpColor.setRGB(p.r * fade, p.g * fade, p.b * fade);
      smokeIM.setColorAt(liveSmokes, tmpColor);
      liveSmokes++;
    }
    smokeIM.count = liveSmokes;
    smokeIM.visible = liveSmokes > 0;
    if (liveSmokes > 0) {
      smokeIM.instanceMatrix.needsUpdate = true;
      if (smokeIM.instanceColor) smokeIM.instanceColor.needsUpdate = true;
    }

    // 5. Cập nhật mảnh vỡ toon nảy sàn (shardIM).
    let liveShards = 0;
    for (let i = 0; i < MAX_SHARDS; i++) {
      const sh = shards[i];
      if (!sh.active) continue;
      if (!frozen) {
        sh.age += simDt;
        if (sh.age >= sh.life) {
          sh.active = false;
          continue;
        }
        const dragF = Math.exp(-sh.drag * simDt);
        sh.vx *= dragF;
        sh.vz *= dragF;
        sh.vy -= sh.gravity * simDt;
        sh.x += sh.vx * simDt;
        sh.y += sh.vy * simDt;
        sh.z += sh.vz * simDt;
        sh.rx += sh.vrx * simDt;
        sh.ry += sh.vry * simDt;
        sh.rz += sh.vrz * simDt;

        if (sh.y < 0.06) {
          sh.y = 0.06;
          if (sh.vy < -2.4 && sh.dustOnBounce) {
            // Đá tảng nện xuống sàn tung cụm bụi nhỏ (phỏng theo nhịp ground-slam của pixelfx).
            spawnSmoke(
              sh.x,
              0.10,
              sh.z,
              range(-0.6, 0.6),
              range(0.35, 0.85),
              range(-0.6, 0.6),
              0x6d6185,
              0.10,
              0.30,
              0.38,
              4.2,
              0.4,
              0.55,
            );
            sh.dustOnBounce = false;
          }
          if (Math.abs(sh.vy) > 0.65) {
            sh.vy = -sh.vy * sh.bounce;
            sh.vx *= 0.62;
            sh.vz *= 0.62;
            sh.vrx *= 0.55;
            sh.vry *= 0.55;
            sh.vrz *= 0.55;
          } else {
            sh.vy = 0;
            sh.vx *= Math.exp(-8.0 * simDt);
            sh.vz *= Math.exp(-8.0 * simDt);
            sh.vrx *= 0.82;
            sh.vry *= 0.82;
            sh.vrz *= 0.82;
          }
        }
      }

      const u = sh.age / sh.life;
      const tail = u < 0.74 ? 0 : (u - 0.74) / 0.26;
      const shrink = Math.max(0.01, 1.0 - tail * tail);
      tmpPos.set(sh.x, sh.y, sh.z);
      tmpEuler.set(sh.rx, sh.ry, sh.rz);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(sh.sx * shrink, sh.sy * shrink, sh.sz * shrink);
      tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
      shardIM.setMatrixAt(liveShards, tmpMat4);

      tmpColor.setRGB(sh.r, sh.g, sh.b);
      shardIM.setColorAt(liveShards, tmpColor);
      liveShards++;
    }
    shardIM.count = liveShards;
    shardIM.visible = liveShards > 0;
    if (liveShards > 0) {
      shardIM.instanceMatrix.needsUpdate = true;
      if (shardIM.instanceColor) shardIM.instanceColor.needsUpdate = true;
    }

    // 6. Cập nhật quả cầu & giọt bóng tối lõi đen (orbIM).
    let liveOrbs = 0;
    for (let i = 0; i < MAX_ORBS; i++) {
      const o = orbs[i];
      if (!o.active) continue;
      if (!frozen) {
        o.age += simDt;
        if (o.age >= o.life) {
          o.active = false;
          continue;
        }
        if (!o.collapse) {
          const dragF = Math.exp(-o.drag * simDt);
          o.vx *= dragF;
          o.vz *= dragF;
          o.vy -= o.gravity * simDt;
          o.x += o.vx * simDt;
          o.y += o.vy * simDt;
          o.z += o.vz * simDt;
          if (o.y < 0.05) {
            o.y = 0.05;
            if (Math.abs(o.vy) > 0.5) {
              o.vy = -o.vy * o.bounce;
              o.vx *= 0.65;
              o.vz *= 0.65;
            } else {
              o.vy = 0;
            }
          }
        }
      }
      const u = o.age / o.life;
      let curSize;
      let alphaScale;
      if (o.collapse) {
        // Kiểu dark-explosion: bung vọt nhanh ở 24% đầu, giữ rực rồi sụp gọn về 0 ở 22% cuối.
        if (u < 0.24) {
          const k = u / 0.24;
          const overshoot = 1 + 0.18 * Math.sin(k * Math.PI);
          curSize = (o.startSize + (o.endSize - o.startSize) * (1 - (1 - k) * (1 - k))) * overshoot;
          alphaScale = 1.0;
        } else if (u < 0.78) {
          curSize = o.endSize * (1.0 + 0.04 * Math.sin(o.age * 28.0));
          alphaScale = 1.0;
        } else {
          const k = (u - 0.78) / 0.22;
          curSize = o.endSize * (1 - k * k);
          alphaScale = 1 - k;
        }
      } else {
        curSize = o.startSize + (o.endSize - o.startSize) * u;
        alphaScale = u < 0.65 ? 1.0 : (1 - u) / 0.35;
      }
      tmpPos.set(o.x, o.y, o.z);
      tmpEuler.set(o.age * 4.5, o.age * 3.2, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(Math.max(0.01, curSize), Math.max(0.01, curSize), Math.max(0.01, curSize));
      tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
      orbIM.setMatrixAt(liveOrbs, tmpMat4);

      const lum = Math.max(0.01, alphaScale * dimFactor);
      tmpColor.setRGB(o.r * lum, o.g * lum, o.b * lum);
      orbIM.setColorAt(liveOrbs, tmpColor);
      liveOrbs++;
    }
    orbIM.count = liveOrbs;
    orbIM.visible = liveOrbs > 0;
    if (liveOrbs > 0) {
      orbIM.instanceMatrix.needsUpdate = true;
      if (orbIM.instanceColor) orbIM.instanceColor.needsUpdate = true;
    }
  }

  function clear() {
    for (let i = 0; i < MAX_STREAKS; i++) streaks[i].active = false;
    for (let i = 0; i < MAX_STARS; i++) stars[i].active = false;
    for (let i = 0; i < MAX_SMOKE; i++) smokes[i].active = false;
    for (let i = 0; i < MAX_SHARDS; i++) shards[i].active = false;
    for (let i = 0; i < MAX_ORBS; i++) orbs[i].active = false;
    for (let i = 0; i < activeRings.length; i++) {
      activeRings[i].mesh.visible = false;
      activeRings[i].mat.uniforms.uOpacity.value = 0;
    }
    activeRings.length = 0;
    for (let i = 0; i < activeFloorFlashes.length; i++) {
      activeFloorFlashes[i].mesh.visible = false;
      activeFloorFlashes[i].mat.uniforms.uOpacity.value = 0;
    }
    activeFloorFlashes.length = 0;
    streakIM.count = 0;
    streakIM.visible = false;
    starIM.count = 0;
    starIM.visible = false;
    smokeIM.count = 0;
    smokeIM.visible = false;
    shardIM.count = 0;
    shardIM.visible = false;
    orbIM.count = 0;
    orbIM.visible = false;
  }

  return {
    rand,
    range,
    spawnStreak,
    spawnStar,
    spawnSmoke,
    spawnShard,
    spawnOrb,
    spawnRing,
    spawnFloorFlash,
    update,
    clear,
  };
}
