// T14: boss Người Nuốt Đèn.
//
// Vòng chiến:
// 1. Che chắn: 4 Cột Bóng Tối bảo vệ boss, boss miễn sát thương. Đứng gần boss bị hút ánh sáng.
//    Boss chậm rãi đuổi theo và đập đất (có báo trước) khi người chơi tới gần.
// 2. Phá hết cột: boss lộ điểm yếu trong exposedTime giây, đứng choáng, nhận thêm sát thương.
// 3. Hết thời gian: cột mọc lại, boss gọi thêm Bóng Bò, quay về bước 1.
// Còn dưới enrageHpFraction máu: boss nổi giận, bắn vòng đạn bóng theo nhịp.
// Boss chết: mọi cột và quái còn lại tan biến.
//
// Không import three, không đụng DOM.

import { createEnemy, nextEnemyId, spawnedEvent } from './enemies.js';
import { damageLight } from '../systems/light/light.js';

const STOP = Object.freeze({ x: 0, z: 0 });

/** Vị trí 4 cột: bốn góc chéo quanh tâm phòng. */
function pillarPositions(state, count) {
  const { arena } = state;
  const cx = (arena.minX + arena.maxX) / 2;
  const cz = (arena.minZ + arena.maxZ) / 2;
  const r = Math.min(arena.maxX - arena.minX, arena.maxZ - arena.minZ) * 0.32;
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = Math.PI / 4 + (i * Math.PI * 2) / count;
    out.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r });
  }
  return out;
}

function spawnPillars(state, boss, rng, events) {
  const cfg = state.data.enemies.pillar;
  const count = state.data.enemies.boss.pillarCount;
  for (const pos of pillarPositions(state, count)) {
    const pillar = createEnemy('pillar', cfg, pos, rng);
    pillar.ownerId = boss.id;
    state.enemies.push(pillar);
    events.push(spawnedEvent(pillar));
  }
}

/**
 * Chuẩn bị phòng boss: gán trạng thái riêng cho boss, dựng cột. rooms.js gọi khi sinh boss.
 * @param {object} state
 * @param {object} boss Quái type 'boss' vừa tạo.
 * @param {() => number} rng
 * @param {object[]} events Nhận 'enemySpawned' của các cột.
 */
export function setupBoss(state, boss, rng, events) {
  const cfg = state.data.enemies.boss;
  boss.phase = 'shielded'; // 'shielded' | 'exposed'
  boss.shielded = true;
  boss.exposedTime = 0;
  boss.windup = -1; // > 0: đang gồng đập đất
  boss.slamCooldown = cfg.slamCooldown;
  boss.volleyCooldown = cfg.volleyCooldown;
  boss.enraged = false;
  boss.draining = false;
  // Boss đứng xa người chơi (người chơi bắt đầu ở tâm phòng).
  boss.pos.x = boss.prevPos.x = 0;
  boss.pos.z = boss.prevPos.z = state.arena.minZ + 3;
  spawnPillars(state, boss, rng, events);
}

function fireVolley(state, boss, cfg, events) {
  for (let i = 0; i < cfg.volleyCount; i++) {
    const a = boss.facing + (i * Math.PI * 2) / cfg.volleyCount;
    const dir = { x: Math.sin(a), z: Math.cos(a) };
    const pos = { x: boss.pos.x + dir.x * (boss.radius + 0.3), z: boss.pos.z + dir.z * (boss.radius + 0.3) };
    state.projectiles.push({
      id: nextEnemyId(),
      owner: 'enemy',
      pos,
      prevPos: { ...pos },
      vel: { x: dir.x * cfg.volleySpeed, z: dir.z * cfg.volleySpeed },
      radius: 0.28,
      damage: cfg.volleyDamage,
      life: 30 / cfg.volleySpeed,
      hitIds: [],
    });
  }
  events.push({ type: 'bossVolley', id: boss.id, pos: { ...boss.pos }, count: cfg.volleyCount });
}

