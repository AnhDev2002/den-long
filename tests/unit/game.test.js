import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, stepGame, chooseUpgrade, abandonRun } from '../../src/core/game.js';
import { createEnemy } from '../../src/enemies/enemies.js';
import { createRng } from '../../src/core/rng.js';
import { damageLight } from '../../src/systems/light/light.js';
import { applyUpgrade } from '../../src/upgrades/upgrades.js';
import { loadData, input } from './helpers.js';
import { finishRun, newSave } from '../../src/meta/meta.js';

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

test('đòn cuối trúng quái thì khựng hình nặng: logic đứng yên hitStopHeavy giây', () => {
  const s = createGame(loadData(), { seed: 3 });
  s.pendingEvents = [];
  const e = createEnemy('crawler', s.data.enemies.crawler, { x: 0, z: 1.5 }, createRng(1));
  e.spawnTime = 0;
  e.hp = e.maxHp = 1000;
  s.enemies = [e];
  s.player.attack.combo = s.data.player.attack.combo.length - 1;
  const events = [];
  for (let i = 0; i < 20 && !events.some((ev) => ev.type === 'hitStop'); i++) {
    events.push(...stepGame(s, input({ attack: true, aim: { x: 0, z: 5 } }), DT));
  }
  const stop = events.find((ev) => ev.type === 'hitStop');
  assert.equal(stop?.duration, s.data.feel.hitStopHeavy);
  assert.equal(stop?.strength, 'heavy');
  const t = s.time;
  const pos = { ...e.pos };
  stepGame(s, input({ move: { x: 1, z: 0 } }), DT);
  assert.equal(s.time, t, 'thời gian vẫn chạy trong lúc khựng hình');
  assert.deepEqual(e.pos, pos, 'quái vẫn di chuyển trong lúc khựng hình');
  for (let i = 0; i < 10; i++) stepGame(s, input(), DT);
  assert.ok(s.time > t, 'khựng hình xong logic phải chạy lại');
});

test('bỏ lượt giữa chừng: kết thúc như thua, Tro đã nhặt vẫn được ghi', () => {
  const s = createGame(loadData(), { seed: 3 });
  s.ash = 12;
  assert.equal(abandonRun(s), true);
  assert.equal(s.status, 'lost');
  assert.equal(s.abandoned, true);
  const save = finishRun(newSave(), 'run-1', s);
  assert.equal(save.ash, 12);
  assert.equal(save.totalRuns, 1);
  assert.equal(save.wins, 0);
});

test('bỏ lượt lúc đang chọn thẻ cũng được, lượt đã xong thì không đổi gì', () => {
  const choosing = createGame(loadData(), { seed: 3 });
  choosing.status = 'choosing';
  assert.equal(abandonRun(choosing), true);
  for (const status of ['won', 'lost']) {
    const s = createGame(loadData(), { seed: 3 });
    s.status = status;
    assert.equal(abandonRun(s), false);
    assert.equal(s.status, status);
    assert.equal(s.abandoned, undefined);
  }
});
