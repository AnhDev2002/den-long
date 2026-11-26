// Hệ thống vẽ quái, Thôn Đăng Ma (Boss), Trụ Hắc Ám, đạn, ô lửa, khói tan biến và hiệu ứng chiến đấu.
// Quy tắc bất biến: chỉ ĐỌC state và events, không bao giờ sửa state,
// tái sử dụng pool + InstancedMesh để không tạo rác (GC) trong vòng lặp vẽ.

import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  PALETTE,
  createToonLanternMaterial,
  createOutlineMaterial,
  attachOutline,
  createContactShadowMaterial,
  createBurstRingMaterial,
  createSelfLitMaterial,
  createBossShieldMaterial,
  createBossDrainMaterial,
  createBossWindupDiscMaterial,
  createDangerTelegraphMaterial,
  createEnergyBeamMaterial,
  createFireHazardMaterial,
  createSmokePuffMaterial,
} from './shaders/index.js';

// Khai báo tĩnh đường dẫn 5 model .glb nén Draco để Vite đóng gói chính xác khi npm run build.
const MODEL_URLS = Object.freeze({
  crawler: new URL('../../assets/models/enemies/crawler.glb', import.meta.url).href,
  spitter: new URL('../../assets/models/enemies/spitter.glb', import.meta.url).href,
  bomber: new URL('../../assets/models/enemies/bomber.glb', import.meta.url).href,
  boss: new URL('../../assets/models/enemies/boss.glb', import.meta.url).href,
  pillar: new URL('../../assets/models/enemies/pillar.glb', import.meta.url).href,
});

// Các clip chạy một lần (không lặp vòng).
const ONE_SHOT_CLIPS = new Set(['attack', 'shoot', 'hit', 'windup', 'slam', 'death', 'fuse']);

const SPAWN_DURATION = 0.6;
const MAX_SPARKS = 96;
const MAX_SMOKE = 96;
const MAX_ENEMY_PROJ = 64;
const MAX_PLAYER_PROJ = 32;
const MAX_WAVES = 16;
const MAX_BOMBER_RINGS = 8;
const MAX_SPAWN_RINGS = 10;
const MAX_BEAMS = 8;

const UP_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Khởi tạo bộ vẽ quái, đạn, ô lửa, khói chết và hiệu ứng sự kiện gắn vào scene của renderer.
 * @param {THREE.Scene} scene
 * @param {ReturnType<import('./shaders/index.js').createLanternUniforms>} sharedUniforms
 * @param {import('three/addons/loaders/GLTFLoader.js').GLTFLoader} gltfLoader
 * @param {(amp: number, duration: number) => void} [onCameraShake]
 */
