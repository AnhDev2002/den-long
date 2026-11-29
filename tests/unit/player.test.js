import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer, updatePlayer } from '../../src/player/player.js';
import { loadJson, input, near } from './helpers.js';

const cfg = loadJson('player');
const arena = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
const DT = 1 / 60;

function run(p, inp, seconds) {
  const events = [];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) events.push(...updatePlayer(p, inp, DT, cfg, arena));
  return events;
}

test('đi một giây được đúng moveSpeed mét', () => {
  const p = createPlayer(cfg);
  run(p, input({ move: { x: 1, z: 0 } }), 1);
  assert.ok(near(p.pos.x, cfg.moveSpeed, 1e-6), `x = ${p.pos.x}`);
});

test('không đi xuyên tường phòng', () => {
  const p = createPlayer(cfg);
  run(p, input({ move: { x: 1, z: 0 } }), 10);
  assert.ok(near(p.pos.x, arena.maxX - cfg.radius));
});

test('nhân vật quay mặt về phía chuột', () => {
  const p = createPlayer(cfg);
  updatePlayer(p, input({ aim: { x: 5, z: 0 } }), DT, cfg, arena);
  assert.ok(near(p.facing, Math.PI / 2)); // hướng +x
});

test('lướt đi được khoảng dash.speed * dash.duration mét', () => {
  const p = createPlayer(cfg);
  const events = updatePlayer(p, input({ dash: true, move: { x: 0, z: 1 } }), DT, cfg, arena);
  assert.equal(events[0].type, 'dash');
  run(p, input(), 0.5);
  const expected = cfg.dash.speed * cfg.dash.duration;
  assert.ok(Math.abs(p.pos.z - expected) <= cfg.dash.speed * DT + 1e-6, `z = ${p.pos.z}, mong đợi ~${expected}`);
});

test('không lướt lại được khi đang hồi chiêu', () => {
  const p = createPlayer(cfg);
  updatePlayer(p, input({ dash: true }), DT, cfg, arena);
  run(p, input(), cfg.dash.duration + 0.05);
  const again = updatePlayer(p, input({ dash: true }), DT, cfg, arena);
  assert.equal(again.filter((e) => e.type === 'dash').length, 0);
});

test('đứng yên mà lướt thì lướt theo hướng đang nhìn', () => {
  const p = createPlayer(cfg);
  updatePlayer(p, input({ aim: { x: -5, z: 0 }, dash: true }), DT, cfg, arena);
  run(p, input(), 0.5);
  assert.ok(p.pos.x < -1 && near(p.pos.z, 0, 1e-6));
});

const atk = cfg.attack;
const attacksOf = (events) => events.filter((e) => e.type === 'attack');

test('giữ chuột trái chạy hết chuỗi 1-2-3-4 rồi quay lại đòn 1', () => {
  const p = createPlayer(cfg);
  const cycle = atk.combo.reduce((t, c) => t + c.cooldown, 0);
  const events = run(p, input({ attack: true }), cycle + 0.05);
  const steps = attacksOf(events).map((e) => e.comboStep);
  assert.deepEqual(steps, [1, 2, 3, 4, 1]);
  assert.equal(events.filter((e) => e.type === 'finisherWindup').length, 1);
});

test('mỗi đòn lấy sát thương, tầm và vòng cung từ data/player.json', () => {
  const p = createPlayer(cfg);
  const cycle = atk.combo.reduce((t, c) => t + c.cooldown, 0);
  const hits = attacksOf(run(p, input({ attack: true }), cycle - 0.01));
  hits.forEach((e, i) => {
    const c = atk.combo[i];
    assert.ok(near(e.damage, atk.damage * c.damageScale));
    assert.ok(near(e.range, atk.range * c.rangeScale));
    assert.equal(e.arcDegrees, c.arcDegrees);
    assert.equal(e.finisher, Boolean(c.finisher));
  });
  assert.equal(hits.at(-1).finisher, true);
});

