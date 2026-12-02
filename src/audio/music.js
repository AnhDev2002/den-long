// Bộ phát nhạc nền tổng hợp bằng Web Audio API:
// - Bản 1 ('normal' - U Thành Tịch Đăng): drone trầm ấm + giai điệu đàn gảy ngũ cung u huyền, lặp liền mạch.
// - Bản 2 ('boss' - Thôn Đăng Ma Điện): trống trận nghi lễ dồn dập + giai điệu căng thẳng ma mị.
// - Đổi nhạc bằng crossfade mượt 1,5 giây; tự hạ nhỏ (duck) khi chọn thẻ nâng cấp ('choosing') hoặc tạm dừng.

import { autoDisconnect } from './synth-sfx.js';

const CROSSFADE_SEC = 1.5;
const SCHEDULER_INTERVAL_MS = 100;
const LOOKAHEAD_SEC = 0.28;

// Tần số thang âm ngũ cung / cổ phong Rê thứ - Phrygian (Hz).
const N = Object.freeze({
  D2: 73.42,
  A2: 110.0,
  D3: 146.83,
  Eb3: 155.56,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  C4: 261.63,
  D4: 293.66,
  Eb4: 311.13,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  C5: 523.25,
  D5: 587.33,
});

// Giai điệu ngũ cung 32 bước cho phòng thường (0 = nghỉ, lặp liền mạch không vết nối).
const NORMAL_MELODY = [
  N.A4, 0, 0, N.F4, 0, N.G4, 0, 0,
  N.D4, 0, 0, 0, N.C4, 0, N.D4, 0,
  N.F4, 0, N.A4, 0, N.C5, 0, N.A4, 0,
  N.G4, 0, N.F4, 0, N.D4, 0, 0, 0,
];

const NORMAL_BASS_STEPS = new Set([0, 12, 16, 26]);

// Giai điệu & nhịp trống 32 bước cho phòng Boss Thôn Đăng Ma (căng thẳng, dồn dập).
const BOSS_MELODY = [
  N.D4, 0, N.A3, N.D4, N.Eb4, 0, N.D4, 0,
  N.F4, 0, N.Eb4, N.D4, N.Bb3, 0, N.A3, 0,
  N.D4, 0, N.G4, 0, N.F4, N.Eb4, N.D4, 0,
  N.Bb4, 0, N.A4, 0, N.Eb4, 0, N.A3, N.Bb3,
];

// Mẫu trống đại điện: 2 = trống cái nặng, 1 = trống con / phách đá.
const BOSS_DRUMS = [
  2, 0, 1, 2, 0, 1, 2, 0,
  2, 0, 1, 0, 2, 1, 0, 1,
  2, 0, 1, 2, 0, 1, 2, 1,
  2, 1, 0, 2, 1, 0, 2, 1,
];

/**
 * Gảy một nốt đàn/chuông cổ với âm sắc mềm và tự giải phóng node khi tắt hẳn.
 */
function schedulePluck(ctx, dest, time, freq, duration, peak, waveType, panVal = 0) {
  const osc = ctx.createOscillator();
  osc.type = waveType;
  osc.frequency.setValueAtTime(freq, time);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(freq * 3.2, time);
  filter.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 1.15), time + duration);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.014);
  env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  const nodes = [filter, env];
  osc.connect(filter);
  filter.connect(env);

  if (Math.abs(panVal) > 0.02 && typeof ctx.createStereoPanner === 'function') {
    const pan = ctx.createStereoPanner();
    pan.pan.setValueAtTime(panVal, time);
    env.connect(pan);
    pan.connect(dest);
    nodes.push(pan);
  } else {
    env.connect(dest);
  }

  autoDisconnect(osc, nodes);
  osc.start(time);
  osc.stop(time + duration + 0.02);
}

/**
 * Gõ một nhịp trống trầm ngầm (dùng cho nhịp tim thành cổ hoặc trống trận phòng Boss).
 */
function scheduleDrum(ctx, dest, noiseBuf, time, accent) {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  const startFreq = accent === 2 ? 104 : 156;
  const endFreq = accent === 2 ? 36 : 58;
  const dur = accent === 2 ? 0.30 : 0.16;
  const peak = accent === 2 ? 0.24 : 0.12;

  osc.frequency.setValueAtTime(startFreq, time);
  osc.frequency.exponentialRampToValueAtTime(endFreq, time + dur);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.006);
  env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

  osc.connect(env);
  env.connect(dest);
  autoDisconnect(osc, [env]);
  osc.start(time);
  osc.stop(time + dur + 0.02);

  if (accent === 1 && noiseBuf) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(920, time);
    bp.Q.setValueAtTime(2.4, time);
    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(0.0001, time);
    nEnv.gain.linearRampToValueAtTime(0.055, time + 0.004);
    nEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.07);
    src.connect(bp);
    bp.connect(nEnv);
    nEnv.connect(dest);
    autoDisconnect(src, [bp, nEnv]);
    src.start(time, 0.1);
    src.stop(time + 0.08);
  }
}

