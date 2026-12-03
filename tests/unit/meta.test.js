import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../src/core/game.js';
import { applyMeta, buyUpgrade, finishRun, newSave, readSave, writeSave } from '../../src/meta/meta.js';
import { TEXT } from '../../src/ui/text.js';
import { loadData, loadJson, near } from './helpers.js';

const base = { ...loadData(), meta: loadJson('meta') };
const catalog = base.meta.upgrades;

test('mỗi nâng cấp có giá tăng dần, chữ hiển thị và chỉ số có thật', () => {
  assert.equal(new Set(catalog.map(item => item.id)).size, 5);
  for (const { id, prices, effects } of catalog) {
    assert.ok(TEXT.meta[id].name && TEXT.meta[id].description);
    assert.ok(prices.length && effects.length);
    prices.forEach((price, i) => assert.ok(Number.isSafeInteger(price) && price > (prices[i - 1] ?? 0)));
    for (const { stat, op, value } of effects) {
      assert.ok(['mul', 'add'].includes(op) && Number.isFinite(value));
      assert.equal(typeof stat.split('.').reduce((obj, key) => obj[key], base), 'number', stat);
    }
  }
});

test('mỗi lượt nhận bản sao riêng và cộng đúng các cấp đã mua', () => {
  const original = structuredClone(base);
  const save = { ...newSave(), levels: { 'quang-hai': 3, 'viem-phong': 3, 'tu-quang': 2, 'vo-anh': 2 } };
  const run = createGame(applyMeta(base, save));
  assert.equal(run.light.max, base.light.max + 30);
  assert.ok(near(run.data.player.attack.damage, base.player.attack.damage * 1.1 ** 3));
  assert.ok(near(run.data.player.dash.cooldown, base.player.dash.cooldown * .9 ** 2));
  assert.equal(run.data.light.restoreOnRoomClear, base.light.restoreOnRoomClear + 10);
  run.data.rooms.arena.width = 1;
  assert.deepEqual(base, original);
  assert.deepEqual(applyMeta(base, newSave()), base);
});

test('mua Quang Hải đến cấp 3 thì lượt mới bắt đầu với 130/130 Linh Quang', () => {
  const item = catalog.find(item => item.id === 'quang-hai');
  let save = { ...newSave(), ash: 130 };
  for (let i = 0; i < 3; i++) save = buyUpgrade(save, item);
  assert.equal(save.levels[item.id], 3);
  const { light } = createGame(applyMeta(base, save));
  assert.equal(light.max, 130);
  assert.equal(light.value, 130);
});

test('Khai Tâm rút đúng một thẻ theo lần rút đầu lượt, kể cả thẻ đặc biệt', () => {
  const save = { ...newSave(), levels: { 'khai-tam': 1 } };
  const first = applyMeta(base, save, 0);
  const last = applyMeta(base, save, .999);
  const luaManh = base.upgrades.find((u) => u.id === 'lua-manh').effects[0].value;
  assert.ok(near(first.player.attack.damage, base.player.attack.damage * luaManh));
  assert.deepEqual(last.specials, { fireTrail: true });
  assert.deepEqual(last.player, base.player);
  assert.equal(first.specials, undefined);
});

test('mua đúng từng giá, từ chối khi thiếu tiền hoặc đã tối đa', () => {
  const item = catalog[0];
  const poor = { ...newSave(), ash: 19 };
  assert.equal(buyUpgrade(poor, item), poor);
  let save = { ...newSave(), ash: 230 };
  for (const [index, price] of item.prices.entries()) {
    const next = buyUpgrade(save, item);
    assert.equal(next.ash, save.ash - price);
    assert.equal(next.levels[item.id], index + 1);
    save = next;
  }
  assert.equal(buyUpgrade(save, item), save);
});

function memoryStorage() {
  const map = new Map();
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
}

test('bản lưu trống, sai JSON, sai kiểu hoặc kho bị chặn đều an toàn', () => {
  for (const bad of [null, '{', 'null', '[]', '{}', JSON.stringify({ ...newSave(), ash: -2 }),
    JSON.stringify({ ...newSave(), totalRuns: -1 })]) {
    assert.deepEqual(readSave(catalog, { getItem: () => bad }), newSave());
  }
  const blocked = { getItem() { throw Error(); }, setItem() { throw Error(); } };
  assert.deepEqual(readSave(catalog, blocked), newSave());
  assert.equal(writeSave(newSave(), blocked), false);
});

const progress = {
  ash: 83, totalRuns: 2, completedRuns: ['a', 'b'], wins: 1, furthestRoom: 5, bestTime: 95,
};

test('bỏ qua id nâng cấp đã xoá và giữ nguyên tiến độ', () => {
  const saved = { ...progress, levels: { retired: 2, 'quang-hai': 1 } };
  assert.deepEqual(readSave(catalog, { getItem: () => JSON.stringify(saved) }),
    { ...progress, levels: { 'quang-hai': 1 } });
});

test('kẹp cấp theo danh mục hiện tại và giữ nguyên tiến độ', () => {
  const saved = { ...progress, levels: { 'quang-hai': 5, 'tu-quang': 1 } };
  assert.deepEqual(readSave(catalog, { getItem: () => JSON.stringify(saved) }),
    { ...progress, levels: { 'quang-hai': 3, 'tu-quang': 1 } });
});

test('bản lưu v1 cũ giữ tổng lượt và số lần thắng dù chỉ giữ 20 mã gần nhất', () => {
  const ids = Array.from({ length: 35 }, (_, i) => String(i));
  const old = { ash: 140, levels: {}, completedRuns: ids, wins: 28, furthestRoom: 5, bestTime: 99 };
  const migrated = readSave(catalog, { getItem: () => JSON.stringify(old) });
  assert.deepEqual(migrated, { ...old, totalRuns: 35, completedRuns: ids.slice(-20) });
  const result = { status: 'won', ash: 20, room: { index: 5 }, time: 105 };
  const next = finishRun(migrated, '35', result);
  assert.equal(next.totalRuns, 36);
  assert.deepEqual(next.completedRuns, [...ids.slice(-19), '35']);
  assert.equal(next.wins, 29);
  assert.equal(next.ash, 160);
  const storage = memoryStorage();
  writeSave(next, storage);
  const loaded = readSave(catalog, storage);
  assert.deepEqual(loaded, next);
  for (const id of loaded.completedRuns) assert.equal(finishRun(loaded, id, result), loaded);
});

test('ghi thưởng một lần cả sau tải lại, chỉ tính lượt kết thúc và kỷ lục thắng', () => {
  const result = { status: 'lost', ash: 28, room: { index: 3 }, time: 42 };
  const initial = newSave();
  assert.equal(finishRun(initial, 'a', { ...result, status: 'playing' }), initial);
  let save = finishRun(initial, 'a', result);
  const storage = memoryStorage();
  assert.equal(writeSave(save, storage), true);
  save = readSave(catalog, storage);
  assert.equal(finishRun(save, 'a', result), save);
  assert.equal(save.bestTime, null);
  for (const [id, time] of [['b', 180], ['c', 135], ['d', 150]]) {
    save = finishRun(save, id, { ...result, status: 'won', room: { index: 5 }, time });
  }
  assert.equal(finishRun(save, 'a', result), save);
  assert.equal(save.ash, 112);
  assert.equal(save.completedRuns.length, 4);
  assert.equal(save.totalRuns, 4);
  assert.equal(save.wins, 3);
  assert.equal(save.furthestRoom, 5);
  assert.equal(save.bestTime, 135);
});
