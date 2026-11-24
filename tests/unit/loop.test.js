import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLoop } from '../../src/core/loop.js';

function makeLoop(step = 1 / 60) {
  const calls = { updates: 0, alphas: [] };
  const loop = createLoop({
    step,
    update: () => calls.updates++,
    render: (a) => calls.alphas.push(a),
  });
  return { loop, calls };
}

test('khung đầu tiên chỉ vẽ, chưa chạy logic', () => {
  const { loop, calls } = makeLoop();
  assert.equal(loop.tick(10), 0);
  assert.equal(calls.updates, 0);
  assert.equal(calls.alphas.length, 1);
});

test('màn hình 120 Hz: cứ hai khung hình chạy một bước logic 60 Hz', () => {
  const { loop, calls } = makeLoop(1 / 60);
  loop.tick(0);
  for (let i = 1; i <= 120; i++) loop.tick(i / 120);
  assert.equal(calls.updates, 60);
});

test('một giây ở 60 fps chạy đúng 60 bước logic', () => {
  const { loop, calls } = makeLoop(1 / 60);
  loop.tick(0);
  for (let i = 1; i <= 60; i++) loop.tick(i / 60);
  assert.equal(calls.updates, 60);
});

test('khung hình bị treo lâu được cắt bớt, không chạy hàng nghìn bước', () => {
  const { loop, calls } = makeLoop(1 / 60);
  loop.tick(0);
  loop.tick(30); // tab bị ẩn 30 giây
  assert.ok(calls.updates <= 16, `chạy ${calls.updates} bước`);
});

test('alpha luôn nằm trong [0, 1)', () => {
  const { loop, calls } = makeLoop(1 / 60);
  loop.tick(0);
  for (let i = 1; i <= 200; i++) loop.tick(i * 0.0071);
  for (const a of calls.alphas) assert.ok(a >= 0 && a < 1, `alpha = ${a}`);
});
