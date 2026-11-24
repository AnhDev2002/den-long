import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, stepGame } from '../../src/core/game.js';
import { damageLight } from '../../src/systems/light/light.js';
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
