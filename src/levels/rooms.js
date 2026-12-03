// Phòng: sinh quái theo data/rooms.json. Bản đầu của T09 (bố cục phòng ngẫu nhiên sẽ làm sau).

import { createEnemy, spawnedEvent } from '../enemies/enemies.js';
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

/** Danh sách đợt quái của phòng index, mỗi đợt là { loại quái: số lượng }. */
export function roomWaves(rooms, index) {
  return rooms.roomWaves[String(index)] ?? [];
}

/** Sinh một đợt quái, mỗi quái một sự kiện 'enemySpawned'. Trả về số quái đã sinh. */
function spawnWave(state, spawns, events) {
  const enemyData = state.data.enemies;
  let count = 0;
  for (const [type, n] of Object.entries(spawns)) {
    for (let i = 0; i < n; i++) {
      const cfg = enemyData[type];
      const pos = pickSpawnPoint(state, cfg.radius, state.rng);
      const enemy = createEnemy(type, cfg, pos, state.rng);
      state.enemies.push(enemy);
      if (type === 'boss') setupBoss(state, enemy, state.rng, events);
      events.push(spawnedEvent(enemy));
      count++;
    }
  }
  return count;
}

/**
 * Bắt đầu phòng số index: đặt người chơi giữa phòng, xoá đạn.
 * Đợt quái đầu đến sau rooms.introDelay giây (khoảng nghỉ để người chơi định hướng);
 * introDelay = 0 thì sinh ngay.
 * @returns {object[]} Sự kiện.
 */
export function startRoom(state, index) {
  const { rooms } = state.data;
  const waves = roomWaves(rooms, index);
  const introDelay = Math.max(0, rooms.introDelay ?? 0);
  state.room = {
    index,
    total: rooms.roomsPerRun,
    isBoss: index === rooms.bossRoom,
    wave: 0, // số đợt đã sinh
    totalWaves: waves.length,
    nextWaveIn: -1, // > 0: đang đếm ngược tới đợt kế (cả khoảng nghỉ đầu phòng)
  };
  state.player.pos.x = state.player.prevPos.x = 0;
  state.player.pos.z = state.player.prevPos.z = 0;
  state.enemies = [];
  state.projectiles = [];
  state.hazards = [];

  const firstCount = waves.length > 0 ? Object.values(waves[0]).reduce((a, n) => a + n, 0) : 0;
  const events = [
    { type: 'roomStarted', index, isBoss: state.room.isBoss, enemyCount: firstCount, totalWaves: waves.length, introDelay },
  ];
  if (waves.length === 0) return events;
  if (introDelay > 0) {
    state.room.nextWaveIn = introDelay;
    return events;
  }
  state.room.wave = 1;
  const enemyCount = spawnWave(state, waves[0], events);
  events.push({ type: 'waveStarted', room: index, wave: 1, totalWaves: waves.length, enemyCount });
  return events;
}

/** Quái "đang đánh" (không tính Cột Bóng Tối và quái đã chết). */
function fightingEnemies(state) {
  let n = 0;
  for (const e of state.enemies) if (!e.dead && e.type !== 'pillar') n++;
  return n;
}

/**
 * Gọi mỗi bước: khi quái của đợt hiện tại còn ít, đếm ngược rồi sinh đợt kế.
 * @param {object} state
 * @param {number} dt
 * @param {object[]} events
 */
export function updateWaves(state, dt, events) {
  const room = state.room;
  if (!room || room.wave >= room.totalWaves) return;
  const { rooms } = state.data;

  if (room.nextWaveIn > 0) {
    room.nextWaveIn -= dt;
    if (room.nextWaveIn <= 0) {
      room.nextWaveIn = -1;
      const spawns = roomWaves(rooms, room.index)[room.wave];
      room.wave++;
      const enemyCount = spawnWave(state, spawns, events);
      events.push({ type: 'waveStarted', room: room.index, wave: room.wave, totalWaves: room.totalWaves, enemyCount });
    }
    return;
  }
  if (fightingEnemies(state) <= rooms.nextWaveWhenLeft) {
    room.nextWaveIn = rooms.waveDelay;
    events.push({ type: 'waveIncoming', room: room.index, wave: room.wave + 1, totalWaves: room.totalWaves, delay: rooms.waveDelay });
  }
}

/** Phòng đã xong: sinh hết các đợt và không còn quái. */
export function isRoomCleared(state) {
  const room = state.room;
  return Boolean(room) && room.wave >= room.totalWaves && room.nextWaveIn < 0 && state.enemies.length === 0;
}
