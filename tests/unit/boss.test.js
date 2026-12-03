import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, stepGame, jumpToRoom } from '../../src/core/game.js';
import { loadData, input } from './helpers.js';

const DT = 1 / 60;

/** Game đang ở phòng boss, mọi thứ đã hiện hình xong. */
function bossRoom(seed = 11) {
  const s = createGame(loadData(), { seed });
  jumpToRoom(s, s.data.rooms.bossRoom);
  s.pendingEvents = [];
  for (const e of s.enemies) e.spawnTime = 0;
  const boss = s.enemies.find((e) => e.type === 'boss');
  const pillars = s.enemies.filter((e) => e.type === 'pillar');
  return { s, boss, pillars };
}

function run(s, seconds, inp = input()) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) events.push(...stepGame(s, inp, DT));
  return events;
}

function breakPillars(s, pillars) {
  for (const p of pillars) p.hp = 0.1;
  for (const p of pillars) {
    s.player.pos.x = p.pos.x;
    s.player.pos.z = p.pos.z - 1.2;
    s.player.attack.cooldown = 0;
    s.player.attack.combo = 0; // đòn 1 của chuỗi
    s.hitStop = 0; // bỏ qua khựng hình của cột trước
    stepGame(s, input({ attack: true, aim: { ...p.pos } }), DT);
  }
}

test('phòng boss: 1 boss và 4 cột, boss ở xa người chơi', () => {
  const { s, boss, pillars } = bossRoom();
  assert.ok(boss);
  assert.equal(pillars.length, s.data.enemies.boss.pillarCount);
  assert.ok(Math.hypot(boss.pos.x, boss.pos.z) > 5);
  for (const p of pillars) assert.equal(p.ownerId, boss.id);
});

test('còn cột thì boss miễn sát thương', () => {
  const { s, boss } = bossRoom();
  s.player.pos.x = boss.pos.x;
  s.player.pos.z = boss.pos.z + boss.radius + 1;
  const events = run(s, 0.05, input({ attack: true, aim: { ...boss.pos } }));
  assert.equal(boss.hp, boss.maxHp);
  assert.ok(events.some((e) => e.type === 'enemyBlocked' && e.id === boss.id));
});

test('cột đứng yên, không bị đẩy lùi, người chơi không đi xuyên', () => {
  const { s, pillars } = bossRoom();
  const p = pillars[0];
  const at = { ...p.pos };
  s.player.pos.x = p.pos.x;
  s.player.pos.z = p.pos.z - 1;
  stepGame(s, input({ burst: true }), DT);
  run(s, 0.5, input({ move: { x: 0, z: 1 } }));
  assert.deepEqual(p.pos, at);
  const d = Math.hypot(s.player.pos.x - p.pos.x, s.player.pos.z - p.pos.z);
  assert.ok(d >= p.radius + s.player.radius - 0.01, `người chơi lọt vào cột (d=${d})`);
});

test('đứng gần boss bị hút ánh sáng, đứng xa thì không', () => {
  const { s, boss } = bossRoom();
  for (const e of s.enemies) if (e.type === 'pillar') e.pos.x += 30; // dời cột ra xa cho gọn
  boss.slamCooldown = 99;
  s.player.pos.x = boss.pos.x + 3;
  s.player.pos.z = boss.pos.z;
  s.player.invulnerable = 99; // để chỉ đo phần bị hút
  const before = s.light.value;
  run(s, 1);
  assert.ok(before - s.light.value > 2, 'phải bị hút khoảng 3 ánh sáng mỗi giây');

  const { s: s2 } = bossRoom();
  s2.player.pos.x = 8;
  s2.player.pos.z = 8;
  const before2 = s2.light.value;
  run(s2, 0.2);
  assert.equal(s2.light.value, before2);
});

test('boss gồng rồi mới đập đất: lướt ra khỏi vùng thì né được', () => {
  const { s, boss } = bossRoom();
  boss.slamCooldown = 0;
  s.player.pos.x = boss.pos.x;
  s.player.pos.z = boss.pos.z + boss.radius + 0.6;
  const first = run(s, 0.1);
  assert.ok(first.some((e) => e.type === 'bossWindup'));
  run(s, 0.3, input({ move: { x: 0, z: 1 }, dash: true }));
  run(s, 0.3, input({ move: { x: 0, z: 1 } }));
  const after = run(s, 0.6, input({ move: { x: 0, z: 1 } }));
  assert.ok(after.some((e) => e.type === 'bossSlam'));
  assert.ok(!after.some((e) => e.type === 'playerHit' && e.source === 'bossSlam'));
});

