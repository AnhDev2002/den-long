import { test } from 'node:test';
import assert from 'node:assert/strict';
import { availableUpgrades, rollChoices, applyUpgrade } from '../../src/upgrades/upgrades.js';
import { loadData } from './helpers.js';

test('lượt mới có thể rút toàn bộ danh mục nâng cấp', () => {
  const run = loadData();
  assert.deepEqual(availableUpgrades(run.upgrades, run), run.upgrades);
});

test('bỏ các special đã bật, giữ thẻ chỉ số và special chưa bật', () => {
  const catalog = loadData().upgrades;
  const original = structuredClone(catalog);
  const run = { specials: { pierce: true, doubleStrike: true, fireTrail: false } };
  const available = availableUpgrades(catalog, run);
  const expected = original.filter((u) => !u.special || u.special === 'fireTrail');
  assert.deepEqual(available, expected);
  assert.deepEqual(catalog, original);
});

test('rút theo RNG truyền vào, giữ nguyên danh mục', () => {
  const { upgrades } = loadData();
  const original = structuredClone(upgrades);
  const draws = [0.99, 0, 0];
  const choices = rollChoices(upgrades, 3, () => draws.shift());
  assert.deepEqual(choices.map((u) => u.id), ['luot-chay', 'lua-manh', 'bac-dai']);
  assert.deepEqual(upgrades, original);
});

test('mỗi id chỉ xuất hiện một lần dù yêu cầu nhiều hơn số thẻ', () => {
  const [a, b] = loadData().upgrades;
  const choices = rollChoices([a, b, { ...a }], 4, () => 0);
  assert.deepEqual(choices.map((u) => u.id), [a.id, b.id]);
  assert.deepEqual(rollChoices([], 3, () => 0), []);
  assert.deepEqual(rollChoices([a, b], 0, () => 0), []);
});

test('cộng và nhân theo thứ tự trên bản sao độc lập của lượt', () => {
  const run = loadData();
  const original = structuredClone(run);
  const result = applyUpgrade(run, { effects: [
    { stat: 'player.attack.damage', op: 'add', value: 2 },
    { stat: 'player.attack.damage', op: 'mul', value: 1.5 },
    { stat: 'light.restorePerKill', op: 'add', value: 3 },
  ] });
  assert.equal(result.player.attack.damage, (run.player.attack.damage + 2) * 1.5);
  assert.equal(result.light.restorePerKill, run.light.restorePerKill + 3);
  assert.notStrictEqual(result.rooms, run.rooms);
  assert.deepEqual(run, original);
});

test('chọn lại nâng cấp chỉ số ở phòng sau thì hiệu ứng cộng dồn', () => {
  const run = loadData();
  const wick = run.upgrades.find((u) => u.id === 'long-den-day');
  const first = applyUpgrade(run, wick);
  const second = applyUpgrade(first, wick);
  assert.equal(first.light.max, run.light.max + 25);
  assert.equal(second.light.max, run.light.max + 50);
});

test('ba nâng cấp đặc biệt chỉ bật cờ và giữ lại các cờ đã chọn', () => {
  const original = loadData();
  let run = original;
  for (const special of ['pierce', 'doubleStrike', 'fireTrail', 'pierce']) {
    const wick = run.upgrades.find((u) => u.special === special);
    const next = applyUpgrade(run, wick);
    const taken = { ...run.taken, [wick.id]: (run.taken?.[wick.id] ?? 0) + 1 };
    assert.deepEqual(next, { ...run, specials: { ...run.specials, [special]: true }, taken });
    run = next;
  }
  assert.equal(original.specials, undefined);
});

test('thẻ chỉ số chỉ lấy được tới maxStacks lần trong một lượt', () => {
  let run = loadData();
  const card = run.upgrades.find((u) => u.id === 'lua-manh');
  assert.ok(card.maxStacks >= 1);
  for (let i = 0; i < card.maxStacks; i++) {
    assert.ok(availableUpgrades(run.upgrades, run).some((u) => u.id === card.id), `lần ${i + 1} vẫn rút được`);
    run = applyUpgrade(run, card);
  }
  assert.equal(run.taken[card.id], card.maxStacks);
  assert.ok(!availableUpgrades(run.upgrades, run).some((u) => u.id === card.id), 'đủ lần thì không rút nữa');
  // Thẻ khác vẫn rút được.
  assert.ok(availableUpgrades(run.upgrades, run).some((u) => u.id === 'bac-dai'));
});

test('thẻ không có maxStacks thì không giới hạn', () => {
  const catalog = [{ id: 'x', effects: [] }];
  const run = { taken: { x: 99 } };
  assert.equal(availableUpgrades(catalog, run).length, 1);
});

test('mọi thẻ chỉ số đều có maxStacks là số nguyên dương', () => {
  for (const u of loadData().upgrades) {
    if (u.special) continue;
    assert.ok(Number.isInteger(u.maxStacks) && u.maxStacks >= 1, u.id);
  }
});
