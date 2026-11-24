import { test } from 'node:test';
import assert from 'node:assert/strict';
import { screenMoveFromKeys, screenToWorldMove } from '../../src/core/input.js';
import { near } from './helpers.js';

test('không bấm gì thì đứng yên', () => {
  assert.deepEqual(screenMoveFromKeys(new Set()), { x: 0, y: 0 });
});

test('đi chéo không nhanh hơn đi thẳng', () => {
  const v = screenMoveFromKeys(new Set(['KeyW', 'KeyD']));
  assert.ok(near(Math.hypot(v.x, v.y), 1));
});

test('bấm hai phím ngược nhau thì đứng yên', () => {
  assert.deepEqual(screenMoveFromKeys(new Set(['KeyA', 'KeyD'])), { x: 0, y: 0 });
});

test('phím mũi tên dùng được như WASD', () => {
  assert.deepEqual(screenMoveFromKeys(new Set(['ArrowUp'])), screenMoveFromKeys(new Set(['KeyW'])));
});

test('W đi ra xa camera (camera ở phía +x, +z)', () => {
  const w = screenToWorldMove({ x: 0, y: 1 });
  assert.ok(w.x < 0 && w.z < 0);
  assert.ok(near(Math.hypot(w.x, w.z), 1));
});

test('D đi sang phải màn hình: vuông góc với W', () => {
  const w = screenToWorldMove({ x: 0, y: 1 });
  const d = screenToWorldMove({ x: 1, y: 0 });
  assert.ok(near(w.x * d.x + w.z * d.z, 0));
  assert.ok(near(Math.hypot(d.x, d.z), 1));
});
