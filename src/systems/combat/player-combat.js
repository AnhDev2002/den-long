// Đòn của người chơi trúng quái: chém, bùng sáng, 3 nâng cấp đặc biệt, đạn và vệt lửa.
// Không import three, không đụng DOM.

import { isInAttackArc, facingVector, circlesOverlap } from './combat.js';
import { damageEnemy } from '../../enemies/enemies.js';

let nextId = 1_000_000;

/** Vector đẩy từ from tới to, độ dài strength. */
function pushAway(from, to, strength) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return { x: 0, z: strength };
  return { x: (dx / d) * strength, z: (dz / d) * strength };
}

/**
 * Một nhát chém: trúng mọi quái trong hình quạt.
 * @returns {number} Số quái trúng đòn.
 */
function strike(state, attack, damage, events) {
  const knock = attack.knockback ?? state.data.player.attack.knockback;
  let hits = 0;
  for (const e of state.enemies) {
    if (e.dead) continue;
    if (isInAttackArc(attack.origin, attack.facing, e.pos, attack.range, attack.arcDegrees, e.radius)) {
      damageEnemy(e, damage, events, pushAway(attack.origin, e.pos, knock));
      hits++;
    }
  }
  return hits;
}

/** Xử lý sự kiện 'attack' của người chơi. */
export function resolveAttack(state, attack, events) {
  const hits = strike(state, attack, attack.damage, events);
  const specials = state.data.specials ?? {};
  const cfg = state.data.player.specials;
  const hitStop = state.data.player.attack.finisherHitStop ?? 0;

  // Đòn cuối của chuỗi trúng quái: khựng hình một nhịp.
  if (attack.finisher && hits > 0 && hitStop > 0) {
    state.hitStop = hitStop;
    events.push({ type: 'hitStop', duration: hitStop });
  }
  // Chém đôi chỉ áp cho các đòn thường, không nhân đôi đòn cuối.
  if (specials.doubleStrike && !attack.finisher) {
    state.pendingStrikes.push({
      time: cfg.doubleStrike.delay,
      attack: { ...attack, origin: { ...attack.origin } },
      damage: attack.damage * cfg.doubleStrike.damageMultiplier,
    });
  }
  // Lửa xuyên chỉ bắn ở đòn cuối của chuỗi.
  if (specials.pierce && attack.finisher) {
    const dir = facingVector(attack.facing);
    const c = cfg.pierce;
    const pos = { x: attack.origin.x + dir.x * 0.6, z: attack.origin.z + dir.z * 0.6 };
    state.projectiles.push({
      id: nextId++,
      owner: 'player',
      pos,
      prevPos: { ...pos },
      vel: { x: dir.x * c.speed, z: dir.z * c.speed },
      radius: c.radius,
      damage: attack.damage * c.damageMultiplier,
      life: c.range / c.speed,
      hitIds: [],
    });
    events.push({ type: 'projectileFired', owner: 'player', pos: { ...pos } });
  }
}

/** Nhát chém thứ hai của Đèn Kép. */
export function updatePendingStrikes(state, dt, events) {
  for (const s of state.pendingStrikes) {
    s.time -= dt;
    if (s.time <= 0) {
      // Nhát thứ hai đi theo vị trí và hướng hiện tại của người chơi.
      const p = state.player;
      const attack = { ...s.attack, origin: { ...p.pos }, facing: p.facing };
      strike(state, attack, s.damage, events);
      events.push({ ...attack, type: 'attack', damage: s.damage, followUp: true });
    }
  }
  state.pendingStrikes = state.pendingStrikes.filter((s) => s.time > 0);
}

/** Xử lý sự kiện 'lightBurst': sát thương và đẩy lùi mọi quái trong bán kính. */
export function resolveBurst(state, burst, events) {
  const knock = state.data.light.burstKnockback;
  for (const e of state.enemies) {
    if (e.dead) continue;
    if (Math.hypot(e.pos.x - burst.pos.x, e.pos.z - burst.pos.z) <= burst.radius + e.radius) {
      damageEnemy(e, burst.damage, events, pushAway(burst.pos, e.pos, knock));
    }
  }
}

/** Lướt Cháy: rải các ô lửa dọc đường lướt. */
export function updateFireTrail(state, dt) {
  if (!state.data.specials?.fireTrail) return;
  const p = state.player;
  const cfg = state.data.player.specials.fireTrail;
  if (p.dash.time <= 0) {
    state.trailTimer = 0;
    return;
  }
  state.trailTimer -= dt;
  if (state.trailTimer <= 0) {
    state.trailTimer = cfg.interval;
    state.hazards.push({
      id: nextId++,
      kind: 'fire',
      pos: { ...p.pos },
      radius: cfg.radius,
      time: cfg.duration,
      duration: cfg.duration,
      tick: 0,
    });
  }
}

/** Ô lửa gây sát thương theo nhịp cho quái đứng trong đó. */
export function updateHazards(state, dt, events) {
  const cfg = state.data.player.specials.fireTrail;
  for (const h of state.hazards) {
    h.time -= dt;
    h.tick -= dt;
    if (h.tick <= 0) {
      h.tick = cfg.tick;
      for (const e of state.enemies) {
        if (!e.dead && circlesOverlap(h.pos, h.radius, e.pos, e.radius)) {
          damageEnemy(e, cfg.damagePerSecond * cfg.tick, events);
        }
      }
    }
  }
  state.hazards = state.hazards.filter((h) => h.time > 0);
}

/**
 * Di chuyển mọi viên đạn. Đạn của quái trúng người chơi; tia lửa của người chơi xuyên qua quái.
 * @param {(amount: number, source: string, events: object[]) => void} hurtPlayer
 */
export function updateProjectiles(state, dt, hurtPlayer, events) {
  const { arena, player } = state;
  for (const pr of state.projectiles) {
    pr.prevPos.x = pr.pos.x;
    pr.prevPos.z = pr.pos.z;
    pr.pos.x += pr.vel.x * dt;
    pr.pos.z += pr.vel.z * dt;
    pr.life -= dt;

    if (pr.owner === 'enemy') {
      if (circlesOverlap(pr.pos, pr.radius, player.pos, player.radius)) {
        pr.life = 0;
        hurtPlayer(pr.damage, 'projectile', events);
      }
    } else {
      for (const e of state.enemies) {
        if (e.dead || pr.hitIds.includes(e.id)) continue;
        if (circlesOverlap(pr.pos, pr.radius, e.pos, e.radius)) {
          pr.hitIds.push(e.id);
          damageEnemy(e, pr.damage, events);
        }
      }
    }
    if (pr.pos.x < arena.minX || pr.pos.x > arena.maxX || pr.pos.z < arena.minZ || pr.pos.z > arena.maxZ) {
      pr.life = 0;
    }
  }
  state.projectiles = state.projectiles.filter((pr) => pr.life > 0);
}
