// Logic nhân vật người giữ đèn: di chuyển, ngắm, lướt, đánh, va chạm với tường phòng.
// Không import three. Renderer đọc player.pos, player.prevPos, player.facing, player.dash, player.attack.

import { EPSILON } from '../core/constants.js';
import { facingFromVector, facingVector } from '../systems/combat/combat.js';

/**
 * @param {object} cfg Nội dung data/player.json
 * @param {{x: number, z: number}} [spawn]
 */
export function createPlayer(cfg, spawn = { x: 0, z: 0 }) {
  return {
    pos: { x: spawn.x, z: spawn.z },
    prevPos: { x: spawn.x, z: spawn.z },
    facing: 0,
    radius: cfg.radius,
    moving: false,
    invulnerable: 0,
    dash: { time: 0, cooldown: 0, dir: { x: 0, z: 1 } },
    // combo: 0 = chưa vào chuỗi, 1..n = đòn vừa vung. windup > 0: đang gồng đòn cuối.
    // idle: thời gian không đánh, quá comboResetTime thì chuỗi về 0.
    attack: { time: 0, cooldown: 0, combo: 0, windup: 0, idle: 0 },
    // Va tường hoặc cột: contact là đang chạm trong bước này, bumpCooldown chặn 'playerBumped' dồn dập.
    contact: false,
    wasContact: false,
    bumpCooldown: 0,
  };
}

/** Giữ tâm nhân vật trong phòng, chừa bán kính. */
export function clampToArena(pos, radius, arena) {
  pos.x = Math.min(arena.maxX - radius, Math.max(arena.minX + radius, pos.x));
  pos.z = Math.min(arena.maxZ - radius, Math.max(arena.minZ + radius, pos.z));
}

/**
 * Chạy một bước logic cho nhân vật.
 * @param {ReturnType<typeof createPlayer>} p
 * @param {import('../core/input.js').InputState} input
 * @param {number} dt
 * @param {object} cfg Nội dung data/player.json
 * @param {{minX: number, maxX: number, minZ: number, maxZ: number}} arena
 * @returns {Array<object>} Sự kiện phát sinh trong bước này (xem CONVENTIONS.md).
 */
export function updatePlayer(p, input, dt, cfg, arena) {
  const events = [];
  p.prevPos.x = p.pos.x;
  p.prevPos.z = p.pos.z;

  if (p.dash.cooldown > 0) {
    p.dash.cooldown -= dt;
    if (p.dash.cooldown <= EPSILON) {
      p.dash.cooldown = 0;
      events.push({ type: 'dashReady' });
    }
  }
  p.attack.cooldown = Math.max(0, p.attack.cooldown - dt);
  p.invulnerable = Math.max(0, p.invulnerable - dt);

  const move = input.move;
  p.moving = Math.hypot(move.x, move.z) > EPSILON;

  // Hướng nhìn: theo chuột nếu có, không thì theo hướng đi.
  if (input.aim) {
    const dx = input.aim.x - p.pos.x;
    const dz = input.aim.z - p.pos.z;
    if (dx * dx + dz * dz > 1e-6) p.facing = Math.atan2(dx, dz);
  } else if (p.moving) {
    p.facing = facingFromVector(move);
  }

  // Bắt đầu lướt. Lướt khi đang gồng đòn cuối thì huỷ đòn cuối nhưng giữ nguyên chuỗi.
  if (input.dash && p.dash.cooldown <= 0 && p.dash.time <= EPSILON) {
    if (p.attack.windup > 0) {
      p.attack.windup = 0;
      p.attack.cooldown = 0;
      p.attack.combo -= 1; // đòn cuối chưa chém: lần đánh sau gồng lại đòn cuối
      p.attack.idle = 0;
    }
    const dir = p.moving ? { x: move.x, z: move.z } : facingVector(p.facing);
    p.dash.dir = dir;
    p.dash.time = cfg.dash.duration;
    p.dash.cooldown = cfg.dash.cooldown;
    events.push({ type: 'dash', pos: { ...p.pos }, dir: { ...dir } });
  }

  // Di chuyển. Đang gồng đòn cuối thì đứng yên.
  const dashing = p.dash.time > EPSILON;
  const rooted = !dashing && p.attack.windup > 0;
  const speed = dashing ? cfg.dash.speed : rooted ? 0 : cfg.moveSpeed;
  const dir = dashing ? p.dash.dir : move;
  p.pos.x += dir.x * speed * dt;
  p.pos.z += dir.z * speed * dt;
  const freeX = p.pos.x;
  const freeZ = p.pos.z;
  clampToArena(p.pos, p.radius, arena);
  // Tường đẩy lại nghĩa là đang chạm tường. Cột thì enemies.js > separate đánh dấu sau.
  p.contact = Math.abs(p.pos.x - freeX) > 1e-6 || Math.abs(p.pos.z - freeZ) > 1e-6;
  if (dashing) {
    p.dash.time -= dt;
    // Về đúng 0, không để sót số thực cực nhỏ (nếu sót, mọi chỗ kiểm tra dash.time > 0 sẽ sai).
    if (p.dash.time <= EPSILON) p.dash.time = 0;
  }

  updateAttack(p, input, dt, cfg.attack, dashing, events);

  return events;
}

