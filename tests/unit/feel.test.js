// T30: lực đòn đánh: khựng hình, khựng quái, giữ phím trong lúc khựng, và các sự kiện mới
// (enemySpawned, dashReady, playerBumped, trường mới của enemyDamaged và enemyKilled).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, stepGame, jumpToRoom } from '../../src/core/game.js';
import { createEnemy, damageEnemy } from '../../src/enemies/enemies.js';
import { createRng } from '../../src/core/rng.js';
import { loadData, input, near } from './helpers.js';

const DT = 1 / 60;

/** Game có sẵn các quái đã hiện hình xong, coi như đang ở đợt cuối của phòng. */
function gameWith(list, seed = 1) {
  const s = createGame(loadData(), { seed });
  s.pendingEvents = [];
  s.enemies = list.map(([type, pos]) => {
    const e = createEnemy(type, s.data.enemies[type], pos, createRng(seed));
    e.spawnTime = 0;
    e.cooldown = 0;
    return e;
  });
  s.room.wave = s.room.totalWaves;
  return { s, e: s.enemies[0] };
}

/** Quái máu rất trâu để đánh mãi không chết. */
function tough(e) {
  e.hp = e.maxHp = 1e6;
  return e;
}

function run(s, seconds, inp = input()) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) events.push(...stepGame(s, inp, DT));
  return events;
}

/** Chém một đòn về phía target (đòn thứ step của chuỗi, đòn cuối thì chờ hết gồng). */
function swing(s, target, step = 1) {
  s.hitStop = 0;
  s.player.attack.cooldown = 0;
  s.player.attack.combo = step - 1;
  const events = [];
  for (let i = 0; i < 30 && !events.some((ev) => ev.type === 'attack'); i++) {
    events.push(...stepGame(s, input({ attack: i === 0, aim: { ...target } }), DT));
  }
  return events;
}

const stops = (events) => events.filter((ev) => ev.type === 'hitStop');

// ---------- Khựng hình ----------

test('đòn 1 của Chém lửa trúng quái: khựng hình nhẹ, logic đứng yên', () => {
  const { s, e } = gameWith([['crawler', { x: 0, z: 1.5 }]]);
  tough(e);
  const events = swing(s, e.pos, 1);
  const [stop] = stops(events);
  assert.equal(stop?.strength, 'light');
  assert.equal(stop.duration, s.data.feel.hitStopLight);
  assert.equal(s.hitStop, s.data.feel.hitStopLight);
  const t = s.time;
  const pos = { ...e.pos };
  stepGame(s, input({ move: { x: 1, z: 0 } }), DT);
  assert.equal(s.time, t);
  assert.deepEqual(e.pos, pos);
});

test('đòn cuối và Bùng sáng trúng quái: khựng hình nặng', () => {
  const { s, e } = gameWith([['crawler', { x: 0, z: 1.5 }]]);
  tough(e);
  const finisher = stops(swing(s, e.pos, s.data.player.attack.combo.length));
  assert.deepEqual(finisher.map((x) => x.strength), ['heavy']);
  assert.equal(finisher[0].duration, s.data.feel.hitStopHeavy);

  s.hitStop = 0;
  const burst = stops(stepGame(s, input({ burst: true }), DT));
  assert.deepEqual(burst.map((x) => x.strength), ['heavy']);
});

test('nhiều quái trúng cùng lúc: chỉ một lần khựng, lấy mức lớn nhất', () => {
  const { s } = gameWith([
    ['crawler', { x: 0.6, z: 1.3 }],
    ['crawler', { x: -0.6, z: 1.3 }],
    ['spitter', { x: 0, z: 1.6 }],
  ]);
  s.enemies.forEach(tough);
  const light = swing(s, { x: 0, z: 1.5 }, 1);
  assert.ok(light.filter((ev) => ev.type === 'enemyDamaged').length >= 2);
  assert.equal(stops(light).length, 1);

  // Đòn thường giết cột (khựng nặng) cùng bước với trúng quái thường (khựng nhẹ): lấy nặng.
  const { s: s2 } = gameWith([['crawler', { x: 0.5, z: 1.2 }], ['pillar', { x: -0.5, z: 1.3 }]]);
  tough(s2.enemies[0]);
  s2.enemies[1].hp = 0.1;
  const mixed = stops(swing(s2, { x: 0, z: 1.3 }, 1));
  assert.deepEqual(mixed.map((x) => x.strength), ['heavy']);
});

