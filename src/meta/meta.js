import { applyUpgrade, availableUpgrades, rollChoices } from '../upgrades/upgrades.js';

const SAVE_KEY = 'den-long.save.v1';

/** @returns {{ash: number, levels: Record<string, number>, completedRuns: string[], wins: number, furthestRoom: number, bestTime: number|null}} */
export function newSave() {
  return { ash: 0, levels: {}, completedRuns: [], wins: 0, furthestRoom: 0, bestTime: null };
}

const isCount = n => Number.isSafeInteger(n) && n >= 0;

/** @param {object[]} catalog @param {Storage} [storage] */
export function readSave(catalog, storage) {
  try {
    const save = JSON.parse((storage ?? globalThis.localStorage).getItem(SAVE_KEY));
    if (!save || !isCount(save.ash) || !isCount(save.furthestRoom) || !isCount(save.wins)
      || !Array.isArray(save.completedRuns) || !save.completedRuns.every(id => typeof id === 'string' && id.length)
      || save.wins > save.completedRuns.length
      || !(save.bestTime === null || (Number.isFinite(save.bestTime) && save.bestTime >= 0))
      || !save.levels || typeof save.levels !== 'object' || Array.isArray(save.levels)) return newSave();
    for (const [id, level] of Object.entries(save.levels)) {
      const item = catalog.find(item => item.id === id);
      if (!item || !isCount(level) || level > item.prices.length) return newSave();
    }
    return save;
  } catch {
    return newSave();
  }
}

/** @param {ReturnType<typeof newSave>} save @param {Storage} [storage] */
export function writeSave(save, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

/** @param {ReturnType<typeof newSave>} save @param {{id: string, prices: number[]}} item */
export function buyUpgrade(save, item) {
  const level = save.levels[item.id] ?? 0;
  const price = item.prices[level];
  if (price === undefined || save.ash < price) return save;
  return { ...save, ash: save.ash - price, levels: { ...save.levels, [item.id]: level + 1 } };
}

/** @param {ReturnType<typeof newSave>} save @param {string} runId @param {object} state */
export function finishRun(save, runId, state) {
  const won = state.status === 'won';
  if ((!won && state.status !== 'lost') || save.completedRuns.includes(runId)) return save;
  return {
    ...save,
    ash: save.ash + state.ash,
    completedRuns: [...save.completedRuns, runId],
    wins: save.wins + Number(won),
    furthestRoom: Math.max(save.furthestRoom, state.room.index),
    bestTime: won ? Math.min(save.bestTime ?? Infinity, state.time) : save.bestTime,
  };
}

/**
 * @param {object} baseData Dữ liệu gốc gồm cả danh mục meta.
 * @param {ReturnType<typeof newSave>} save
 * @param {number} [draw] Số trong [0, 1) do bên khởi tạo lượt rút.
 */
export function applyMeta(baseData, save, draw = 0) {
  const effects = [];
  for (const item of baseData.meta.upgrades) {
    const level = save.levels[item.id] ?? 0;
    for (let i = 0; i < level; i++) effects.push(...item.effects);
  }
  const data = applyUpgrade(baseData, { effects });
  if (!data.meta.startingCards) return data;
  const pool = availableUpgrades(data.upgrades, data);
  const [card] = rollChoices(pool, 1, () => draw);
  if (!card) return data;
  const withCard = applyUpgrade(data, card);
  withCard.startingCard = card.id;
  return withCard;
}
