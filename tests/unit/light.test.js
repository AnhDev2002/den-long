import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLight, lightRadius, damageLight, spendLight, restoreLight } from '../../src/systems/light/light.js';
import { loadJson, near } from './helpers.js';

const cfg = loadJson('light');

test('đầy sáng thì bán kính lớn nhất', () => {
  assert.ok(near(lightRadius(createLight(cfg), cfg), cfg.maxRadius));
});

test('bị đánh thì vùng sáng thu nhỏ', () => {
  const light = createLight(cfg);
  const before = lightRadius(light, cfg);
  damageLight(light, 30);
  assert.ok(lightRadius(light, cfg) < before);
});

test('hết sáng thì bán kính bằng 0 và báo thua', () => {
  const light = createLight(cfg);
  assert.equal(damageLight(light, cfg.max + 50), true);
  assert.equal(light.value, 0);
  assert.equal(lightRadius(light, cfg), 0);
});

test('chiêu không được tiêu đến mức tự tắt đèn', () => {
  const light = { value: cfg.burstCost, max: cfg.max };
  assert.equal(spendLight(light, cfg.burstCost), false);
  assert.equal(light.value, cfg.burstCost);
});

test('hồi sáng không vượt quá max', () => {
  const light = createLight(cfg);
  restoreLight(light, 999);
  assert.equal(light.value, light.max);
});