test('đòn cuối gồng finisherWindup giây rồi mới chém, nhân vật đứng yên lúc gồng', () => {
  const p = createPlayer(cfg);
  p.attack.combo = atk.combo.length - 1;
  const first = updatePlayer(p, input({ attack: true }), DT, cfg, arena);
  assert.equal(first.find((e) => e.type === 'finisherWindup')?.duration, atk.finisherWindup);
  assert.equal(attacksOf(first).length, 0);
  const x = p.pos.x;
  const during = run(p, input({ move: { x: 1, z: 0 } }), atk.finisherWindup - 2 * DT);
  assert.equal(attacksOf(during).length, 0);
  assert.equal(p.pos.x, x, 'đang gồng mà vẫn đi được');
  const after = run(p, input(), 3 * DT);
  assert.equal(attacksOf(after)[0]?.finisher, true, 'nhả chuột lúc gồng thì đòn cuối vẫn chém');
});

test('ngưng đánh quá comboResetTime thì chuỗi quay về đòn 1', () => {
  const p = createPlayer(cfg);
  run(p, input({ attack: true }), atk.combo[0].cooldown + atk.combo[1].cooldown - 0.01); // đòn 1, 2
  assert.equal(p.attack.combo, 2);
  run(p, input(), atk.comboResetTime + 0.1);
  assert.equal(p.attack.combo, 0);
  const next = attacksOf(updatePlayer(p, input({ attack: true }), DT, cfg, arena));
  assert.equal(next[0].comboStep, 1);
});

test('ngưng đánh ngắn hơn comboResetTime thì chuỗi vẫn giữ', () => {
  const p = createPlayer(cfg);
  run(p, input({ attack: true }), atk.combo[0].cooldown - 0.01); // đòn 1
  run(p, input(), atk.comboResetTime - 0.1);
  const next = attacksOf(updatePlayer(p, input({ attack: true }), DT, cfg, arena));
  assert.equal(next[0].comboStep, 2);
});

test('lướt giữa chuỗi không làm mất chuỗi', () => {
  const p = createPlayer(cfg);
  run(p, input({ attack: true }), atk.combo[0].cooldown + atk.combo[1].cooldown - 0.01); // đòn 1, 2
  updatePlayer(p, input({ dash: true, move: { x: 1, z: 0 } }), DT, cfg, arena);
  run(p, input(), cfg.dash.duration + 0.05);
  const next = attacksOf(updatePlayer(p, input({ attack: true }), DT, cfg, arena));
  assert.equal(next[0].comboStep, 3);
});

test('lướt lúc đang gồng thì huỷ đòn cuối nhưng giữ chuỗi ở đòn 3', () => {
  const p = createPlayer(cfg);
  p.attack.combo = atk.combo.length - 1;
  updatePlayer(p, input({ attack: true }), DT, cfg, arena);
  assert.ok(p.attack.windup > 0);
  const events = run(p, input({ dash: true, move: { x: 1, z: 0 } }), atk.finisherWindup + 0.1);
  assert.equal(attacksOf(events).length, 0, 'đòn cuối bị huỷ không được chém');
  assert.equal(p.attack.windup, 0);
  assert.equal(p.attack.combo, atk.combo.length - 1);
  const again = updatePlayer(p, input({ attack: true }), DT, cfg, arena);
  assert.ok(again.some((e) => e.type === 'finisherWindup'), 'bấm lại thì gồng đòn cuối lần nữa');
});

test('không đánh được khi đang lướt', () => {
  const p = createPlayer(cfg);
  const events = updatePlayer(p, input({ dash: true, attack: true }), DT, cfg, arena);
  assert.equal(events.filter((e) => e.type === 'attack').length, 0);
});

test('prevPos lưu vị trí bước trước để renderer nội suy', () => {
  const p = createPlayer(cfg);
  updatePlayer(p, input({ move: { x: 1, z: 0 } }), DT, cfg, arena);
  assert.equal(p.prevPos.x, 0);
  assert.ok(p.pos.x > 0);
});

test('lướt xong thì dash.time về đúng 0 (không còn bất tử)', () => {
  const p = createPlayer(cfg);
  updatePlayer(p, input({ dash: true, move: { x: 1, z: 0 } }), DT, cfg, arena);
  run(p, input(), 0.5);
  assert.equal(p.dash.time, 0);
  assert.equal(p.attack.time, 0);
});
