/**
 * @typedef {{stat: string, op: 'add'|'mul', value: number}} Effect
 * @typedef {{id: string, effects?: Effect[], special?: string, maxStacks?: number}} Upgrade
 * maxStacks: số lần tối đa lấy được thẻ này trong một lượt (không có = không giới hạn).
 * Thẻ special luôn chỉ lấy được một lần.
 * Tên và mô tả hiển thị nằm ở TEXT.upgrades[id] trong src/ui/text.js.
 */

/**
 * @param {Upgrade[]} upgrades Danh mục nâng cấp của game.
 * @param {{specials?: Record<string, boolean>, taken?: Record<string, number>}} runData Dữ liệu của lượt hiện tại.
 * @returns {Upgrade[]} Các thẻ còn có thể rút trong lượt này.
 */
export function availableUpgrades(upgrades, runData) {
  return upgrades.filter((upgrade) => {
    if (upgrade.special && runData.specials?.[upgrade.special]) return false;
    const taken = runData.taken?.[upgrade.id] ?? 0;
    return upgrade.maxStacks === undefined || taken < upgrade.maxStacks;
  });
}

/**
 * Rút thẻ theo id, tối đa bằng số nâng cấp khác nhau trong danh mục.
 * @param {Upgrade[]} upgrades
 * @param {number} count Số thẻ cần rút.
 * @param {() => number} [rng] Trả về số trong khoảng [0, 1).
 * @returns {Upgrade[]}
 */
export function rollChoices(upgrades, count, rng = Math.random) {
  const byId = new Map(upgrades.map((upgrade) => [upgrade.id, upgrade]));
  const pool = [...byId.values()];
  const choices = [];
  while (pool.length && choices.length < Math.floor(count)) {
    const index = Math.floor(rng() * pool.length);
    choices.push(pool.splice(index, 1)[0]);
  }
  return choices;
}

/**
 * @param {object} runData Dữ liệu của lượt hiện tại (state.data).
 * @param {Upgrade} upgrade
 * @returns {object} Bản sao của dữ liệu lượt sau khi áp dụng nâng cấp.
 */
export function applyUpgrade(runData, upgrade) {
  const next = structuredClone(runData);
  for (const { stat, op, value } of upgrade.effects ?? []) {
    const path = stat.split('.');
    const key = path.pop();
    let target = next;
    for (const part of path) {
      if (!Object.hasOwn(target, part)) throw new Error(`Chỉ số không tồn tại: ${stat}`);
      target = target[part];
    }
    if (!Object.hasOwn(target, key) || typeof target[key] !== 'number') {
      throw new Error(`Chỉ số không hợp lệ: ${stat}`);
    }
    switch (op) {
      case 'add': target[key] += value; break;
      case 'mul': target[key] *= value; break;
      default: throw new Error(`Phép tính không hợp lệ: ${op}`);
    }
  }
  if (upgrade.special) {
    next.specials = { ...next.specials, [upgrade.special]: true };
  }
  // Đếm số lần đã lấy thẻ để availableUpgrades bỏ thẻ đã đủ maxStacks.
  // Nâng cấp trại (meta.js) không có id nên không bị đếm.
  if (typeof upgrade.id === 'string') {
    next.taken = { ...next.taken, [upgrade.id]: (next.taken?.[upgrade.id] ?? 0) + 1 };
  }
  return next;
}
