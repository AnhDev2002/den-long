import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TEXT, lookup } from '../../src/ui/text.js';
import { loadData } from './helpers.js';

const root = fileURLToPath(new URL('../../', import.meta.url));

test('tên quái trong enemies.json khớp với src/ui/text.js', () => {
  const { enemies } = loadData();
  for (const [type, cfg] of Object.entries(enemies)) {
    assert.equal(cfg.name, TEXT.enemies[type], `tên của ${type} lệch nhau`);
  }
});

test('mọi data-text trong index.html đều có chữ tương ứng', () => {
  const html = readFileSync(`${root}index.html`, 'utf8');
  const keys = [...html.matchAll(/data-text(?:-label)?="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 10);
  for (const k of keys) assert.equal(typeof lookup(k), 'string', k);
});

test('khoá không tồn tại thì báo lỗi rõ ràng', () => {
  assert.throws(() => lookup('skills.khongCo'), /text\.js/);
});

test('mô tả nâng cấp dùng đúng tên chiêu và tài nguyên mới', () => {
  const { upgrades } = loadData();
  const all = upgrades.map((u) => u.description).join(' ');
  for (const old of ['ánh sáng', 'bùng sáng', 'Đòn đánh', 'lướt']) {
    assert.ok(!all.includes(old), `còn sót tên cũ "${old}"`);
  }
});
