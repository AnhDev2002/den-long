// Quái: tạo, AI từng loại, nhận sát thương.
// Không import three, không đụng DOM. Renderer đọc state.enemies (xem CONVENTIONS.md mục 5).

import { facingFromVector } from '../systems/combat/combat.js';
import { clampToArena } from '../player/player.js';
import { updateBoss } from './boss.js';

/** Thời gian quái "hiện hình" sau khi sinh ra: chưa di chuyển, chưa đánh, chưa bị đánh. */
export const SPAWN_TIME = 0.6;
/** Độ hãm lực đẩy lùi (càng lớn càng dừng nhanh). */
const KNOCKBACK_DAMPING = 8;
/** Thời gian nháy trắng khi trúng đòn (cho renderer). */
const HIT_FLASH_TIME = 0.12;

let nextId = 1;

/**
 * @param {string} type 'crawler' | 'spitter' | 'bomber' | 'boss'
 * @param {object} cfg data.enemies[type]
 * @param {{x: number, z: number}} pos
 * @param {() => number} rng
 */
export function createEnemy(type, cfg, pos, rng) {
  return {
    id: nextId++,
    type,
    pos: { x: pos.x, z: pos.z },
    prevPos: { x: pos.x, z: pos.z },
    knock: { x: 0, z: 0 },
    facing: 0,
    hp: cfg.hp,
    maxHp: cfg.hp,
    radius: cfg.radius,
    spawnTime: SPAWN_TIME,
    hitTime: 0,
    stagger: 0, // > 0: đang khựng vì trúng đòn, không di chuyển, không đánh, không châm ngòi
    staggerable: Boolean(cfg.staggerable),
    // Hồi chiêu ban đầu ngẫu nhiên để quái không đánh cùng một nhịp.
    cooldown: 0.4 + rng() * (cfg.attackCooldown ?? cfg.fireCooldown ?? 1),
    strafe: rng() < 0.5 ? -1 : 1,
    fuse: -1, // Bóng Nổ: < 0 là chưa châm ngòi
    dead: false,
    exploded: false, // chết không do người chơi (tự nổ, tan theo boss): không rơi tro
    // Đứng yên tại chỗ (Cột Bóng Tối): không bị đẩy, không bị quái khác xô.
    isStatic: cfg.speed === 0,
    knockbackResist: cfg.knockbackResist ?? 0,
    shielded: false, // boss đang được cột che chắn: miễn sát thương
    damageTakenMultiplier: 1,
  };
}

/**
 * Sự kiện 'enemySpawned' cho quái vừa bắt đầu hiện hình.
 * @param {ReturnType<typeof createEnemy>} enemy
 */
export function spawnedEvent(enemy) {
  return { type: 'enemySpawned', id: enemy.id, enemyType: enemy.type, pos: { ...enemy.pos } };
}

/** Cấp id cho quái và đạn sinh ra giữa trận (boss gọi). */
export function nextEnemyId() {
  return nextId++;
}

/** Khoảng cách giữa mép hai hình tròn. */
function gap(a, ra, b, rb) {
  return Math.hypot(a.x - b.x, a.z - b.z) - ra - rb;
}

/**
 * @typedef {object} Hit Một đòn trúng quái.
 * @property {{x: number, z: number}} dir Hướng đòn, vector đơn vị (từ người đánh tới quái).
 * @property {number} [knock] Lực đẩy lùi theo dir (mét/giây). Không có = không đẩy.
 * @property {boolean} [heavy] Đòn nặng (đòn cuối chuỗi, Bùng sáng).
 * @property {number} [stagger] Số giây quái bị khựng (chỉ quái staggerable). Không có = không khựng.
 * @property {boolean} [burst] Đòn đến từ Bùng sáng.
 */

/**
 * Gây sát thương cho quái. Quái đang hiện hình thì miễn sát thương.
 * @param {ReturnType<typeof createEnemy>} enemy
 * @param {number} amount
 * @param {object[]} events
 * @param {Hit} hit
 * @returns {'hit' | 'killed' | null} 'hit' hoặc 'killed' nếu đòn gây sát thương, null nếu không
 *   (quái đã chết, đang hiện hình, hoặc boss đang được che chắn).
 */
