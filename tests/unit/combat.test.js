import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isInAttackArc, angleDifference, circlesOverlap } from '../../src/systems/combat/combat.js';
import { near } from './helpers.js';

const origin = { x: 0, z: 0 };

test('mục tiêu ngay phía trước trong tầm thì trúng', () => {
  assert.equal(isInAttackArc(origin, 0, { x: 0, z: 1.5 }, 1.8, 100), true);
});

test('mục tiêu phía sau thì trượt', () => {
  assert.equal(isInAttackArc(origin, 0, { x: 0, z: -1 }, 1.8, 100), false);
});

test('mục tiêu ngoài tầm thì trượt, trừ khi mép nó chạm tầm', () => {
  assert.equal(isInAttackArc(origin, 0, { x: 0, z: 2.1 }, 1.8, 100), false);
  assert.equal(isInAttackArc(origin, 0, { x: 0, z: 2.1 }, 1.8, 100, 0.4), true);
});

test('mép quạt: 49 độ trúng, 51 độ trượt với quạt 100 độ', () => {
  const at = (deg) => ({ x: Math.sin((deg * Math.PI) / 180), z: Math.cos((deg * Math.PI) / 180) });
  assert.equal(isInAttackArc(origin, 0, at(49), 1.8, 100), true);
  assert.equal(isInAttackArc(origin, 0, at(51), 1.8, 100), false);
});

test('hiệu góc qua mốc 180 độ vẫn đúng', () => {
  assert.ok(near(Math.abs(angleDifference(Math.PI - 0.1, -Math.PI + 0.1)), 0.2));
});

test('hai hình tròn chạm nhau', () => {
  assert.equal(circlesOverlap({ x: 0, z: 0 }, 0.5, { x: 0.9, z: 0 }, 0.5), true);
  assert.equal(circlesOverlap({ x: 0, z: 0 }, 0.5, { x: 1.1, z: 0 }, 0.5), false);
});
