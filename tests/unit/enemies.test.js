import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, stepGame, chooseUpgrade } from '../../src/core/game.js';
import { createEnemy, SPAWN_TIME } from '../../src/enemies/enemies.js';
import { createRng } from '../../src/core/rng.js';
import { loadData, input } from './helpers.js';

const DT = 1 / 60;

/** Game có đúng một quái đặt sẵn, đã hiện hình xong. */
function gameWith(type, pos, seed = 1) {
  const s = createGame(loadData(), { seed });
  s.pendingEvents = [];
  const e = createEnemy(type, s.data.enemies[type], pos, createRng(seed));
  e.spawnTime = 0;
  e.cooldown = 0;
  s.enemies = [e];
  s.room.wave = s.room.totalWaves; // coi như đang ở đợt cuối: giết hết là dọn xong phòng
  return { s, e };
}

function run(s, seconds, inp = input()) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) events.push(...stepGame(s, inp, DT));
  return events;
}

test('phòng 1 sinh đúng số quái của đợt đầu, cách xa người chơi', () => {
  const s = createGame(loadData(), { seed: 42 });
  assert.equal(s.room.index, 1);
  assert.equal(s.enemies.length, s.data.rooms.roomWaves['1'][0].crawler);
  for (const e of s.enemies) {
    assert.ok(Math.hypot(e.pos.x, e.pos.z) >= s.data.rooms.spawnMinDistance - 1e-9);
  }
});

test('cùng seed thì quái sinh ở cùng chỗ', () => {
  const a = createGame(loadData(), { seed: 7 }).enemies.map((e) => e.pos);
  const b = createGame(loadData(), { seed: 7 }).enemies.map((e) => e.pos);
  assert.deepEqual(a, b);
});

test('quái đang hiện hình thì đứng yên và không bị đánh', () => {
  const { s, e } = gameWith('crawler', { x: 0, z: 1.2 });
  e.spawnTime = SPAWN_TIME;
  stepGame(s, input({ attack: true }), DT);
  assert.equal(e.hp, e.maxHp);
  assert.deepEqual(e.pos, { x: 0, z: 1.2 });
});

test('Bóng Bò đuổi theo và cắn mất ánh sáng', () => {
  const { s } = gameWith('crawler', { x: 0, z: 6 });
  const events = run(s, 3);
  assert.ok(events.some((ev) => ev.type === 'playerHit' && ev.source === 'crawler'));
  assert.ok(s.light.value < s.data.light.start);
});

test('bị đánh xong thì miễn sát thương một lúc', () => {
  const { s } = gameWith('crawler', { x: 0, z: 1.3 });
  const events = run(s, s.data.player.invulnerableAfterHit * 0.9);
  assert.equal(events.filter((ev) => ev.type === 'playerHit').length, 1);
});

test('đang lướt thì không mất ánh sáng', () => {
  const { s } = gameWith('crawler', { x: 0, z: 1.3 });
  stepGame(s, input({ dash: true, move: { x: 1, z: 0 } }), DT);
  const before = s.light.value;
  run(s, 0.1);
  assert.equal(s.light.value, before);
});

test('Bóng Phun giữ khoảng cách và bắn đạn trúng người chơi', () => {
  const { s, e } = gameWith('spitter', { x: 0, z: 3 });
  const events = run(s, 4);
  assert.ok(events.some((ev) => ev.type === 'projectileFired' && ev.owner === 'enemy'));
  assert.ok(events.some((ev) => ev.type === 'playerHit' && ev.source === 'projectile'));
  assert.ok(Math.hypot(e.pos.x, e.pos.z) > 3, 'Bóng Phun phải lùi ra xa');
});

test('Bóng Nổ châm ngòi rồi nổ, không rơi tro', () => {
  const { s } = gameWith('bomber', { x: 0, z: 4 });
  const events = run(s, 3);
  const types = events.map((ev) => ev.type);
  assert.ok(types.indexOf('fuseStarted') < types.indexOf('explosion'));
  assert.ok(events.some((ev) => ev.type === 'playerHit' && ev.source === 'explosion'));
  assert.equal(s.ash, 0);
});

