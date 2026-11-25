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

test('giữ chuột trái một giây đánh theo nhịp cooldown', () => {
  const p = createPlayer(cfg);
  const attacks = run(p, input({ attack: true }), 1).filter((e) => e.type === 'attack');
  const expected = Math.floor(1 / cfg.attack.cooldown) + 1;
  assert.ok(Math.abs(attacks.length - expected) <= 1, `đánh ${attacks.length} lần`);
  assert.equal(attacks[0].damage, cfg.attack.damage);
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