/**
 * Một bước AI của boss. enemies.js lo phần di chuyển chung (đẩy lùi, chặn tường).
 * @returns {{move: {x: number, z: number}, speed: number}}
 */
export function updateBoss(state, boss, cfg, dt, toPlayer, edgeGap, hurtPlayer, events) {
  const player = state.player;
  const centerDist = Math.hypot(player.pos.x - boss.pos.x, player.pos.z - boss.pos.z);

  // Nổi giận khi máu xuống thấp.
  if (!boss.enraged && boss.hp <= boss.maxHp * cfg.enrageHpFraction) {
    boss.enraged = true;
    events.push({ type: 'bossEnraged', id: boss.id, pos: { ...boss.pos } });
  }

  // Giai đoạn lộ điểm yếu: đứng choáng, nhận thêm sát thương.
  if (boss.phase === 'exposed') {
    boss.draining = false;
    boss.exposedTime -= dt;
    if (boss.exposedTime <= 0) {
      boss.phase = 'shielded';
      boss.shielded = true;
      boss.damageTakenMultiplier = 1;
      spawnPillars(state, boss, state.rng, events);
      for (let i = 0; i < cfg.summonCount; i++) {
        const a = state.rng() * Math.PI * 2;
        const pos = { x: boss.pos.x + Math.cos(a) * 2.5, z: boss.pos.z + Math.sin(a) * 2.5 };
        const minion = createEnemy('crawler', state.data.enemies.crawler, pos, state.rng);
        state.enemies.push(minion);
        events.push(spawnedEvent(minion));
      }
      events.push({ type: 'bossShieldRestored', id: boss.id, pos: { ...boss.pos } });
    }
    return { move: STOP, speed: 0 };
  }

  // Giai đoạn che chắn: hết cột thì lộ điểm yếu.
  const pillarsLeft = state.enemies.some((e) => e.type === 'pillar' && !e.dead && e.ownerId === boss.id);
  if (!pillarsLeft) {
    boss.phase = 'exposed';
    boss.shielded = false;
    boss.exposedTime = cfg.exposedTime;
    boss.damageTakenMultiplier = cfg.exposedDamageMultiplier;
    boss.windup = -1;
    boss.draining = false;
    events.push({ type: 'bossExposed', id: boss.id, pos: { ...boss.pos }, duration: cfg.exposedTime });
    return { move: STOP, speed: 0 };
  }

  // Hút ánh sáng khi người chơi đứng gần. Không qua hurtPlayer: lướt hay vừa bị đánh vẫn bị hút.
  boss.draining = centerDist <= cfg.drainRadius;
  if (boss.draining) damageLight(state.light, cfg.drainPerSecond * dt);

  // Đang gồng đập đất: đứng yên, hết giờ gồng thì đập.
  if (boss.windup > 0) {
    boss.windup -= dt;
    if (boss.windup <= 0) {
      boss.windup = -1;
      boss.slamCooldown = cfg.slamCooldown;
      events.push({ type: 'bossSlam', id: boss.id, pos: { ...boss.pos }, radius: cfg.slamRadius });
      if (centerDist <= cfg.slamRadius + player.radius) hurtPlayer(cfg.lightDamage, 'bossSlam', events);
    }
    return { move: STOP, speed: 0 };
  }

  boss.slamCooldown = Math.max(0, boss.slamCooldown - dt);
  if (centerDist <= cfg.slamRadius * 0.8 && boss.slamCooldown <= 0) {
    boss.windup = cfg.slamWindup;
    events.push({
      type: 'bossWindup', id: boss.id, pos: { ...boss.pos }, radius: cfg.slamRadius, duration: cfg.slamWindup,
    });
    return { move: STOP, speed: 0 };
  }

  if (boss.enraged) {
    boss.volleyCooldown -= dt;
    if (boss.volleyCooldown <= 0) {
      boss.volleyCooldown = cfg.volleyCooldown;
      fireVolley(state, boss, cfg, events);
    }
  }

  return { move: edgeGap > 0.3 ? toPlayer : STOP, speed: cfg.speed };
}
