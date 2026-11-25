// Phòng: sinh quái theo data/rooms.json. Bản đầu của T09 (bố cục phòng ngẫu nhiên sẽ làm sau).

import { createEnemy } from '../enemies/enemies.js';
import { randomRange } from '../core/rng.js';
import { setupBoss } from '../enemies/boss.js';

/** Khoảng cách tối thiểu từ mép phòng khi sinh quái (mét). */
const SPAWN_MARGIN = 1.5;

/**
 * Chọn vị trí sinh quái: trong phòng, đủ xa người chơi, không trùng quái khác.
 * @returns {{x: number, z: number}}
 */
export function pickSpawnPoint(state, radius, rng) {
  const { arena, player } = state;
  const minDist = state.data.rooms.spawnMinDistance;
  let best = null;
  let bestScore = -Infinity;
  for (let attempt = 0; attempt < 30; attempt++) {
    const p = {
      x: randomRange(rng, arena.minX + SPAWN_MARGIN, arena.maxX - SPAWN_MARGIN),
      z: randomRange(rng, arena.minZ + SPAWN_MARGIN, arena.maxZ - SPAWN_MARGIN),
    };
    const toPlayer = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
    let nearest = Infinity;
    for (const e of state.enemies) {
      nearest = Math.min(nearest, Math.hypot(p.x - e.pos.x, p.z - e.pos.z) - e.radius - radius);
    }
    if (toPlayer >= minDist && nearest > 0.3) return p;
    // Không tìm được chỗ đạt chuẩn thì lấy chỗ xa người chơi nhất.
    const score = toPlayer + Math.min(nearest, 2);
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

/**
 * Bắt đầu phòng số index: đặt người chơi giữa phòng, xoá đạn, sinh quái.
 * @returns {object[]} Sự kiện.
 */
export function startRoom(state, index) {
  const { rooms, enemies: enemyData } = state.data;
  state.room = { index, total: rooms.roomsPerRun, isBoss: index === rooms.bossRoom };
  state.player.pos.x = state.player.prevPos.x = 0;
  state.player.pos.z = state.player.prevPos.z = 0;
  state.enemies = [];
  state.projectiles = [];
  state.hazards = [];

  const spawns = rooms.enemiesPerRoom[String(index)] ?? {};
  for (const [type, count] of Object.entries(spawns)) {
    for (let i = 0; i < count; i++) {
      const cfg = enemyData[type];
      const pos = pickSpawnPoint(state, cfg.radius, state.rng);
      const enemy = createEnemy(type, cfg, pos, state.rng);
      state.enemies.push(enemy);
      if (type === 'boss') setupBoss(state, enemy, state.rng);
    }
  }
  return [{ type: 'roomStarted', index, isBoss: state.room.isBoss, enemyCount: state.enemies.length }];
}
