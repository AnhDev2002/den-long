// Hình vẽ TẠM bằng Three.js để thấy game chạy được.
// Gemini 4 Neon (T05, T15, T18) sẽ thay vật liệu, shader và hiệu ứng trong thư mục src/render.
// Quy tắc: file này chỉ ĐỌC state, không bao giờ sửa state.

import * as THREE from 'three';
import { CAMERA_OFFSET } from '../core/constants.js';

const COLORS = {
  background: 0x07060b,
  floor: 0x2a2630,
  wall: 0x3b3445,
  player: 0xd9c7a3,
  lantern: 0xffa040,
  lanternLight: 0xff9a3c,
  attack: 0xffb35c,
  burst: 0xffd27a,
};

/**
 * @param {HTMLCanvasElement} canvas
 * @param {ReturnType<import('../core/game.js').createGame>} initialState
 */
export function createRenderer(canvas, initialState) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLORS.background);
  scene.fog = new THREE.Fog(COLORS.background, 18, 42);

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);

  // Ánh sáng nền rất tối: đèn lồng phải là nguồn sáng chính.
  scene.add(new THREE.HemisphereLight(0x3a3355, 0x0a0810, 0.25));
  const moon = new THREE.DirectionalLight(0x8a90c0, 0.35);
  moon.position.set(-8, 16, 6);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 50 });
  moon.shadow.camera.updateProjectionMatrix();
  scene.add(moon, moon.target);

  buildArena(scene, initialState.arena);

  // Nhân vật tạm: một khối con nhộng và một quả cầu làm đèn lồng.
  const playerGroup = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.35, 0.8, 4, 12),
    new THREE.MeshStandardMaterial({ color: COLORS.player, roughness: 0.7 }),
  );
  body.position.y = 0.75;
  body.castShadow = true;
  playerGroup.add(body);

  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 16, 12),
    new THREE.MeshStandardMaterial({ color: COLORS.lantern, emissive: COLORS.lantern, emissiveIntensity: 3 }),
  );
  lantern.position.set(0.25, 0.85, 0.35);
  playerGroup.add(lantern);

  // Nguồn sáng đèn lồng. Không đổ bóng để giữ ngân sách (chỉ 1 đèn có bóng).
  const lanternLight = new THREE.PointLight(COLORS.lanternLight, 1, 10, 2);
  lanternLight.position.set(0.25, 1.1, 0.35);
  playerGroup.add(lanternLight);
  scene.add(playerGroup);

  // Vệt chém hình quạt, hướng theo +z rồi xoay theo facing.
  const attackCfg = initialState.data.player.attack;
  const arcRad = (attackCfg.arcDegrees * Math.PI) / 180;
  const attackPivot = new THREE.Group();
  const attackMat = new THREE.MeshBasicMaterial({
    color: COLORS.attack, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  });
  const attackArc = new THREE.Mesh(
    new THREE.RingGeometry(0.5, attackCfg.range, 24, 1, -Math.PI / 2 - arcRad / 2, arcRad),
    attackMat,
  );
  attackArc.rotation.x = -Math.PI / 2;
  attackArc.position.y = 0.05;
  attackPivot.add(attackArc);
  scene.add(attackPivot);

  // Vòng bùng sáng.
  const burstMat = new THREE.MeshBasicMaterial({
    color: COLORS.burst, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  });
  const burstRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), burstMat);
  burstRing.rotation.x = -Math.PI / 2;
  burstRing.position.y = 0.06;
  scene.add(burstRing);
  const burstAnim = { start: -1, duration: 0.35, radius: 1, x: 0, z: 0 };

  // Dùng lại object để không tạo rác mỗi khung hình.
  const raycaster = new THREE.Raycaster();
  const ndcVec = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  /** Toạ độ chuột chuẩn hoá -> điểm trên mặt đất y = 0. */
  function groundPointFromNdc(ndc) {
    ndcVec.set(ndc.x, ndc.y);
    raycaster.setFromCamera(ndcVec, camera);
    return raycaster.ray.intersectPlane(groundPlane, hit) ? { x: hit.x, z: hit.z } : null;
  }

  /** Phản ứng với sự kiện từ stepGame. */
  function handleEvents(events) {
    for (const e of events) {
      if (e.type === 'lightBurst') {
        burstAnim.start = performance.now() / 1000;
        burstAnim.radius = e.radius;
        burstAnim.x = e.pos.x;
        burstAnim.z = e.pos.z;
      }
    }
  }

  /**
   * @param {ReturnType<import('../core/game.js').createGame>} state
   * @param {number} alpha Tỉ lệ nội suy giữa bước logic trước và bước hiện tại.
   */
  function render(state, alpha) {
    const p = state.player;
    const x = p.prevPos.x + (p.pos.x - p.prevPos.x) * alpha;
    const z = p.prevPos.z + (p.pos.z - p.prevPos.z) * alpha;
    playerGroup.position.set(x, 0, z);
    playerGroup.rotation.y = p.facing;

    // Lướt: bẹp người một chút cho có cảm giác tốc độ.
    const dashing = p.dash.time > 0;
    body.scale.set(dashing ? 1.15 : 1, dashing ? 0.8 : 1, dashing ? 1.15 : 1);

    // Đèn lồng: tầm chiếu = state.lightRadius. Cường độ tăng theo bình phương để mép sáng đều nhau.
    const r = state.lightRadius;
    lanternLight.distance = r * 1.2;
    lanternLight.intensity = r * r * 1.6;
    lantern.material.emissiveIntensity = r > 0 ? 3 : 0;

    // Vệt chém.
    attackPivot.position.set(x, 0, z);
    attackPivot.rotation.y = p.facing;
    attackMat.opacity = p.attack.time > 0 ? 0.7 * (p.attack.time / state.data.player.attack.duration) : 0;

    // Vòng bùng sáng.
    const t = (performance.now() / 1000 - burstAnim.start) / burstAnim.duration;
    if (burstAnim.start >= 0 && t >= 0 && t <= 1) {
      const s = 0.3 + t * burstAnim.radius;
      burstRing.scale.set(s, s, s);
      burstRing.position.set(burstAnim.x, 0.06, burstAnim.z);
      burstMat.opacity = 0.9 * (1 - t);
    } else {
      burstMat.opacity = 0;
    }

    // Camera bám theo nhân vật.
    lookTarget.set(x, 0.5, z);
    camera.position.set(x + CAMERA_OFFSET.x, CAMERA_OFFSET.y, z + CAMERA_OFFSET.z);
    camera.lookAt(lookTarget);
    moon.position.set(x - 8, 16, z + 6);
    moon.target.position.set(x, 0, z);

    renderer.render(scene, camera);
  }

  function info() {
    return { drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  }

  return { render, resize, handleEvents, groundPointFromNdc, info };
}