/**
 * Tạo một nhánh drone nền liên tục (2 oscillator + lọc thông thấp thở chậm bằng LFO).
 */
function createDroneLayer(ctx, dest, freqs, waveType, filterCutoff, gainLevel) {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(filterCutoff, ctx.currentTime);

  const out = ctx.createGain();
  out.gain.setValueAtTime(gainLevel, ctx.currentTime);
  lp.connect(out);
  out.connect(dest);

  const oscs = [];
  for (let i = 0; i < freqs.length; i++) {
    const o = ctx.createOscillator();
    o.type = waveType;
    o.frequency.setValueAtTime(freqs[i], ctx.currentTime);
    o.connect(lp);
    o.start(ctx.currentTime);
    oscs.push(o);
  }

  // LFO siêu chậm làm tiếng ngân thở tự nhiên như gió hầm ngầm.
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(0.09, ctx.currentTime);
  lfoGain.gain.setValueAtTime(filterCutoff * 0.28, ctx.currentTime);
  lfo.connect(lfoGain);
  lfoGain.connect(lp.frequency);
  lfo.start(ctx.currentTime);

  return {
    stop() {
      for (let i = 0; i < oscs.length; i++) {
        try {
          oscs[i].stop();
          oscs[i].disconnect();
        } catch {
          // Bỏ qua nếu context đã đóng.
        }
      }
      try {
        lfo.stop();
        lfo.disconnect();
        lfoGain.disconnect();
        lp.disconnect();
        out.disconnect();
      } catch {
        // Bỏ qua nếu context đã đóng.
      }
    },
  };
}

/**
 * Khởi tạo bộ điều phối 2 bản nhạc nền lặp liền mạch gắn vào musicBus.
 * @param {BaseAudioContext} ctx
 * @param {GainNode} musicBus
 * @param {{ white: AudioBuffer, brown: AudioBuffer }} noise
 */