test('lướt né được vụ nổ', () => {
  const { s } = gameWith('bomber', { x: 0, z: 4 });
  run(s, 3, input({ move: { x: 0, z: -1 } })); // chạy ra xa
  assert.equal(s.light.value, s.data.light.start);
});

test('chém chết quái thì được tro và có sự kiện enemyKilled', () => {
  const { s, e } = gameWith('crawler', { x: 0, z: 1.3 });
  e.hp = 5;
  const events = run(s, 0.1, input({ attack: true, aim: { x: 0, z: 5 } }));
  assert.ok(events.some((ev) => ev.type === 'enemyKilled' && ev.id === e.id));
  assert.equal(s.ash, s.data.enemies.crawler.ashDrop);
});

test('bùng sáng đẩy lùi quái và gây sát thương', () => {
  const { s, e } = gameWith('crawler', { x: 0, z: 2 });
  e.hp = e.maxHp = 100; // đủ máu để sống sót sau bùng sáng
  stepGame(s, input({ burst: true }), DT);
  assert.equal(e.hp, e.maxHp - s.data.light.burstDamage);
  run(s, 0.1);
  assert.ok(e.pos.z > 2, 'quái phải bị đẩy ra xa');
});

test('giết hết quái: sang trạng thái chọn nâng cấp, logic dừng', () => {
  const { s, e } = gameWith('crawler', { x: 0, z: 1.3 });
  e.hp = 1;
  const events = run(s, 0.1, input({ attack: true, aim: { x: 0, z: 5 } }));
  assert.ok(events.some((ev) => ev.type === 'roomCleared' && ev.index === 1));
  assert.equal(s.status, 'choosing');
  const t = s.time;
  run(s, 1);
  assert.equal(s.time, t);
});

test('chọn nâng cấp: áp chỉ số, sang phòng 2, báo roomStarted', () => {
  const { s, e } = gameWith('crawler', { x: 0, z: 1.3 });
  e.hp = 1;
  run(s, 0.1, input({ attack: true, aim: { x: 0, z: 5 } }));
  const wick = s.data.upgrades.find((u) => u.id === 'long-den-day');
  chooseUpgrade(s, wick);
  assert.equal(s.status, 'playing');
  assert.equal(s.room.index, 2);
  assert.equal(s.light.max, 125);
  const events = stepGame(s, input(), DT);
  assert.ok(events.some((ev) => ev.type === 'upgradeChosen'));
  assert.ok(events.some((ev) => ev.type === 'roomStarted' && ev.index === 2));
});

test('dọn xong phòng cuối thì thắng', () => {
  const { s, e } = gameWith('crawler', { x: 0, z: 1.3 });
  s.room.index = s.data.rooms.roomsPerRun;
  e.hp = 1;
  const events = run(s, 0.1, input({ attack: true, aim: { x: 0, z: 5 } }));
  assert.equal(s.status, 'won');
  assert.ok(events.some((ev) => ev.type === 'runWon'));
});

test('quái không chồng lên nhau', () => {
  const s = createGame(loadData(), { seed: 3 });
  for (const e of s.enemies) e.spawnTime = 0;
  run(s, 3);
  for (let i = 0; i < s.enemies.length; i++) {
    for (let j = i + 1; j < s.enemies.length; j++) {
      const a = s.enemies[i];
      const b = s.enemies[j];
      assert.ok(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) >= a.radius + b.radius - 0.05);
    }
  }
});

test('giết quái hồi một chút ánh sáng (restorePerKill)', () => {
  const { s, e } = gameWith('crawler', { x: 0, z: 1.3 });
  s.light.value = 50;
  e.hp = 1;
  run(s, 0.1, input({ attack: true, aim: { x: 0, z: 5 } }));
  assert.ok(s.light.value >= 50 + s.data.light.restorePerKill);
});
