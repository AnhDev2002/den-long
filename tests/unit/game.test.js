import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, stepGame, chooseUpgrade } from '../../src/core/game.js';
import { damageLight } from '../../src/systems/light/light.js';
import { applyUpgrade } from '../../src/upgrades/upgrades.js';
import { loadData, input } from './helpers.js';

const DT = 1 / 60;

test('game mới: đang chơi, đầy sáng, nhân vật ở giữa phòng', () => {
  const s = createGame(loadData());
  assert.equal(s.status, 'playing');
  assert.equal(s.lightRadius, s.data.light.maxRadius);
  assert.deepEqual(s.player.pos, { x: 0, z: 0 });
});

test('bùng sáng tốn ánh sáng và phát sự kiện', () => {
  const s = createGame(loadData());
  const events = stepGame(s, input({ burst: true }), DT);
  const burst = events.find((e) => e.type === 'lightBurst');
  assert.ok(burst);
  assert.equal(s.light.value, s.data.light.start - s.data.light.burstCost);
  assert.ok(s.lightRadius < s.data.light.maxRadius);
});

test('không đủ sáng thì bùng sáng thất bại', () => {
  const s = createGame(loadData());
  s.light.value = 5;
  const events = stepGame(s, input({ burst: true }), DT);
  assert.ok(events.find((e) => e.type === 'lightBurstFailed'));
  assert.equal(s.light.value, 5);
});

test('hết sáng thì thua và dừng logic', () => {
  const s = createGame(loadData());
  damageLight(s.light, 1000);
  const events = stepGame(s, input(), DT);
  assert.equal(s.status, 'lost');
  assert.ok(events.find((e) => e.type === 'lightOut'));
  assert.deepEqual(stepGame(s, input({ move: { x: 1, z: 0 } }), DT), []);
});

test('Hậu Đăng cộng cả lượng sáng đang có, vùng sáng không co lại', () => {
  const s = createGame(loadData());
  damageLight(s.light, 40);
  stepGame(s, input(), DT);
  const before = s.lightRadius;
  s.status = 'choosing';
  chooseUpgrade(s, s.data.upgrades.find((u) => u.id === 'long-den-day'));
  assert.equal(s.light.max, 125);
  assert.equal(s.light.value, 85);
  assert.ok(s.lightRadius >= before);
});

test('bắt đầu lượt với Hậu Đăng (thẻ khởi đầu của Khai Tâm) vẫn đầy sáng', () => {
  const base = loadData();
  const data = applyUpgrade(base, base.upgrades.find((u) => u.id === 'long-den-day'));
  const s = createGame(data);
  assert.equal(s.light.value, s.light.max);
  assert.equal(s.lightRadius, data.light.maxRadius);
});
