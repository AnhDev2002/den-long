// Trạng thái toàn game và một bước logic. Đây là "hợp đồng" giữa logic và hình vẽ:
// renderer, UI, test đều đọc object state trả về từ createGame (xem CONVENTIONS.md).

import { createPlayer, updatePlayer, updateBump } from '../player/player.js';
import { createLight, lightRadius, spendLight, isLightOut, damageLight, restoreLight } from '../systems/light/light.js';
import { updateEnemies } from '../enemies/enemies.js';
import {
  resolveAttack,
  resolveBurst,
  updatePendingStrikes,
  updateFireTrail,
  updateHazards,
  updateProjectiles,
} from '../systems/combat/player-combat.js';
import { startRoom, updateWaves, isRoomCleared } from '../levels/rooms.js';
import { applyUpgrade } from '../upgrades/upgrades.js';
import { createRng, randomSeed } from './rng.js';

/**
 * @param {object} data Toàn bộ dữ liệu trong data/*.json: { player, light, enemies, upgrades, rooms }
 * @param {{seed?: number}} [options]
 */
export function createGame(data, { seed = randomSeed() } = {}) {
  const { width, depth } = data.rooms.arena;
  const arena = { minX: -width / 2, maxX: width / 2, minZ: -depth / 2, maxZ: depth / 2 };
  const light = createLight(data.light);
  const state = {
    data,
    seed,
    rng: createRng(seed),
    time: 0,
    status: 'playing', // 'playing' | 'choosing' | 'lost' | 'won'
    arena,
    player: createPlayer(data.player, { x: 0, z: 0 }),
    light,
    lightRadius: lightRadius(light, data.light),
    room: null,
    enemies: [],
    projectiles: [],
    hazards: [],
    pendingStrikes: [],
    trailTimer: 0,
    hitStop: 0, // > 0: khựng hình sau đòn trúng quái, logic đứng yên
    // Phím bấm trong lúc khựng hình, dùng ở bước đầu tiên sau khi hết khựng.
    heldInput: { attack: false, burst: false, dash: false },

    ash: 0,
    kills: 0,
    pendingEvents: [],
  };
  state.pendingEvents = startRoom(state, 1);
  return state;
}

/**
 * Người chơi mất ánh sáng. Đang lướt hoặc vừa bị đánh thì miễn.
 * @param {object} state
 */
function makeHurtPlayer(state) {
  return function hurtPlayer(amount, source, events) {
    const p = state.player;
    if (p.dash.time > 0 || p.invulnerable > 0) return;
    damageLight(state.light, amount);
    p.invulnerable = state.data.player.invulnerableAfterHit;
    events.push({ type: 'playerHit', damage: amount, source, pos: { ...p.pos } });
  };
}

const HIT_STOP_RANK = { light: 1, heavy: 2 };

/** Mức khựng lớn hơn trong hai mức ('light' | 'heavy' | null). */
function strongerStop(a, b) {
  return (HIT_STOP_RANK[b] ?? 0) > (HIT_STOP_RANK[a] ?? 0) ? b : a;
}

/**
 * Trong lúc khựng hình: ghi lại phím vừa bấm để không mất (main.js xoá phím "vừa bấm" sau mỗi bước).
 * Sau khi hết khựng: gộp phím đã ghi vào đầu vào của bước đầu tiên.
 */
function holdInput(state, input) {
  const held = state.heldInput;
  held.attack ||= input.attack;
  held.burst ||= input.burst;
  held.dash ||= input.dash;
}
function releaseInput(state, input) {
  const held = state.heldInput;
  if (!held.attack && !held.burst && !held.dash) return input;
  const merged = {
    ...input,
    attack: input.attack || held.attack,
    burst: input.burst || held.burst,
    dash: input.dash || held.dash,
  };
  held.attack = held.burst = held.dash = false;
  return merged;
}

/**
 * Chạy một bước logic.
 * @param {ReturnType<typeof createGame>} state
 * @param {import('./input.js').InputState} input
 * @param {number} dt
 * @returns {Array<object>} Sự kiện của bước này, cho renderer, UI và âm thanh phản ứng.
 */
