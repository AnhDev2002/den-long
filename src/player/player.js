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
    attack: { time: 0, cooldown: 0 },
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

  p.dash.cooldown = Math.max(0, p.dash.cooldown - dt);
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

  // Bắt đầu lướt.
  if (input.dash && p.dash.cooldown <= 0 && p.dash.time <= EPSILON) {
    const dir = p.moving ? { x: move.x, z: move.z } : facingVector(p.facing);
    p.dash.dir = dir;
    p.dash.time = cfg.dash.duration;
    p.dash.cooldown = cfg.dash.cooldown;
    events.push({ type: 'dash', pos: { ...p.pos }, dir: { ...dir } });
  }

  // Di chuyển.
  const dashing = p.dash.time > EPSILON;
  const speed = dashing ? cfg.dash.speed : cfg.moveSpeed;
  const dir = dashing ? p.dash.dir : move;
  p.pos.x += dir.x * speed * dt;
  p.pos.z += dir.z * speed * dt;
  clampToArena(p.pos, p.radius, arena);
  if (dashing) {
    p.dash.time -= dt;
    // Về đúng 0, không để sót số thực cực nhỏ (nếu sót, mọi chỗ kiểm tra dash.time > 0 sẽ sai).
    if (p.dash.time <= EPSILON) p.dash.time = 0;
  }

  // Đánh: giữ chuột trái để đánh liên tục theo nhịp cooldown. Không đánh khi đang lướt.
  if (input.attack && p.attack.cooldown <= 0 && !dashing) {
    p.attack.time = cfg.attack.duration;
    p.attack.cooldown = cfg.attack.cooldown;
    events.push({
      type: 'attack',
      origin: { ...p.pos },
      facing: p.facing,
      range: cfg.attack.range,
      arcDegrees: cfg.attack.arcDegrees,
      damage: cfg.attack.damage,
    });
  } else {
    p.attack.time -= dt;
    if (p.attack.time <= EPSILON) p.attack.time = 0;
  }

  return events;
}
