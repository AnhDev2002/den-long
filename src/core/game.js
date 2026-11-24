// Trạng thái toàn game và một bước logic. Đây là "hợp đồng" giữa logic và hình vẽ:
// renderer, UI, test đều đọc object state trả về từ createGame (xem CONVENTIONS.md).

import { createPlayer, updatePlayer } from '../player/player.js';
import { createLight, lightRadius, spendLight, isLightOut } from '../systems/light/light.js';

/**
 * @param {object} data Toàn bộ dữ liệu trong data/*.json: { player, light, enemies, upgrades, rooms }
 */
export function createGame(data) {
  const { width, depth } = data.rooms.arena;
  const arena = { minX: -width / 2, maxX: width / 2, minZ: -depth / 2, maxZ: depth / 2 };
  const light = createLight(data.light);
  return {
    data,
    time: 0,
    status: 'playing', // 'playing' | 'lost' | 'won'
    arena,
    player: createPlayer(data.player, { x: 0, z: 0 }),
    light,
    lightRadius: lightRadius(light, data.light),
    enemies: [], // T07 sẽ điền
  };
}

/**
 * Chạy một bước logic.
 * @param {ReturnType<typeof createGame>} state
 * @param {import('./input.js').InputState} input
 * @param {number} dt
 * @returns {Array<object>} Sự kiện của bước này, cho renderer và âm thanh phản ứng.
 */
export function stepGame(state, input, dt) {
  if (state.status !== 'playing') return [];
  const { data } = state;
  state.time += dt;

  const events = updatePlayer(state.player, input, dt, data.player, state.arena);

  if (input.burst) {
    if (spendLight(state.light, data.light.burstCost)) {
      events.push({
        type: 'lightBurst',
        pos: { ...state.player.pos },
        radius: data.light.burstRadius,
        damage: data.light.burstDamage,
      });
    } else {
      events.push({ type: 'lightBurstFailed' });
    }
  }

  state.lightRadius = lightRadius(state.light, data.light);

  if (isLightOut(state.light)) {
    state.status = 'lost';
    events.push({ type: 'lightOut' });
  }
  return events;
}