export function createEnemyRenderer(scene, sharedUniforms, gltfLoader, onCameraShake) {
  // 1. Tập vật liệu dùng chung.
  const enemyOutlineMat = createOutlineMaterial({ width: 0.024, color: PALETTE.outline }, sharedUniforms);
  const bossOutlineMat = createOutlineMaterial({ width: 0.034, color: PALETTE.outline }, sharedUniforms);

  const bodyMats = {
    crawler: createToonLanternMaterial({ color: 0x3b2854, ambientOutside: 0.022, rimStrength: 0.85 }, sharedUniforms),
    spitter: createToonLanternMaterial({ color: 0x2c285c, ambientOutside: 0.022, rimStrength: 0.85 }, sharedUniforms),
    bomber: createToonLanternMaterial({ color: 0x4d2242, ambientOutside: 0.024, rimStrength: 0.88 }, sharedUniforms),
    boss: createToonLanternMaterial({ color: 0x281a3d, ambientOutside: 0.026, rimStrength: 0.92 }, sharedUniforms),
    pillar: createToonLanternMaterial({ color: 0x231b30, ambientOutside: 0.024, rimStrength: 0.78 }, sharedUniforms),
  };

  const accentMats = {
    crawler: createToonLanternMaterial({ color: 0x624185, ambientOutside: 0.026, rimStrength: 0.92 }, sharedUniforms),
    spitter: createToonLanternMaterial({ color: 0x56438c, ambientOutside: 0.026, rimStrength: 0.92 }, sharedUniforms),
    bomber: createToonLanternMaterial({ color: 0x7c3664, ambientOutside: 0.028, rimStrength: 0.95 }, sharedUniforms),
    boss: createToonLanternMaterial({ color: 0x55337a, ambientOutside: 0.030, rimStrength: 0.96 }, sharedUniforms),
    pillar: createToonLanternMaterial({ color: 0x483266, ambientOutside: 0.028, rimStrength: 0.85 }, sharedUniforms),
  };

  // Mắt xanh ngọc tự phát sáng trong bóng tối cho mọi quái.
  const cyanEyeMat = createSelfLitMaterial(
    { color: 0x5ff5e6, rimColor: 0x24b8d6, intensity: 1.65, pulseAmp: 0.07, pulseSpeed: 4.5 },
    sharedUniforms,
  );
  const enragedEyeMat = createSelfLitMaterial(
    { color: 0x7afff0, rimColor: 0xff4ad8, intensity: 2.05, pulseAmp: 0.16, pulseSpeed: 12.0 },
    sharedUniforms,
  );

  // Bạo Ảnh (bomber) khi châm ngòi (0,8 giây): nháy đỏ nhanh dần giữa trạng thái ủ đỏ và chớp đỏ trắng rực!
  const fuseEyeMat = createSelfLitMaterial(
    { color: 0xff2814, rimColor: 0xffe066, intensity: 2.45, pulseAmp: 0.12, pulseSpeed: 20.0 },
    sharedUniforms,
  );
  const fuseDimBodyMat = createToonLanternMaterial(
    { color: 0x691826, emissive: 0xcc1d10, emissiveIntensity: 0.35, ambientOutside: 0.04, rimStrength: 0.95 },
    sharedUniforms,
  );
  const fuseDimAccentMat = createToonLanternMaterial(
    { color: 0x992822, emissive: 0xff3b18, emissiveIntensity: 0.45, ambientOutside: 0.04, rimStrength: 0.95 },
    sharedUniforms,
  );
  const fuseStrobeMat = createSelfLitMaterial(
    { color: 0xff381e, rimColor: 0xffcc66, intensity: 2.25, pulseAmp: 0.0, pulseSpeed: 1.0 },
    sharedUniforms,
  );

  // Vật liệu nháy TRẮNG tinh rực rỡ khi mọi quái trúng đòn (hitTime > 0).
  const hitFlashMat = createSelfLitMaterial(
    { color: 0xffffff, rimColor: 0xffdfa0, intensity: 2.25, pulseAmp: 0.0, pulseSpeed: 1.0 },
    sharedUniforms,
  );

  const bossVoidMat = createSelfLitMaterial(
    { color: 0x030108, rimColor: 0x160829, intensity: 0.55, pulseAmp: 0.05, pulseSpeed: 3.0 },
    sharedUniforms,
  );
  const bossCoreShieldedMat = createSelfLitMaterial(
    { color: 0x9b5cff, rimColor: 0x4d2299, intensity: 1.35, pulseAmp: 0.15, pulseSpeed: 5.5 },
    sharedUniforms,
  );
  const bossCoreExposedMat = createSelfLitMaterial(
    { color: 0xfff3a8, rimColor: 0x5ff5e6, intensity: 2.45, pulseAmp: 0.25, pulseSpeed: 16.0 },
    sharedUniforms,
  );
  const pillarCoreMat = createSelfLitMaterial(
    { color: 0xc28aff, rimColor: 0x7b42f5, intensity: 1.85, pulseAmp: 0.12, pulseSpeed: 4.2 },
    sharedUniforms,
  );

  const contactShadowMat = createContactShadowMaterial(sharedUniforms);
  const shadowPlaneGeo = new THREE.PlaneGeometry(1, 1);
  const fallbackSphereGeo = new THREE.OctahedronGeometry(0.42, 1);
  const unitDiscGeo = new THREE.PlaneGeometry(2, 2);

  // 2. Nạp bất đồng bộ 5 file .glb nén Draco.
  const templates = Object.create(null);
  const rigPools = { crawler: [], spitter: [], bomber: [], boss: [], pillar: [] };
  const activeRigs = new Map();
  const dyingRigs = [];

  for (const [type, url] of Object.entries(MODEL_URLS)) {
    gltfLoader.load(
      url,
      (gltf) => {
        templates[type] = { scene: gltf.scene, animations: gltf.animations || [] };
        for (const rig of activeRigs.values()) {
          if (rig.type === type && !rig.modelLoaded) attachTemplateToRig(rig, templates[type]);
        }
        for (let i = 0; i < dyingRigs.length; i++) {
          const rig = dyingRigs[i];
          if (rig.type === type && !rig.modelLoaded) attachTemplateToRig(rig, templates[type]);
        }
        const pool = rigPools[type];
        for (let i = 0; i < pool.length; i++) {
          if (!pool[i].modelLoaded) attachTemplateToRig(pool[i], templates[type]);
        }
      },
      undefined,
      (err) => {
        console.error(`Không nạp được model quái ${type}:`, err);
      },
    );
  }

  // 3. Cụm hiệu ứng đặc trưng của Thôn Đăng Ma (Boss).
  const bossShieldMat = createBossShieldMaterial(sharedUniforms);
  const bossShieldMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), bossShieldMat);
  bossShieldMesh.visible = false;
  bossShieldMesh.renderOrder = 2;
  scene.add(bossShieldMesh);

  const bossDrainMat = createBossDrainMaterial(sharedUniforms);
  const bossDrainMesh = new THREE.Mesh(unitDiscGeo, bossDrainMat);
  bossDrainMesh.rotation.x = -Math.PI / 2;
  bossDrainMesh.visible = false;
  bossDrainMesh.renderOrder = 1;
  scene.add(bossDrainMesh);

  const bossWindupMat = createBossWindupDiscMaterial();
  const bossWindupMesh = new THREE.Mesh(unitDiscGeo, bossWindupMat);
  bossWindupMesh.rotation.x = -Math.PI / 2;
  bossWindupMesh.visible = false;
  bossWindupMesh.renderOrder = 4;
  scene.add(bossWindupMesh);

  const stunHaloGroup = new THREE.Group();
  stunHaloGroup.visible = false;
  const stunStarGeo = new THREE.OctahedronGeometry(0.14, 0);
  const stunStarMat = new THREE.MeshBasicMaterial({ color: 0xffe875 });
  const STUN_STAR_COUNT = 5;
  for (let i = 0; i < STUN_STAR_COUNT; i++) {
    const star = new THREE.Mesh(stunStarGeo, stunStarMat);
    const a = (i / STUN_STAR_COUNT) * Math.PI * 2;
    star.position.set(Math.cos(a) * 0.78, 0, Math.sin(a) * 0.78);
    star.scale.set(0.9, 1.35, 0.9);
    stunHaloGroup.add(star);
  }
  scene.add(stunHaloGroup);

  const exposedRingMat = createBurstRingMaterial(0x7affea);
  const exposedRingMesh = new THREE.Mesh(new THREE.RingGeometry(0.76, 1.0, 40), exposedRingMat);
  exposedRingMesh.rotation.x = -Math.PI / 2;
  exposedRingMesh.visible = false;
  exposedRingMesh.renderOrder = 1;
  scene.add(exposedRingMesh);

  const beamGeo = new THREE.CylinderGeometry(0.055, 0.085, 1, 6, 1, true);
  const pillarBeamMat = createEnergyBeamMaterial(0x884dff, 0xe4c7ff, sharedUniforms);
  const pillarBeams = [];
  for (let i = 0; i < MAX_BEAMS; i++) {
    const m = new THREE.Mesh(beamGeo, pillarBeamMat);
    m.visible = false;
    m.renderOrder = 2;
    scene.add(m);
    pillarBeams.push(m);
  }

  const siphonBeamMat = createEnergyBeamMaterial(0xffb84d, 0xa864ff, sharedUniforms);
  const siphonBeamMesh = new THREE.Mesh(beamGeo, siphonBeamMat);
  siphonBeamMesh.visible = false;
  siphonBeamMesh.renderOrder = 3;
  scene.add(siphonBeamMesh);

  const bomberRings = [];
  for (let i = 0; i < MAX_BOMBER_RINGS; i++) {
    const mat = createDangerTelegraphMaterial(sharedUniforms);
    const mesh = new THREE.Mesh(unitDiscGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
    bomberRings.push({ mesh, mat });
  }

  // Vòng ma trận dưới sàn khi đợt quái mới đang hiện hình (spawnTime > 0).
  const spawnRingGeo = new THREE.RingGeometry(0.68, 1.0, 28);
  const spawnRings = [];
  for (let i = 0; i < MAX_SPAWN_RINGS; i++) {
    const mat = createBurstRingMaterial(0x9b5cff);
    const mesh = new THREE.Mesh(spawnRingGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
    spawnRings.push({ mesh, mat });
  }

  // 4. Đạn bằng InstancedMesh (tối đa 3 draw call).
  const enemyBoltCoreGeo = new THREE.OctahedronGeometry(0.62, 1);
  const enemyBoltHaloGeo = new THREE.IcosahedronGeometry(1.12, 1);
  const enemyBoltCoreMat = new THREE.MeshBasicMaterial({ color: 0xe6d4ff });
  const enemyBoltHaloMat = new THREE.MeshBasicMaterial({
    color: 0x9b5cff,
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const enemyProjCoreIM = new THREE.InstancedMesh(enemyBoltCoreGeo, enemyBoltCoreMat, MAX_ENEMY_PROJ);
  const enemyProjHaloIM = new THREE.InstancedMesh(enemyBoltHaloGeo, enemyBoltHaloMat, MAX_ENEMY_PROJ);
  enemyProjCoreIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  enemyProjHaloIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  enemyProjCoreIM.frustumCulled = false;
  enemyProjHaloIM.frustumCulled = false;
  enemyProjCoreIM.count = 0;
  enemyProjHaloIM.count = 0;
  enemyProjHaloIM.renderOrder = 2;
  scene.add(enemyProjCoreIM);
  scene.add(enemyProjHaloIM);

  const playerBoltGeo = new THREE.ConeGeometry(0.55, 2.4, 6);
  playerBoltGeo.rotateX(Math.PI / 2);
  const playerBoltMat = new THREE.MeshBasicMaterial({
    color: 0xffd470,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const playerProjIM = new THREE.InstancedMesh(playerBoltGeo, playerBoltMat, MAX_PLAYER_PROJ);
  playerProjIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  playerProjIM.frustumCulled = false;
  playerProjIM.count = 0;
  playerProjIM.renderOrder = 2;
  scene.add(playerProjIM);

  // 5. Ô lửa Lướt Cháy (state.hazards).
  const activeHazards = new Map();
  const hazardPool = [];

  // 6. Sóng xung kích + Hạt tia lửa (1 draw call) + Đám khói tan biến khi quái chết (1 draw call).
  const waveGeo = new THREE.RingGeometry(0.72, 1.0, 44);
  const wavePool = [];
  const activeWaves = [];
  for (let i = 0; i < MAX_WAVES; i++) {
    const mat = createBurstRingMaterial(0xffffff);
    const mesh = new THREE.Mesh(waveGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.renderOrder = 2;
    scene.add(mesh);
    wavePool.push({ mesh, mat, age: 0, duration: 0.4, startR: 0.2, endR: 2.0, y: 0.08 });
  }

  const sparkGeo = new THREE.OctahedronGeometry(1, 0);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkIM = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
  sparkIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  sparkIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPARKS * 3), 3);
  sparkIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
  sparkIM.frustumCulled = false;
  sparkIM.count = 0;
  sparkIM.renderOrder = 3;
  scene.add(sparkIM);

  const sparks = [];
  for (let i = 0; i < MAX_SPARKS; i++) {
    sparks.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 9.0,
      size: 0.1,
      age: 0,
      life: 0.4,
      r: 1,
      g: 1,
      b: 1,
    });
  }
  let sparkCursor = 0;

  // Hệ thống khói tan biến (InstancedMesh duy nhất 1 draw call cho toàn bộ khói chết của quái!).
  const smokeGeo = new THREE.IcosahedronGeometry(1, 1);
  const smokeMat = createSmokePuffMaterial(sharedUniforms);
  const smokeIM = new THREE.InstancedMesh(smokeGeo, smokeMat, MAX_SMOKE);
  smokeIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  smokeIM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SMOKE * 3), 3);
  smokeIM.instanceColor.setUsage(THREE.DynamicDrawUsage);
  smokeIM.frustumCulled = false;
  smokeIM.count = 0;
  smokeIM.renderOrder = 2;
  scene.add(smokeIM);

  const smokePuffs = [];
  for (let i = 0; i < MAX_SMOKE; i++) {
    smokePuffs.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      startSize: 0.2,
      endSize: 0.65,
      age: 0,
      life: 0.55,
      spin: 0,
      r: 0.55,
      g: 0.38,
      b: 0.85,
    });
  }
  let smokeCursor = 0;

  // Biến tạm dùng lại để không tạo rác mỗi khung hình.
  const tmpMat4 = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpPosB = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpScale = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  let syncStamp = 0;
  let shieldHitPulse = 0;
  let bossWindupBlinkPhase = 0;
  let bossIsWindingUp = false;
  let bossDefeatedFlag = false;
  let lastStateRef = null;
  let rngState = 0x9e3779b9;

  function fastRand() {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  }

  function attachTemplateToRig(rig, tpl) {
    if (rig.modelLoaded) return;
    if (rig.fallbackMesh) {
      rig.visualPivot.remove(rig.fallbackMesh);
      rig.fallbackMesh = null;
    }

    const modelRoot = rig.type === 'pillar' ? tpl.scene.clone(true) : SkeletonUtils.clone(tpl.scene);
    const meshes = [];
    modelRoot.traverse((node) => {
      if (node.isMesh) meshes.push(node);
    });

    const outlineMat = rig.type === 'boss' ? bossOutlineMat : enemyOutlineMat;
    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i];
      mesh.frustumCulled = false;
      const name = mesh.name || '';

      if (name.includes('Eyes')) {
        mesh.material = cyanEyeMat;
        mesh.renderOrder = 1;
        rig.eyeMeshes.push(mesh);
      } else if (name.includes('Void')) {
        mesh.material = bossVoidMat;
        rig.voidMeshes.push(mesh);
      } else if (name.includes('Core') || name.includes('Runes')) {
        const coreMat = rig.type === 'boss' ? bossCoreShieldedMat : pillarCoreMat;
        mesh.material = coreMat;
        mesh.renderOrder = 1;
        rig.coreMeshes.push(mesh);
        if (name.includes('Pillar_Core')) {
          rig.floatingCore = mesh;
          rig.floatingCoreBaseY = mesh.position.y;
        }
      } else if (name.includes('Accent')) {
        const base = accentMats[rig.type] || accentMats.crawler;
        mesh.material = base;
        mesh.userData.baseMat = base;
        mesh.userData.isAccent = true;
        attachOutline(mesh, outlineMat);
        rig.litMeshes.push(mesh);
      } else {
        const base = bodyMats[rig.type] || bodyMats.crawler;
        mesh.material = base;
        mesh.userData.baseMat = base;
        mesh.userData.isAccent = false;
        attachOutline(mesh, outlineMat);
        rig.litMeshes.push(mesh);
      }
    }

    rig.visualPivot.add(modelRoot);
    rig.modelRoot = modelRoot;

    if (tpl.animations.length > 0) {
      const mixer = new THREE.AnimationMixer(modelRoot);
      for (let i = 0; i < tpl.animations.length; i++) {
        const clip = tpl.animations[i];
        const action = mixer.clipAction(clip);
        if (ONE_SHOT_CLIPS.has(clip.name)) {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        } else {
          action.setLoop(THREE.LoopRepeat, Infinity);
        }
        rig.actions[clip.name] = action;
        rig.clipDurations[clip.name] = clip.duration;
      }
      rig.mixer = mixer;
    }

    rig.modelLoaded = true;
  }

  function createRig(type) {
    const group = new THREE.Group();
    const visualPivot = new THREE.Group();
    group.add(visualPivot);

    const shadowSize = type === 'boss' ? 3.1 : type === 'pillar' ? 1.45 : 1.05;
    const shadowMesh = new THREE.Mesh(shadowPlaneGeo, contactShadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.014;
    shadowMesh.scale.set(shadowSize, shadowSize, 1);
    group.add(shadowMesh);

    const rig = {
      type,
      group,
      visualPivot,
      shadowMesh,
      fallbackMesh: null,
      modelRoot: null,
      modelLoaded: false,
      litMeshes: [],
      eyeMeshes: [],
      coreMeshes: [],
      voidMeshes: [],
      floatingCore: null,
      floatingCoreBaseY: 2.17,
      mixer: null,
      actions: Object.create(null),
      clipDurations: Object.create(null),
      currentClip: null,
      attackTimer: 0,
      shootTimer: 0,
      hitTimer: 0,
      hitRecoilTimer: 0,
      slamTimer: 0,
      fuseBlinkPhase: 0,
      pendingAttack: false,
      pendingShoot: false,
      pendingHit: false,
      pendingSlam: false,
      deathTimer: 0,
      deathDuration: 0.52,
      smokeEmitTimer: 0,
      lastSeenStamp: 0,
      visualState: 0, // 0 = thường, 1 = nháy trắng trúng đòn, 2 = ủ đỏ châm ngòi, 3 = chớp đỏ rực châm ngòi
    };

    if (templates[type]) {
      attachTemplateToRig(rig, templates[type]);
    } else {
      const fb = new THREE.Mesh(fallbackSphereGeo, bodyMats[type] || bodyMats.crawler);
      const s = type === 'boss' ? 2.6 : type === 'pillar' ? 1.4 : 0.9;
      fb.scale.set(s, type === 'pillar' ? 2.4 : s, s);
      fb.position.y = s * 0.5;
      visualPivot.add(fb);
      rig.fallbackMesh = fb;
    }

    scene.add(group);
    return rig;
  }

  function acquireRig(type) {
    const pool = rigPools[type] || rigPools.crawler;
    const rig = pool.length > 0 ? pool.pop() : createRig(type);
    rig.group.visible = true;
    rig.group.scale.set(1, 1, 1);
    rig.visualPivot.position.set(0, 0, 0);
    rig.visualPivot.rotation.set(0, 0, 0);
    rig.visualPivot.scale.set(1, 1, 1);
    rig.shadowMesh.visible = true;
    rig.attackTimer = 0;
    rig.shootTimer = 0;
    rig.hitTimer = 0;
    rig.hitRecoilTimer = 0;
    rig.slamTimer = 0;
    rig.fuseBlinkPhase = 0;
    rig.pendingAttack = false;
    rig.pendingShoot = false;
    rig.pendingHit = false;
    rig.pendingSlam = false;
    rig.currentClip = null;
    restoreRigMaterials(rig, 0, false, false);
    if (rig.mixer) rig.mixer.stopAllAction();
    return rig;
  }

  function releaseRig(rig) {
    rig.group.visible = false;
    if (rig.mixer) rig.mixer.stopAllAction();
    rig.currentClip = null;
    const pool = rigPools[rig.type];
    if (pool) pool.push(rig);
  }

  function restoreRigMaterials(rig, mode, bossExposed, bossEnraged) {
    if (rig.visualState !== mode) {
      rig.visualState = mode;
      for (let i = 0; i < rig.litMeshes.length; i++) {
        const m = rig.litMeshes[i];
        if (mode === 1) {
          m.material = hitFlashMat;
        } else if (mode === 2) {
          m.material = m.userData.isAccent ? fuseDimAccentMat : fuseDimBodyMat;
        } else if (mode === 3) {
          m.material = fuseStrobeMat;
        } else {
          m.material = m.userData.baseMat;
        }
      }
    }

    const isFusing = mode === 2 || mode === 3;
    const targetEyeMat =
      isFusing ? fuseEyeMat : rig.type === 'boss' && bossEnraged ? enragedEyeMat : cyanEyeMat;
    for (let i = 0; i < rig.eyeMeshes.length; i++) {
      if (rig.eyeMeshes[i].material !== targetEyeMat) {
        rig.eyeMeshes[i].material = targetEyeMat;
      }
    }

    if (rig.type === 'boss') {
      const targetCore = mode === 1 ? hitFlashMat : bossExposed ? bossCoreExposedMat : bossCoreShieldedMat;
      for (let i = 0; i < rig.coreMeshes.length; i++) {
        if (rig.coreMeshes[i].material !== targetCore) {
          rig.coreMeshes[i].material = targetCore;
        }
      }
    } else if (rig.type === 'pillar') {
      const targetCore = mode === 1 ? hitFlashMat : pillarCoreMat;
      for (let i = 0; i < rig.coreMeshes.length; i++) {
        if (rig.coreMeshes[i].material !== targetCore) {
          rig.coreMeshes[i].material = targetCore;
        }
      }
    }
  }

  function playRigClip(rig, clipName, fadeDuration, forceRestart, timeScale = 1.0) {
    if (!rig.mixer) return;
    const next = rig.actions[clipName];
    if (!next) return;
    next.timeScale = timeScale;

    if (rig.currentClip === clipName && !forceRestart) return;

    const prev = rig.currentClip ? rig.actions[rig.currentClip] : null;
    if (prev && prev !== next) {
      prev.fadeOut(fadeDuration);
    }
    next.enabled = true;
    next.setEffectiveWeight(1);
    if (forceRestart || rig.currentClip !== clipName) {
      next.reset();
    }
    if (fadeDuration > 0 && prev && prev !== next) {
      next.fadeIn(fadeDuration);
    }
    next.play();
    rig.currentClip = clipName;
  }

  function spawnWave(x, y, z, startR, endR, duration, hexColor) {
    let slot = null;
    for (let i = 0; i < wavePool.length; i++) {
      if (!wavePool[i].mesh.visible) {
        slot = wavePool[i];
        break;
      }
    }
    if (!slot) slot = activeWaves.shift() || wavePool[0];
    slot.age = 0;
    slot.duration = duration;
    slot.startR = startR;
    slot.endR = endR;
    slot.y = y;
    slot.mat.uniforms.uColor.value.setHex(hexColor);
    slot.mat.uniforms.uOpacity.value = 1.0;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.set(startR, startR, 1);
    slot.mesh.visible = true;
    if (!activeWaves.includes(slot)) activeWaves.push(slot);
  }

  function spawnSparks(x, y, z, count, hexColor, speedMin, speedMax, size, life, upBias = 2.6, gravity = 9.5) {
    tmpColor.setHex(hexColor);
    for (let i = 0; i < count; i++) {
      const s = sparks[sparkCursor];
      sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
      const angle = fastRand() * Math.PI * 2;
      const spd = speedMin + fastRand() * (speedMax - speedMin);
      s.active = true;
      s.x = x + (fastRand() - 0.5) * 0.25;
      s.y = y + fastRand() * 0.25;
      s.z = z + (fastRand() - 0.5) * 0.25;
      s.vx = Math.cos(angle) * spd;
      s.vz = Math.sin(angle) * spd;
      s.vy = upBias + fastRand() * (spd * 0.55);
      s.gravity = gravity;
      s.size = size * (0.7 + fastRand() * 0.65);
      s.age = 0;
      s.life = life * (0.75 + fastRand() * 0.45);
      s.r = tmpColor.r;
      s.g = tmpColor.g;
      s.b = tmpColor.b;
    }
  }

  /** Sinh các cụm khói tím than bốc cuồn cuộn lên cao khi quái chết tan thành khói. */
  function spawnSmoke(x, y, z, count, spread, baseSize, hexTint) {
    tmpColor.setHex(hexTint);
    for (let i = 0; i < count; i++) {
      const p = smokePuffs[smokeCursor];
      smokeCursor = (smokeCursor + 1) % MAX_SMOKE;
      const angle = fastRand() * Math.PI * 2;
      const dist = fastRand() * spread;
      p.active = true;
      p.x = x + Math.cos(angle) * dist;
      p.y = y + fastRand() * spread * 0.9;
      p.z = z + Math.sin(angle) * dist;
      p.vx = Math.cos(angle) * (0.4 + fastRand() * 1.1);
      p.vz = Math.sin(angle) * (0.4 + fastRand() * 1.1);
      p.vy = 1.45 + fastRand() * 2.1;
      p.startSize = baseSize * (0.75 + fastRand() * 0.45);
      p.endSize = p.startSize * (2.15 + fastRand() * 0.65);
      p.age = 0;
      p.life = 0.44 + fastRand() * 0.28;
      p.spin = (fastRand() - 0.5) * 5.0;
      p.r = Math.max(0.28, tmpColor.r);
      p.g = Math.max(0.22, tmpColor.g);
      p.b = Math.max(0.38, tmpColor.b);
    }
  }

  function startDyingClone(rig, x, z, isBoss) {
    rig.group.position.set(x, 0, z);
    rig.visualPivot.position.set(0, 0, 0);
    rig.visualPivot.scale.set(1, 1, 1);
    rig.shadowMesh.visible = false;
    rig.deathTimer = 0;
    rig.deathDuration = isBoss ? 0.80 : 0.50;
    rig.smokeEmitTimer = 0.04;
    restoreRigMaterials(rig, 0, false, false);

    if (rig.actions.death) {
      const clipDur = rig.clipDurations.death || 0.50;
      playRigClip(rig, 'death', 0.04, true, clipDur / rig.deathDuration);
    }
    dyingRigs.push(rig);
  }

  /**
   * Nhận mảng sự kiện từ stepGame để kích hoạt animation chiến đấu, rung camera và khói tan biến.
   * @param {Array<object>} events
   * @param {number} [slashDirection=1]
   */
  function handleEvents(events, slashDirection = 1) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.type) {
        case 'roomStarted': {
          clearTransientEffects();
          break;
        }
        case 'attack': {
          // Rải tia lửa bay uốn theo chiều vung Hỏa Trảm trái/phải của người giữ đèn.
          if (ev.origin) {
            const range = (ev.range || 1.8) * 0.82;
            const half = ((ev.arcDegrees || 100) * Math.PI) / 360;
            tmpColor.setHex(0xffb84d);
            for (let k = 0; k < 7; k++) {
              const frac = k / 6;
              const a = ev.facing + (frac * 2 - 1) * half * slashDirection;
              const r = range * (0.65 + 0.35 * Math.sin(frac * Math.PI));
              const s = sparks[sparkCursor];
              sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
              s.active = true;
              s.x = ev.origin.x + Math.sin(a) * r;
              s.y = 0.55 + Math.sin(frac * Math.PI) * 0.28;
              s.z = ev.origin.z + Math.cos(a) * r;
              const tangA = a + (Math.PI * 0.5) * slashDirection;
              s.vx = Math.sin(tangA) * 3.4 + Math.sin(a) * 1.4;
              s.vz = Math.cos(tangA) * 3.4 + Math.cos(a) * 1.4;
              s.vy = 1.2 + fastRand() * 1.5;
              s.gravity = 7.5;
              s.size = 0.068;
              s.age = 0;
              s.life = 0.22 + fastRand() * 0.12;
              s.r = tmpColor.r;
              s.g = tmpColor.g;
              s.b = tmpColor.b;
            }
          }
          break;
        }
        case 'enemyAttack': {
          const rig = activeRigs.get(ev.id);
          if (rig) {
            rig.attackTimer = 0.42;
            rig.pendingAttack = true;
          }
          if (ev.pos) {
            const fxX = ev.pos.x + Math.sin(ev.facing ?? 0) * 0.52;
            const fxZ = ev.pos.z + Math.cos(ev.facing ?? 0) * 0.52;
            spawnSparks(fxX, 0.35, fxZ, 6, 0x9b6bff, 1.8, 3.6, 0.065, 0.24, 1.4, 6.5);
          }
          break;
        }
        case 'projectileFired': {
          if (ev.owner === 'enemy') {
            const rig = ev.id !== undefined ? activeRigs.get(ev.id) : null;
            if (rig) {
              rig.shootTimer = 0.48;
              rig.pendingShoot = true;
            }
            if (ev.pos) {
              spawnSparks(ev.pos.x, 0.98, ev.pos.z, 6, 0x7df9ff, 1.5, 3.2, 0.06, 0.24, 1.0, 3.5);
            }
          }
          break;
        }
        case 'fuseStarted': {
          const rig = activeRigs.get(ev.id);
          if (rig) {
            rig.fuseBlinkPhase = 0;
          }
          if (ev.pos) {
            spawnWave(ev.pos.x, 0.08, ev.pos.z, 0.25, 1.15, 0.28, 0xff3b24);
            spawnSparks(ev.pos.x, 0.55, ev.pos.z, 8, 0xff4b24, 1.6, 3.6, 0.065, 0.30, 2.4, 8.0);
          }
          break;
        }
        case 'enemyDamaged': {
          const rig = activeRigs.get(ev.id);
          if (rig) {
            rig.hitTimer = 0.23;
            rig.hitRecoilTimer = 0.22;
            rig.pendingHit = true;
          }
          // Rung cực nhẹ (biên độ <= 0,02) chỉ khi đòn thực sự trúng quái, không rung khi chém hụt.
          if (onCameraShake) onCameraShake(0.018, 0.08);
          if (ev.pos) {
            const hitY = rig?.type === 'boss' ? 1.35 : rig?.type === 'pillar' ? 1.2 : 0.55;
            spawnSparks(ev.pos.x, hitY, ev.pos.z, 9, 0xfff0b8, 2.4, 5.6, 0.078, 0.26, 2.6, 11.0);
            spawnWave(ev.pos.x, 0.07, ev.pos.z, 0.18, rig?.type === 'boss' ? 1.3 : 0.82, 0.18, 0xffd27a);
          }
          break;
        }
        case 'enemyBlocked': {
          shieldHitPulse = 1.0;
          if (ev.pos) {
            spawnSparks(ev.pos.x, 1.35, ev.pos.z, 10, 0xc896ff, 2.5, 5.5, 0.08, 0.30, 2.0, 7.0);
            spawnWave(ev.pos.x, 1.1, ev.pos.z, 1.1, 2.2, 0.24, 0xa86bff);
          }
          break;
        }
        case 'enemyKilled': {
          const isBoss = ev.enemyType === 'boss';
          let rig = activeRigs.get(ev.id);
          if (rig) {
            activeRigs.delete(ev.id);
          } else if (ev.enemyType && rigPools[ev.enemyType]) {
            rig = acquireRig(ev.enemyType);
          }
          const kx = ev.pos ? ev.pos.x : rig ? rig.group.position.x : 0;
          const kz = ev.pos ? ev.pos.z : rig ? rig.group.position.z : 0;
          if (rig) {
            startDyingClone(rig, kx, kz, isBoss);
          }
          // Bung đám khói đen-tím bốc lên ngay khoảnh khắc quái ngã xuống!
          spawnSmoke(
            kx,
            isBoss ? 0.55 : 0.22,
            kz,
            isBoss ? 22 : 10,
            isBoss ? 1.15 : 0.42,
            isBoss ? 0.48 : 0.24,
            isBoss ? 0xb980ff : 0x7c5ca8,
          );
          spawnSparks(
            kx,
            isBoss ? 1.4 : 0.55,
            kz,
            isBoss ? 26 : 9,
            isBoss ? 0xffe082 : ev.enemyType === 'pillar' ? 0xc28aff : 0x5ff5e6,
            1.8,
            isBoss ? 6.8 : 4.2,
            isBoss ? 0.11 : 0.072,
            isBoss ? 0.65 : 0.42,
            isBoss ? 4.2 : 2.8,
            5.5,
          );
          if (ev.enemyType === 'pillar' || isBoss) {
            spawnWave(kx, 0.08, kz, 0.35, isBoss ? 4.2 : 1.65, isBoss ? 0.55 : 0.34, 0xb980ff);
          }
          break;
        }
        case 'explosion': {
          const bomberRig = activeRigs.get(ev.id);
          if (bomberRig) {
            activeRigs.delete(ev.id);
            releaseRig(bomberRig);
          }
          if (onCameraShake) onCameraShake(0.16, 0.26);
          if (ev.pos) {
            const r = ev.radius ?? 2.2;
            spawnWave(ev.pos.x, 0.08, ev.pos.z, 0.28, r, 0.38, 0xff4733);
            spawnWave(ev.pos.x, 0.14, ev.pos.z, 0.18, r * 0.82, 0.30, 0xc266ff);
            spawnSmoke(ev.pos.x, 0.30, ev.pos.z, 14, 0.65, 0.32, 0xb8527a);
            spawnSparks(ev.pos.x, 0.48, ev.pos.z, 22, 0xff5a36, 3.2, 7.8, 0.10, 0.44, 3.8, 12.0);
          }
          break;
        }
        case 'bossSlam': {
          const bossRig = activeRigs.get(ev.id);
          if (bossRig) {
            bossRig.slamTimer = 0.58;
            bossRig.pendingSlam = true;
          }
          // Rung camera đầm và rõ khi Thôn Đăng Ma nện hai nắm đấm khổng lồ xuống sàn đá!
          if (onCameraShake) onCameraShake(0.28, 0.36);
          if (ev.pos) {
            const r = ev.radius ?? 2.6;
            spawnWave(ev.pos.x, 0.08, ev.pos.z, 0.35, r, 0.44, 0xff4229);
            spawnWave(ev.pos.x, 0.13, ev.pos.z, 0.22, r * 0.78, 0.34, 0xffb347);
            spawnSmoke(ev.pos.x, 0.18, ev.pos.z, 14, 1.1, 0.34, 0x9c6288);
            spawnSparks(ev.pos.x, 0.22, ev.pos.z, 26, 0xff5e36, 3.8, 8.6, 0.115, 0.48, 3.8, 13.5);
          }
          break;
        }
        case 'bossVolley': {
          if (ev.pos) {
            spawnWave(ev.pos.x, 1.15, ev.pos.z, 0.65, 3.4, 0.38, 0xd45cff);
            spawnWave(ev.pos.x, 0.08, ev.pos.z, 0.55, 2.8, 0.34, 0x9b5cff);
            spawnSparks(ev.pos.x, 1.35, ev.pos.z, 16, 0xe085ff, 2.8, 6.4, 0.085, 0.36, 1.8, 5.0);
          }
          break;
        }
        case 'bossExposed': {
          if (onCameraShake) onCameraShake(0.16, 0.26);
          if (ev.pos) {
            spawnWave(ev.pos.x, 1.2, ev.pos.z, 1.2, 4.0, 0.48, 0x7affea);
            spawnSparks(ev.pos.x, 1.6, ev.pos.z, 24, 0xc694ff, 3.0, 7.2, 0.11, 0.52, 3.4, 8.5);
          }
          break;
        }
        case 'bossEnraged': {
          if (ev.pos) {
            spawnWave(ev.pos.x, 0.1, ev.pos.z, 0.5, 4.2, 0.48, 0xff38b8);
            spawnSparks(ev.pos.x, 1.6, ev.pos.z, 20, 0xff4ad8, 2.8, 6.5, 0.10, 0.48, 3.8, 7.5);
          }
          break;
        }
        case 'bossDefeated': {
          bossDefeatedFlag = true;
          break;
        }
        default:
          break;
      }
    }
  }

  /**
   * Cập nhật toàn bộ quái còn sống, bản sao quái đang tan thành khói, Boss, đạn, ô lửa và hạt.
   */
  function update(state, alpha, frameDt, elapsedTime) {
    if (lastStateRef !== null && state !== lastStateRef) {
      clearAll();
    }
    lastStateRef = state;

    syncStamp = (syncStamp + 1) | 0;
    shieldHitPulse = Math.max(0, shieldHitPulse - frameDt * 4.2);

    const fuseCfgTime = state.data?.enemies?.bomber?.fuseTime ?? 0.8;
    const explosionCfgR = state.data?.enemies?.bomber?.explosionRadius ?? 2.2;
    let bomberRingIdx = 0;
    let spawnRingIdx = 0;
    let liveBoss = null;
    let liveBossX = 0;
    let liveBossZ = 0;

    // Nhận diện trước trạng thái Boss đang gồng để làm mờ toàn bộ các vòng khác trong cảnh.
    const enemies = state.enemies;
    bossIsWindingUp = false;
    for (let i = 0; i < enemies.length; i++) {
      const check = enemies[i];
      if (check.type === 'boss' && check.spawnTime <= 0 && check.windup > 0) {
        bossIsWindingUp = true;
        break;
      }
    }
    const otherRingsDim = bossIsWindingUp ? 0.18 : 1.0;

    // 1. Đồng bộ mọi quái còn sống trong state.enemies.
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      let rig = activeRigs.get(e.id);
      if (!rig) {
        rig = acquireRig(e.type);
        activeRigs.set(e.id, rig);
      }
      rig.lastSeenStamp = syncStamp;
      rig.hitRecoilTimer = Math.max(0, rig.hitRecoilTimer - frameDt);

      const ix = e.prevPos.x + (e.pos.x - e.prevPos.x) * alpha;
      const iz = e.prevPos.z + (e.pos.z - e.prevPos.z) * alpha;
      rig.group.position.set(ix, 0, iz);
      rig.group.rotation.y = e.facing;

      // Hiệu ứng trồi lên từ mặt đất kèm vòng triệu hồi tím dưới sàn (spawnTime: 0.6 -> 0).
      let spawnScaleX = 1;
      let spawnScaleY = 1;
      if (e.spawnTime > 0) {
        const st = 1 - e.spawnTime / SPAWN_DURATION;
        const clamped = Math.max(0.06, Math.min(1, st));
        // Stretch dọc nhẹ khi trồi lên rồi nhún nhẹ vào vị trí.
        spawnScaleX = clamped * (0.88 + 0.12 * clamped);
        spawnScaleY = Math.min(1.08, clamped * 1.14);

        if (spawnRingIdx < MAX_SPAWN_RINGS) {
          const sr = spawnRings[spawnRingIdx++];
          sr.mesh.visible = true;
          sr.mesh.position.set(ix, 0.035, iz);
          const ringR = (e.radius || 0.45) * (1.55 - 0.35 * clamped);
          sr.mesh.scale.set(ringR, ringR, 1);
          sr.mat.uniforms.uOpacity.value = 0.72 * (1 - clamped) * otherRingsDim;
        }
      }

      const isFusing = e.type === 'bomber' && e.fuse >= 0;
      const isFlashingHit = e.hitTime > 0;
      const bossExposed = e.type === 'boss' && e.phase === 'exposed';
      const bossEnraged = e.type === 'boss' && Boolean(e.enraged);

      if (isFusing) {
        // Bạo Ảnh châm ngòi đúng 0,8 giây: phồng dần + tần số nháy đỏ tăng vọt từ 4 Hz -> 30 Hz!
        const fuseProgress = Math.max(0, Math.min(1, 1 - e.fuse / Math.max(0.05, fuseCfgTime)));
        const blinkFreqHz = 4.0 + fuseProgress * fuseProgress * 26.0;
        rig.fuseBlinkPhase += frameDt * blinkFreqHz * Math.PI * 2;
        const strobeOn = Math.sin(rig.fuseBlinkPhase) > 0;

        restoreRigMaterials(
          rig,
          isFlashingHit ? 1 : strobeOn ? 3 : 2,
          false,
          false,
        );

        const baseSwell = 1.0 + 0.42 * Math.pow(fuseProgress, 1.15);
        const wobble = Math.sin(rig.fuseBlinkPhase * 0.5) * (0.04 + 0.07 * fuseProgress);
        const shakeAmp = 0.02 + 0.055 * fuseProgress;
        const jx = Math.sin(elapsedTime * 61.0 + e.id * 3.1) * shakeAmp;
        const jz = Math.cos(elapsedTime * 69.0 + e.id * 1.7) * shakeAmp;
        rig.visualPivot.position.set(jx, 0, jz);
        rig.visualPivot.scale.set(
          (baseSwell + wobble) * spawnScaleX,
          (baseSwell - wobble * 0.75) * spawnScaleY,
          (baseSwell + wobble) * spawnScaleX,
        );

        if (bomberRingIdx < MAX_BOMBER_RINGS) {
          const br = bomberRings[bomberRingIdx++];
          br.mesh.visible = true;
          br.mesh.position.set(ix, 0.045, iz);
          br.mesh.scale.set(explosionCfgR, explosionCfgR, 1);
          br.mat.uniforms.uProgress.value = fuseProgress;
          br.mat.uniforms.uIntensity.value = (strobeOn ? 0.92 : 0.58) * otherRingsDim;
        }
      } else {
        restoreRigMaterials(rig, isFlashingHit ? 1 : 0, bossExposed, bossEnraged);

        // Giật lùi về sau (-z local) và co giãn đàn hồi (squash & stretch) khi trúng đòn!
        if (rig.hitRecoilTimer > 0) {
          const rt = rig.hitRecoilTimer / 0.22;
          const recoilDist = rig.type === 'boss' ? 0.14 : rig.type === 'pillar' ? 0.06 : 0.22;
          const backOffset = -Math.sin(rt * Math.PI) * recoilDist;
          const sq = Math.sin(rt * Math.PI * 1.3) * (rig.type === 'boss' ? 0.10 : 0.18);
          rig.visualPivot.position.set(0, 0, backOffset);
          rig.visualPivot.scale.set(
            spawnScaleX * (1 + sq),
            spawnScaleY * (1 - sq * 0.85),
            spawnScaleX * (1 - sq * 0.65),
          );
        } else {
          rig.visualPivot.position.set(0, 0, 0);
          rig.visualPivot.scale.set(spawnScaleX, spawnScaleY, spawnScaleX);
        }
      }

      updateEnemyAnimation(rig, e, state, frameDt, elapsedTime, fuseCfgTime);

      if (e.type === 'boss') {
        liveBoss = e;
        liveBossX = ix;
        liveBossZ = iz;
      }
    }

    for (let i = bomberRingIdx; i < MAX_BOMBER_RINGS; i++) {
      bomberRings[i].mesh.visible = false;
    }
    for (let i = spawnRingIdx; i < MAX_SPAWN_RINGS; i++) {
      spawnRings[i].mesh.visible = false;
    }

    // Dọn các rig không còn trong state.enemies (tan thành khói khi bossDefeated).
    for (const [id, rig] of activeRigs) {
      if (rig.lastSeenStamp !== syncStamp) {
        activeRigs.delete(id);
        if (bossDefeatedFlag) {
          spawnSmoke(rig.group.position.x, 0.35, rig.group.position.z, 10, 0.55, 0.28, 0x9b6bff);
          startDyingClone(rig, rig.group.position.x, rig.group.position.z, rig.type === 'boss');
        } else {
          releaseRig(rig);
        }
      }
    }
    bossDefeatedFlag = false;

    // 2. Cập nhật bản sao quái chết: chạy animation death đồng thời bốc khói đen-tím tan dần!
    for (let i = dyingRigs.length - 1; i >= 0; i--) {
      const rig = dyingRigs[i];
      rig.deathTimer += frameDt;
      const t = rig.deathTimer / rig.deathDuration;
      if (t >= 1) {
        dyingRigs.splice(i, 1);
        releaseRig(rig);
        continue;
      }

      rig.smokeEmitTimer -= frameDt;
      if (rig.smokeEmitTimer <= 0 && t < 0.85) {
        rig.smokeEmitTimer = 0.065;
        const isBoss = rig.type === 'boss';
        spawnSmoke(
          rig.group.position.x,
          isBoss ? 0.65 : 0.24,
          rig.group.position.z,
          isBoss ? 4 : 2,
          isBoss ? 0.85 : 0.30,
          isBoss ? 0.38 : 0.20,
          0x6f4fa0,
        );
      }

      if (rig.mixer) {
        rig.mixer.update(frameDt);
      } else if (rig.type === 'pillar') {
        rig.visualPivot.position.y = -t * t * 1.45;
        rig.visualPivot.rotation.z = t * 0.28;
      }

      // Nửa sau co hẹp bề ngang và vươn mảnh lên như làn khói tan biến vào không trung.
      if (t < 0.32) {
        rig.group.scale.set(1, 1, 1);
      } else {
        const k = (t - 0.32) / 0.68;
        const xz = Math.max(0.02, 1 - k * k);
        const y = Math.max(0.03, (1 - k) * (1 + 0.35 * Math.sin(k * Math.PI)));
        rig.group.scale.set(xz, y, xz);
      }
    }

    // 3. Cập nhật đặc trưng của Thôn Đăng Ma (Boss).
    updateBossVisuals(state, liveBoss, liveBossX, liveBossZ, frameDt, elapsedTime);

    // 4. Cập nhật đạn (InstancedMesh) và ô lửa Lướt Cháy.
    updateProjectilesInstanced(state.projectiles, alpha, elapsedTime);
    updateHazardsPool(state.hazards, otherRingsDim);

    // 5. Cập nhật sóng xung kích, tia lửa và đám khói tan biến.
    updateWavesSparksAndSmoke(frameDt, otherRingsDim);
  }

  function updateEnemyAnimation(rig, e, state, frameDt, elapsedTime, fuseCfgTime) {
    if (rig.type === 'pillar') {
      if (rig.floatingCore) {
        rig.floatingCore.position.y = rig.floatingCoreBaseY + Math.sin(elapsedTime * 2.8 + e.id) * 0.065;
        rig.floatingCore.rotation.y = elapsedTime * 1.45 + e.id;
      }
      return;
    }

    if (!rig.mixer) return;

    rig.attackTimer = Math.max(0, rig.attackTimer - frameDt);
    rig.shootTimer = Math.max(0, rig.shootTimer - frameDt);
    rig.hitTimer = Math.max(0, rig.hitTimer - frameDt);
    rig.slamTimer = Math.max(0, rig.slamTimer - frameDt);

    const movedDist = Math.hypot(e.pos.x - e.prevPos.x, e.pos.z - e.prevPos.z);
    const isMoving = e.spawnTime <= 0 && movedDist > 0.0015;

    if (e.type === 'boss') {
      const cfg = state.data?.enemies?.boss;
      if (e.phase === 'exposed') {
        rig.pendingSlam = false;
        rig.slamTimer = 0;
        playRigClip(rig, 'stunned', 0.12, false, 1.0);
      } else if (e.windup > 0) {
        // Windup khớp đúng 0,8 giây (cfg.slamWindup): giơ hai tay khổng lồ thật cao quá đầu!
        const windupDur = cfg?.slamWindup ?? 0.8;
        const clipDur = rig.clipDurations.windup || 0.80;
        const restartWindup = rig.currentClip !== 'windup';
        playRigClip(rig, 'windup', 0.06, restartWindup, clipDur / Math.max(0.15, windupDur));
        const shake = (1 - e.windup / Math.max(0.1, windupDur)) * 0.045;
        rig.visualPivot.position.x = Math.sin(elapsedTime * 56.0) * shake;
      } else if (rig.slamTimer > 0) {
        const restart = rig.pendingSlam;
        rig.pendingSlam = false;
        const clipDur = rig.clipDurations.slam || 0.60;
        playRigClip(rig, 'slam', 0.03, restart, clipDur / 0.58);
      } else if (rig.hitTimer > 0 && rig.actions.hit) {
        const restart = rig.pendingHit;
        rig.pendingHit = false;
        const clipDur = rig.clipDurations.hit || 0.233;
        playRigClip(rig, 'hit', 0.04, restart, clipDur / 0.23);
      } else {
        rig.pendingHit = false;
        playRigClip(rig, 'walk', 0.14, false, isMoving ? 1.05 : 0.35);
      }
      rig.mixer.update(frameDt);
      return;
    }

    if (e.type === 'bomber') {
      if (e.fuse >= 0) {
        const clipDur = rig.clipDurations.fuse || 0.80;
        const restartFuse = rig.currentClip !== 'fuse';
        playRigClip(rig, 'fuse', 0.04, restartFuse, clipDur / Math.max(0.15, fuseCfgTime));
      } else if (rig.hitTimer > 0 && rig.actions.hit) {
        const restart = rig.pendingHit;
        rig.pendingHit = false;
        const clipDur = rig.clipDurations.hit || 0.233;
        playRigClip(rig, 'hit', 0.04, restart, clipDur / 0.23);
      } else if (isMoving) {
        playRigClip(rig, 'run', 0.08, false, 1.15);
      } else {
        playRigClip(rig, 'idle', 0.12, false, 1.0);
      }
      rig.pendingHit = false;
      rig.mixer.update(frameDt);
      return;
    }

    if (e.type === 'spitter') {
      // Độc Ảnh: ngửa sâu lấy hơi -> phun mạnh -> giật lùi phản lực.
      if (rig.shootTimer > 0 && rig.actions.shoot) {
        const restart = rig.pendingShoot;
        rig.pendingShoot = false;
        const clipDur = rig.clipDurations.shoot || 0.50;
        playRigClip(rig, 'shoot', 0.04, restart, clipDur / 0.48);
      } else if (rig.hitTimer > 0 && rig.actions.hit) {
        const restart = rig.pendingHit;
        rig.pendingHit = false;
        const clipDur = rig.clipDurations.hit || 0.233;
        playRigClip(rig, 'hit', 0.04, restart, clipDur / 0.23);
      } else if (isMoving) {
        playRigClip(rig, 'move', 0.10, false, 1.05);
      } else {
        playRigClip(rig, 'idle', 0.14, false, 1.0);
      }
      rig.pendingShoot = false;
      rig.pendingHit = false;
      rig.mixer.update(frameDt);
      return;
    }

    // Ảnh Trùng (crawler): rụt người lấy đà rồi lao cắn -> trúng đòn -> chạy -> nghỉ.
    if (rig.attackTimer > 0 && rig.actions.attack) {
      const restart = rig.pendingAttack;
      rig.pendingAttack = false;
      const clipDur = rig.clipDurations.attack || 0.433;
      playRigClip(rig, 'attack', 0.03, restart, clipDur / 0.42);
    } else if (rig.hitTimer > 0 && rig.actions.hit) {
      const restart = rig.pendingHit;
      rig.pendingHit = false;
      const clipDur = rig.clipDurations.hit || 0.233;
      playRigClip(rig, 'hit', 0.04, restart, clipDur / 0.23);
    } else if (isMoving) {
      playRigClip(rig, 'run', 0.08, false, 1.15);
    } else {
      playRigClip(rig, 'idle', 0.12, false, 1.0);
    }
    rig.pendingAttack = false;
    rig.pendingHit = false;
    rig.mixer.update(frameDt);
  }

  function orientBeam(mesh, ax, ay, az, bx, by, bz, thicknessScale = 1.0) {
    tmpPos.set(ax, ay, az);
    tmpPosB.set(bx, by, bz);
    tmpDir.subVectors(tmpPosB, tmpPos);
    const len = tmpDir.length();
    if (len < 0.05) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    mesh.position.copy(tmpPos).addScaledVector(tmpDir, 0.5);
    tmpDir.multiplyScalar(1 / len);
    tmpQuat.setFromUnitVectors(UP_AXIS, tmpDir);
    mesh.quaternion.copy(tmpQuat);
    mesh.scale.set(thicknessScale, len, thicknessScale);
  }

  function updateBossVisuals(state, boss, bx, bz, frameDt, elapsedTime) {
    bossShieldMesh.visible = false;
    bossDrainMesh.visible = false;
    bossWindupMesh.visible = false;
    stunHaloGroup.visible = false;
    exposedRingMesh.visible = false;
    siphonBeamMesh.visible = false;

    let beamIdx = 0;

    if (boss && boss.spawnTime <= 0) {
      const cfg = state.data.enemies.boss;
      const windingUp = boss.windup > 0;

      // Trong lúc Boss gồng đập đất, làm mờ mạnh vòng hút sáng, khiên tím và các tia phụ để đĩa ĐỎ nổi bật nhất!
      bossDrainMat.uniforms.uDimFactor.value = windingUp ? 0.14 : 1.0;
      bossShieldMat.uniforms.uDimFactor.value = windingUp ? 0.22 : 1.0;
      pillarBeamMat.uniforms.uDimFactor.value = windingUp ? 0.20 : 1.0;
      siphonBeamMat.uniforms.uDimFactor.value = windingUp ? 0.16 : 1.0;

      if (boss.shielded) {
        bossShieldMesh.visible = true;
        const shieldR = boss.radius * 1.45 + Math.sin(elapsedTime * 4.8) * 0.04;
        bossShieldMesh.position.set(bx, 1.38, bz);
        bossShieldMesh.scale.set(shieldR, 1.55, shieldR);
        bossShieldMat.uniforms.uHitPulse.value = shieldHitPulse;
      }

      if (boss.draining || boss.shielded) {
        bossDrainMesh.visible = true;
        bossDrainMesh.position.set(bx, 0.032, bz);
        bossDrainMesh.scale.set(cfg.drainRadius, cfg.drainRadius, 1);
        bossDrainMat.uniforms.uDraining.value = boss.draining ? 1.0 : 0.0;
      }

      if (boss.draining && state.lightRadius > 0.05) {
        const lp = sharedUniforms.uLightPos.value;
        const pulse = 0.85 + 0.35 * Math.sin(elapsedTime * 16.0);
        orientBeam(siphonBeamMesh, lp.x, lp.y, lp.z, bx, 1.62, bz, pulse);
      }

      if (windingUp) {
        const progress = Math.max(0, Math.min(1, 1 - boss.windup / Math.max(0.05, cfg.slamWindup)));
        // Tần số nhấp nháy của đĩa đặc màu ĐỎ ĐẬM tăng nhanh dần từ 4.5 Hz lên ~30 Hz sát lúc đập đất!
        const blinkHz = 4.5 + progress * progress * 25.5;
        bossWindupBlinkPhase += frameDt * blinkHz * Math.PI * 2;

        bossWindupMesh.visible = true;
        bossWindupMesh.position.set(bx, 0.058, bz);
        bossWindupMesh.scale.set(cfg.slamRadius, cfg.slamRadius, 1);
        bossWindupMat.uniforms.uProgress.value = progress;
        bossWindupMat.uniforms.uBlink.value = 0.5 + 0.5 * Math.sin(bossWindupBlinkPhase);
      } else {
        bossWindupBlinkPhase = 0;
      }

      if (boss.phase === 'exposed') {
        stunHaloGroup.visible = true;
        stunHaloGroup.position.set(bx, 2.28 + Math.sin(elapsedTime * 5.0) * 0.06, bz);
        stunHaloGroup.rotation.y = elapsedTime * 3.6;
        stunHaloGroup.rotation.z = Math.sin(elapsedTime * 3.2) * 0.16;

        exposedRingMesh.visible = true;
        const ringR = boss.radius * (1.28 + 0.08 * Math.sin(elapsedTime * 8.0));
        exposedRingMesh.position.set(bx, 0.045, bz);
        exposedRingMesh.scale.set(ringR, ringR, 1);
        exposedRingMat.uniforms.uOpacity.value = 0.65 + 0.25 * Math.sin(elapsedTime * 10.0);
      }

      if (boss.shielded) {
        const enemies = state.enemies;
        for (let i = 0; i < enemies.length && beamIdx < MAX_BEAMS; i++) {
          const p = enemies[i];
          if (p.type !== 'pillar' || p.dead || p.spawnTime > 0 || p.ownerId !== boss.id) continue;
          const coreY = 2.17 + Math.sin(elapsedTime * 2.8 + p.id) * 0.065;
          orientBeam(pillarBeams[beamIdx++], p.pos.x, coreY, p.pos.z, bx, 1.68, bz, 1.0);
        }
      }
    }

    for (let i = beamIdx; i < MAX_BEAMS; i++) {
      pillarBeams[i].visible = false;
    }
  }

  function updateProjectilesInstanced(projectiles, alpha, elapsedTime) {
    let enemyCount = 0;
    let playerCount = 0;

    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      const px = p.prevPos.x + (p.pos.x - p.prevPos.x) * alpha;
      const pz = p.prevPos.z + (p.pos.z - p.prevPos.z) * alpha;
      const dx = p.pos.x - p.prevPos.x;
      const dz = p.pos.z - p.prevPos.z;
      const yaw = Math.abs(dx) + Math.abs(dz) > 1e-5 ? Math.atan2(dx, dz) : elapsedTime * 4.0;

      if (p.owner === 'enemy') {
        if (enemyCount >= MAX_ENEMY_PROJ) continue;
        const r = p.radius || 0.22;
        tmpPos.set(px, 0.86, pz);
        tmpEuler.set(elapsedTime * 5.0 + p.id, yaw, elapsedTime * 3.5);
        tmpQuat.setFromEuler(tmpEuler);
        tmpScale.set(r, r, r * 1.25);
        tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
        enemyProjCoreIM.setMatrixAt(enemyCount, tmpMat4);

        const pulse = 1.0 + 0.18 * Math.sin(elapsedTime * 18.0 + p.id);
        tmpScale.set(r * pulse, r * pulse, r * 1.45 * pulse);
        tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
        enemyProjHaloIM.setMatrixAt(enemyCount, tmpMat4);
        enemyCount++;
      } else {
        if (playerCount >= MAX_PLAYER_PROJ) continue;
        const r = p.radius || 0.24;
        tmpPos.set(px, 0.92, pz);
        tmpEuler.set(0, yaw, 0);
        tmpQuat.setFromEuler(tmpEuler);
        tmpScale.set(r, r, r * 1.35);
        tmpMat4.compose(tmpPos, tmpQuat, tmpScale);
        playerProjIM.setMatrixAt(playerCount, tmpMat4);
        playerCount++;
      }
    }

    enemyProjCoreIM.count = enemyCount;
    enemyProjHaloIM.count = enemyCount;
    if (enemyCount > 0) {
      enemyProjCoreIM.instanceMatrix.needsUpdate = true;
      enemyProjHaloIM.instanceMatrix.needsUpdate = true;
    }

    playerProjIM.count = playerCount;
    if (playerCount > 0) {
      playerProjIM.instanceMatrix.needsUpdate = true;
    }
  }

  function updateHazardsPool(hazards, otherRingsDim = 1.0) {
    for (let i = 0; i < hazards.length; i++) {
      const h = hazards[i];
      let slot = activeHazards.get(h.id);
      if (!slot) {
        slot = hazardPool.pop();
        if (!slot) {
          const mat = createFireHazardMaterial(sharedUniforms);
          const mesh = new THREE.Mesh(unitDiscGeo, mat);
          mesh.rotation.x = -Math.PI / 2;
          mesh.renderOrder = 1;
          scene.add(mesh);
          slot = { mesh, mat, lastSeenStamp: 0 };
        }
        slot.mesh.visible = true;
        activeHazards.set(h.id, slot);
      }
      slot.lastSeenStamp = syncStamp;
      slot.mesh.position.set(h.pos.x, 0.038, h.pos.z);
      slot.mesh.scale.set(h.radius, h.radius, 1);
      slot.mat.uniforms.uLife.value =
        (h.duration > 0 ? Math.max(0, h.time / h.duration) : 0) * otherRingsDim;
    }

    for (const [id, slot] of activeHazards) {
      if (slot.lastSeenStamp !== syncStamp) {
        activeHazards.delete(id);
        slot.mesh.visible = false;
        hazardPool.push(slot);
      }
    }
  }

  function updateWavesSparksAndSmoke(frameDt, otherRingsDim = 1.0) {
    for (let i = activeWaves.length - 1; i >= 0; i--) {
      const w = activeWaves[i];
      w.age += frameDt;
      const t = w.age / w.duration;
      if (t >= 1) {
        w.mesh.visible = false;
        activeWaves.splice(i, 1);
        continue;
      }
      const eased = 1 - (1 - t) * (1 - t);
      const r = w.startR + (w.endR - w.startR) * eased;
      w.mesh.scale.set(r, r, 1);
      w.mat.uniforms.uOpacity.value = (1 - t) * otherRingsDim;
    }

    let liveSparks = 0;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = sparks[i];
      if (!s.active) continue;
      s.age += frameDt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }
      s.vy -= s.gravity * frameDt;
      s.x += s.vx * frameDt;
      s.y += s.vy * frameDt;
      s.z += s.vz * frameDt;
      if (s.y < 0.04) {
        s.y = 0.04;
        s.vy *= -0.25;
        s.vx *= 0.7;
        s.vz *= 0.7;
      }

      const lifeRatio = 1 - s.age / s.life;
      const curSize = s.size * lifeRatio;
      tmpPos.set(s.x, s.y, s.z);
      tmpEuler.set(s.age * 9.0, s.age * 7.0, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(curSize, curSize, curSize * 1.45);
      tmpMat4.compose(tmpPos, tmpQuat, tmpScale);

      sparkIM.setMatrixAt(liveSparks, tmpMat4);
      tmpColor.setRGB(s.r * lifeRatio, s.g * lifeRatio, s.b * lifeRatio);
      sparkIM.setColorAt(liveSparks, tmpColor);
      liveSparks++;
    }

    sparkIM.count = liveSparks;
    if (liveSparks > 0) {
      sparkIM.instanceMatrix.needsUpdate = true;
      if (sparkIM.instanceColor) sparkIM.instanceColor.needsUpdate = true;
    }

    let liveSmoke = 0;
    for (let i = 0; i < MAX_SMOKE; i++) {
      const p = smokePuffs[i];
      if (!p.active) continue;
      p.age += frameDt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      const prog = p.age / p.life;
      const drag = Math.exp(-2.8 * frameDt);
      p.vx *= drag;
      p.vz *= drag;
      p.x += p.vx * frameDt + Math.sin(p.age * 8.0 + i) * 0.25 * frameDt;
      p.y += p.vy * frameDt;
      p.z += p.vz * frameDt;

      const curSize = p.startSize + (p.endSize - p.startSize) * (1 - (1 - prog) * (1 - prog));
      const fade = Math.sin(Math.min(1, prog * 3.5) * (Math.PI * 0.5)) * (1 - prog);
      tmpPos.set(p.x, p.y, p.z);
      tmpEuler.set(p.age * p.spin, p.age * p.spin * 0.7, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(curSize, curSize * 0.88, curSize);
      tmpMat4.compose(tmpPos, tmpQuat, tmpScale);

      smokeIM.setMatrixAt(liveSmoke, tmpMat4);
      tmpColor.setRGB(p.r * fade, p.g * fade, p.b * fade);
      smokeIM.setColorAt(liveSmoke, tmpColor);
      liveSmoke++;
    }

    smokeIM.count = liveSmoke;
    if (liveSmoke > 0) {
      smokeIM.instanceMatrix.needsUpdate = true;
      if (smokeIM.instanceColor) smokeIM.instanceColor.needsUpdate = true;
    }
  }

  function clearTransientEffects() {
    for (let i = 0; i < dyingRigs.length; i++) releaseRig(dyingRigs[i]);
    dyingRigs.length = 0;
    for (let i = 0; i < activeWaves.length; i++) activeWaves[i].mesh.visible = false;
    activeWaves.length = 0;
    for (let i = 0; i < MAX_SPARKS; i++) sparks[i].active = false;
    sparkIM.count = 0;
    for (let i = 0; i < MAX_SMOKE; i++) smokePuffs[i].active = false;
    smokeIM.count = 0;
  }

  function clearAll() {
    for (const rig of activeRigs.values()) releaseRig(rig);
    activeRigs.clear();
    for (const slot of activeHazards.values()) {
      slot.mesh.visible = false;
      hazardPool.push(slot);
    }
    activeHazards.clear();
    clearTransientEffects();
    enemyProjCoreIM.count = 0;
    enemyProjHaloIM.count = 0;
    playerProjIM.count = 0;
    bossShieldMesh.visible = false;
    bossDrainMesh.visible = false;
    bossWindupMesh.visible = false;
    stunHaloGroup.visible = false;
    exposedRingMesh.visible = false;
    siphonBeamMesh.visible = false;
    for (let i = 0; i < MAX_BEAMS; i++) pillarBeams[i].visible = false;
    for (let i = 0; i < MAX_BOMBER_RINGS; i++) bomberRings[i].mesh.visible = false;
    for (let i = 0; i < MAX_SPAWN_RINGS; i++) spawnRings[i].mesh.visible = false;
    bossDefeatedFlag = false;
    bossIsWindingUp = false;
    bossWindupBlinkPhase = 0;
  }

  return { handleEvents, update, clear: clearAll, isBossWindingUp: () => bossIsWindingUp };
}
