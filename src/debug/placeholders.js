// Hình TẠM cho quái, đạn, ô lửa và vụ nổ, để chơi thử được trước khi Gemini làm model thật (T08).
// Chỉ đọc state. Gemini thay toàn bộ file này bằng phần vẽ trong src/render khi làm T08, rồi xoá nó.

import * as THREE from 'three';
import { createToonLanternMaterial, createOutlineMaterial, attachOutline } from '../render/shaders/index.js';

const BODY_COLORS = { crawler: 0x3a2b52, spitter: 0x2f2a5c, bomber: 0x4a2440, boss: 0x2a1d3d, pillar: 0x1c1626 };
const EYE_COLOR = 0x5ff5e6;
const FUSE_COLOR = 0xff5a3c;

/**
 * @param {THREE.Scene} scene
 * @param {object} sharedUniforms Uniform vùng sáng đèn lồng của renderer.
 */
export function createPlaceholders(scene, sharedUniforms) {
  const outline = createOutlineMaterial({ width: 0.03, color: 0x050408 }, sharedUniforms);
  const bodyMats = {};
  for (const [type, color] of Object.entries(BODY_COLORS)) {
    bodyMats[type] = createToonLanternMaterial({ color, rimStrength: 0.8 }, sharedUniforms);
  }
  // Mắt dùng MeshBasicMaterial nên vẫn sáng ở ngoài vùng đèn: người chơi thấy quái từ trong bóng tối.
  const eyeMat = new THREE.MeshBasicMaterial({ color: EYE_COLOR });
  const fuseEyeMat = new THREE.MeshBasicMaterial({ color: FUSE_COLOR });
  const eyeGeo = new THREE.SphereGeometry(0.06, 8, 6);

  const enemyMeshes = new Map();
  const projMeshes = new Map();
  const hazardMeshes = new Map();

  const enemyBolt = new THREE.MeshBasicMaterial({ color: 0x9f7cff });
  const playerBolt = new THREE.MeshBasicMaterial({ color: 0xffb347 });
  const boltGeo = new THREE.SphereGeometry(1, 10, 8);
  const fireGeo = new THREE.CircleGeometry(1, 20);
  const fireMat = new THREE.MeshBasicMaterial({
    color: 0xff7a1a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false,
  });

  const blasts = [];
  const blastGeo = new THREE.RingGeometry(0.85, 1, 40);

  // Boss: khiên, vùng hút sáng, cảnh báo đập đất, tia nối từ cột tới boss.
  const additive = (color, opacity) => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), additive(0x8a5cff, 0.18));
  const drainMesh = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64), additive(0x9b6bff, 0.35));
  drainMesh.rotation.x = -Math.PI / 2;
  const windupMesh = new THREE.Mesh(new THREE.CircleGeometry(1, 48), additive(0xff3b3b, 0.0));
  windupMesh.rotation.x = -Math.PI / 2;
  for (const m of [shieldMesh, drainMesh, windupMesh]) {
    m.visible = false;
    scene.add(m);
  }
  const beamGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const beamMat = new THREE.LineBasicMaterial({ color: 0x9b6bff, transparent: true, opacity: 0.6 });
  const beams = new Map();

  function buildEnemy(e) {
    const group = new THREE.Group();
    const r = e.radius;
    let body;
    if (e.type === 'pillar') {
      body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r, 2.4, 6), bodyMats.pillar);
      body.position.y = 1.2;
      attachOutline(body, outline);
      group.add(body);
      // Lõi tím phát sáng để người chơi thấy cột trong bóng tối.
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: 0xb48cff }));
      core.position.y = 2.6;
      group.add(core);
      scene.add(group);
      return { group, body, eyes: [], baseBodyScaleY: 1 };
    } else if (e.type === 'spitter') {
      body = new THREE.Mesh(new THREE.ConeGeometry(r, r * 3.2, 8), bodyMats.spitter);
      body.position.y = r * 1.6;
    } else if (e.type === 'bomber') {
      body = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), bodyMats.bomber);
      body.position.y = r;
    } else {
      body = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), bodyMats[e.type] ?? bodyMats.crawler);
      body.scale.y = e.type === 'boss' ? 1.1 : 0.65;
      body.position.y = r * body.scale.y;
    }
    attachOutline(body, outline);
    group.add(body);

    const eyeY = e.type === 'spitter' ? r * 2.3 : body.position.y + r * 0.25;
    const eyes = [];
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(side * r * 0.35, eyeY, r * 0.85);
      eye.scale.setScalar(e.type === 'boss' ? 2.2 : 1);
      group.add(eye);
      eyes.push(eye);
    }
    scene.add(group);
    return { group, body, eyes, baseBodyScaleY: body.scale.y };
  }

  function syncMap(map, items, build, update) {
    const seen = new Set();
    for (const it of items) {
      seen.add(it.id);
      let m = map.get(it.id);
      if (!m) {
        m = build(it);
        map.set(it.id, m);
      }
      update(it, m);
    }
    for (const [id, m] of map) {
      if (!seen.has(id)) {
        scene.remove(m.group ?? m);
        map.delete(id);
      }
    }
  }

  const lerp = (a, b, t) => a + (b - a) * t;

  /** Phản ứng với sự kiện: vòng nổ của Bóng Nổ. */
  function handleEvents(events) {
    for (const ev of events) {
      if (ev.type === 'bossSlam') {
        const mesh = new THREE.Mesh(blastGeo, additive(0xff5a3c, 1));
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(ev.pos.x, 0.08, ev.pos.z);
        scene.add(mesh);
        blasts.push({ mesh, t: 0, radius: ev.radius });
      }
      if (ev.type === 'explosion') {
        const mesh = new THREE.Mesh(blastGeo, new THREE.MeshBasicMaterial({
          color: 0xb07cff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending,
          depthWrite: false, side: THREE.DoubleSide,
        }));
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(ev.pos.x, 0.08, ev.pos.z);
        scene.add(mesh);
        blasts.push({ mesh, t: 0, radius: ev.radius });
      }
      if (ev.type === 'roomStarted') {
        for (const b of blasts) scene.remove(b.mesh);
        blasts.length = 0;
      }
    }
  }

  /** Gọi mỗi khung hình, trước renderer.render. */
  function sync(state, alpha, frameDt) {
    syncMap(enemyMeshes, state.enemies, buildEnemy, (e, m) => {
      m.group.position.set(lerp(e.prevPos.x, e.pos.x, alpha), 0, lerp(e.prevPos.z, e.pos.z, alpha));
      m.group.rotation.y = e.facing;
      // Hiện hình: lớn dần từ mặt đất.
      const grow = 1 - e.spawnTime / 0.6;
      // Trúng đòn: phồng lên một chút.
      const pulse = 1 + e.hitTime * 2.5;
      m.group.scale.set(grow * pulse, grow * pulse, grow * pulse);
      // Bóng Nổ châm ngòi: mắt đỏ, rung.
      const fusing = e.fuse >= 0;
      for (const eye of m.eyes) eye.material = fusing ? fuseEyeMat : eyeMat;
      m.body.scale.y = m.baseBodyScaleY * (fusing ? 1 + Math.sin(state.time * 40) * 0.12 : 1);
      // Boss lộ điểm yếu: mắt chuyển trắng và to ra.
      if (e.type === 'boss') {
        for (const eye of m.eyes) eye.scale.setScalar(e.phase === 'exposed' ? 3.2 : 2.2);
      }
    });

    syncBoss(state, alpha);

    syncMap(projMeshes, state.projectiles, (p) => {
      const mesh = new THREE.Mesh(boltGeo, p.owner === 'enemy' ? enemyBolt : playerBolt);
      mesh.scale.setScalar(p.radius);
      scene.add(mesh);
      return mesh;
    }, (p, mesh) => {
      mesh.position.set(lerp(p.prevPos.x, p.pos.x, alpha), 0.8, lerp(p.prevPos.z, p.pos.z, alpha));
    });

    syncMap(hazardMeshes, state.hazards, (h) => {
      const mesh = new THREE.Mesh(fireGeo, fireMat.clone());
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(h.pos.x, 0.05, h.pos.z);
      mesh.scale.setScalar(h.radius);
      scene.add(mesh);
      return mesh;
    }, (h, mesh) => {
      mesh.material.opacity = 0.5 * (h.time / h.duration);
    });

    for (let i = blasts.length - 1; i >= 0; i--) {
      const b = blasts[i];
      b.t += frameDt / 0.35;
      if (b.t >= 1) {
        scene.remove(b.mesh);
        b.mesh.material.dispose();
        blasts.splice(i, 1);
        continue;
      }
      const s = 0.3 + b.t * b.radius;
      b.mesh.scale.set(s, s, s);
      b.mesh.material.opacity = 1 - b.t;
    }
  }

  function syncBoss(state, alpha) {
    const boss = state.enemies.find((e) => e.type === 'boss');
    shieldMesh.visible = drainMesh.visible = windupMesh.visible = false;
    const seen = new Set();
    if (boss && boss.spawnTime <= 0) {
      const bx = lerp(boss.prevPos.x, boss.pos.x, alpha);
      const bz = lerp(boss.prevPos.z, boss.pos.z, alpha);
      const cfg = state.data.enemies.boss;
      if (boss.shielded) {
        shieldMesh.visible = true;
        shieldMesh.position.set(bx, boss.radius * 1.1, bz);
        shieldMesh.scale.setScalar(boss.radius * 1.45 + Math.sin(state.time * 6) * 0.05);
      }
      if (boss.draining || boss.shielded) {
        drainMesh.visible = true;
        drainMesh.position.set(bx, 0.04, bz);
        drainMesh.scale.setScalar(cfg.drainRadius);
        drainMesh.material.opacity = boss.draining ? 0.55 + Math.sin(state.time * 12) * 0.2 : 0.15;
      }
      if (boss.windup > 0) {
        windupMesh.visible = true;
        windupMesh.position.set(bx, 0.05, bz);
        const t = 1 - boss.windup / cfg.slamWindup;
        windupMesh.scale.setScalar(cfg.slamRadius * (0.3 + 0.7 * t));
        windupMesh.material.opacity = 0.15 + 0.35 * t;
      }
      // Tia nối cột với boss khi đang che chắn.
      for (const p of state.enemies) {
        if (p.type !== 'pillar' || p.dead || p.spawnTime > 0 || !boss.shielded) continue;
        seen.add(p.id);
        let line = beams.get(p.id);
        if (!line) {
          line = new THREE.Line(beamGeo.clone(), beamMat);
          scene.add(line);
          beams.set(p.id, line);
        }
        const pos = line.geometry.attributes.position;
        pos.setXYZ(0, p.pos.x, 2.6, p.pos.z);
        pos.setXYZ(1, bx, boss.radius * 1.2, bz);
        pos.needsUpdate = true;
      }
    }
    for (const [id, line] of beams) {
      if (!seen.has(id)) {
        scene.remove(line);
        line.geometry.dispose();
        beams.delete(id);
      }
    }
  }

  /** Xoá hết (khi chơi lại). */
  function clear() {
    for (const map of [enemyMeshes, projMeshes, hazardMeshes]) {
      for (const m of map.values()) scene.remove(m.group ?? m);
      map.clear();
    }
    for (const b of blasts) scene.remove(b.mesh);
    blasts.length = 0;
    for (const line of beams.values()) scene.remove(line);
    beams.clear();
    shieldMesh.visible = drainMesh.visible = windupMesh.visible = false;
  }

  return { sync, handleEvents, clear };
}