test('chém trượt, và người chơi bị đánh: không khựng hình', () => {
  const { s, e } = gameWith([['crawler', { x: 0, z: 6 }]]);
  tough(e);
  assert.equal(stops(swing(s, { x: 0, z: -3 }, 1)).length, 0);

  const { s: s2 } = gameWith([['crawler', { x: 0, z: 1 }]]);
  const events = run(s2, 0.5);
  assert.ok(events.some((ev) => ev.type === 'playerHit'));
  assert.equal(stops(events).length, 0);
  assert.equal(s2.hitStop, 0);
});

test('đòn giết Cột Bóng Tối và đòn giết Người Nuốt Đèn: khựng hình nặng', () => {
  const { s, e } = gameWith([['pillar', { x: 0, z: 1.4 }]]);
  e.hp = 0.1;
  assert.deepEqual(stops(swing(s, e.pos, 1)).map((x) => x.strength), ['heavy']);

  const { s: s2, e: boss } = gameWith([['boss', { x: 0, z: 2.2 }]]);
  boss.hp = 0.1;
  assert.deepEqual(stops(swing(s2, boss.pos, 1)).map((x) => x.strength), ['heavy']);
});

// ---------- Phím trong lúc khựng ----------

test('phím bấm trong lúc khựng hình được giữ lại và dùng ngay sau đó', () => {
  const { s, e } = gameWith([['crawler', { x: 0, z: 1.5 }]]);
  tough(e);
  swing(s, e.pos, 1);
  assert.ok(s.hitStop > 0);
  // Bấm Lướt và Bùng sáng đúng một bước giữa lúc khựng (main.js xoá phím "vừa bấm" sau mỗi bước).
  stepGame(s, input({ dash: true, burst: true }), DT);
  let after = [];
  while (s.hitStop > 0) after = stepGame(s, input(), DT);
  assert.equal(after.length, 0, 'vẫn đang khựng thì không có gì xảy ra');
  const first = stepGame(s, input(), DT);
  assert.ok(first.some((ev) => ev.type === 'dash'), 'mất phím Lướt');
  assert.ok(first.some((ev) => ev.type === 'lightBurst'), 'mất phím Bùng sáng');
  // Chỉ dùng một lần.
  s.hitStop = 0;
  const next = stepGame(s, input(), DT);
  assert.ok(!next.some((ev) => ev.type === 'lightBurst'));
});

test('cú bấm chuột ngắn trong lúc khựng vẫn ra đòn khi hết khựng', () => {
  const { s, e } = gameWith([['crawler', { x: 0, z: 1.5 }]]);
  tough(e);
  stepGame(s, input({ burst: true }), DT); // Bùng sáng: khựng nặng, đòn chém đang sẵn sàng
  assert.ok(s.hitStop > 0);
  stepGame(s, input({ attack: true, aim: { ...e.pos } }), DT); // bấm rồi nhả ngay trong lúc khựng
  let events = [];
  while (s.hitStop > 0) events = stepGame(s, input(), DT);
  events = stepGame(s, input({ aim: { ...e.pos } }), DT);
  assert.ok(events.some((ev) => ev.type === 'attack' && ev.comboStep === 1));
});

test('khựng hình không làm gãy chuỗi đòn: thời gian khựng không tính vào comboResetTime', () => {
  const { s, e } = gameWith([['crawler', { x: 0, z: 1.5 }]]);
  tough(e);
  const atk = s.data.player.attack;
  s.player.attack.combo = 1;
  s.player.attack.cooldown = 0;
  s.player.attack.idle = atk.comboResetTime - 0.05;
  s.hitStop = 1; // khựng dài hơn hẳn comboResetTime
  run(s, 1);
  assert.equal(s.player.attack.combo, 1);
  assert.ok(near(s.player.attack.idle, atk.comboResetTime - 0.05));
  s.hitStop = 0;
  const events = stepGame(s, input({ attack: true, aim: { ...e.pos } }), DT);
  assert.ok(events.some((ev) => ev.type === 'attack' && ev.comboStep === 2));
});

// ---------- Khựng của quái ----------

