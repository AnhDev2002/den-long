import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, stepGame, jumpToRoom } from '../../src/core/game.js';
import { loadData, input } from './helpers.js';

const DT = 1 / 60;

function run(s, seconds, inp = input()) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) events.push(...stepGame(s, inp, DT));
  return events;
}

/** Giết tất cả quái đang có (không tính cột). */
function killAll(s) {
  for (const e of s.enemies) {
    e.spawnTime = 0;
    if (e.type !== 'pillar') e.dead = true;
  }
}

test('phòng mới bắt đầu ở đợt 1 và báo waveStarted', () => {
  const s = createGame(loadData(), { seed: 4 });
  assert.equal(s.room.wave, 1);
  assert.equal(s.room.totalWaves, s.data.rooms.roomWaves['1'].length);
  const events = stepGame(s, input(), DT);
  assert.ok(events.some((e) => e.type === 'waveStarted' && e.wave === 1));
});

test('quái của đợt còn ít thì báo đợt kế, chờ waveDelay giây rồi mới sinh', () => {
  const s = createGame(loadData(), { seed: 4 });
  s.pendingEvents = [];
  const keep = s.data.rooms.nextWaveWhenLeft;
  s.enemies.forEach((e, i) => {
    e.spawnTime = 0;
    if (i >= keep) e.dead = true;
  });
  const first = stepGame(s, input(), DT);
  assert.ok(first.some((e) => e.type === 'waveIncoming' && e.wave === 2));
  assert.equal(s.room.wave, 1);
  const later = run(s, s.data.rooms.waveDelay + 0.05);
  const started = later.find((e) => e.type === 'waveStarted');
  assert.ok(started);
  assert.equal(started.wave, 2);
  assert.equal(s.room.wave, 2);
  const expected = Object.values(s.data.rooms.roomWaves['1'][1]).reduce((a, b) => a + b, 0);
  assert.equal(started.enemyCount, expected);
});

test('chưa hết đợt thì chưa dọn xong phòng, dù đã giết sạch quái đang có', () => {
  const s = createGame(loadData(), { seed: 4 });
  s.pendingEvents = [];
  killAll(s);
  const events = run(s, 0.2);
  assert.ok(!events.some((e) => e.type === 'roomCleared'));
  assert.equal(s.status, 'playing');
});

test('qua hết các đợt rồi giết sạch thì mới dọn xong phòng', () => {
  const s = createGame(loadData(), { seed: 4 });
  s.pendingEvents = [];
  let cleared = false;
  for (let guard = 0; guard < 50 && !cleared; guard++) {
    killAll(s);
    const events = run(s, s.data.rooms.waveDelay + 0.1);
    cleared = events.some((e) => e.type === 'roomCleared');
  }
  assert.ok(cleared);
  assert.equal(s.room.wave, s.room.totalWaves);
  assert.equal(s.status, 'choosing');
});

test('đợt mới không sinh ngay cạnh người chơi', () => {
  const s = createGame(loadData(), { seed: 9 });
  s.pendingEvents = [];
  killAll(s);
  run(s, s.data.rooms.waveDelay + 0.1);
  const min = s.data.rooms.spawnMinDistance;
  for (const e of s.enemies) {
    if (e.dead) continue;
    const d = Math.hypot(e.pos.x - s.player.pos.x, e.pos.z - s.player.pos.z);
    assert.ok(d >= min - 1.5, `quái sinh cách người chơi ${d.toFixed(2)} m`);
  }
});

test('khoảng nghỉ đầu phòng: chưa có quái, đủ introDelay giây thì đợt 1 mới tới', () => {
  const s = createGame(loadData({ introDelay: true }), { seed: 4 });
  const delay = s.data.rooms.introDelay;
  assert.ok(delay > 0);
  assert.equal(s.room.wave, 0);
  assert.equal(s.enemies.length, 0);
  const first = stepGame(s, input(), DT);
  const started = first.find((e) => e.type === 'roomStarted');
  assert.equal(started.introDelay, delay);
  assert.equal(started.enemyCount, Object.values(s.data.rooms.roomWaves['1'][0]).reduce((a, n) => a + n, 0));
  // Không báo "Quái sắp tới" cho đợt đầu: thẻ tên phòng đã báo.
  const early = run(s, delay - 0.1);
  assert.ok(!early.some((e) => e.type === 'waveIncoming' || e.type === 'waveStarted'));
  assert.equal(s.enemies.length, 0);
  const later = run(s, 0.2);
  assert.ok(later.some((e) => e.type === 'waveStarted' && e.wave === 1));
  assert.equal(s.room.wave, 1);
  assert.equal(s.enemies.length, started.enemyCount);
});

test('khoảng nghỉ đầu phòng: phòng chưa xong khi chưa sinh đợt nào', () => {
  const s = createGame(loadData({ introDelay: true }), { seed: 4 });
  const events = run(s, 0.5);
  assert.equal(s.status, 'playing');
  assert.ok(!events.some((e) => e.type === 'roomCleared'));
});

test('khoảng nghỉ đầu phòng boss: boss và cột chỉ hiện khi hết khoảng nghỉ', () => {
  const s = createGame(loadData({ introDelay: true }), { seed: 4 });
  jumpToRoom(s, s.data.rooms.bossRoom);
  assert.equal(s.enemies.length, 0);
  run(s, s.data.rooms.introDelay + 0.1);
  assert.ok(s.enemies.some((e) => e.type === 'boss'));
  assert.ok(s.enemies.some((e) => e.type === 'pillar'));
});