export function damageEnemy(enemy, amount, events, hit) {
  if (enemy.dead || enemy.spawnTime > 0) return null;
  if (enemy.shielded) {
    events.push({ type: 'enemyBlocked', id: enemy.id, pos: { ...enemy.pos } });
    return null;
  }
  const dealt = amount * enemy.damageTakenMultiplier;
  const heavy = Boolean(hit.heavy);
  enemy.hp -= dealt;
  enemy.hitTime = HIT_FLASH_TIME;
  if (hit.knock && !enemy.isStatic) {
    const k = hit.knock * (1 - enemy.knockbackResist);
    enemy.knock.x += hit.dir.x * k;
    enemy.knock.z += hit.dir.z * k;
  }
  if (hit.stagger > 0 && enemy.staggerable) enemy.stagger = Math.max(enemy.stagger, hit.stagger);
  events.push({
    type: 'enemyDamaged', id: enemy.id, pos: { ...enemy.pos }, damage: dealt, dir: { ...hit.dir }, heavy,
  });
  if (enemy.hp <= 0) {
    enemy.dead = true;
    // game.js đọc hai trường này khi phát 'enemyKilled'.
    enemy.killDir = { ...hit.dir };
    enemy.killedByBurst = Boolean(hit.burst);
    return 'killed';
  }
  return 'hit';
}

/**
 * Chạy AI của mọi quái một bước.
 * @param {object} state
 * @param {number} dt
 * @param {(amount: number, source: string, events: object[]) => void} hurtPlayer
 * @param {object[]} events
 */