test('quái trúng đòn bị khựng: đứng yên, không đánh; đòn nặng khựng lâu hơn', () => {
  const { s, e } = gameWith([['crawler', { x: 0, z: 1 }]]);
  tough(e);
  e.knockbackResist = 1; // không bị đẩy, để đo riêng phần tự di chuyển
  const feel = s.data.feel;
  damageEnemy(e, 1, [], { dir: { x: 0, z: 1 }, stagger: feel.staggerLight });
  assert.equal(e.stagger, feel.staggerLight);
  const pos = { ...e.pos };
  const during = run(s, feel.staggerLight - DT);
  assert.ok(!during.some((ev) => ev.type === 'enemyAttack'), 'đang khựng mà vẫn đánh');
  assert.deepEqual(e.pos, pos, 'đang khựng mà vẫn di chuyển');
  const later = run(s, 0.1);
  assert.ok(later.some((ev) => ev.type === 'enemyAttack'), 'hết khựng thì đánh lại');

  damageEnemy(e, 1, [], { dir: { x: 0, z: 1 }, stagger: feel.staggerHeavy });
  assert.equal(e.stagger, feel.staggerHeavy);
});

test('chém thật: đòn thường khựng staggerLight, đòn cuối khựng staggerHeavy', () => {
  const { s, e } = gameWith([['crawler', { x: 0, z: 1.5 }]]);
  tough(e);
  swing(s, e.pos, 1);
  assert.ok(near(e.stagger, s.data.feel.staggerLight - DT, 1e-9) || e.stagger === s.data.feel.staggerLight);
  e.stagger = 0;
  swing(s, e.pos, s.data.player.attack.combo.length);
  assert.ok(e.stagger > s.data.feel.staggerLight);
});

test('Bóng Phun khựng thì không bắn, Bóng Nổ khựng thì không châm ngòi', () => {
  const { s, e: spitter } = gameWith([['spitter', { x: 0, z: 5 }]]);
  tough(spitter);
  damageEnemy(spitter, 1, [], { dir: { x: 0, z: 1 }, stagger: 0.5 });
  assert.ok(!run(s, 0.45).some((ev) => ev.type === 'projectileFired'));
  assert.ok(run(s, 0.2).some((ev) => ev.type === 'projectileFired'));

  const { s: s2, e: bomber } = gameWith([['bomber', { x: 0, z: 1 }]]);
  tough(bomber);
  damageEnemy(bomber, 1, [], { dir: { x: 0, z: 1 }, stagger: 0.5 });
  assert.ok(!run(s2, 0.45).some((ev) => ev.type === 'fuseStarted'));
  assert.ok(run(s2, 0.2).some((ev) => ev.type === 'fuseStarted'));
});

test('Người Nuốt Đèn và Cột Bóng Tối không bị khựng', () => {
  const { e: boss } = gameWith([['boss', { x: 0, z: 3 }]]);
  const { e: pillar } = gameWith([['pillar', { x: 0, z: 3 }]]);
  for (const e of [boss, pillar]) {
    tough(e);
    damageEnemy(e, 1, [], { dir: { x: 0, z: 1 }, stagger: 1, heavy: true });
    assert.equal(e.stagger, 0, e.type);
  }
});

// ---------- Sự kiện mới ----------

test('enemySpawned: một sự kiện cho từng quái, cả đợt sau, boss và cột', () => {
  const s = createGame(loadData(), { seed: 5 });
  const first = stepGame(s, input(), DT);
  const spawned = first.filter((ev) => ev.type === 'enemySpawned');
  assert.equal(spawned.length, s.enemies.length);
  assert.deepEqual(spawned.map((ev) => ev.id).sort(), s.enemies.map((e) => e.id).sort());
  for (const ev of spawned) {
    const e = s.enemies.find((x) => x.id === ev.id);
    assert.equal(ev.enemyType, e.type);
    assert.deepEqual(ev.pos, e.pos);
  }

  for (const e of s.enemies) e.dead = true; // dọn đợt 1, đợt 2 tới sau waveDelay
  const later = run(s, s.data.rooms.waveDelay + 0.2);
  const wave = later.find((ev) => ev.type === 'waveStarted');
  assert.ok(wave);
  assert.equal(later.filter((ev) => ev.type === 'enemySpawned').length, wave.enemyCount);

  const b = createGame(loadData(), { seed: 5 });
  b.pendingEvents = []; // bỏ quái phòng 1
  jumpToRoom(b, b.data.rooms.bossRoom);
  const bossEvents = stepGame(b, input(), DT).filter((ev) => ev.type === 'enemySpawned');
  assert.equal(bossEvents.length, 1 + b.data.enemies.boss.pillarCount);
  const boss = b.enemies.find((e) => e.type === 'boss');
  assert.deepEqual(bossEvents.find((ev) => ev.enemyType === 'boss').pos, boss.pos);
});

