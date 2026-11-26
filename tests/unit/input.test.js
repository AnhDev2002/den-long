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

test('lướt bằng Shift trái hoặc phải', async () => {
  const { KEY_BINDINGS } = await import('../../src/core/input.js');
  assert.deepEqual([...KEY_BINDINGS.dash].sort(), ['ShiftLeft', 'ShiftRight']);
});

test('đoán lại phím bị bộ gõ tiếng Việt (Telex) nuốt', async () => {
  const { codeFromImeKey } = await import('../../src/core/input.js');
  assert.equal(codeFromImeKey('đ'), 'KeyD'); // dd
  assert.equal(codeFromImeKey('Đ'), 'KeyD');
  assert.equal(codeFromImeKey('ư'), 'KeyW'); // w
  assert.equal(codeFromImeKey('ă'), 'KeyW'); // aw
  assert.equal(codeFromImeKey('â'), 'KeyA'); // aa
  assert.equal(codeFromImeKey('á'), 'KeyS'); // as
  assert.equal(codeFromImeKey('ấ'), 'KeyS'); // aas: dấu thanh là phím bấm sau cùng
  assert.equal(codeFromImeKey('1'), null);
});

test('nhận ra sự kiện do bộ gõ gửi, không nhầm phím thường', async () => {
  const { isImeKeyEvent } = await import('../../src/core/input.js');
  assert.equal(isImeKeyEvent({ key: 'đ', code: '' }), true);
  assert.equal(isImeKeyEvent({ key: 'đ', code: 'KeyD' }), true);
  assert.equal(isImeKeyEvent({ key: 'Process', code: 'KeyD' }), true);
  assert.equal(isImeKeyEvent({ key: 'd', code: 'KeyD' }), false);
  assert.equal(isImeKeyEvent({ key: 'Shift', code: 'ShiftLeft' }), false);
});
