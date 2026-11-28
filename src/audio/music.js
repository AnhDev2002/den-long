// Bộ phát nhạc nền lai (Hybrid Real-OGG + Synth Fallback - T16b):
// - Ưu tiên phát 2 bản nhạc stereo CC0 lặp liền mạch ('music_normal' u huyền & 'music_boss' trống trận dồn dập),
//   đồng thời gửi một phần tín hiệu sang ConvolverNode Reverb để hoà quyện vào không gian hầm đá / đại điện.
// - Nếu file nhạc chưa tải kịp hoặc bị thiếu (ví dụ trong môi trường test Node hoặc mạng đứt),
//   tự động phát bản nhạc tổng hợp có lớp pad dày + reverb và chuyển mượt sang bản thu thật ngay khi giải mã xong!

import { autoDisconnect } from './synth-sfx.js';

const CROSSFADE_SEC = 1.5;
const SCHEDULER_INTERVAL_MS = 100;
const LOOKAHEAD_SEC = 0.28;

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
});

const NORMAL_MELODY = [
  N.A4, 0, 0, N.F4, 0, N.G4, 0, 0,
  N.D4, 0, 0, 0, N.C4, 0, N.D4, 0,
  N.F4, 0, N.A4, 0, N.C5, 0, N.A4, 0,
  N.G4, 0, N.F4, 0, N.D4, 0, 0, 0,
];

const BOSS_MELODY = [
  N.D4, 0, N.A3, N.D4, N.Eb4, 0, N.D4, 0,
  N.F4, 0, N.Eb4, N.D4, N.Bb3, 0, N.A3, 0,
  N.D4, 0, N.G4, 0, N.F4, N.Eb4, N.D4, 0,
  N.Bb4, 0, N.A4, 0, N.Eb4, 0, N.A3, N.Bb3,
];

const BOSS_DRUMS = [
  2, 0, 1, 2, 0, 1, 2, 0,
  2, 0, 1, 0, 2, 1, 0, 1,
  2, 0, 1, 2, 0, 1, 2, 1,
  2, 1, 0, 2, 1, 0, 2, 1,
];

function schedulePluck(ctx, dest, time, freq, duration, peak, waveType) {
  const osc = ctx.createOscillator();
  osc.type = waveType;
  osc.frequency.setValueAtTime(freq, time);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(freq * 2.8, time);
  filter.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 1.1), time + duration);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.014);
  env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  osc.connect(filter);
  filter.connect(env);
  env.connect(dest);
  autoDisconnect(osc, [filter, env]);
  osc.start(time);
  osc.stop(time + duration + 0.02);
}

function scheduleDrum(ctx, dest, noiseBuf, time, accent) {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  const startFreq = accent === 2 ? 98 : 148;
  const endFreq = accent === 2 ? 36 : 56;
  const dur = accent === 2 ? 0.30 : 0.16;
  const peak = accent === 2 ? 0.22 : 0.11;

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
    bp.frequency.setValueAtTime(880, time);
    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(0.0001, time);
    nEnv.gain.linearRampToValueAtTime(0.05, time + 0.004);
    nEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.07);
    src.connect(bp);
    bp.connect(nEnv);
    nEnv.connect(dest);
    autoDisconnect(src, [bp, nEnv]);
    src.start(time, 0.1);
    src.stop(time + 0.08);
  }
}

function createPadFallbackLayer(ctx, dest, freqs, waveType, filterCutoff, gainLevel) {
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

  return {
    out,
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
        lp.disconnect();
        out.disconnect();
      } catch {
        // Bỏ qua.
      }
    },
  };
}

/**
 * Khởi tạo bộ điều phối nhạc nền (ưu tiên file stereo CC0 .ogg, dự phòng tự động bằng synth + reverb).
 * @param {BaseAudioContext} ctx
 * @param {GainNode} musicBus
 * @param {{ white: AudioBuffer, brown: AudioBuffer }} noise
 * @param {ReturnType<import('./asset-loader.js').createAudioAssetBank>} [assets]
 * @param {GainNode} [reverbSendBus]
 */
