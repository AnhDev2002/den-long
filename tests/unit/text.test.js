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

test('mỗi thẻ nâng cấp có tên và mô tả trong src/ui/text.js, không thừa thẻ nào', () => {
  const { upgrades } = loadData();
  for (const u of upgrades) {
    const copy = TEXT.upgrades[u.id];
    assert.ok(copy?.name && copy?.description, `thẻ ${u.id} thiếu tên hoặc mô tả`);
  }
  assert.deepEqual(Object.keys(TEXT.upgrades).sort(), upgrades.map((u) => u.id).sort());
});

test('mô tả dùng tên chiêu đang đặt trong TEXT.skills', () => {
  assert.ok(TEXT.upgrades['lua-manh'].description.includes(TEXT.skills.attack));
  assert.ok(TEXT.upgrades['bung-sang-rong'].description.includes(TEXT.skills.burst));
});

test('mô tả thẻ nhân chỉ số ghi đúng phần trăm trong data/upgrades.json', () => {
  const { upgrades } = loadData();
  for (const u of upgrades) {
    const mul = u.effects?.find((e) => e.op === 'mul');
    if (!mul) continue;
    const percent = Math.round(Math.abs(mul.value - 1) * 100);
    assert.ok(TEXT.upgrades[u.id].description.includes(`${percent}%`), `${u.id}: mô tả thiếu ${percent}%`);
  }
});
