// Kiểm tra file dữ liệu để không ai (người hay AI) lỡ tay làm hỏng khi chỉnh chỉ số.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData, loadJson } from './helpers.js';

const data = loadData();

const isPositive = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;

function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

test('chỉ số nhân vật đều là số dương', () => {
  const p = data.player;
  for (const v of [p.radius, p.moveSpeed, p.dash.speed, p.dash.duration, p.dash.cooldown,
    p.attack.damage, p.attack.range, p.attack.arcDegrees, p.attack.cooldown, p.attack.duration]) {
    assert.ok(isPositive(v), `giá trị không hợp lệ: ${v}`);
  }
  assert.ok(p.attack.duration <= p.attack.cooldown, 'vệt chém dài hơn thời gian hồi đòn');
});

test('ánh sáng hợp lệ', () => {
  const l = data.light;
  assert.ok(isPositive(l.max) && l.start <= l.max);
  assert.ok(l.minRadius > 0 && l.minRadius < l.maxRadius);
  assert.ok(l.burstCost < l.start, 'bùng sáng tốn nhiều hơn lượng sáng ban đầu');
});

test('chuỗi Chém lửa: mỗi đòn đủ chỉ số, chỉ đòn cuối là finisher', () => {
  const a = data.player.attack;
  assert.ok(a.combo.length >= 2);
  for (const c of a.combo) {
    for (const v of [c.damageScale, c.rangeScale, c.arcDegrees, c.cooldown, c.knockbackScale]) assert.ok(isPositive(v));
    assert.ok(a.duration <= c.cooldown, 'vệt chém dài hơn thời gian hồi đòn');
  }
  assert.deepEqual(a.combo.map((c) => Boolean(c.finisher)), a.combo.map((_, i) => i === a.combo.length - 1));
  assert.ok(a.finisherWindup < a.combo.at(-1).cooldown, 'gồng đòn cuối lâu hơn thời gian hồi của nó');
  assert.ok(isPositive(a.comboResetTime));
});

test('data/feel.json: khựng hình và khựng quái đủ số, đòn nặng lâu hơn đòn nhẹ', () => {
  const f = loadJson('feel');
  for (const k of ['hitStopLight', 'hitStopHeavy', 'staggerLight', 'staggerHeavy', 'bumpCooldown']) {
    assert.ok(isPositive(f[k]), k);
  }
  assert.ok(f.hitStopLight < f.hitStopHeavy);
  assert.ok(f.staggerLight < f.staggerHeavy);
  assert.ok(f.hitStopHeavy <= 0.12, 'khựng hình quá lâu sẽ thấy giật');
});

test('đủ 3 loại quái và 1 boss, mỗi con có tên và máu', () => {
  for (const id of ['crawler', 'spitter', 'bomber', 'boss']) {
    const e = data.enemies[id];
    assert.ok(e, `thiếu quái ${id}`);
    assert.ok(typeof e.name === 'string' && e.name.length > 0);
    assert.ok(isPositive(e.hp) && isPositive(e.speed) && isPositive(e.radius) && isPositive(e.lightDamage));
  }
});

test('đủ 10 nâng cấp, id không trùng, chỉ số trỏ tới đúng chỗ', () => {
  assert.equal(data.upgrades.length, 10);
  const ids = new Set(data.upgrades.map((u) => u.id));
  assert.equal(ids.size, data.upgrades.length, 'id nâng cấp bị trùng');
  for (const u of data.upgrades) {
    assert.ok(u.effects || u.special, `nâng cấp ${u.id} không có hiệu ứng`);
    for (const eff of u.effects ?? []) {
      assert.ok(['add', 'mul'].includes(eff.op), `${u.id}: op phải là add hoặc mul`);
      assert.equal(typeof getPath(data, eff.stat), 'number', `${u.id}: không có chỉ số ${eff.stat}`);
    }
  }
});

test('phòng: đủ số phòng, boss ở phòng cuối, quái trong mọi đợt đều có trong enemies.json', () => {
  const r = data.rooms;
  assert.equal(r.bossRoom, r.roomsPerRun);
  assert.ok(r.waveDelay > 0 && r.nextWaveWhenLeft >= 0);
  for (let i = 1; i <= r.roomsPerRun; i++) {
    const waves = r.roomWaves[String(i)];
    assert.ok(Array.isArray(waves) && waves.length > 0, `phòng ${i} không có đợt quái nào`);
    for (const [w, spawns] of waves.entries()) {
      const total = Object.values(spawns).reduce((a, b) => a + b, 0);
      assert.ok(total > 0, `phòng ${i} đợt ${w + 1} rỗng`);
      for (const id of Object.keys(spawns)) assert.ok(data.enemies[id], `phòng ${i} đợt ${w + 1}: không có quái ${id}`);
    }
  }
  assert.deepEqual(Object.keys(r.roomWaves[String(r.bossRoom)][0]), ['boss'], 'phòng boss chỉ có boss');
});

test('rooms.introDelay và data/presentation.json hợp lệ', () => {
  const rooms = loadJson('rooms');
  assert.ok(rooms.introDelay >= 0 && rooms.introDelay <= 5);
  const p = loadJson('presentation');
  for (const key of ['gameIntro', 'gameIntroRepeat', 'roomIntro', 'roomClear', 'cardOutro', 'bossVictory', 'defeat']) {
    assert.ok(p[key] > 0 && p[key] <= 6, key);
  }
  assert.ok(p.skipAfter >= 0 && p.skipAfter < p.roomClear);
  assert.ok(p.menuCycle >= 2 && p.menuCycle <= 30, 'menuCycle: chu kỳ hoạt ảnh sảnh, giây');
});