export function createMusicEngine(ctx, musicBus, noise, assets = null, reverbSendBus = null) {
  const duckGain = ctx.createGain();
  duckGain.gain.setValueAtTime(1.0, ctx.currentTime);
  duckGain.connect(musicBus);

  // Gửi một phần nhạc nền vào ConvolverNode Reverb của phòng để nhạc có chiều sâu không gian thật.
  let musicReverbSend = null;
  if (reverbSendBus) {
    musicReverbSend = ctx.createGain();
    musicReverbSend.gain.setValueAtTime(0.24, ctx.currentTime);
    duckGain.connect(musicReverbSend);
    musicReverbSend.connect(reverbSendBus);
  }

  const normalGain = ctx.createGain();
  normalGain.gain.setValueAtTime(0.0, ctx.currentTime);
  normalGain.connect(duckGain);

  const bossGain = ctx.createGain();
  bossGain.gain.setValueAtTime(0.0, ctx.currentTime);
  bossGain.connect(duckGain);

  // Nhánh phụ cho âm tổng hợp dự phòng (tự động tắt khi buffer .ogg thật đã chạy).
  const normalSynthBus = ctx.createGain();
  normalSynthBus.gain.setValueAtTime(1.0, ctx.currentTime);
  normalSynthBus.connect(normalGain);

  const bossSynthBus = ctx.createGain();
  bossSynthBus.gain.setValueAtTime(1.0, ctx.currentTime);
  bossSynthBus.connect(bossGain);

  const normalPad = createPadFallbackLayer(ctx, normalSynthBus, [N.D2, N.A2, N.D3 * 0.998], 'triangle', 240, 0.14);
  const bossPad = createPadFallbackLayer(ctx, bossSynthBus, [N.D2 * 0.5, N.D2, N.A2 * 1.004], 'sawtooth', 280, 0.15);

  let normalLoopSource = null;
  let bossLoopSource = null;
  let activeTrack = null; // 'normal' | 'boss'
  let normalWeight = 0;
  let bossWeight = 0;
  let fadeDoneAt = 0;

  const NORMAL_STEP_SEC = 0.26;
  const BOSS_STEP_SEC = 0.145;
  let nextNormalTime = 0;
  let normalStep = 0;
  let nextBossTime = 0;
  let bossStep = 0;
  let timerId = null;

  /** Nếu file .ogg đã giải mã xong, khởi chạy AudioBufferSourceNode lặp liền mạch và hạ nhánh synth dự phòng. */
  function tryAttachRealBuffer(track) {
    if (!assets) return false;
    if (track === 'normal') {
      if (normalLoopSource) return true;
      const buf = assets.get('music_normal');
      if (!buf) return false;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.linearRampToValueAtTime(0.88, ctx.currentTime + 0.45);
      src.connect(g);
      g.connect(normalGain);
      src.start(ctx.currentTime);
      normalLoopSource = { src, gain: g };

      normalSynthBus.gain.cancelScheduledValues(ctx.currentTime);
      normalSynthBus.gain.setTargetAtTime(0.0, ctx.currentTime, 0.15);
      return true;
    }

    if (bossLoopSource) return true;
    const buf = assets.get('music_boss');
    if (!buf) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.linearRampToValueAtTime(0.92, ctx.currentTime + 0.45);
    src.connect(g);
    g.connect(bossGain);
    src.start(ctx.currentTime);
    bossLoopSource = { src, gain: g };

    bossSynthBus.gain.cancelScheduledValues(ctx.currentTime);
    bossSynthBus.gain.setTargetAtTime(0.0, ctx.currentTime, 0.15);
    return true;
  }

  if (assets && typeof assets.onBufferDecoded === 'function') {
    assets.onBufferDecoded((key) => {
      if (key === 'music_normal' && activeTrack !== null) tryAttachRealBuffer('normal');
      if (key === 'music_boss' && activeTrack !== null) tryAttachRealBuffer('boss');
    });
  }

  function tickScheduler() {
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const horizon = now + LOOKAHEAD_SEC;

    const playNormal =
      !normalLoopSource && !tryAttachRealBuffer('normal') && (activeTrack === 'normal' || (normalWeight > 0 && now < fadeDoneAt));
    const playBoss =
      !bossLoopSource && !tryAttachRealBuffer('boss') && (activeTrack === 'boss' || (bossWeight > 0 && now < fadeDoneAt));

    if (playNormal) {
      if (nextNormalTime < now - 0.05) nextNormalTime = now + 0.02;
      while (nextNormalTime < horizon) {
        const note = NORMAL_MELODY[normalStep];
        if (note > 0) {
          schedulePluck(ctx, normalSynthBus, nextNormalTime, note, 0.92, 0.12, 'triangle');
        }
        if (normalStep === 0 || normalStep === 16) {
          scheduleDrum(ctx, normalSynthBus, null, nextNormalTime, 2);
        }
        normalStep = (normalStep + 1) % NORMAL_MELODY.length;
        nextNormalTime += NORMAL_STEP_SEC;
      }
    }

    if (playBoss) {
      if (nextBossTime < now - 0.05) nextBossTime = now + 0.02;
      while (nextBossTime < horizon) {
        const drum = BOSS_DRUMS[bossStep];
        if (drum > 0) scheduleDrum(ctx, bossSynthBus, noise.brown, nextBossTime, drum);
        const note = BOSS_MELODY[bossStep];
        if (note > 0) schedulePluck(ctx, bossSynthBus, nextBossTime, note, 0.28, 0.11, 'sawtooth');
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

  function switchTrack(targetTrack) {
    tryAttachRealBuffer(targetTrack);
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

    if (musicReverbSend) {
      musicReverbSend.gain.setTargetAtTime(targetTrack === 'boss' ? 0.34 : 0.22, now, 0.35);
    }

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

  function setDuckMode(mode) {
    const target = mode === 'low' ? 0.14 : mode === 'ducked' ? 0.28 : 1.0;
    const now = ctx.currentTime;
    duckGain.gain.cancelScheduledValues(now);
    duckGain.gain.setTargetAtTime(target, now, 0.12);
  }

  function isUsingRealBuffer(track = activeTrack) {
    return track === 'boss' ? Boolean(bossLoopSource) : Boolean(normalLoopSource);
  }

  function getActiveTrack() {
    return activeTrack;
  }

  function dispose() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
    normalPad.stop();
    bossPad.stop();
    for (const slot of [normalLoopSource, bossLoopSource]) {
      if (slot) {
        try {
          slot.src.stop();
          slot.src.disconnect();
          slot.gain.disconnect();
        } catch {
          // Bỏ qua.
        }
      }
    }
    try {
      normalSynthBus.disconnect();
      bossSynthBus.disconnect();
      normalGain.disconnect();
      bossGain.disconnect();
      if (musicReverbSend) musicReverbSend.disconnect();
      duckGain.disconnect();
    } catch {
      // Bỏ qua.
    }
  }

  return { switchTrack, setDuckMode, tickScheduler, getActiveTrack, isUsingRealBuffer, dispose };
}