test('dashReady: đúng một lần khi Lướt vừa hồi xong', () => {
  const { s } = gameWith([['pillar', { x: 6, z: 6 }]]);
  const first = stepGame(s, input({ dash: true, move: { x: 0, z: 1 } }), DT);
  assert.ok(first.some((ev) => ev.type === 'dash'));
  const events = run(s, s.data.player.dash.cooldown + 1);
  assert.equal(events.filter((ev) => ev.type === 'dashReady').length, 1);
  assert.equal(s.player.dash.cooldown, 0);
});

test('playerBumped: chạm tường một lần, ép tường liên tục không phát lại', () => {
  const { s } = gameWith([['pillar', { x: -6, z: -6 }]]);
  const events = run(s, 4, input({ move: { x: 1, z: 0 } }));
  const bumps = events.filter((ev) => ev.type === 'playerBumped');
  assert.equal(bumps.length, 1);
  assert.ok(near(bumps[0].pos.x, s.arena.maxX - s.player.radius));
});

test('playerBumped có giới hạn tần suất: tối đa 1 lần mỗi bumpCooldown giây', () => {
  const { s } = gameWith([['pillar', { x: -6, z: -6 }]]);
  run(s, 4, input({ move: { x: 1, z: 0 } }));
  // Nhấp ra nhấp vào tường liên tục trong 1 giây (lùi 1 bước, tiến 2 bước để chạm lại).
  const seconds = 1;
  const events = [];
  for (let i = 0; i < seconds / DT; i++) {
    events.push(...stepGame(s, input({ move: { x: i % 3 === 0 ? -1 : 1, z: 0 } }), DT));
  }
  const count = events.filter((ev) => ev.type === 'playerBumped').length;
  assert.ok(count >= 2, 'chạm lại sau bumpCooldown thì phải phát lại');
  assert.ok(count <= Math.floor(seconds / s.data.feel.bumpCooldown) + 1, `phát ${count} lần`);
});

test('playerBumped khi va vào cột', () => {
  const { s } = gameWith([['pillar', { x: 2, z: 0 }]]);
  const events = run(s, 1, input({ move: { x: 1, z: 0 } }));
  assert.equal(events.filter((ev) => ev.type === 'playerBumped').length, 1);
  assert.ok(s.player.pos.x < 2);
});

test('enemyDamaged có dir đã chuẩn hoá và heavy; enemyKilled có dir và byBurst', () => {
  const { s, e } = gameWith([['crawler', { x: 1, z: 1 }]]);
  tough(e);
  const hit = swing(s, e.pos, 1).find((ev) => ev.type === 'enemyDamaged');
  assert.ok(near(Math.hypot(hit.dir.x, hit.dir.z), 1));
  assert.ok(near(hit.dir.x, Math.SQRT1_2, 1e-3) && near(hit.dir.z, Math.SQRT1_2, 1e-3));
  assert.equal(hit.heavy, false);
  const heavy = swing(s, e.pos, s.data.player.attack.combo.length).find((ev) => ev.type === 'enemyDamaged');
  assert.equal(heavy.heavy, true);

  const { s: s2, e: e2 } = gameWith([['crawler', { x: -2, z: 0 }]]);
  e2.hp = 1;
  const killed = stepGame(s2, input({ burst: true }), DT).find((ev) => ev.type === 'enemyKilled');
  assert.equal(killed.byBurst, true);
  assert.ok(near(killed.dir.x, -1) && near(killed.dir.z, 0));

  const { s: s3, e: e3 } = gameWith([['crawler', { x: 0, z: 1.5 }]]);
  e3.hp = 1;
  const slain = swing(s3, e3.pos, 1).find((ev) => ev.type === 'enemyKilled');
  assert.equal(slain.byBurst, false);
  assert.ok(near(slain.dir.z, 1));
});
