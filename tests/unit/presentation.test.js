import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCKING_PHASES,
  createDirector,
  isBlocking,
  menuCycle,
  phaseForEvents,
  readPresentation,
  skipPhase,
  startPhase,
  stepDirector,
} from '../../src/core/presentation.js';
import { loadJson, near } from './helpers.js';

const DT = 1 / 60;
const config = loadJson('presentation');

function runUntilDone(d, maxSeconds = 10) {
  for (let i = 0; i < Math.round(maxSeconds / DT); i++) {
    const done = stepDirector(d, DT);
    if (done) return { done, seconds: (i + 1) * DT };
  }
  return { done: null, seconds: maxSeconds };
}

test('mỗi cảnh chạy đúng thời lượng trong data/presentation.json rồi về chơi bình thường', () => {
  for (const phase of ['gameIntro', 'roomIntro', 'roomClear', 'cardOutro', 'bossVictory', 'defeat']) {
    const d = createDirector(config);
    startPhase(d, phase);
    const { done, seconds } = runUntilDone(d);
    assert.equal(done, phase);
    assert.ok(near(seconds, config[phase], DT + 1e-9), `${phase}: ${seconds}`);
    assert.equal(d.phase, null);
  }
});

test('intro của lượt sau ngắn hơn lượt đầu', () => {
  const d = createDirector(config);
  startPhase(d, 'gameIntro', { repeat: true });
  assert.equal(d.duration, config.gameIntroRepeat);
  assert.ok(config.gameIntroRepeat < config.gameIntro);
});

test('menu chạy mãi, không chặn logic', () => {
  const d = createDirector(config);
  startPhase(d, 'menu');
  assert.equal(runUntilDone(d, 30).done, null);
  assert.equal(d.phase, 'menu');
  assert.equal(isBlocking(d), false);
});

test('roomIntro không chặn logic, các cảnh còn lại chặn', () => {
  const d = createDirector(config);
  for (const [phase, blocking] of Object.entries(BLOCKING_PHASES)) {
    startPhase(d, phase);
    assert.equal(isBlocking(d), blocking, phase);
  }
  assert.equal(BLOCKING_PHASES.roomIntro, false);
  startPhase(d, null);
  assert.equal(isBlocking(d), false);
});

test('bỏ qua cảnh: chỉ sau skipAfter giây, cảnh xong ở bước kế', () => {
  const d = createDirector(config);
  startPhase(d, 'bossVictory');
  stepDirector(d, config.skipAfter / 2);
  assert.equal(skipPhase(d), false);
  stepDirector(d, config.skipAfter);
  assert.equal(skipPhase(d), true);
  assert.equal(stepDirector(d, DT), 'bossVictory');
});

test('không bỏ qua được cảnh không chặn', () => {
  const d = createDirector(config);
  startPhase(d, 'roomIntro');
  stepDirector(d, config.skipAfter + 0.1);
  assert.equal(skipPhase(d), false);
});

test('readPresentation ghi vào object dùng lại, progress 0..1', () => {
  const d = createDirector(config);
  const out = { phase: null, progress: 0, elapsed: 0, cycle: 0 };
  startPhase(d, 'roomClear');
  stepDirector(d, config.roomClear / 2);
  assert.equal(readPresentation(d, out), out);
  assert.equal(out.phase, 'roomClear');
  assert.ok(near(out.progress, 0.5));
  assert.ok(near(out.elapsed, config.roomClear / 2));
  startPhase(d, 'menu');
  stepDirector(d, 5);
  readPresentation(d, out);
  assert.equal(out.progress, 0);
  assert.ok(near(out.elapsed, 5));
});

test('phaseForEvents: thắng / thua ưu tiên hơn dọn phòng và vào phòng', () => {
  assert.equal(phaseForEvents([{ type: 'roomCleared' }, { type: 'runWon' }]), 'bossVictory');
  assert.equal(phaseForEvents([{ type: 'playerHit' }, { type: 'lightOut' }]), 'defeat');
  assert.equal(phaseForEvents([{ type: 'lightRestored' }, { type: 'roomCleared' }]), 'roomClear');
  assert.equal(phaseForEvents([{ type: 'upgradeChosen' }, { type: 'roomStarted' }]), 'roomIntro');
  assert.equal(phaseForEvents([{ type: 'attack' }]), null);
  assert.equal(phaseForEvents([]), null);
});

test('sảnh: cycle đi từ 0 tới 1 trong menuCycle giây rồi lặp lại', () => {
  const d = createDirector(config);
  const period = config.menuCycle;
  assert.ok(period > 0);
  startPhase(d, 'menu');
  assert.equal(menuCycle(d), 0);
  stepDirector(d, period / 4);
  assert.ok(near(menuCycle(d), 0.25));
  stepDirector(d, period / 2);
  assert.ok(near(menuCycle(d), 0.75));
  stepDirector(d, period / 2);
  assert.ok(near(menuCycle(d), 0.25), 'qua hết một chu kỳ thì quay lại');
  const out = readPresentation(d, { phase: null, progress: 0, elapsed: 0, cycle: 0 });
  assert.ok(near(out.cycle, 0.25));
  assert.ok(near(out.elapsed, period * 1.25));
});

test('sảnh: cycle luôn trong [0, 1) sau nhiều phút', () => {
  const d = createDirector(config);
  startPhase(d, 'menu');
  for (let i = 0; i < 60 * 600; i++) {
    stepDirector(d, DT);
    const c = menuCycle(d);
    if (c < 0 || c >= 1) assert.fail(`cycle = ${c}`);
  }
});

test('ngoài sảnh cycle là 0', () => {
  const d = createDirector(config);
  startPhase(d, 'gameIntro');
  stepDirector(d, 1);
  assert.equal(menuCycle(d), 0);
  startPhase(d, null);
  assert.equal(menuCycle(d), 0);
});
