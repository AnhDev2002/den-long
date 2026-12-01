import test from 'node:test';
import assert from 'node:assert/strict';
import { createComingSoon, createAudioSettings } from '../../src/ui/lobby.js';
import { TEXT } from '../../src/ui/text.js';

test('Sắp có đi theo nút vừa bấm và tự tắt sau 1,5 giây tính từ lần cuối', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const notice = { hidden: true };
  const equipment = { after: t.mock.fn() };
  const shop = { after: t.mock.fn() };
  const hint = createComingSoon(notice);
  hint.show(equipment);
  assert.deepEqual(equipment.after.mock.calls[0].arguments, [notice]);
  t.mock.timers.tick(1000);
  hint.show(shop);
  assert.deepEqual(shop.after.mock.calls[0].arguments, [notice]);
  t.mock.timers.tick(1499);
  assert.equal(notice.hidden, false);
  assert.equal(notice.textContent, TEXT.lobby.soon);
  t.mock.timers.tick(1);
  assert.equal(notice.hidden, true);
  hint.show(shop);
  hint.hide();
  assert.equal(notice.hidden, true);
});

test('cài đặt đọc lại ba kênh khi mở, ghi khi kéo và phản ánh tắt tiếng từ cả nút lẫn phím', () => {
  const values = { master: .9, music: .5, sfx: .1 };
  const sliders = Object.keys(values).map(name => Object.assign(new EventTarget(), { name }));
  const mute = Object.assign(new EventTarget(), { setAttribute(key, value) { this[key] = value; } });
  const dialog = Object.assign(new EventTarget(), {
    querySelectorAll: () => sliders, querySelector: () => mute, showModal() {},
  });
  let muted = true;
  const settings = createAudioSettings(dialog, {
    getSettings: () => ({ ...values }), setVolume: (key, value) => { values[key] = value; },
    isMuted: () => muted, toggleMute: () => { muted = !muted; },
  });
  settings.open();
  assert.deepEqual(sliders.map(slider => slider.value), [.9, .5, .1]);
  assert.equal(mute['aria-pressed'], 'true');
  for (const [i, slider] of sliders.entries()) {
    slider.valueAsNumber = i / 2;
    slider.dispatchEvent(new Event('input'));
  }
  assert.deepEqual(values, { master: 0, music: .5, sfx: 1 });
  mute.dispatchEvent(new Event('click'));
  assert.equal(mute['aria-pressed'], 'false');
  muted = true;
  settings.syncMute();
  assert.equal(mute['aria-pressed'], 'true');
  values.music = .2;
  settings.open();
  assert.equal(sliders[1].value, .2);
});