export function updateEnemies(state, dt, hurtPlayer, events) {
  const player = state.player;
  for (const e of state.enemies) {
    e.prevPos.x = e.pos.x;
    e.prevPos.z = e.pos.z;
    if (e.dead) continue;
    e.hitTime = Math.max(0, e.hitTime - dt);
    if (e.spawnTime > 0) {
      e.spawnTime = Math.max(0, e.spawnTime - dt);
      continue;
    }
    e.cooldown = Math.max(0, e.cooldown - dt);
    // Khựng vì trúng đòn: không tự di chuyển, không đánh, không châm ngòi.
    // Vẫn bị đẩy lùi, và ngòi đã châm vẫn cháy tiếp.
    const staggered = e.stagger > 0;
    if (staggered) e.stagger = Math.max(0, e.stagger - dt);

    const cfg = state.data.enemies[e.type];
    const dx = player.pos.x - e.pos.x;
    const dz = player.pos.z - e.pos.z;
    const dist = Math.hypot(dx, dz) || 1e-6;
    const toPlayer = { x: dx / dist, z: dz / dist };
    const edgeGap = gap(e.pos, e.radius, player.pos, player.radius);
    e.facing = facingFromVector(toPlayer);

    let move = { x: 0, z: 0 };
    let speed = cfg.speed;

    if (e.type === 'pillar') {
      continue; // Cột Bóng Tối không làm gì, chỉ đứng che chắn cho boss
    } else if (e.type === 'boss') {
      ({ move, speed } = updateBoss(state, e, cfg, dt, toPlayer, edgeGap, hurtPlayer, events));
    } else if (e.type === 'bomber') {
      if (e.fuse < 0) {
        if (!staggered) {
          move = toPlayer;
          if (edgeGap <= cfg.triggerDistance) {
            e.fuse = cfg.fuseTime;
            events.push({ type: 'fuseStarted', id: e.id, pos: { ...e.pos } });
          }
        }
      } else {
        speed = 0;
        e.fuse -= dt;
        if (e.fuse <= 0) {
          e.dead = true;
          e.exploded = true;
          events.push({ type: 'explosion', id: e.id, pos: { ...e.pos }, radius: cfg.explosionRadius });
          if (Math.hypot(dx, dz) <= cfg.explosionRadius + player.radius) {
            hurtPlayer(cfg.lightDamage, 'explosion', events);
          }
          continue;
        }
      }
    } else if (staggered) {
      // Bóng Bò, Bóng Phun đang khựng: đứng yên (chỉ còn lực đẩy lùi).
    } else if (e.type === 'spitter') {
      // Giữ khoảng cách, đi vòng sang ngang, bắn khi hồi chiêu xong.
      const pref = cfg.preferredDistance;
      const radial = dist > pref + 1 ? 1 : dist < pref - 1 ? -1 : 0;
      move = {
        x: toPlayer.x * radial + -toPlayer.z * e.strafe * 0.6,
        z: toPlayer.z * radial + toPlayer.x * e.strafe * 0.6,
      };
      if (e.cooldown <= 0 && dist <= cfg.projectileRange) {
        e.cooldown = cfg.fireCooldown;
        const spawn = {
          x: e.pos.x + toPlayer.x * (e.radius + cfg.projectileRadius),
          z: e.pos.z + toPlayer.z * (e.radius + cfg.projectileRadius),
        };
        state.projectiles.push({
          id: nextEnemyId(),
          owner: 'enemy',
          pos: spawn,
          prevPos: { ...spawn },
          vel: { x: toPlayer.x * cfg.projectileSpeed, z: toPlayer.z * cfg.projectileSpeed },
          radius: cfg.projectileRadius,
          damage: cfg.lightDamage,
          life: cfg.projectileRange / cfg.projectileSpeed,
          hitIds: [],
        });
        events.push({ type: 'projectileFired', id: e.id, owner: 'enemy', pos: { ...spawn } });
      }
    } else {
      // Bóng Bò, và boss tạm thời (T14 sẽ thay hành vi boss).
      const reach = cfg.attackRange;
      if (edgeGap > reach * 0.5) move = toPlayer;
      if (edgeGap <= reach && e.cooldown <= 0) {
        e.cooldown = cfg.attackCooldown;
        events.push({ type: 'enemyAttack', id: e.id, pos: { ...e.pos }, facing: e.facing });
        hurtPlayer(cfg.lightDamage, e.type, events);
      }
    }

    // Lực đẩy lùi tắt dần.
    const damp = Math.exp(-KNOCKBACK_DAMPING * dt);
    e.knock.x *= damp;
    e.knock.z *= damp;

    const len = Math.hypot(move.x, move.z);
    if (len > 1e-6) {
      move.x /= len;
      move.z /= len;
    }
    e.pos.x += (move.x * speed + e.knock.x) * dt;
    e.pos.z += (move.z * speed + e.knock.z) * dt;
  }

  separate(state);
  for (const e of state.enemies) if (!e.dead) clampToArena(e.pos, e.radius, state.arena);
}

/** Đẩy quái ra khỏi nhau và khỏi người chơi để không chồng lên nhau. Vật đứng yên không bị xô. */
function separate(state) {
  const list = state.enemies.filter((e) => !e.dead);
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (a.isStatic && b.isStatic) continue;
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      const overlap = a.radius + b.radius - d;
      if (overlap > 0) {
        const nx = d > 1e-6 ? dx / d : 1;
        const nz = d > 1e-6 ? dz / d : 0;
        // Phần mỗi bên phải lùi: vật đứng yên không lùi, bên kia lùi trọn.
        const shareA = a.isStatic ? 0 : b.isStatic ? 1 : 0.5;
        const shareB = 1 - shareA;
        a.pos.x -= nx * overlap * shareA;
        a.pos.z -= nz * overlap * shareA;
        b.pos.x += nx * overlap * shareB;
        b.pos.z += nz * overlap * shareB;
      }
    }
    const p = state.player;
    const dx = a.pos.x - p.pos.x;
    const dz = a.pos.z - p.pos.z;
    const d = Math.hypot(dx, dz);
    const overlap = a.radius + p.radius - d;
    if (overlap > 0) {
      const nx = d > 1e-6 ? dx / d : 1;
      const nz = d > 1e-6 ? dz / d : 0;
      if (a.isStatic) {
        // Người chơi không đi xuyên cột.
        p.pos.x -= nx * overlap;
        p.pos.z -= nz * overlap;
        p.contact = true;
      } else {
        a.pos.x += nx * overlap;
        a.pos.z += nz * overlap;
      }
    }
  }
}
