import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, stepGame } from '../../src/core/game.js';
import { createEnemy } from '../../src/enemies/enemies.js';
import { createRng } from '../../src/core/rng.js';
import { loadData, input } from './helpers.js';

const DT = 1 / 60;

function gameWith(specials, positions) {
  const s = createGame(loadData(), { seed: 5 });
  s.pendingEvents = [];
  s.data.specials = specials;
  s.enemies = positions.map((pos) => {
    const e = createEnemy('crawler', s.data.enemies.crawler, pos, createRng(1));
    e.spawnTime = 0;
    e.cooldown = 99; // không cho quái đánh trả để test gọn
    e.hp = 1000;
    e.maxHp = 1000;
    return e;
  });
  return s;
}

function run(s, seconds, inp = input()) {
  for (let i = 0; i < Math.round(seconds / DT); i++) stepGame(s, inp, DT);
}

const once = (aim) => input({ attack: true, aim });
/** Đưa chuỗi tới sát đòn cuối để lần bấm kế tiếp là đòn cuối. */
const readyFinisher = (s) => { s.player.attack.combo = s.data.player.attack.combo.length - 1; };
const finisherDamage = (s) => s.data.player.attack.damage * s.data.player.attack.combo.at(-1).damageScale;

test('Chém đôi: một lần bấm chém hai nhát', () => {
  const s = gameWith({ doubleStrike: true }, [{ x: 0, z: 1.3 }]);
  stepGame(s, once({ x: 0, z: 5 }), DT);
  run(s, 0.3);
  const dmg = s.data.player.attack.damage;
  const expected = dmg + dmg * s.data.player.specials.doubleStrike.damageMultiplier;
  assert.ok(Math.abs(s.enemies[0].maxHp - s.enemies[0].hp - expected) < 1e-9);
});

test('Chém đôi không nhân đôi đòn cuối của chuỗi', () => {
  const s = gameWith({ doubleStrike: true }, [{ x: 0, z: 1.3 }]);
  readyFinisher(s);
  stepGame(s, once({ x: 0, z: 5 }), DT);
  run(s, 0.5);
  assert.ok(Math.abs(s.enemies[0].maxHp - s.enemies[0].hp - finisherDamage(s)) < 1e-9);
});

test('Lửa xuyên: tia lửa xuyên qua hai quái xếp hàng ngoài tầm chém', () => {
  const s = gameWith({ pierce: true }, [{ x: 0, z: 3 }, { x: 0, z: 5 }]);
  readyFinisher(s);
  stepGame(s, once({ x: 0, z: 10 }), DT);
  run(s, 0.8);
  for (const e of s.enemies) assert.ok(e.hp < e.maxHp, `quái ở z=${e.pos.z} chưa trúng`);
});

test('Lửa xuyên: mỗi quái chỉ trúng một lần mỗi tia', () => {
  // Đứng ngoài tầm quét cả khi quái bò lại gần trong lúc gồng đòn cuối.
  const s = gameWith({ pierce: true }, [{ x: 0, z: 4.5 }]);
  readyFinisher(s);
  stepGame(s, once({ x: 0, z: 10 }), DT);
  run(s, 0.8);
  const bolt = finisherDamage(s) * s.data.player.specials.pierce.damageMultiplier;
  assert.ok(Math.abs(s.enemies[0].maxHp - s.enemies[0].hp - bolt) < 1e-9);
});

test('Lướt cháy: lướt để lại ô lửa đốt quái đứng trong đó', () => {
  const s = gameWith({ fireTrail: true }, [{ x: 2, z: 0 }]);
  stepGame(s, input({ dash: true, move: { x: 1, z: 0 } }), DT);
  run(s, 0.2);
  assert.ok(s.hazards.length > 0);
  run(s, 1);
  assert.ok(s.enemies[0].hp < s.enemies[0].maxHp);
  run(s, 2.5);
  assert.equal(s.hazards.length, 0, 'ô lửa phải tắt sau 2 giây');
});

test('không có nâng cấp đặc biệt thì không có tia lửa hay ô lửa', () => {
  const s = gameWith({}, [{ x: 0, z: 3 }]);
  stepGame(s, input({ attack: true, dash: true, aim: { x: 0, z: 10 } }), DT);
  run(s, 0.3);
  assert.equal(s.projectiles.length, 0);
  assert.equal(s.hazards.length, 0);
});

test('Lửa xuyên không bắn ở các đòn thường', () => {
  const s = gameWith({ pierce: true }, [{ x: 0, z: 5 }]);
  stepGame(s, once({ x: 0, z: 10 }), DT);
  assert.equal(s.projectiles.length, 0);
});