/** Sàn và tường tạm của phòng. Gemini thay bằng bộ khối môi trường ở T10. */
function buildArena(scene, arena) {
  const w = arena.maxX - arena.minX;
  const d = arena.maxZ - arena.minZ;
  const cx = (arena.minX + arena.maxX) / 2;
  const cz = (arena.minZ + arena.maxZ) / 2;

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ color: COLORS.floor, roughness: 0.95 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0, cz);
  floor.receiveShadow = true;
  scene.add(floor);

  const size = Math.max(w, d);
  const grid = new THREE.GridHelper(size, size, 0x3a3442, 0x241f2b);
  grid.position.set(cx, 0.01, cz);
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  scene.add(grid);

  const wallMat = new THREE.MeshStandardMaterial({ color: COLORS.wall, roughness: 0.9 });
  const h = 1.2;
  const t = 0.5;
  const walls = [
    [w + t * 2, t, cx, arena.minZ - t / 2],
    [w + t * 2, t, cx, arena.maxZ + t / 2],
    [t, d, arena.minX - t / 2, cz],
    [t, d, arena.maxX + t / 2, cz],
  ];
  for (const [sx, sz, px, pz] of walls) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), wallMat);
    wall.position.set(px, h / 2, pz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    scene.add(wall);
  }
}
