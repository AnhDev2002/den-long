// Hệ thống dựng môi trường "thành phố ngầm" lắp ghép theo ô lưới 2m bằng InstancedMesh (T10).
// Đọc state.room.index, state.arena và sự kiện roomStarted để tái dựng 5 phòng có không khí riêng:
//   1: Cổng thành ngầm | 2: Chợ bỏ hoang | 3: Kênh nước ngầm | 4: Đền thờ đổ nát | 5: Điện của Thôn Đăng Ma
// QUY TẮC BẤT BIẾN:
//   - Vùng chơi state.arena (20x20m) hoàn toàn TRỐNG: chỉ lát sàn phẳng (y <= 0) và vẽ hoa văn phẳng (y = 0.004).
//   - Mọi khối kiến trúc & đồ trang trí có chiều cao đều đặt sát biên ngoài hoặc bên ngoài state.arena.
//   - Không sửa state, không dùng state.rng, không cấp phát object trong vòng lặp vẽ.

import * as THREE from 'three';
import {
  PALETTE,
  createToonLanternMaterial,
  createOutlineMaterial,
  buildSmoothNormalGeometry,
  createFloorMotifMaterial,
  createSubterraneanWaterMaterial,
} from './shaders/index.js';

// Khai báo tĩnh đường dẫn 18 asset .glb nén Draco để Vite đóng gói chính xác khi npm run build.
const ENV_MODEL_URLS = Object.freeze({
  floor_stone_a: new URL('../../assets/environment/floor_stone_a.glb', import.meta.url).href,
  floor_stone_b: new URL('../../assets/environment/floor_stone_b.glb', import.meta.url).href,
  floor_stone_c: new URL('../../assets/environment/floor_stone_c.glb', import.meta.url).href,
  floor_stone_d: new URL('../../assets/environment/floor_stone_d.glb', import.meta.url).href,
  wall_segment: new URL('../../assets/environment/wall_segment.glb', import.meta.url).href,
  wall_corner: new URL('../../assets/environment/wall_corner.glb', import.meta.url).href,
  arch_gate: new URL('../../assets/environment/arch_gate.glb', import.meta.url).href,
  stone_steps: new URL('../../assets/environment/stone_steps.glb', import.meta.url).href,
  broken_pillar: new URL('../../assets/environment/broken_pillar.glb', import.meta.url).href,
  stone_lantern: new URL('../../assets/environment/stone_lantern.glb', import.meta.url).href,
  broken_statue: new URL('../../assets/environment/broken_statue.glb', import.meta.url).href,
  wall_roots: new URL('../../assets/environment/wall_roots.glb', import.meta.url).href,
  iron_chains: new URL('../../assets/environment/iron_chains.glb', import.meta.url).href,
  water_puddle: new URL('../../assets/environment/water_puddle.glb', import.meta.url).href,
  inscribed_stele: new URL('../../assets/environment/inscribed_stele.glb', import.meta.url).href,
  cobweb: new URL('../../assets/environment/cobweb.glb', import.meta.url).href,
  bone_pile: new URL('../../assets/environment/bone_pile.glb', import.meta.url).href,
  market_stall: new URL('../../assets/environment/market_stall.glb', import.meta.url).href,
});

// Cấu hình từng bucket InstancedMesh: sức chứa tối đa và có vẽ viền outline hay không.
const BUCKET_SPECS = Object.freeze([
  { key: 'floor_stone_a', maxCount: 180, kind: 'floor', outline: false },
  { key: 'floor_stone_b', maxCount: 180, kind: 'floor', outline: false },
  { key: 'floor_stone_c', maxCount: 160, kind: 'floor', outline: false },
  { key: 'floor_stone_d', maxCount: 96, kind: 'floor', outline: false },
  { key: 'wall_segment', maxCount: 96, kind: 'arch', outline: true },
  { key: 'wall_corner', maxCount: 24, kind: 'arch', outline: true },
  { key: 'arch_gate', maxCount: 12, kind: 'arch', outline: true },
  { key: 'stone_steps', maxCount: 32, kind: 'arch', outline: true },
  { key: 'broken_pillar', maxCount: 40, kind: 'arch', outline: true },
  { key: 'stone_lantern', maxCount: 32, kind: 'prop', outline: true },
  { key: 'broken_statue', maxCount: 24, kind: 'prop', outline: true },
  { key: 'wall_roots', maxCount: 36, kind: 'prop', outline: false },
  { key: 'iron_chains', maxCount: 36, kind: 'prop', outline: false },
  { key: 'water_puddle', maxCount: 32, kind: 'flatProp', outline: false },
  { key: 'inscribed_stele', maxCount: 24, kind: 'prop', outline: true },
  { key: 'cobweb', maxCount: 36, kind: 'prop', outline: false },
  { key: 'bone_pile', maxCount: 32, kind: 'prop', outline: false },
  { key: 'market_stall', maxCount: 24, kind: 'prop', outline: true },
]);

// Bảng sắc thái không khí riêng cho từng phòng (vẫn giữ đèn lồng cam ấm là nguồn sáng chính).
const ROOM_THEMES = Object.freeze({
  1: {
    // Phòng 1: Cổng thành ngầm - đá thành cổ tím xám uy nghiêm
    floorTint: 0xd8d0e8,
    archTint: 0xdcd4ec,
    propTint: 0xe2dbed,
    shadowTint: 0x6a5a8a,
    motifTint: 0x7b6d96,
    motifGlow: 0x5c738f,
    waterMode: 0.0,
    deepColor: 0x0c0a14,
    rippleColor: 0x2c2640,
    outerY: -0.78,
    fogNear: 20.0,
    fogFar: 44.0,
  },
  2: {
    // Phòng 2: Chợ bỏ hoang - sắc đất bụi cổ phai màu, ấm trầm hoang phế
    floorTint: 0xe0d2cb,
    archTint: 0xdfd0ca,
    propTint: 0xe8dcd4,
    shadowTint: 0x6e587d,
    motifTint: 0x8c7365,
    motifGlow: 0x7d6248,
    waterMode: 0.0,
    deepColor: 0x0d0a12,
    rippleColor: 0x332838,
    outerY: -0.65,
    fogNear: 20.0,
    fogFar: 44.0,
  },
  3: {
    // Phòng 3: Kênh nước ngầm - đá rêu ẩm ướt pha lam chàm sâu thẳm
    floorTint: 0xc8dce0,
    archTint: 0xcadbe3,
    propTint: 0xd4e3e8,
    shadowTint: 0x526b8c,
    motifTint: 0x5d8794,
    motifGlow: 0x3b8c99,
    waterMode: 1.0,
    deepColor: 0x0d2230,
    rippleColor: 0x4ca6ba,
    outerY: -0.52,
    fogNear: 20.0,
    fogFar: 45.0,
  },
  4: {
    // Phòng 4: Đền thờ đổ nát - tím huyền bí rêu phong, cổ kính linh thiêng
    floorTint: 0xd6cde8,
    archTint: 0xd9cef0,
    propTint: 0xe2daf2,
    shadowTint: 0x6d5691,
    motifTint: 0x8870ab,
    motifGlow: 0x7d59b8,
    waterMode: 0.0,
    deepColor: 0x0b0814,
    rippleColor: 0x382a52,
    outerY: -0.75,
    fogNear: 21.0,
    fogFar: 46.0,
  },
  5: {
    // Phòng 5: Điện của Thôn Đăng Ma - đại điện hắc diện thạch mênh mông, uy nghi
    floorTint: 0xc6badb,
    archTint: 0xcfc2e6,
    propTint: 0xdcd2f0,
    shadowTint: 0x634b8f,
    motifTint: 0x8f68c4,
    motifGlow: 0x8b4fd9,
    waterMode: 0.0,
    deepColor: 0x090612,
    rippleColor: 0x452d6b,
    outerY: -0.82,
    fogNear: 25.0,
    fogFar: 56.0,
  },
});

const FLOOR_KEYS = ['floor_stone_a', 'floor_stone_b', 'floor_stone_c', 'floor_stone_d'];

// Biến tạm dùng lại khi dựng ma trận InstancedMesh (tránh cấp phát dư thừa).
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _col = new THREE.Color();
const _white = new THREE.Color(0xffffff);