test('đứng yên trong vùng đập thì mất ánh sáng', () => {
  const { s, boss } = bossRoom();
  boss.slamCooldown = 0;
  s.player.pos.x = boss.pos.x;
  s.player.pos.z = boss.pos.z + boss.radius + 0.6;
  const events = run(s, 1.2);
  assert.ok(events.some((e) => e.type === 'playerHit' && e.source === 'bossSlam'));
});

test('phá hết cột: boss lộ điểm yếu, nhận thêm sát thương, rồi cột mọc lại kèm Bóng Bò', () => {
  const { s, boss, pillars } = bossRoom();
  breakPillars(s, pillars);
  const ev = run(s, 0.2); // qua khựng hình nặng của cột cuối
  assert.equal(boss.phase, 'exposed');
  assert.ok(ev.some((e) => e.type === 'bossExposed') || boss.phase === 'exposed');

  s.player.pos.x = boss.pos.x;
  s.player.pos.z = boss.pos.z + boss.radius + 1;
  s.player.attack.cooldown = 0;
    s.player.attack.combo = 0; // đòn 1 của chuỗi
  const hp = boss.hp;
  stepGame(s, input({ attack: true, aim: { ...boss.pos } }), DT);
  const cfg = s.data.enemies.boss;
  assert.equal(hp - boss.hp, s.data.player.attack.damage * cfg.exposedDamageMultiplier);

  const later = run(s, cfg.exposedTime + 0.1, input({ move: { x: 0, z: 1 } }));
  assert.ok(later.some((e) => e.type === 'bossShieldRestored'));
  const spawned = later.filter((e) => e.type === 'enemySpawned');
  assert.equal(spawned.length, cfg.pillarCount + cfg.summonCount, 'cột mọc lại và Bóng Bò đều có enemySpawned');
  assert.equal(boss.phase, 'shielded');
  assert.equal(s.enemies.filter((e) => e.type === 'pillar' && !e.dead).length, cfg.pillarCount);
  assert.equal(s.enemies.filter((e) => e.type === 'crawler').length, cfg.summonCount);
});

test('dưới nửa máu boss nổi giận và bắn vòng đạn', () => {
  const { s, boss, pillars } = bossRoom();
  boss.hp = boss.maxHp * 0.4;
  boss.volleyCooldown = 0.01;
  s.player.pos.x = 8;
  s.player.pos.z = 8;
  const events = run(s, 0.2);
  assert.ok(events.some((e) => e.type === 'bossEnraged'));
  const volley = events.find((e) => e.type === 'bossVolley');
  assert.ok(volley);
  assert.ok(s.projectiles.filter((p) => p.owner === 'enemy').length >= s.data.enemies.boss.volleyCount);
  assert.ok(pillars.length > 0);
});

test('boss chết thì mọi thứ tan biến và thắng lượt', () => {
  const { s, boss, pillars } = bossRoom();
  breakPillars(s, pillars);
  run(s, 0.2);
  boss.hp = 1;
  s.player.pos.x = boss.pos.x;
  s.player.pos.z = boss.pos.z + boss.radius + 1;
  s.player.attack.cooldown = 0;
    s.player.attack.combo = 0; // đòn 1 của chuỗi
  const events = run(s, 0.1, input({ attack: true, aim: { ...boss.pos } }));
  assert.ok(events.some((e) => e.type === 'bossDefeated'));
  assert.ok(events.some((e) => e.type === 'runWon'));
  assert.equal(s.status, 'won');
});

test('dọn xong phòng thường thì hồi ánh sáng', () => {
  const s = createGame(loadData(), { seed: 2 });
  s.pendingEvents = [];
  s.room.wave = s.room.totalWaves;
  s.data.light.restorePerKill = 0; // chỉ đo phần hồi khi dọn phòng
  s.light.value = 40;
  for (const e of s.enemies) {
    e.spawnTime = 0;
    e.dead = true;
  }
  const events = stepGame(s, input(), DT);
  const restored = events.find((e) => e.type === 'lightRestored');
  assert.ok(restored);
  assert.equal(s.light.value, 40 + s.data.light.restoreOnRoomClear);
});