export function createMusicEngine(ctx, musicBus, noise) {
  const duckGain = ctx.createGain();
  duckGain.gain.setValueAtTime(1.0, ctx.currentTime);
  duckGain.connect(musicBus);

  const normalGain = ctx.createGain();
  normalGain.gain.setValueAtTime(0.0, ctx.currentTime);
  normalGain.connect(duckGain);

  const bossGain = ctx.createGain();
  bossGain.gain.setValueAtTime(0.0, ctx.currentTime);
  bossGain.connect(duckGain);

  const normalDrone = createDroneLayer(ctx, normalGain, [N.D2, N.A2], 'triangle', 220, 0.14);
  const bossDrone = createDroneLayer(ctx, bossGain, [N.D2 * 0.5, N.D2, N.A2 * 1.004], 'sawtooth', 265, 0.15);

  let activeTrack = null; // 'normal' | 'boss'
  let normalWeight = 0;
  let bossWeight = 0;
  let fadeDoneAt = 0;
  let victorySubsiding = false;

  // Trạng thái bộ đếm bước nhịp của 2 bản nhạc để lặp vòng mượt tuyệt đối.
  const NORMAL_STEP_SEC = 0.26; // ~57 BPM 16th/8th chậm rãi u huyền
  const BOSS_STEP_SEC = 0.145; // ~103 BPM 16th dồn dập kịch tính
  let nextNormalTime = 0;
  let normalStep = 0;
  let normalPhrase = 0;
  let nextBossTime = 0;
  let bossStep = 0;

  let timerId = null;

  function scheduleNormalStep(time, step) {
    const baseNote = NORMAL_MELODY[step];
    if (baseNote > 0) {
      // Đổi nhẹ nốt kết ở mỗi chu kỳ chẵn/lẻ để giai điệu có hồn, không đơn điệu.
      const note = step === 28 && normalPhrase % 2 === 1 ? N.A4 : baseNote;
      const pan = ((step % 5) - 2) * 0.22;
      schedulePluck(ctx, normalGain, time, note, 0.92, 0.12, 'triangle', pan);
      if (step % 8 === 0) {
        schedulePluck(ctx, normalGain, time, note * 0.5, 1.25, 0.07, 'sine', -pan * 0.5);
      }
    }
    if (NORMAL_BASS_STEPS.has(step)) {
      scheduleDrum(ctx, normalGain, null, time, step === 0 ? 2 : 1);
    }
    if (step === NORMAL_MELODY.length - 1) {
      normalPhrase++;
    }
  }

  function scheduleBossStep(time, step) {
    const drum = BOSS_DRUMS[step];
    if (drum > 0) {
      scheduleDrum(ctx, bossGain, noise.brown, time, drum);
    }
    const note = BOSS_MELODY[step];
    if (note > 0) {
      const pan = (step % 2 === 0 ? -1 : 1) * 0.28;
      schedulePluck(ctx, bossGain, time, note, 0.28, 0.11, 'sawtooth', pan);
      if (step % 4 === 0) {
        schedulePluck(ctx, bossGain, time, N.D3, 0.34, 0.10, 'triangle', 0);
      }
    }
  }

  function tickScheduler() {
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const horizon = now + LOOKAHEAD_SEC;

    const playNormal =
      !victorySubsiding && (activeTrack === 'normal' || (normalWeight > 0 && now < fadeDoneAt));
    const playBoss =
      !victorySubsiding && (activeTrack === 'boss' || (bossWeight > 0 && now < fadeDoneAt));

    if (playNormal) {
      if (nextNormalTime < now - 0.05) nextNormalTime = now + 0.02;
      while (nextNormalTime < horizon) {
        scheduleNormalStep(nextNormalTime, normalStep);
        normalStep = (normalStep + 1) % NORMAL_MELODY.length;
        nextNormalTime += NORMAL_STEP_SEC;
      }
    }

    if (playBoss) {
      if (nextBossTime < now - 0.05) nextBossTime = now + 0.02;
      while (nextBossTime < horizon) {
        scheduleBossStep(nextBossTime, bossStep);
        bossStep = (bossStep + 1) % BOSS_MELODY.length;
        nextBossTime += BOSS_STEP_SEC;
      }
    }
  }

  function ensureTimer() {
    if (timerId !== null) return;
    timerId = setInterval(tickScheduler, SCHEDULER_INTERVAL_MS);
    if (typeof timerId?.unref === 'function') {
      timerId.unref();
    }
  }

  /**
   * Chuyển sang bản nhạc đích ('normal' hoặc 'boss') bằng crossfade 1,5 giây.
   * @param {'normal' | 'boss'} targetTrack
   */
  function switchTrack(targetTrack) {
    victorySubsiding = false;
    ensureTimer();
    if (activeTrack === targetTrack) {
      tickScheduler();
      return;
    }

    const now = ctx.currentTime;
    const isFirstStart = activeTrack === null;
    const fadeSec = isFirstStart ? 1.1 : CROSSFADE_SEC;
    activeTrack = targetTrack;
    fadeDoneAt = now + fadeSec + 0.1;

    if (targetTrack === 'boss') {
      nextBossTime = Math.max(nextBossTime, now + 0.03);
      bossStep = 0;
      normalWeight = isFirstStart ? 0 : 1;
      bossWeight = 1;

      bossGain.gain.cancelScheduledValues(now);
      bossGain.gain.setValueAtTime(bossGain.gain.value, now);
      bossGain.gain.linearRampToValueAtTime(1.0, now + fadeSec);

      normalGain.gain.cancelScheduledValues(now);
      normalGain.gain.setValueAtTime(normalGain.gain.value, now);
      normalGain.gain.linearRampToValueAtTime(0.0, now + fadeSec);
    } else {
      nextNormalTime = Math.max(nextNormalTime, now + 0.03);
      if (isFirstStart) normalStep = 0;
      bossWeight = isFirstStart ? 0 : 1;
      normalWeight = 1;

      normalGain.gain.cancelScheduledValues(now);
      normalGain.gain.setValueAtTime(normalGain.gain.value, now);
      normalGain.gain.linearRampToValueAtTime(1.0, now + fadeSec);

      bossGain.gain.cancelScheduledValues(now);
      bossGain.gain.setValueAtTime(bossGain.gain.value, now);
      bossGain.gain.linearRampToValueAtTime(0.0, now + fadeSec);
    }

    tickScheduler();
  }

  /**
   * Điều chỉnh mức hạ âm nền cho sảnh chính ('menu'), chọn nâng cấp ('choosing'), tạm dừng, hết sáng hoặc thắng Boss.
   * @param {'full' | 'menu' | 'ducked' | 'low' | 'victoryFade'} mode
   */
  function setDuckMode(mode) {
    if (mode === 'victoryFade') {
      victorySubsiding = true;
      const now = ctx.currentTime;
      duckGain.gain.cancelScheduledValues(now);
      duckGain.gain.setTargetAtTime(0.02, now, 0.32);
      return;
    }
    victorySubsiding = false;
    const target =
      mode === 'low'
        ? 0.14
        : mode === 'ducked'
          ? 0.28
          : mode === 'menu'
            ? 0.36
            : 1.0;
    const now = ctx.currentTime;
    duckGain.gain.cancelScheduledValues(now);
    duckGain.gain.setTargetAtTime(target, now, 0.16);
  }

  function getActiveTrack() {
    return activeTrack;
  }

  function dispose() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
    normalDrone.stop();
    bossDrone.stop();
    try {
      normalGain.disconnect();
      bossGain.disconnect();
      duckGain.disconnect();
    } catch {
      // Bỏ qua nếu đã ngắt.
    }
  }

  return { switchTrack, setDuckMode, tickScheduler, getActiveTrack, dispose };
}