/** Bộ sinh số giả ngẫu nhiên thuần tuý (không đụng vào state.rng của logic). */
function createLocalRng(seed) {
  let s = (seed >>> 0) || 0x6d2b79f5;
  return function next() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Chuẩn hoá BufferGeometry từ .glb sang attribute aPartColor (vec3) cho shader InstancedMesh. */
function prepareEnvGeometry(srcMesh) {
  const geom = srcMesh.geometry.clone();
  if (!geom.getAttribute('normal')) {
    geom.computeVertexNormals();
  }
  const vertCount = geom.getAttribute('position').count;
  const partColors = new Float32Array(vertCount * 3);
  const srcColor = geom.getAttribute('color');

  if (srcColor) {
    for (let i = 0; i < vertCount; i++) {
      // Nâng độ sáng tuyến tính của vertex color để các diện vát đá 3D bắt 3 bậc sáng toon sắc nét dưới đèn lồng.
      partColors[i * 3] = Math.min(1.0, srcColor.getX(i) * 2.65);
      partColors[i * 3 + 1] = Math.min(1.0, srcColor.getY(i) * 2.65);
      partColors[i * 3 + 2] = Math.min(1.0, srcColor.getZ(i) * 2.65);
    }
    geom.deleteAttribute('color');
  } else {
    partColors.fill(1.0);
  }

  geom.setAttribute('aPartColor', new THREE.BufferAttribute(partColors, 3));
  return geom;
}

/** Tạo geometry tam giác siêu nhỏ giữ chỗ trong vài chục ms đầu khi đang giải mã Draco. */
function createPlaceholderGeometry(withSmoothNormal) {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  geom.setAttribute('aPartColor', new THREE.BufferAttribute(new Float32Array(9).fill(1), 3));
  if (withSmoothNormal) {
    geom.setAttribute('aSmoothNormal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  }
  return geom;
}

/**
 * Khởi tạo hệ thống dựng phòng môi trường thành phố ngầm.
 * @param {THREE.Scene} scene
 * @param {object} initialState
 * @param {ReturnType<import('./shaders/index.js').createLanternUniforms>} sharedUniforms
 * @param {import('three/addons/loaders/GLTFLoader.js').GLTFLoader} gltfLoader
 */
export function createEnvironmentRenderer(scene, initialState, sharedUniforms, gltfLoader) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'UndergroundEnvironment';
  scene.add(rootGroup);

  // Vật liệu dùng chung theo nhóm để tối thiểu hoá số shader program và giữ màu đồng nhất theo phòng.
  const floorMat = createToonLanternMaterial(
    {
      color: 0xffffff,
      surfaceMode: 'floorMesh',
      usePartColor: true,
      lightHeightBias: 0.68,
      rimStrength: 0.14,
      ambientOutside: 0.065,
    },
    sharedUniforms,
  );

  const archMat = createToonLanternMaterial(
    {
      color: 0xffffff,
      surfaceMode: 'default',
      usePartColor: true,
      lightHeightBias: 0.52,
      rimStrength: 0.52,
      ambientOutside: 0.155,
    },
    sharedUniforms,
  );

  const propMat = createToonLanternMaterial(
    {
      color: 0xffffff,
      surfaceMode: 'default',
      usePartColor: true,
      lightHeightBias: 0.46,
      rimStrength: 0.60,
      ambientOutside: 0.165,
    },
    sharedUniforms,
  );

  const puddleMat = createToonLanternMaterial(
    {
      color: 0xd6f0ff,
      surfaceMode: 'default',
      usePartColor: true,
      lightHeightBias: 0.85,
      rimStrength: 0.92,
      ambientOutside: 0.12,
    },
    sharedUniforms,
  );

  const archOutlineMat = createOutlineMaterial({ width: 0.028, color: PALETTE.outline }, sharedUniforms);
  const propOutlineMat = createOutlineMaterial({ width: 0.022, color: PALETTE.outline }, sharedUniforms);

  // Mặt sàn dự phòng tức thì trong vài chục ms đầu trước khi 4 file sàn .glb giải mã xong.
  const fallbackFloorMat = createToonLanternMaterial(
    {
      color: PALETTE.floor,
      surfaceMode: 'floor',
      lightHeightBias: 0.65,
      rimStrength: 0.08,
      ambientOutside: 0.012,
    },
    sharedUniforms,
  );
  const fallbackFloor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fallbackFloorMat);
  fallbackFloor.rotation.x = -Math.PI / 2;
  fallbackFloor.position.y = -0.005;
  rootGroup.add(fallbackFloor);

  // Lớp hoa văn phẳng tuyệt đối trên mặt sàn vùng chơi (y = 0.004, không cản di chuyển).
  const floorMotifMat = createFloorMotifMaterial(sharedUniforms);
  const floorMotifMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), floorMotifMat);
  floorMotifMesh.rotation.x = -Math.PI / 2;
  floorMotifMesh.position.y = 0.004;
  floorMotifMesh.renderOrder = 1;
  rootGroup.add(floorMotifMesh);

  // Mặt nước kênh ngầm / nền đại vực bên ngoài biên vùng chơi (1 draw call).
  const outerWaterMat = createSubterraneanWaterMaterial(sharedUniforms);
  const outerPlaneMesh = new THREE.Mesh(new THREE.PlaneGeometry(68, 68), outerWaterMat);
  outerPlaneMesh.rotation.x = -Math.PI / 2;
  outerPlaneMesh.position.y = -0.75;
  rootGroup.add(outerPlaneMesh);

  // Khởi tạo toàn bộ các bucket InstancedMesh cố định một lần duy nhất.
  const buckets = Object.create(null);
  let loadedFloorVariants = 0;

  for (let i = 0; i < BUCKET_SPECS.length; i++) {
    const spec = BUCKET_SPECS[i];
    const mat =
      spec.kind === 'floor'
        ? floorMat
        : spec.kind === 'arch'
          ? archMat
          : spec.kind === 'flatProp'
            ? puddleMat
            : propMat;

    const placeholderGeo = createPlaceholderGeometry(false);
    const mesh = new THREE.InstancedMesh(placeholderGeo, mat, spec.maxCount);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    // Khởi tạo sẵn buffer instanceColor để shader không phải biên dịch lại khi đổi phòng.
    for (let c = 0; c < spec.maxCount; c++) {
      mesh.setColorAt(c, _white);
    }
    rootGroup.add(mesh);

    let outlineMesh = null;
    if (spec.outline) {
      const placeholderOutlineGeo = createPlaceholderGeometry(true);
      const outMat = spec.kind === 'arch' ? archOutlineMat : propOutlineMat;
      outlineMesh = new THREE.InstancedMesh(placeholderOutlineGeo, outMat, spec.maxCount);
      // Chia sẻ trực tiếp cùng một InstancedBufferAttribute ma trận để tiết kiệm bộ nhớ & CPU!
      outlineMesh.instanceMatrix = mesh.instanceMatrix;
      outlineMesh.frustumCulled = false;
      outlineMesh.count = 0;
      outlineMesh.visible = false;
      outlineMesh.renderOrder = -1;
      rootGroup.add(outlineMesh);
    }

    buckets[spec.key] = {
      key: spec.key,
      kind: spec.kind,
      maxCount: spec.maxCount,
      mesh,
      outlineMesh,
      loaded: false,
      writeCount: 0,
    };

    gltfLoader.load(
      ENV_MODEL_URLS[spec.key],
      (gltf) => {
        let foundMesh = null;
        gltf.scene.traverse((node) => {
          if (!foundMesh && node.isMesh) foundMesh = node;
        });
        if (!foundMesh) return;

        const readyGeo = prepareEnvGeometry(foundMesh);
        const oldGeo = mesh.geometry;
        mesh.geometry = readyGeo;
        oldGeo.dispose();

        if (outlineMesh) {
          const smoothGeo = buildSmoothNormalGeometry(readyGeo);
          const oldOutGeo = outlineMesh.geometry;
          outlineMesh.geometry = smoothGeo;
          oldOutGeo.dispose();
        }

        buckets[spec.key].loaded = true;
        if (spec.kind === 'floor') {
          loadedFloorVariants++;
          if (loadedFloorVariants >= FLOOR_KEYS.length) {
            fallbackFloor.visible = false;
          }
        }
      },
      undefined,
      (err) => {
        console.error(`Không nạp được asset môi trường ${spec.key}:`, err);
      },
    );
  }

  // Trạng thái phòng đang dựng (chỉ đọc từ state, không bao giờ sửa state).
  let currentRoomIndex = -1;
  let currentSeed = NaN;
  let curMinX = NaN;
  let curMaxX = NaN;
  let curMinZ = NaN;
  let curMaxZ = NaN;
  let currentForceRoomOne = false;
  let pendingRebuild = true;
  const menuArenaBuf = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };

  /** Xoá bộ đếm ghi tạm trước khi dựng bố cục phòng mới. */
  function beginLayout() {
    for (let i = 0; i < BUCKET_SPECS.length; i++) {
      buckets[BUCKET_SPECS[i].key].writeCount = 0;
    }
  }

  /** Đẩy toàn bộ dữ liệu ma trận & màu sắc đã ghi của phòng mới lên GPU. */
  function commitLayout() {
    for (let i = 0; i < BUCKET_SPECS.length; i++) {
      const b = buckets[BUCKET_SPECS[i].key];
      b.mesh.count = b.writeCount;
      b.mesh.visible = b.writeCount > 0;
      b.mesh.instanceMatrix.needsUpdate = true;
      if (b.mesh.instanceColor) {
        b.mesh.instanceColor.needsUpdate = true;
      }
      if (b.outlineMesh) {
        b.outlineMesh.count = b.writeCount;
        b.outlineMesh.visible = b.writeCount > 0;
      }
    }
  }

  /** Ghi một thể hiện vào bucket InstancedMesh (hỗ trợ xoay Euler và màu nhấn riêng). */
  function pushRawInstance(key, x, y, z, rotY = 0, sx = 1, sy = 1, sz = 1, tintHex = 0xffffff, rotX = 0, rotZ = 0) {
    const b = buckets[key];
    if (!b || b.writeCount >= b.maxCount) return;
    const idx = b.writeCount++;
    _pos.set(x, y, z);
    _euler.set(rotX, rotY, rotZ, 'YXZ');
    _quat.setFromEuler(_euler);
    _scale.set(Math.max(0.05, sx), Math.max(0.05, sy), Math.max(0.05, sz));
    _mat4.compose(_pos, _quat, _scale);
    b.mesh.setMatrixAt(idx, _mat4);
    _col.setHex(tintHex);
    b.mesh.setColorAt(idx, _col);
  }

  /**
   * Đặt khối kiến trúc hoặc đồ trang trí có chiều cao.
   * Chốt chặn an toàn tuyệt đối: nếu toạ độ lọt vào bên trong vùng chơi state.arena,
   * tự động đẩy ra sát mép biên gần nhất để không bao giờ tạo vật cản vô hình trong sân 20x20m!
   */
  function addSafePerimeterObject(arena, key, x, y, z, rotY = 0, sx = 1, sy = 1, sz = 1, tintHex = 0xffffff, rotX = 0, rotZ = 0) {
    let px = x;
    let pz = z;
    const margin = 0.02;
    if (
      px > arena.minX + margin &&
      px < arena.maxX - margin &&
      pz > arena.minZ + margin &&
      pz < arena.maxZ - margin
    ) {
      const dLeft = px - arena.minX;
      const dRight = arena.maxX - px;
      const dNorth = pz - arena.minZ;
      const dSouth = arena.maxZ - pz;
      const minD = Math.min(dLeft, dRight, dNorth, dSouth);
      if (minD === dNorth) pz = arena.minZ - margin;
      else if (minD === dLeft) px = arena.minX - margin;
      else if (minD === dRight) px = arena.maxX + margin;
      else pz = arena.maxZ + margin;
    }
    pushRawInstance(key, px, y, pz, rotY, sx, sy, sz, tintHex, rotX, rotZ);
  }

  /** Lát một ô sàn phẳng (2m x 2m) tại tâm (x, y, z). */
  function addFloorTile(key, x, y, z, rotSteps = 0, tintHex = 0xffffff) {
    pushRawInstance(key, x, y, z, (rotSteps & 3) * (Math.PI * 0.5), 1, 1, 1, tintHex);
  }

  /** Tạo sắc độ đá ngẫu nhiên nhẹ quanh màu chuẩn để mặt sàn và tường tự nhiên, không lặp máy móc. */
  function stoneShade(rng, baseBrightness = 0.94, spread = 0.12) {
    const v = Math.max(0.65, Math.min(1.0, baseBrightness + (rng() - 0.5) * spread));
    const byte = Math.round(v * 255);
    return (byte << 16) | (byte << 8) | byte;
  }

  /**
   * Dựng lại toàn bộ không gian phòng dựa trên state.room.index (1..5) và state.arena.
   * Khi forceRoomOne = true (cảnh sảnh chính 'menu'), luôn dựng sàn Phòng 1 (Cổng thành ngầm) mà không sửa state.
   */
  function rebuildRoom(state, forceRoomOne = false) {
    let arena = state.arena;
    if (forceRoomOne) {
      const halfW = (state.data?.rooms?.arena?.width ?? 20) * 0.5;
      const halfD = (state.data?.rooms?.arena?.depth ?? 20) * 0.5;
      menuArenaBuf.minX = -halfW;
      menuArenaBuf.maxX = halfW;
      menuArenaBuf.minZ = -halfD;
      menuArenaBuf.maxZ = halfD;
      arena = menuArenaBuf;
    }
    const tileSize = state.data?.rooms?.tileSize ?? 2;
    const rawIndex = forceRoomOne ? 1 : (state.room?.index ?? 1);
    const isBossRoom = forceRoomOne ? false : Boolean(state.room?.isBoss);
    const themeIndex = isBossRoom ? 5 : ((rawIndex - 1) % 5) + 1;
    const theme = ROOM_THEMES[themeIndex] || ROOM_THEMES[1];
    // Cố định hạt giống kiến trúc cho Phòng 1 (Cổng thành ngầm) để lúc từ sảnh 'menu' trượt sang 'gameIntro' mặt sàn đá liền mạch 100%, không nhảy gạch.
    const effectiveSeed = themeIndex === 1 ? 1 : (state.seed ?? 1);

    currentRoomIndex = rawIndex;
    currentSeed = effectiveSeed;
    curMinX = arena.minX;
    curMaxX = arena.maxX;
    curMinZ = arena.minZ;
    curMaxZ = arena.maxZ;
    currentForceRoomOne = forceRoomOne;
    pendingRebuild = false;

    // 1. Cập nhật uArenaBounds và các uniform không khí của phòng.
    sharedUniforms.uArenaBounds.value.set(arena.minX, arena.maxX, arena.minZ, arena.maxZ);
    sharedUniforms.uTileSize.value = tileSize;
    sharedUniforms.uShadowTint.value.setHex(theme.shadowTint);
    sharedUniforms.uFogNear.value = theme.fogNear;
    sharedUniforms.uFogFar.value = theme.fogFar;

    floorMat.uniforms.uColor.value.setHex(theme.floorTint);
    archMat.uniforms.uColor.value.setHex(theme.archTint);
    propMat.uniforms.uColor.value.setHex(theme.propTint);

    floorMotifMat.uniforms.uRoomTheme.value = themeIndex;
    floorMotifMat.uniforms.uMotifTint.value.setHex(theme.motifTint);
    floorMotifMat.uniforms.uMotifGlow.value.setHex(theme.motifGlow);

    outerWaterMat.uniforms.uWaterMode.value = theme.waterMode;
    outerWaterMat.uniforms.uDeepColor.value.setHex(theme.deepColor);
    outerWaterMat.uniforms.uRippleColor.value.setHex(theme.rippleColor);

    const w = arena.maxX - arena.minX;
    const d = arena.maxZ - arena.minZ;
    const cx = (arena.minX + arena.maxX) * 0.5;
    const cz = (arena.minZ + arena.maxZ) * 0.5;

    fallbackFloor.scale.set(w, d, 1);
    fallbackFloor.position.set(cx, -0.005, cz);

    floorMotifMesh.scale.set(w, d, 1);
    floorMotifMesh.position.set(cx, 0.004, cz);

    outerPlaneMesh.position.set(cx, theme.outerY, cz);

    const rng = createLocalRng(((currentSeed | 0) ^ Math.imul(rawIndex, 0x9e3779b1)) >>> 0);

    beginLayout();

    if (themeIndex === 1) {
      buildRoom1UndergroundGate(arena, tileSize, rng);
    } else if (themeIndex === 2) {
      buildRoom2AbandonedMarket(arena, tileSize, rng);
    } else if (themeIndex === 3) {
      buildRoom3SubterraneanCanal(arena, tileSize, rng);
    } else if (themeIndex === 4) {
      buildRoom4RuinedShrine(arena, tileSize, rng);
    } else {
      buildRoom5DevourerHall(arena, tileSize, rng);
    }

    commitLayout();
  }

  /**
   * PHÒNG 1: CỔNG THÀNH NGẦM
   * Đại lộ đá Bắc–Nam dẫn qua cổng thành vòm lớn có song sắt & xích phong ấn,
   * tường đá kiên cố có hốc canh gác, bia đá Hộ Thành và rễ cây đại thụ đâm xuyên từ mặt đất.
   */
  function buildRoom1UndergroundGate(arena, tileSize, rng) {
    const cols = Math.round((arena.maxX - arena.minX) / tileSize);
    const rows = Math.round((arena.maxZ - arena.minZ) / tileSize);
    const midColA = Math.floor(cols / 2) - 1;
    const midColB = Math.floor(cols / 2);

    // 1. Lát sàn phẳng 20x20m bên trong vùng chơi.
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tx = arena.minX + (c + 0.5) * tileSize;
        const tz = arena.minZ + (r + 0.5) * tileSize;
        const shade = stoneShade(rng, 0.94, 0.12);
        if (c === midColA || c === midColB) {
          // Đại lộ chính từ cổng Bắc xuống cổng Nam.
          const key = r === 1 || r === rows - 2 ? 'floor_stone_d' : 'floor_stone_c';
          const rot = key === 'floor_stone_d' ? 1 : (r + c) & 1;
          addFloorTile(key, tx, 0, tz, rot, shade);
        } else if (r === 1 && (c === 2 || c === cols - 3)) {
          addFloorTile('floor_stone_d', tx, 0, tz, 1, shade);
        } else {
          const isEdge = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
          const key = isEdge && rng() < 0.58 ? 'floor_stone_b' : rng() < 0.35 ? 'floor_stone_b' : 'floor_stone_a';
          addFloorTile(key, tx, 0, tz, (rng() * 4) | 0, shade);
        }
      }
    }

    // Thềm đá dẫn vào trước cổng Bắc (bên ngoài vùng chơi).
    for (let stepRow = 1; stepRow <= 2; stepRow++) {
      for (let c = midColA - 1; c <= midColB + 1; c++) {
        const tx = arena.minX + (c + 0.5) * tileSize;
        const tz = arena.minZ - (stepRow - 0.5) * tileSize;
        addFloorTile('floor_stone_c', tx, 0, tz, 0, 0xdad2eb);
      }
    }

    // 2. Bốn trụ góc thành kiên cố.
    addSafePerimeterObject(arena, 'wall_corner', arena.minX - 0.34, 0, arena.minZ - 0.34, 0);
    addSafePerimeterObject(arena, 'wall_corner', arena.maxX + 0.34, 0, arena.minZ - 0.34, -Math.PI * 0.5);
    addSafePerimeterObject(arena, 'wall_corner', arena.minX - 0.34, 0, arena.maxZ + 0.34, Math.PI * 0.5, 1, 0.78, 1);
    addSafePerimeterObject(arena, 'wall_corner', arena.maxX + 0.34, 0, arena.maxZ + 0.34, Math.PI, 1, 0.78, 1);

    // 3. Cổng thành Bắc uy nghi (rộng 4m = 2 ô giữa) + bậc thềm dẫn từ tầng trên xuống + xích sắt khoá cổng.
    const cx = (arena.minX + arena.maxX) * 0.5;
    addSafePerimeterObject(arena, 'arch_gate', cx, 0, arena.minZ - 0.56, 0, 1.06, 1.08, 1.05);
    addSafePerimeterObject(arena, 'stone_steps', cx - 1.0, 0, arena.minZ - 2.1, 0);
    addSafePerimeterObject(arena, 'stone_steps', cx + 1.0, 0, arena.minZ - 2.1, 0);
    addSafePerimeterObject(arena, 'iron_chains', cx, 0.65, arena.minZ - 0.25, 0, 1.18, 1.1, 1.0);

    // Đèn đá tắt & Bia đá Hộ Thành đối xứng hai bên cổng chính (trong hốc thềm ngoài biên).
    addSafePerimeterObject(arena, 'stone_lantern', cx - 2.65, 0, arena.minZ - 0.68, 0.2);
    addSafePerimeterObject(arena, 'stone_lantern', cx + 2.65, 0, arena.minZ - 0.68, -0.2);
    addSafePerimeterObject(arena, 'inscribed_stele', cx - 4.8, 0, arena.minZ - 0.85, 0.12);
    addSafePerimeterObject(arena, 'inscribed_stele', cx + 4.8, 0, arena.minZ - 0.85, -0.12);

    // Tường Bắc (chừa 2 ô giữa cho cổng thành và mở 2 hốc canh lùi nhẹ ở c = 2, cols - 3).
    for (let c = 0; c < cols; c++) {
      if (c === midColA || c === midColB) continue;
      const tx = arena.minX + (c + 0.5) * tileSize;
      const isAlcove = c === 2 || c === cols - 3;
      const wz = isAlcove ? arena.minZ - 1.35 : arena.minZ - 0.32;
      if (isAlcove) {
        addFloorTile('floor_stone_b', tx, 0, arena.minZ - 0.75, 0, 0xc8c0d8);
      }
      addSafePerimeterObject(arena, 'wall_segment', tx, 0, wz, 0, 1, isAlcove ? 1.12 : 1.0, 1, stoneShade(rng));
    }

    // Tường Tây & Đông kèm hốc canh (alcove) chứa tượng gãy, cột đá vỡ, rễ cây và mạng nhện.
    for (let r = 0; r < rows; r++) {
      const tz = arena.minZ + (r + 0.5) * tileSize;
      const westAlcove = r === 2 || r === 6;
      const eastAlcove = r === 3 || r === 7;

      if (westAlcove) {
        addFloorTile('floor_stone_b', arena.minX - 0.75, 0, tz, 1, 0xc8c0d8);
        addSafePerimeterObject(arena, 'wall_segment', arena.minX - 1.38, 0, tz, Math.PI * 0.5, 1, 1.08, 1);
      } else {
        addSafePerimeterObject(arena, 'wall_segment', arena.minX - 0.32, 0, tz, Math.PI * 0.5, 1, 1.0, 1, stoneShade(rng));
      }

      if (eastAlcove) {
        addFloorTile('floor_stone_b', arena.maxX + 0.75, 0, tz, 3, 0xc8c0d8);
        addSafePerimeterObject(arena, 'wall_segment', arena.maxX + 1.38, 0, tz, -Math.PI * 0.5, 1, 0.85, 1);
      } else {
        // Cạnh Đông gần camera hạ thấp vừa phải để không che khuất tầm nhìn.
        addSafePerimeterObject(arena, 'wall_segment', arena.maxX + 0.32, 0, tz, -Math.PI * 0.5, 1, 0.74, 1, stoneShade(rng));
      }
    }

    // Tường Nam (gần camera): tường thành thấp + hai trụ cổng vỡ đánh dấu lối đi tiếp xuống tầng sâu.
    for (let c = 0; c < cols; c++) {
      const tx = arena.minX + (c + 0.5) * tileSize;
      if (c === midColA || c === midColB) {
        addFloorTile('floor_stone_c', tx, -0.02, arena.maxZ + 1.0, 0, 0xbab2cc);
        addSafePerimeterObject(arena, 'wall_segment', tx, 0, arena.maxZ + 0.32, Math.PI, 1, 0.24, 1);
      } else {
        addSafePerimeterObject(arena, 'wall_segment', tx, 0, arena.maxZ + 0.32, Math.PI, 1, 0.66, 1, stoneShade(rng));
      }
    }
    addSafePerimeterObject(arena, 'broken_pillar', cx - 2.35, 0, arena.maxZ + 0.65, 0.4);
    addSafePerimeterObject(arena, 'broken_pillar', cx + 2.35, 0, arena.maxZ + 0.65, -0.6);

    // 4. Đồ trang trí chi tiết kể chuyện quanh cổng thành (100% ngoài biên vùng chơi).
    addSafePerimeterObject(arena, 'broken_statue', arena.minX - 0.72, 0, arena.minZ + 5.0, Math.PI * 0.45);
    addSafePerimeterObject(arena, 'broken_pillar', arena.minX - 0.72, 0, arena.minZ + 13.0, 0.8);
    addSafePerimeterObject(arena, 'stone_lantern', arena.maxX + 0.72, 0, arena.minZ + 7.0, -Math.PI * 0.5);
    addSafePerimeterObject(arena, 'broken_pillar', arena.maxX + 0.72, 0, arena.minZ + 15.0, -0.4);

    // Rễ cây cổ thụ đâm xuyên tường đá & xích sắt treo tường.
    addSafePerimeterObject(arena, 'wall_roots', cx - 6.8, 0, arena.minZ - 0.06, 0, 1.05, 1.05, 1.0);
    addSafePerimeterObject(arena, 'wall_roots', cx + 6.9, 0, arena.minZ - 0.06, 0, 0.95, 1.0, 1.0);
    addSafePerimeterObject(arena, 'wall_roots', arena.minX - 0.06, 0, arena.minZ + 3.0, Math.PI * 0.5);
    addSafePerimeterObject(arena, 'wall_roots', arena.minX - 0.06, 0, arena.minZ + 16.8, Math.PI * 0.5);
    addSafePerimeterObject(arena, 'iron_chains', arena.minX - 0.08, 0.08, arena.minZ + 9.0, Math.PI * 0.5);

    // Mạng nhện góc thành, đống xương lính gác cổ & vũng nước đọng chân cổng.
    addSafePerimeterObject(arena, 'cobweb', arena.minX - 0.08, 0.12, arena.minZ + 0.55, Math.PI * 0.25);
    addSafePerimeterObject(arena, 'cobweb', arena.maxX + 0.08, 0.12, arena.minZ + 0.55, -Math.PI * 0.25);
    addSafePerimeterObject(arena, 'cobweb', cx - 1.75, 0.95, arena.minZ - 0.22, 0);
    addSafePerimeterObject(arena, 'bone_pile', arena.minX - 0.65, 0, arena.minZ + 12.2, 0.5);
    addSafePerimeterObject(arena, 'bone_pile', cx + 5.6, 0, arena.minZ - 0.58, -0.4);
    addSafePerimeterObject(arena, 'water_puddle', cx - 3.6, 0, arena.minZ - 0.62, 0.3);
  }

  /**
   * PHÒNG 2: CHỢ BỎ HOANG
   * Quảng trường giao thương ngầm chia ô gian hàng, hai dãy phố sạp hàng gỗ mục mái vải rách,
   * vò gốm vỡ, đèn đá tắt trước hiên tiệm, mạng nhện và bảng bia khắc lệ chợ xưa.
   */
  function buildRoom2AbandonedMarket(arena, tileSize, rng) {
    const cols = Math.round((arena.maxX - arena.minX) / tileSize);
    const rows = Math.round((arena.maxZ - arena.minZ) / tileSize);

    // 1. Lát sàn quảng trường chợ phẳng: lối chữ thập lát đá nhẵn, 4 góc phân lô gian hàng.
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tx = arena.minX + (c + 0.5) * tileSize;
        const tz = arena.minZ + (r + 0.5) * tileSize;
        const shade = stoneShade(rng, 0.94, 0.14);
        const isCenterCross = c === 4 || c === 5 || r === 4 || r === 5;
        const isPlazaCore = c >= 3 && c <= 6 && r >= 3 && r <= 6;

        if (isPlazaCore && (c === 4 || c === 5) && (r === 4 || r === 5)) {
          addFloorTile('floor_stone_c', tx, 0, tz, (r + c) & 3, shade);
        } else if (isCenterCross) {
          addFloorTile('floor_stone_a', tx, 0, tz, (rng() * 4) | 0, shade);
        } else if ((c === 1 || c === 8) && (r === 1 || r === 8)) {
          addFloorTile('floor_stone_c', tx, 0, tz, 0, shade);
        } else {
          addFloorTile(rng() < 0.52 ? 'floor_stone_b' : 'floor_stone_a', tx, 0, tz, (rng() * 4) | 0, shade);
        }
      }
    }

    // Hiên đá mở rộng bên ngoài biên Bắc và Tây làm dãy phố sạp chợ (ngoài vùng chơi!).
    for (let c = 0; c < cols; c++) {
      const tx = arena.minX + (c + 0.5) * tileSize;
      addFloorTile('floor_stone_b', tx, 0, arena.minZ - 1.0, 0, 0xd0c4be);
    }
    for (let r = 0; r < rows; r++) {
      const tz = arena.minZ + (r + 0.5) * tileSize;
      addFloorTile('floor_stone_b', arena.minX - 1.0, 0, tz, 1, 0xd0c4be);
    }

    // 2. Bốn góc tường phố chợ + 2 cổng vòm lối vào phường buôn (Bắc & Tây).
    addSafePerimeterObject(arena, 'wall_corner', arena.minX - 2.1, 0, arena.minZ - 2.1, 0);
    addSafePerimeterObject(arena, 'wall_corner', arena.maxX + 0.35, 0, arena.minZ - 2.1, -Math.PI * 0.5);
    addSafePerimeterObject(arena, 'wall_corner', arena.minX - 2.1, 0, arena.maxZ + 0.35, Math.PI * 0.5, 1, 0.78, 1);
    addSafePerimeterObject(arena, 'wall_corner', arena.maxX + 0.35, 0, arena.maxZ + 0.35, Math.PI, 1, 0.74, 1);

    // Tường hậu dãy tiệm Bắc (lùi ra z = minZ - 2.1 để tạo hiên sạp chợ 2m bên ngoài sân đấu!).
    for (let c = -1; c < cols; c++) {
      const tx = arena.minX + (c + 0.5) * tileSize;
      if (c === 4 || c === 5) continue;
      addSafePerimeterObject(arena, 'wall_segment', tx, 0, arena.minZ - 2.15, 0, 1, 1.05, 1, stoneShade(rng));
    }
    addSafePerimeterObject(arena, 'arch_gate', 0, 0, arena.minZ - 2.2, 0);
    // Gờ đá vỉa hè siêu thấp (0.24m) ngay tại z = minZ - 0.18 để người chơi thấy rõ ranh giới sân chợ.
    for (let c = 0; c < cols; c++) {
      if (c === 4 || c === 5) continue;
      const tx = arena.minX + (c + 0.5) * tileSize;
      addSafePerimeterObject(arena, 'wall_segment', tx, 0, arena.minZ - 0.22, 0, 1, 0.18, 0.55);
    }

    // Tường hậu dãy tiệm Tây (lùi ra x = minX - 2.15) + cổng vòm Tây.
    for (let r = -1; r < rows; r++) {
      const tz = arena.minZ + (r + 0.5) * tileSize;
      if (r === 4 || r === 5) continue;
      addSafePerimeterObject(arena, 'wall_segment', arena.minX - 2.15, 0, tz, Math.PI * 0.5, 1, 1.05, 1, stoneShade(rng));
    }
    addSafePerimeterObject(arena, 'arch_gate', arena.minX - 2.2, 0, 0, Math.PI * 0.5);
    for (let r = 0; r < rows; r++) {
      if (r === 4 || r === 5) continue;
      const tz = arena.minZ + (r + 0.5) * tileSize;
      addSafePerimeterObject(arena, 'wall_segment', arena.minX - 0.22, 0, tz, Math.PI * 0.5, 1, 0.18, 0.55);
    }

    // Tường Đông & Nam thấp gọn kèm bậc thềm hiên chợ.
    for (let r = 0; r < rows; r++) {
      const tz = arena.minZ + (r + 0.5) * tileSize;
      addSafePerimeterObject(arena, 'wall_segment', arena.maxX + 0.34, 0, tz, -Math.PI * 0.5, 1, 0.70, 1, stoneShade(rng));
    }
    for (let c = 0; c < cols; c++) {
      const tx = arena.minX + (c + 0.5) * tileSize;
      addSafePerimeterObject(arena, 'wall_segment', tx, 0, arena.maxZ + 0.34, Math.PI, 1, 0.64, 1, stoneShade(rng));
    }

    // 3. Hàng loạt SẠP CHỢ BỎ HOANG (market_stall) mái rách & chum vò gốm dọc hiên Bắc, Tây và góc Đông!
    const northStallX = [-7.6, -4.6, 4.6, 7.6];
    for (let i = 0; i < northStallX.length; i++) {
      const sx = northStallX[i];
      const yaw = (rng() - 0.5) * 0.16;
      addSafePerimeterObject(arena, 'market_stall', sx, 0, arena.minZ - 1.15, yaw);
      addSafePerimeterObject(arena, 'cobweb', sx - 0.7, 0.05, arena.minZ - 1.75, 0, 0.85, 0.85, 0.85);
    }

    const westStallZ = [-7.4, -4.4, 4.5, 7.5];
    for (let i = 0; i < westStallZ.length; i++) {
      const sz = westStallZ[i];
      const yaw = Math.PI * 0.5 + (rng() - 0.5) * 0.16;
      addSafePerimeterObject(arena, 'market_stall', arena.minX - 1.15, 0, sz, yaw);
      addSafePerimeterObject(arena, 'cobweb', arena.minX - 1.75, 0.05, sz + 0.65, Math.PI * 0.5, 0.85, 0.85, 0.85);
    }

    // Đèn đá tắt treo/đặt đầu mỗi dãy phố chợ, bia đá khắc quy ước phường buôn, bậc thềm & xương tàn tích.
    addSafePerimeterObject(arena, 'stone_lantern', -2.35, 0, arena.minZ - 0.95, 0.15);
    addSafePerimeterObject(arena, 'stone_lantern', 2.35, 0, arena.minZ - 0.95, -0.15);
    addSafePerimeterObject(arena, 'stone_lantern', arena.minX - 0.95, 0, -2.35, Math.PI * 0.5);
    addSafePerimeterObject(arena, 'stone_lantern', arena.minX - 0.95, 0, 2.35, Math.PI * 0.5);
    addSafePerimeterObject(arena, 'inscribed_stele', 2.45, 0, arena.minZ - 1.65, -0.22);
    addSafePerimeterObject(arena, 'broken_statue', -2.45, 0, arena.minZ - 1.65, 0.25);
    addSafePerimeterObject(arena, 'stone_steps', 0, 0, arena.minZ - 3.3, 0);
    addSafePerimeterObject(arena, 'stone_steps', arena.minX - 3.3, 0, 0, Math.PI * 0.5);

    addSafePerimeterObject(arena, 'bone_pile', -6.2, 0, arena.minZ - 0.9, 0.4);
    addSafePerimeterObject(arena, 'bone_pile', arena.minX - 0.9, 0, 6.1, 1.1);
    addSafePerimeterObject(arena, 'broken_pillar', arena.maxX + 0.85, 0, -6.5, -0.5);
    addSafePerimeterObject(arena, 'market_stall', arena.maxX + 1.25, 0, -2.5, -Math.PI * 0.52);
    addSafePerimeterObject(arena, 'wall_roots', 6.4, 0, arena.minZ - 1.88, 0);
    addSafePerimeterObject(arena, 'wall_roots', arena.minX - 1.88, 0, -6.2, Math.PI * 0.5);
    addSafePerimeterObject(arena, 'iron_chains', 0, 0.72, arena.minZ - 1.95, 0);
  }

  /**
   * PHÒNG 3: KÊNH NƯỚC NGẦM
   * Bến đá vuông nổi giữa lòng kênh nước ngầm tối sẫm lấp lánh sóng, hai rãnh thoát nước sắt trên sàn,
   * các bậc bến tàu đi xuống mặt nước, cống vòm đôi phía xa, xích neo thuyền và vũng nước đọng.
   */
  function buildRoom3SubterraneanCanal(arena, tileSize, rng) {
    const cols = Math.round((arena.maxX - arena.minX) / tileSize);
    const rows = Math.round((arena.maxZ - arena.minZ) / tileSize);

    // 1. Mặt bến đá 20x20m với 2 tuyến rãnh thoát nước ngầm chạy suốt Bắc–Nam.
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tx = arena.minX + (c + 0.5) * tileSize;
        const tz = arena.minZ + (r + 0.5) * tileSize;
        const shade = stoneShade(rng, 0.93, 0.12);
        if (c === 2 || c === cols - 3) {
          addFloorTile('floor_stone_d', tx, 0, tz, 0, shade);
        } else if ((r === 4 || r === 5) && c > 2 && c < cols - 3) {
          addFloorTile('floor_stone_c', tx, 0, tz, (r + c) & 1, shade);
        } else if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) {
          addFloorTile('floor_stone_b', tx, 0, tz, (rng() * 4) | 0, shade);
        } else {
          addFloorTile(rng() < 0.4 ? 'floor_stone_b' : 'floor_stone_a', tx, 0, tz, (rng() * 4) | 0, shade);
        }
      }
    }

    // 2. Gờ lan can bờ kè đá thấp quanh cả 4 cạnh bến (báo biên rõ mà vẫn mở tầm nhìn ra mặt nước kênh!).
    for (let c = 0; c < cols; c++) {
      const tx = arena.minX + (c + 0.5) * tileSize;
      // Chừa khe bậc bến nước tại c = 2, 7 (Bắc) và c = 4, 5 (Nam).
      if (c !== 2 && c !== 7) {
        addSafePerimeterObject(arena, 'wall_segment', tx, -0.35, arena.minZ - 0.28, 0, 1, 0.44, 0.78, stoneShade(rng));
      }
      if (c !== 4 && c !== 5) {
        addSafePerimeterObject(arena, 'wall_segment', tx, -0.35, arena.maxZ + 0.28, Math.PI, 1, 0.42, 0.78, stoneShade(rng));
      }
    }
    for (let r = 0; r < rows; r++) {
      const tz = arena.minZ + (r + 0.5) * tileSize;
      if (r !== 2 && r !== 7) {
        addSafePerimeterObject(arena, 'wall_segment', arena.minX - 0.28, -0.35, tz, Math.PI * 0.5, 1, 0.44, 0.78, stoneShade(rng));
      }
      if (r !== 4 && r !== 5) {
        addSafePerimeterObject(arena, 'wall_segment', arena.maxX + 0.28, -0.35, tz, -Math.PI * 0.5, 1, 0.42, 0.78, stoneShade(rng));
      }
    }

    // 4 trụ neo thuyền ở 4 góc bến đá + đèn đá tắt dẫn luồng.
    const corners = [
      [arena.minX - 0.42, arena.minZ - 0.42, 0],
      [arena.maxX + 0.42, arena.minZ - 0.42, -Math.PI * 0.5],
      [arena.minX - 0.42, arena.maxZ + 0.42, Math.PI * 0.5],
      [arena.maxX + 0.42, arena.maxZ + 0.42, Math.PI],
    ];
    for (let i = 0; i < corners.length; i++) {
      const [kx, kz, krot] = corners[i];
      addSafePerimeterObject(arena, 'wall_corner', kx, -0.45, kz, krot, 0.9, 0.65, 0.9);
      addSafePerimeterObject(arena, 'stone_lantern', kx * 1.03, 0, kz * 1.03, krot);
    }

    // 3. Các bậc thềm bến nước (stone_steps) dẫn từ mép sàn (y=0) xuống thẳng dòng kênh nước ngầm (y=-0.52)!
    addSafePerimeterObject(arena, 'stone_steps', arena.minX + 5.0, -0.58, arena.minZ - 1.05, Math.PI);
    addSafePerimeterObject(arena, 'stone_steps', arena.minX + 15.0, -0.58, arena.minZ - 1.05, Math.PI);
    addSafePerimeterObject(arena, 'stone_steps', arena.minX - 1.05, -0.58, arena.minZ + 5.0, -Math.PI * 0.5);
    addSafePerimeterObject(arena, 'stone_steps', arena.minX - 1.05, -0.58, arena.minZ + 15.0, -Math.PI * 0.5);
    addSafePerimeterObject(arena, 'stone_steps', 0.0, -0.58, arena.maxZ + 1.05, 0);
    addSafePerimeterObject(arena, 'stone_steps', arena.maxX + 1.05, -0.58, 0.0, Math.PI * 0.5);

    // 4. Bờ tường cống ngầm & Cổng vòm dẫn nước (Aqueduct) bên kia lòng kênh rộng ~3.6m!
    const canalBankNorth = arena.minZ - 4.2;
    const canalBankWest = arena.minX - 4.2;
    addSafePerimeterObject(arena, 'arch_gate', -4.2, -0.52, canalBankNorth, 0, 1.05, 1.12, 1.05);
    addSafePerimeterObject(arena, 'arch_gate', 4.2, -0.52, canalBankNorth, 0, 1.05, 1.12, 1.05);
    addSafePerimeterObject(arena, 'arch_gate', canalBankWest, -0.52, -4.2, Math.PI * 0.5, 1.05, 1.12, 1.05);
    addSafePerimeterObject(arena, 'arch_gate', canalBankWest, -0.52, 4.2, Math.PI * 0.5, 1.05, 1.12, 1.05);

    for (let x = -12; x <= 12; x += 2) {
      if (Math.abs(x + 4.2) < 2.1 || Math.abs(x - 4.2) < 2.1) continue;
      addSafePerimeterObject(arena, 'wall_segment', x, -0.52, canalBankNorth, 0, 1, 1.35, 1, stoneShade(rng));
    }
    for (let z = -12; z <= 12; z += 2) {
      if (Math.abs(z + 4.2) < 2.1 || Math.abs(z - 4.2) < 2.1) continue;
      addSafePerimeterObject(arena, 'wall_segment', canalBankWest, -0.52, z, Math.PI * 0.5, 1, 1.35, 1, stoneShade(rng));
    }

    // Cột trụ đá mọc giữa dòng kênh + xích sắt căng ngang lòng kênh + rễ cây rủ xuống nước + vũng nước mép bến.
    const canalPillars = [
      [-8.5, canalBankNorth + 1.8],
      [0.0, canalBankNorth + 1.8],
      [8.5, canalBankNorth + 1.8],
      [canalBankWest + 1.8, -8.5],
      [canalBankWest + 1.8, 0.0],
      [canalBankWest + 1.8, 8.5],
      [arena.maxX + 2.4, -5.5],
      [arena.maxX + 2.4, 5.5],
    ];
    for (let i = 0; i < canalPillars.length; i++) {
      const [px, pz] = canalPillars[i];
      addSafePerimeterObject(arena, 'broken_pillar', px, -0.52, pz, i * 0.7, 1.05, 1.15, 1.05);
    }

    addSafePerimeterObject(arena, 'iron_chains', -4.2, 0.15, arena.minZ - 2.2, 0, 1.35, 1.1, 1.0);
    addSafePerimeterObject(arena, 'iron_chains', 4.2, 0.15, arena.minZ - 2.2, 0, 1.35, 1.1, 1.0);
    addSafePerimeterObject(arena, 'iron_chains', arena.minX - 2.2, 0.15, 0.0, Math.PI * 0.5, 1.35, 1.1, 1.0);

    addSafePerimeterObject(arena, 'wall_roots', 0.0, -0.35, canalBankNorth + 0.25, 0, 1.2, 1.2, 1.1);
    addSafePerimeterObject(arena, 'wall_roots', canalBankWest + 0.25, -0.35, 0.0, Math.PI * 0.5, 1.2, 1.2, 1.1);
    addSafePerimeterObject(arena, 'inscribed_stele', 0.0, 0, arena.minZ - 0.55, 0);
    addSafePerimeterObject(arena, 'broken_statue', arena.minX - 0.55, 0, 0.0, Math.PI * 0.5);

    // Các vũng nước đọng dọc sát mép bờ kè ngoài biên.
    const puddleSpots = [
      [-5.0, arena.minZ - 0.35, 0.2],
      [5.0, arena.minZ - 0.35, -0.4],
      [arena.minX - 0.35, -5.0, 1.1],
      [arena.minX - 0.35, 5.0, 0.7],
      [2.5, arena.maxZ + 0.35, 0.5],
      [arena.maxX + 0.35, -2.5, -0.8],
    ];
    for (let i = 0; i < puddleSpots.length; i++) {
      const [wx, wz, wrot] = puddleSpots[i];
      addSafePerimeterObject(arena, 'water_puddle', wx, 0.005, wz, wrot);
    }
  }

  /**
   * PHÒNG 4: ĐỀN THỜ ĐỔ NÁT
   * Nền chánh điện cổ khắc Liên Hoa Đăng Trận rạn vỡ, bậc tam cấp Bắc dẫn lên điện thờ thượng
   * có cổng tam quan, 4 tượng Hộ Đăng cổ bị gãy, rừng bia đá khắc kinh văn và hành lang cột gãy.
   */
  function buildRoom4RuinedShrine(arena, tileSize, rng) {
    const cols = Math.round((arena.maxX - arena.minX) / tileSize);
    const rows = Math.round((arena.maxZ - arena.minZ) / tileSize);

    // 1. Lát sàn chánh điện: trục hành lễ chữ thập và vòng lễ đàn bằng đá khắc hoa văn xen đá nứt.
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tx = arena.minX + (c + 0.5) * tileSize;
        const tz = arena.minZ + (r + 0.5) * tileSize;
        const distCenter = Math.hypot(tx, tz);
        const shade = stoneShade(rng, 0.94, 0.14);
        if (c === 4 || c === 5 || r === 4 || r === 5 || (distCenter > 4.2 && distCenter < 6.8)) {
          const broken = rng() < 0.24;
          addFloorTile(broken ? 'floor_stone_b' : 'floor_stone_c', tx, 0, tz, (r + c) & 3, shade);
        } else {
          addFloorTile(rng() < 0.62 ? 'floor_stone_b' : 'floor_stone_a', tx, 0, tz, (rng() * 4) | 0, shade);
        }
      }
    }

    // 2. Thượng điện phía Bắc (bên ngoài vùng chơi: bậc tam cấp rộng 6m dẫn lên đài thờ cao y = +0.72m!).
    for (let bx = -5; bx <= 5; bx += 2) {
      addFloorTile('floor_stone_c', bx, 0.72, arena.minZ - 3.0, 0, 0xd8cef0);
      addFloorTile('floor_stone_c', bx, 0.72, arena.minZ - 5.0, 0, 0xcac0e4);
    }
    addSafePerimeterObject(arena, 'stone_steps', -2.0, 0, arena.minZ - 1.05, 0);
    addSafePerimeterObject(arena, 'stone_steps', 0.0, 0, arena.minZ - 1.05, 0);
    addSafePerimeterObject(arena, 'stone_steps', 2.0, 0, arena.minZ - 1.05, 0);

    // Cổng vòm Thượng Điện & bộ 4 tượng thần giữ đèn cổ bị gãy chầu hai bên.
    addSafePerimeterObject(arena, 'arch_gate', 0, 0.72, arena.minZ - 4.4, 0, 1.12, 1.12, 1.08);
    addSafePerimeterObject(arena, 'broken_statue', -3.4, 0.72, arena.minZ - 2.8, 0.18, 1.12, 1.12, 1.12);
    addSafePerimeterObject(arena, 'broken_statue', 3.4, 0.72, arena.minZ - 2.8, -0.18, 1.12, 1.12, 1.12);
    addSafePerimeterObject(arena, 'stone_lantern', -3.2, 0, arena.minZ - 0.65, 0.1);
    addSafePerimeterObject(arena, 'stone_lantern', 3.2, 0, arena.minZ - 0.65, -0.1);

    // Tường Bắc hai cánh bên của đền (xen mảng sập lộ cột gãy và rễ cây nuốt tường).
    for (let c = 0; c < cols; c++) {
      const tx = arena.minX + (c + 0.5) * tileSize;
      if (tx >= -3.2 && tx <= 3.2) continue;
      if (c === 1 || c === cols - 2) {
        addFloorTile('floor_stone_b', tx, 0, arena.minZ - 0.9, 0, 0xc4badb);
        addSafePerimeterObject(arena, 'broken_pillar', tx, 0, arena.minZ - 0.85, c * 0.6, 1.08, 1.12, 1.08);
      } else {
        addSafePerimeterObject(arena, 'wall_segment', tx, 0, arena.minZ - 0.36, 0, 1, 0.95, 1, stoneShade(rng));
      }
    }

    // 3. Hành lang cột đá vỡ (Cloister) dọc biên Tây & Đông xen bia đá khắc kinh văn và tượng gãy.
    addSafePerimeterObject(arena, 'wall_corner', arena.minX - 0.4, 0, arena.minZ - 0.4, 0);
    addSafePerimeterObject(arena, 'wall_corner', arena.maxX + 0.4, 0, arena.minZ - 0.4, -Math.PI * 0.5);
    addSafePerimeterObject(arena, 'wall_corner', arena.minX - 0.4, 0, arena.maxZ + 0.4, Math.PI * 0.5, 1, 0.75, 1);
    addSafePerimeterObject(arena, 'wall_corner', arena.maxX + 0.4, 0, arena.maxZ + 0.4, Math.PI, 1, 0.75, 1);

    for (let r = 0; r < rows; r++) {
      const tz = arena.minZ + (r + 0.5) * tileSize;
      addFloorTile('floor_stone_b', arena.minX - 1.0, 0, tz, 1, 0xc2b8d8);

      if (r % 2 === 1) {
        // Cột hành lang Tây đổ nát + tường hậu lùi sâu
        addSafePerimeterObject(arena, 'broken_pillar', arena.minX - 0.78, 0, tz, r * 0.8, 1.06, 1.1, 1.06);
        addSafePerimeterObject(arena, 'wall_segment', arena.minX - 1.95, 0, tz, Math.PI * 0.5, 1, 1.05, 1, stoneShade(rng));
      } else {
        addSafePerimeterObject(arena, 'wall_segment', arena.minX - 0.36, 0, tz, Math.PI * 0.5, 1, 0.92, 1, stoneShade(rng));
      }

      if (r % 2 === 0) {
        addSafePerimeterObject(arena, 'broken_pillar', arena.maxX + 0.78, 0, tz, -r * 0.7, 0.95, 0.92, 0.95);
        addSafePerimeterObject(arena, 'wall_segment', arena.maxX + 0.32, 0, tz, -Math.PI * 0.5, 1, 0.32, 0.7);
      } else {
        addSafePerimeterObject(arena, 'wall_segment', arena.maxX + 0.36, 0, tz, -Math.PI * 0.5, 1, 0.68, 1, stoneShade(rng));
      }
    }

    // Tường Nam đổ nát thấp để góc nhìn thoáng đãng.
    for (let c = 0; c < cols; c++) {
      const tx = arena.minX + (c + 0.5) * tileSize;
      const sy = c === 4 || c === 5 ? 0.24 : 0.60;
      addSafePerimeterObject(arena, 'wall_segment', tx, 0, arena.maxZ + 0.36, Math.PI, 1, sy, 1, stoneShade(rng));
    }

    // Rừng bia đá cổ, tượng gãy, đèn đá tắt, rễ cây khổng lồ, mạng nhện & hài cốt.
    addSafePerimeterObject(arena, 'inscribed_stele', -5.4, 0.72, arena.minZ - 2.7, 0.28);
    addSafePerimeterObject(arena, 'inscribed_stele', 5.4, 0.72, arena.minZ - 2.7, -0.28);
    addSafePerimeterObject(arena, 'inscribed_stele', arena.minX - 1.25, 0, -5.0, Math.PI * 0.44);
    addSafePerimeterObject(arena, 'inscribed_stele', arena.minX - 1.25, 0, 3.0, Math.PI * 0.56);
    addSafePerimeterObject(arena, 'broken_statue', arena.minX - 1.25, 0, -1.0, Math.PI * 0.5);
    addSafePerimeterObject(arena, 'broken_statue', arena.minX - 1.25, 0, 7.0, Math.PI * 0.46);
    addSafePerimeterObject(arena, 'stone_lantern', arena.minX - 0.95, 0, -7.0, Math.PI * 0.5);
    addSafePerimeterObject(arena, 'stone_lantern', arena.minX - 0.95, 0, 5.0, Math.PI * 0.5);

    addSafePerimeterObject(arena, 'wall_roots', -5.0, 0, arena.minZ - 0.08, 0, 1.2, 1.15, 1.1);
    addSafePerimeterObject(arena, 'wall_roots', 5.0, 0, arena.minZ - 0.08, 0, 1.15, 1.1, 1.1);
    addSafePerimeterObject(arena, 'wall_roots', arena.minX - 0.08, 0, -5.0, Math.PI * 0.5, 1.15, 1.15, 1.1);
    addSafePerimeterObject(arena, 'wall_roots', arena.minX - 0.08, 0, 3.0, Math.PI * 0.5, 1.1, 1.1, 1.1);

    addSafePerimeterObject(arena, 'iron_chains', -2.4, 0.95, arena.minZ - 2.2, 0.35);
    addSafePerimeterObject(arena, 'iron_chains', 2.4, 0.95, arena.minZ - 2.2, -0.35);
    addSafePerimeterObject(arena, 'cobweb', -1.8, 1.45, arena.minZ - 4.1, 0);
    addSafePerimeterObject(arena, 'cobweb', arena.minX - 1.6, 0.12, -3.2, Math.PI * 0.5);
    addSafePerimeterObject(arena, 'cobweb', arena.minX - 1.6, 0.12, 4.8, Math.PI * 0.5);
    addSafePerimeterObject(arena, 'bone_pile', -4.2, 0, arena.minZ - 0.85, 0.6);
    addSafePerimeterObject(arena, 'bone_pile', arena.minX - 1.1, 0, 1.2, 1.4);
    addSafePerimeterObject(arena, 'bone_pile', 4.4, 0, arena.maxZ + 0.85, -0.5);
  }

  /**
   * PHÒNG 5: ĐIỆN CỦA THÔN ĐĂNG MA (RỘNG, UY NGHI)
   * Đài tế Hắc Diện Thạch 20x20m nổi giữa đại điện vực thẳm rộng 36x36m:
   * 4 cầu bậc thềm lớn ở 4 hướng chính, bao quanh bởi vòng đại trụ gãy khổng lồ,
   * 4 đại cổng vòm cao sừng sững, 8 pho tượng Người Giữ Đèn tiền bối bị gãy và xiềng xích phong ấn khổng lồ!
   */
  function buildRoom5DevourerHall(arena, tileSize, rng) {
    const cols = Math.round((arena.maxX - arena.minX) / tileSize);
    const rows = Math.round((arena.maxZ - arena.minZ) / tileSize);

    // 1. Lát sàn Đài Tế Trung Tâm 20x20m (hoàn toàn phẳng, đối xứng nghi lễ uy nghiêm).
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tx = arena.minX + (c + 0.5) * tileSize;
        const tz = arena.minZ + (r + 0.5) * tileSize;
        const dist = Math.hypot(tx, tz);
        const isAxis = c === 4 || c === 5 || r === 4 || r === 5;
        const isOuterBorder = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
        const isRing = dist > 5.2 && dist < 8.4;
        const shade = stoneShade(rng, 0.92, 0.08);

        if (isOuterBorder || isAxis || isRing) {
          addFloorTile('floor_stone_c', tx, 0, tz, (r + c) & 3, shade);
        } else {
          addFloorTile('floor_stone_a', tx, 0, tz, (r * 3 + c) & 3, shade);
        }
      }
    }

    // 2. Viền gờ đá lan can thấp quanh Đài Tế (cao ~0.36m: khẳng định biên 20x20m mà mở trọn tầm nhìn ra đại điện!).
    for (let c = 0; c < cols; c++) {
      const tx = arena.minX + (c + 0.5) * tileSize;
      if (c !== 4 && c !== 5) {
        addSafePerimeterObject(arena, 'wall_segment', tx, -0.46, arena.minZ - 0.28, 0, 1, 0.52, 0.82, 0xcac0e6);
        addSafePerimeterObject(arena, 'wall_segment', tx, -0.46, arena.maxZ + 0.28, Math.PI, 1, 0.50, 0.82, 0xcac0e6);
      }
    }
    for (let r = 0; r < rows; r++) {
      const tz = arena.minZ + (r + 0.5) * tileSize;
      if (r !== 4 && r !== 5) {
        addSafePerimeterObject(arena, 'wall_segment', arena.minX - 0.28, -0.46, tz, Math.PI * 0.5, 1, 0.52, 0.82, 0xcac0e6);
        addSafePerimeterObject(arena, 'wall_segment', arena.maxX + 0.28, -0.46, tz, -Math.PI * 0.5, 1, 0.50, 0.82, 0xcac0e6);
      }
    }

    // 4 trụ góc Đài Tế + 8 thạch đăng tắt lửa canh giữ 4 cổng cầu thang của đài tế.
    const daisCorners = [
      [arena.minX - 0.46, arena.minZ - 0.46, 0],
      [arena.maxX + 0.46, arena.minZ - 0.46, -Math.PI * 0.5],
      [arena.minX - 0.46, arena.maxZ + 0.46, Math.PI * 0.5],
      [arena.maxX + 0.46, arena.maxZ + 0.46, Math.PI],
    ];
    for (let i = 0; i < daisCorners.length; i++) {
      const [dx, dz, drot] = daisCorners[i];
      addSafePerimeterObject(arena, 'wall_corner', dx, -0.55, dz, drot, 1.05, 0.78, 1.05);
      addSafePerimeterObject(arena, 'stone_lantern', dx * 1.04, 0, dz * 1.04, drot, 1.12, 1.15, 1.12);
    }

    // 4 Cầu bậc thềm đôi rộng 4m ở Bắc, Nam, Tây, Đông dẫn xuống sàn đại điện dưới vực (y = -0.82m)!
    for (const off of [-1.0, 1.0]) {
      addSafePerimeterObject(arena, 'stone_steps', off, -0.82, arena.minZ - 1.08, Math.PI, 1.0, 1.02, 1.08);
      addSafePerimeterObject(arena, 'stone_steps', off, -0.82, arena.maxZ + 1.08, 0, 1.0, 1.02, 1.08);
      addSafePerimeterObject(arena, 'stone_steps', arena.minX - 1.08, -0.82, off, -Math.PI * 0.5, 1.0, 1.02, 1.08);
      addSafePerimeterObject(arena, 'stone_steps', arena.maxX + 1.08, -0.82, off, Math.PI * 0.5, 1.0, 1.02, 1.08);
    }

    // Đường dẫn lát đá nghi lễ nối từ 4 chân cầu thang ra 4 Đại Cổng Vòm dưới vực sâu (y = -0.80m).
    for (let step = 2; step <= 3; step++) {
      const distOut = 10.0 + step * 2.0;
      for (const lane of [-1.0, 1.0]) {
        addFloorTile('floor_stone_c', lane, -0.80, -distOut, 0, 0xbcb0d9);
        addFloorTile('floor_stone_c', lane, -0.80, distOut, 0, 0xbcb0d9);
        addFloorTile('floor_stone_c', -distOut, -0.80, lane, 1, 0xbcb0d9);
        addFloorTile('floor_stone_c', distOut, -0.80, lane, 1, 0xbcb0d9);
      }
    }

    // Đèn đá tắt đứng chầu hai bên đầu 4 cầu thang lớn.
    for (const side of [-2.45, 2.45]) {
      addSafePerimeterObject(arena, 'stone_lantern', side, 0, arena.minZ - 0.52, 0, 1.08, 1.12, 1.08);
      addSafePerimeterObject(arena, 'stone_lantern', arena.minX - 0.52, 0, side, Math.PI * 0.5, 1.08, 1.12, 1.08);
    }

    // 3. Vòng Đại Điện Ngoài Khổng Lồ (R ~ 15.5m): 4 Đại Cổng Vòm + 12 Đại Trụ Đá Vỡ + 8 Tượng Tiền Bối Gãy!
    const hallR = 15.8;
    addSafePerimeterObject(arena, 'arch_gate', 0, -0.82, -hallR, 0, 1.32, 1.35, 1.25);
    addSafePerimeterObject(arena, 'arch_gate', -hallR, -0.82, 0, Math.PI * 0.5, 1.32, 1.35, 1.25);
    addSafePerimeterObject(arena, 'arch_gate', hallR, -0.82, 0, -Math.PI * 0.5, 1.25, 1.18, 1.20);
    addSafePerimeterObject(arena, 'arch_gate', 0, -0.82, hallR, Math.PI, 1.25, 1.18, 1.20);

    // 12 Đại trụ đá cổ gãy vát xếp vòng cung uy nghi quanh đại điện.
    const pillarAngles = [
      -0.82, -0.52, 0.52, 0.82,
      Math.PI * 0.5 - 0.82, Math.PI * 0.5 - 0.52, Math.PI * 0.5 + 0.52, Math.PI * 0.5 + 0.82,
      Math.PI - 0.68, Math.PI + 0.68, -Math.PI * 0.5 - 0.68, -Math.PI * 0.5 + 0.68,
    ];
    for (let i = 0; i < pillarAngles.length; i++) {
      const a = pillarAngles[i];
      const px = Math.sin(a) * 14.8;
      const pz = -Math.cos(a) * 14.8;
      const faceCenter = Math.atan2(-px, -pz);
      addSafePerimeterObject(arena, 'broken_pillar', px, -0.82, pz, faceCenter, 1.42, 1.48, 1.42);
    }

    // 8 Tượng Người Giữ Đèn tiền bối bị gãy đứng chầu hướng vào tâm Đài Tế + Bia đá cổ & Đống xương dưới chân.
    const statueCoords = [
      [-4.8, -12.8], [4.8, -12.8],
      [-12.8, -4.8], [-12.8, 4.8],
      [-8.8, -12.2], [8.8, -12.2],
      [-12.2, -8.8], [-12.2, 8.8],
    ];
    for (let i = 0; i < statueCoords.length; i++) {
      const [sx, sz] = statueCoords[i];
      const faceIn = Math.atan2(-sx, -sz);
      addSafePerimeterObject(arena, 'broken_statue', sx, -0.82, sz, faceIn, 1.28, 1.32, 1.28);
    }

    addSafePerimeterObject(arena, 'inscribed_stele', -3.4, -0.82, -13.6, 0.25, 1.18, 1.2, 1.18);
    addSafePerimeterObject(arena, 'inscribed_stele', 3.4, -0.82, -13.6, -0.25, 1.18, 1.2, 1.18);
    addSafePerimeterObject(arena, 'inscribed_stele', -13.6, -0.82, -3.4, Math.PI * 0.42, 1.18, 1.2, 1.18);
    addSafePerimeterObject(arena, 'inscribed_stele', -13.6, -0.82, 3.4, Math.PI * 0.58, 1.18, 1.2, 1.18);

    // 4. Những dây XÍCH SẮT KHỔNG LỒ giăng từ vòng đại trụ vào chân Đài Tế (tạo chiều sâu không gian cực mạnh!).
    const chainAnchors = [
      [-6.8, -11.8, 0.55],
      [6.8, -11.8, -0.55],
      [-11.8, -6.8, Math.PI * 0.5 - 0.55],
      [-11.8, 6.8, Math.PI * 0.5 + 0.55],
      [-10.8, -10.8, Math.PI * 0.25],
      [10.8, -10.8, -Math.PI * 0.25],
      [-10.8, 10.8, Math.PI * 0.75],
      [10.8, 10.8, -Math.PI * 0.75],
    ];
    for (let i = 0; i < chainAnchors.length; i++) {
      const [cxp, czp, cyaw] = chainAnchors[i];
      addSafePerimeterObject(arena, 'iron_chains', cxp, -0.15, czp, cyaw, 1.55, 1.35, 1.35, 0xffffff, 0.12);
    }

    // Đống xương tàn tích quanh chân đài tế dưới vực sâu.
    const bossBones = [
      [-3.8, -11.2], [4.1, -11.4], [-11.3, -3.9], [-11.2, 4.2],
      [-9.5, -11.2], [9.4, -11.2],
    ];
    for (let i = 0; i < bossBones.length; i++) {
      addSafePerimeterObject(arena, 'bone_pile', bossBones[i][0], -0.80, bossBones[i][1], i * 1.1, 1.15, 1.15, 1.15);
    }
  }

  /** Bắt sự kiện roomStarted để dựng lại phòng ngay cả khi nhảy cùng chỉ số phòng. */
  function handleEvents(events) {
    for (let i = 0; i < events.length; i++) {
      if (events[i].type === 'roomStarted') {
        pendingRebuild = true;
      }
    }
  }

  /** Đồng bộ phòng hiện tại và uArenaBounds mỗi khung hình (0 cấp phát nếu phòng không đổi). */
  function update(state, forceRoomOne = false) {
    let arena = state.arena;
    if (forceRoomOne) {
      const halfW = (state.data?.rooms?.arena?.width ?? 20) * 0.5;
      const halfD = (state.data?.rooms?.arena?.depth ?? 20) * 0.5;
      menuArenaBuf.minX = -halfW;
      menuArenaBuf.maxX = halfW;
      menuArenaBuf.minZ = -halfD;
      menuArenaBuf.maxZ = halfD;
      arena = menuArenaBuf;
    }
    const roomIdx = forceRoomOne ? 1 : (state.room?.index ?? 1);
    const isBossRoom = forceRoomOne ? false : Boolean(state.room?.isBoss);
    const themeIndex = isBossRoom ? 5 : ((roomIdx - 1) % 5) + 1;
    const effectiveSeed = themeIndex === 1 ? 1 : (state.seed ?? 1);

    if (
      pendingRebuild ||
      roomIdx !== currentRoomIndex ||
      effectiveSeed !== currentSeed ||
      arena.minX !== curMinX ||
      arena.maxX !== curMaxX ||
      arena.minZ !== curMinZ ||
      arena.maxZ !== curMaxZ
    ) {
      rebuildRoom(state, forceRoomOne);
    } else {
      currentForceRoomOne = forceRoomOne;
    }
  }

  // Dựng ngay phòng ban đầu cho màn hình chờ / lượt đầu tiên.
  rebuildRoom(initialState);

  return { update, handleEvents };
}