/**
 * Phát 'playerBumped' khi người chơi vừa chạm tường hoặc cột (bước trước chưa chạm).
 * Gọi sau khi quái đã đẩy người chơi ra khỏi cột. Tối đa một lần mỗi bumpCooldown giây.
 * @param {ReturnType<typeof createPlayer>} p
 * @param {number} dt
 * @param {number} bumpCooldown data/feel.json > bumpCooldown
 * @param {object[]} events
 */
export function updateBump(p, dt, bumpCooldown, events) {
  p.bumpCooldown = Math.max(0, p.bumpCooldown - dt);
  if (p.contact && !p.wasContact && p.bumpCooldown <= 0) {
    p.bumpCooldown = bumpCooldown;
    events.push({ type: 'playerBumped', pos: { ...p.pos } });
  }
  p.wasContact = p.contact;
}

/**
 * Tạo sự kiện 'attack' cho đòn thứ step (1..n) của chuỗi, theo hướng đang nhìn.
 * @param {object} p Người chơi.
 * @param {object} atk Nội dung data/player.json > attack.
 * @param {number} step
 */
function comboAttack(p, atk, step) {
  const c = atk.combo[step - 1];
  return {
    type: 'attack',
    origin: { ...p.pos },
    facing: p.facing,
    range: atk.range * c.rangeScale,
    arcDegrees: c.arcDegrees,
    damage: atk.damage * c.damageScale,
    knockback: atk.knockback * c.knockbackScale,
    comboStep: step,
    finisher: Boolean(c.finisher),
  };
}

/**
 * Chuỗi Chém lửa: giữ chuột trái thì đánh lần lượt các đòn trong atk.combo.
 * Đòn cuối (finisher) gồng finisherWindup giây rồi mới chém. Ngưng đánh quá comboResetTime thì về đòn 1.
 * Lướt không làm mất chuỗi (thời gian lướt không tính vào idle).
 */
function updateAttack(p, input, dt, atk, dashing, events) {
  const a = p.attack;

  // Đang gồng đòn cuối: hết giờ gồng thì chém, kể cả khi đã nhả chuột.
  if (a.windup > 0) {
    a.windup -= dt;
    if (a.windup <= EPSILON) {
      a.windup = 0;
      a.time = atk.duration;
      events.push(comboAttack(p, atk, a.combo));
    }
    return;
  }

  // So với EPSILON: cộng dồn 1/60 có sai số, tránh trễ một khung hình mỗi đòn.
  if (input.attack && a.cooldown <= EPSILON && !dashing) {
    const step = (a.combo % atk.combo.length) + 1;
    a.combo = step;
    a.idle = 0;
    a.cooldown = atk.combo[step - 1].cooldown;
    if (atk.combo[step - 1].finisher && atk.finisherWindup > 0) {
      a.windup = atk.finisherWindup;
      events.push({ type: 'finisherWindup', pos: { ...p.pos }, facing: p.facing, duration: atk.finisherWindup });
      return;
    }
    a.time = atk.duration;
    events.push(comboAttack(p, atk, step));
    return;
  }

  a.time -= dt;
  if (a.time <= EPSILON) a.time = 0;
  if (a.combo > 0 && a.cooldown <= EPSILON && !dashing) {
    a.idle += dt;
    if (a.idle > atk.comboResetTime) {
      a.combo = 0;
      a.idle = 0;
    }
  }
}