export function stepGame(state, input, dt) {
  // Sự kiện sinh ra ngoài stepGame (bắt đầu phòng) được trả về ở bước kế tiếp.
  const events = state.pendingEvents.length ? state.pendingEvents.splice(0) : [];
  if (state.status !== 'playing') return events;
  // Khựng hình: cả màn đứng yên một nhịp ngắn cho đòn có lực. Đồng hồ chuỗi đòn cũng đứng.
  if (state.hitStop > 0) {
    holdInput(state, input);
    state.hitStop -= dt;
    if (state.hitStop < 1e-9) state.hitStop = 0;
    return events;
  }
  input = releaseInput(state, input);
  const { data } = state;
  let stop = null; // mức khựng hình lớn nhất trong bước này
  state.time += dt;
  const hurtPlayer = makeHurtPlayer(state);

  // 1. Người chơi.
  events.push(...updatePlayer(state.player, input, dt, data.player, state.arena));
  updateFireTrail(state, dt);

  // 2. Đòn của người chơi.
  for (const e of events.slice()) {
    if (e.type === 'attack') stop = strongerStop(stop, resolveAttack(state, e, events));
  }
  if (input.burst) {
    if (spendLight(state.light, data.light.burstCost)) {
      const burst = {
        type: 'lightBurst',
        pos: { ...state.player.pos },
        radius: data.light.burstRadius,
        damage: data.light.burstDamage,
      };
      events.push(burst);
      stop = strongerStop(stop, resolveBurst(state, burst, events));
    } else {
      events.push({ type: 'lightBurstFailed' });
    }
  }
  updatePendingStrikes(state, dt, events);
  updateHazards(state, dt, events);

  // 3. Quái và đạn.
  updateEnemies(state, dt, hurtPlayer, events);
  updateProjectiles(state, dt, hurtPlayer, events);
  updateBump(state.player, dt, data.feel.bumpCooldown, events);

  // 3b. Đợt quái kế tiếp.
  updateWaves(state, dt, events);

  // 4. Dọn quái đã chết. Boss chết thì cột và quái còn lại tan biến theo (không rơi tro).
  if (state.enemies.some((e) => e.type === 'boss' && e.dead && !e.exploded)) {
    for (const e of state.enemies) {
      if (!e.dead) {
        e.dead = true;
        e.exploded = true;
      }
    }
    state.projectiles = state.projectiles.filter((p) => p.owner === 'player');
    events.push({ type: 'bossDefeated' });
  }
  const alive = [];
  for (const e of state.enemies) {
    if (!e.dead) {
      alive.push(e);
      continue;
    }
    if (e.exploded) continue; // tự nổ: không rơi tro
    state.kills++;
    state.ash += data.enemies[e.type].ashDrop;
    if (data.light.restorePerKill > 0) restoreLight(state.light, data.light.restorePerKill);
    if (data.enemies[e.type].heavyKill) stop = 'heavy';
    events.push({
      type: 'enemyKilled', id: e.id, enemyType: e.type, pos: { ...e.pos },
      dir: { ...(e.killDir ?? { x: 0, z: 1 }) }, byBurst: Boolean(e.killedByBurst),
    });
  }
  state.enemies = alive;

  // 4b. Khựng hình: một lần mỗi bước, lấy mức lớn nhất (nhiều quái trúng cùng lúc không cộng dồn).
  if (stop) {
    const duration = stop === 'heavy' ? data.feel.hitStopHeavy : data.feel.hitStopLight;
    if (duration > 0) {
      state.hitStop = Math.max(state.hitStop, duration);
      events.push({ type: 'hitStop', duration, strength: stop });
    }
  }

  // 5. Ánh sáng và thắng thua.
  state.lightRadius = lightRadius(state.light, data.light);
  if (isLightOut(state.light)) {
    state.status = 'lost';
    events.push({ type: 'lightOut' });
    return events;
  }
  if (isRoomCleared(state)) {
    state.projectiles = state.projectiles.filter((p) => p.owner === 'player');
    if (data.light.restoreOnRoomClear > 0) {
      const before = state.light.value;
      restoreLight(state.light, data.light.restoreOnRoomClear);
      state.lightRadius = lightRadius(state.light, data.light);
      events.push({ type: 'lightRestored', amount: state.light.value - before });
    }
    if (state.room.index >= data.rooms.roomsPerRun) {
      state.status = 'won';
      events.push({ type: 'runWon', ash: state.ash });
    } else {
      state.status = 'choosing';
      events.push({ type: 'roomCleared', index: state.room.index });
    }
  }
  return events;
}

/**
 * Người chơi chọn xong nâng cấp: áp nâng cấp rồi sang phòng kế.
 * Gọi khi state.status === 'choosing'.
 * @param {object} state
 * @param {import('../upgrades/upgrades.js').Upgrade} upgrade
 */
export function chooseUpgrade(state, upgrade) {
  if (state.status !== 'choosing') return;
  state.data = applyUpgrade(state.data, upgrade);
  // Hậu Đăng tăng giới hạn ánh sáng: cộng phần tăng vào cả lượng đang có.
  // Bán kính vùng sáng tính theo value / max, nên chỉ tăng max sẽ làm vùng sáng co lại.
  const gained = state.data.light.max - state.light.max;
  state.light.max = state.data.light.max;
  if (gained > 0) restoreLight(state.light, gained);
  state.lightRadius = lightRadius(state.light, state.data.light);
  state.player.radius = state.data.player.radius;
  state.status = 'playing';
  state.pendingEvents.push(
    { type: 'upgradeChosen', id: upgrade.id },
    ...startRoom(state, state.room.index + 1),
  );
}

/**
 * Người chơi bỏ lượt giữa chừng (Về sảnh hoặc Chơi lại từ màn Tạm dừng).
 * Lượt kết thúc như thua để meta.finishRun vẫn cộng Tro đã nhặt và tính một lượt chơi.
 * @param {object} state
 * @returns {boolean} true nếu lượt đang dở và vừa được kết thúc.
 */
export function abandonRun(state) {
  if (state.status !== 'playing' && state.status !== 'choosing') return false;
  state.status = 'lost';
  state.abandoned = true;
  return true;
}

/**
 * Chỉ dùng khi phát triển (phím B trong main.js): nhảy thẳng tới một phòng, ví dụ phòng boss.
 * @param {object} state
 * @param {number} index
 */
export function jumpToRoom(state, index) {
  state.status = 'playing';
  state.pendingEvents.push(...startRoom(state, index));
}

