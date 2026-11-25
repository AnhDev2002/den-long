import test from 'node:test';
import assert from 'node:assert/strict';
import { formatTime, healthPercent, bossStatus } from '../../src/ui/format.js';

test('đồng hồ chỉ đếm giây đã chơi trọn vẹn', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(59.99), '00:59');
  assert.equal(formatTime(60), '01:00');
  assert.equal(formatTime(610.25), '10:10');
});

test('phần trăm máu dùng giới hạn hiện hành và nằm trong 0–100', () => {
  assert.equal(healthPercent(50, 120), 42);
  assert.equal(healthPercent(-3, 100), 0);
  assert.equal(healthPercent(125, 100), 100);
  assert.equal(healthPercent(0, 0), 0);
});

test('boss có khiên chỉ cách phá, boss lộ điểm yếu đếm giây còn lại', () => {
  assert.equal(bossStatus({ phase: 'shielded', exposedTime: 0 }), 'Được che chắn: phá hết cột');
  assert.equal(bossStatus({ phase: 'exposed', exposedTime: 6.1 }), 'LỘ ĐIỂM YẾU · 7 giây');
  assert.equal(bossStatus({ phase: 'exposed', exposedTime: 0.01 }), 'LỘ ĐIỂM YẾU · 1 giây');
});
