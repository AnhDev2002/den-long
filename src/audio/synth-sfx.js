// Bộ công cụ Web Audio cấp thấp: tạo buffer nhiễu dùng chung, định vị không gian 2.5D theo góc camera chéo 45°,
// tự động ngắt kết nối node sau khi phát xong (chống rò rỉ bộ nhớ) và tổng hợp toàn bộ hiệu ứng âm thanh sự kiện.

const SQRT1_2 = Math.SQRT1_2;

/**
 * Tạo trước 2 buffer nhiễu (white noise cho tiếng lửa/gió sắc, brown noise cho tiếng nổ/đập đất trầm)
 * một lần duy nhất cho mỗi AudioContext để tái sử dụng suốt phiên chơi.
 * @param {BaseAudioContext} ctx
 */
export function createSharedNoiseBuffers(ctx) {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.floor(sampleRate * 2.0);

  const white = ctx.createBuffer(1, length, sampleRate);
  const whiteData = white.getChannelData(0);
  let s = 0x13579bdf;
  for (let i = 0; i < length; i++) {
    // PRNG cố định cực nhanh để tạo nhiễu đồng nhất, không tốn crypto/Math.random chậm.
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    whiteData[i] = ((s >>> 8) / 8388608) - 1.0;
  }

  const brown = ctx.createBuffer(1, length, sampleRate);
  const brownData = brown.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    last = (last + 0.032 * whiteData[i]) / 1.032;
    brownData[i] = Math.max(-1, Math.min(1, last * 3.2));
  }

  return { white, brown };
}

/**
 * Đính kèm tự động disconnect cho toàn bộ chuỗi node ngay khi nguồn phát kết thúc.
 * @param {AudioScheduledSourceNode} source
 * @param {AudioNode[]} nodes
 */
export function autoDisconnect(source, nodes) {
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try {
      source.disconnect();
    } catch {
      // Bỏ qua nếu node đã ngắt trước đó.
    }
    for (let i = 0; i < nodes.length; i++) {
      try {
        nodes[i].disconnect();
      } catch {
        // Bỏ qua nếu node đã ngắt trước đó.
      }
    }
  };
  source.onended = cleanup;
}

/**
 * Tính hệ số âm lượng theo khoảng cách và độ lệch loa trái/phải (pan -1..+1)
 * khớp với góc nhìn camera chéo 45° từ (+x, +z) nhìn về gốc (xem CAMERA_OFFSET và screenToWorldMove).
 * Trục sang phải màn hình là vector đơn vị (+SQRT1_2, -SQRT1_2) trên mặt đất XZ.
 * @param {{x: number, z: number} | null | undefined} sourcePos
 * @param {{x: number, z: number} | null | undefined} listenerPos
 * @returns {{ gain: number, pan: number }}
 */
export function computeSpatialMix(sourcePos, listenerPos) {
  if (
    !sourcePos ||
    !listenerPos ||
    !Number.isFinite(sourcePos.x) ||
    !Number.isFinite(sourcePos.z) ||
    !Number.isFinite(listenerPos.x) ||
    !Number.isFinite(listenerPos.z)
  ) {
    return { gain: 1.0, pan: 0.0 };
  }

  const dx = sourcePos.x - listenerPos.x;
  const dz = sourcePos.z - listenerPos.z;
  const dist = Math.hypot(dx, dz);

  // Giảm dần tự nhiên nhưng vẫn nghe rõ quái bắn/châm ngòi ngoài mép vùng sáng đèn (~10–14 m).
  const gain = Math.max(0.12, Math.min(1.0, 1.0 / (1.0 + Math.pow(dist / 8.5, 1.55))));

  const rightProj = (dx - dz) * SQRT1_2;
  const pan = Math.max(-0.92, Math.min(0.92, rightProj / 9.5));

  return { gain, pan };
}

/** Hệ số lệch cao độ ngẫu nhiên nhẹ (±pct, mặc định ±5%) để âm lặp lại không nhàm. */
export function jitterPitch(rng = Math.random, pct = 0.05) {
  return 1.0 + (rng() * 2.0 - 1.0) * pct;
}

/**
 * Tạo bus đầu ra cho 1 tiếng động (có hỗ trợ pan trái/phải và suy hao khoảng cách).
 * Trả về { input: GainNode, nodes: AudioNode[] } để nối vào autoDisconnect.
 */
function createVoiceOutput(ctx, dest, baseGain, spatial) {
  const env = ctx.createGain();
  const nodes = [env];
  const mixGain = baseGain * (spatial ? spatial.gain : 1.0);
  env.gain.setValueAtTime(0.0001, ctx.currentTime);

  if (spatial && Math.abs(spatial.pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(spatial.pan, ctx.currentTime);
    env.connect(panner);
    panner.connect(dest);
    nodes.push(panner);
  } else {
    env.connect(dest);
  }

  return { env, peak: Math.max(0.0002, mixGain), nodes };
}

/** Phát một nhánh nhiễu lọc dải/thông thấp với đường bao ADSR gọn. */
function playFilteredNoise(ctx, buffer, dest, opts) {
  const {
    startTime = ctx.currentTime,
    duration = 0.18,
    attack = 0.008,
    peak = 0.25,
    filterType = 'bandpass',
    freqStart = 800,
    freqEnd = 300,
    q = 1.2,
    playbackRate = 1.0,
    spatial = null,
    offset = 0,
  } = opts;

  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = duration > 1.5;
  src.playbackRate.setValueAtTime(playbackRate, startTime);

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.Q.setValueAtTime(q, startTime);
  filter.frequency.setValueAtTime(Math.max(24, freqStart), startTime);
  if (freqEnd !== freqStart) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), startTime + duration);
  }

  const out = createVoiceOutput(ctx, dest, peak, spatial);
  out.env.gain.setValueAtTime(0.0001, startTime);
  out.env.gain.linearRampToValueAtTime(out.peak, startTime + Math.min(attack, duration * 0.45));
  out.env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  src.connect(filter);
  filter.connect(out.env);
  out.nodes.push(filter);
  autoDisconnect(src, out.nodes);

  const safeOffset = Math.max(0, Math.min(buffer.duration * 0.65, offset));
  src.start(startTime, safeOffset);
  src.stop(startTime + duration + 0.02);
}

/** Phát một nhánh dao động sóng (sine / triangle / sawtooth / square) trượt tần số mượt. */
function playToneSweep(ctx, dest, opts) {
  const {
    startTime = ctx.currentTime,
    duration = 0.16,
    attack = 0.005,
    peak = 0.22,
    type = 'triangle',
    freqStart = 300,
    freqEnd = 120,
    filterFreq = 0,
    spatial = null,
  } = opts;

  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freqStart), startTime);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
  }

  const out = createVoiceOutput(ctx, dest, peak, spatial);
  out.env.gain.setValueAtTime(0.0001, startTime);
  out.env.gain.linearRampToValueAtTime(out.peak, startTime + Math.min(attack, duration * 0.4));
  out.env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  if (filterFreq > 0) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(filterFreq, startTime);
    osc.connect(lp);
    lp.connect(out.env);
    out.nodes.push(lp);
  } else {
    osc.connect(out.env);
  }

  autoDisconnect(osc, out.nodes);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

/**
 * Tạo kho hiệu ứng âm thanh tổng hợp cho đầy đủ các sự kiện trong CONVENTIONS.md §6.
 * @param {BaseAudioContext} ctx
 * @param {GainNode} sfxBus
 * @param {{ white: AudioBuffer, brown: AudioBuffer }} noise
 * @param {() => number} [rng]
 */
export function createSfxBank(ctx, sfxBus, noise, rng = Math.random) {
  return {
    /** Hỏa Trảm: tiếng ngọn lửa đèn lồng quét vòng cung (nhát 2 Đèn Kép cao và sắc hơn nhẹ). */
    attack(followUp = false) {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.05) * (followUp ? 1.14 : 1.0);
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t,
        duration: 0.17,
        attack: 0.014,
        peak: 0.28,
        filterType: 'bandpass',
        freqStart: 420 * p,
        freqEnd: 1480 * p,
        q: 1.5,
        playbackRate: p,
        offset: rng() * 0.8,
      });
      playFilteredNoise(ctx, noise.brown, sfxBus, {
        startTime: t + 0.015,
        duration: 0.19,
        attack: 0.02,
        peak: 0.24,
        filterType: 'lowpass',
        freqStart: 620 * p,
        freqEnd: 170 * p,
        q: 0.9,
        offset: rng() * 0.8,
      });
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.13,
        attack: 0.008,
        peak: 0.16,
        type: 'triangle',
        freqStart: 210 * p,
        freqEnd: 82 * p,
      });
    },

    /** Ảnh Bộ: tiếng gió xé không khí gọn, mượt khi lướt 0,15 giây. */
    dash() {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.05);
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t,
        duration: 0.16,
        attack: 0.01,
        peak: 0.24,
        filterType: 'bandpass',
        freqStart: 880 * p,
        freqEnd: 2350 * p,
        q: 2.1,
        playbackRate: 1.15 * p,
        offset: rng() * 0.8,
      });
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.14,
        attack: 0.01,
        peak: 0.11,
        type: 'sine',
        freqStart: 290 * p,
        freqEnd: 490 * p,
      });
    },

    /** Quang Bộc: tiếng nổ sáng trầm uy lực kèm ngân chuông đồng ấm. */
    lightBurst() {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.04);
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.48,
        attack: 0.006,
        peak: 0.36,
        type: 'sine',
        freqStart: 142 * p,
        freqEnd: 38 * p,
      });
      playFilteredNoise(ctx, noise.brown, sfxBus, {
        startTime: t,
        duration: 0.42,
        attack: 0.012,
        peak: 0.32,
        filterType: 'lowpass',
        freqStart: 880 * p,
        freqEnd: 130 * p,
        q: 1.1,
      });
      // Chuông đồng Linh Quang ngân quãng 5 ấm áp
      playToneSweep(ctx, sfxBus, {
        startTime: t + 0.01,
        duration: 0.44,
        attack: 0.008,
        peak: 0.14,
        type: 'triangle',
        freqStart: 440 * p,
        freqEnd: 436 * p,
      });
      playToneSweep(ctx, sfxBus, {
        startTime: t + 0.02,
        duration: 0.36,
        attack: 0.01,
        peak: 0.09,
        type: 'sine',
        freqStart: 660 * p,
        freqEnd: 654 * p,
      });
    },

    /** Không đủ Linh Quang để bùng sáng: tiếng bấc đèn khục tắt nhỏ. */
    lightBurstFailed() {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.04);
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.09,
        attack: 0.004,
        peak: 0.16,
        type: 'triangle',
        freqStart: 235 * p,
        freqEnd: 108 * p,
      });
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t,
        duration: 0.07,
        attack: 0.004,
        peak: 0.10,
        filterType: 'bandpass',
        freqStart: 640 * p,
        freqEnd: 260 * p,
        q: 2.2,
      });
    },

    /** Người chơi mất Linh Quang: tiếng chấn động trầm + lồng sắt đèn rung nghẹt. */
    playerHit() {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.05);
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.24,
        attack: 0.004,
        peak: 0.34,
        type: 'sine',
        freqStart: 122 * p,
        freqEnd: 38 * p,
      });
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.18,
        attack: 0.004,
        peak: 0.16,
        type: 'sawtooth',
        freqStart: 470 * p,
        freqEnd: 215 * p,
        filterFreq: 1100,
      });
      playFilteredNoise(ctx, noise.brown, sfxBus, {
        startTime: t,
        duration: 0.20,
        attack: 0.005,
        peak: 0.24,
        filterType: 'lowpass',
        freqStart: 720,
        freqEnd: 160,
        q: 1.0,
      });
    },

    /** Quái cận chiến lao cắn: tiếng kìm bóng tối táp nhanh có định vị trái/phải. */
    enemyAttack(spatial) {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.06);
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.085,
        attack: 0.004,
        peak: 0.14,
        type: 'sawtooth',
        freqStart: 390 * p,
        freqEnd: 145 * p,
        filterFreq: 1250,
        spatial,
      });
    },

    /** Quái trúng đòn lửa: tiếng xém gọn, giảm âm nhẹ khi trúng nhiều con cùng lúc. */
    enemyDamaged(spatial, crowdScale = 1.0) {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.06);
      const gainMul = Math.max(0.45, Math.min(1.0, crowdScale));
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.085,
        attack: 0.003,
        peak: 0.20 * gainMul,
        type: 'triangle',
        freqStart: 255 * p,
        freqEnd: 94 * p,
        spatial,
      });
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t,
        duration: 0.075,
        attack: 0.003,
        peak: 0.16 * gainMul,
        filterType: 'bandpass',
        freqStart: 1650 * p,
        freqEnd: 680 * p,
        q: 1.8,
        spatial,
        offset: rng() * 0.9,
      });
    },

    /** Đòn bị khiên Ám Trụ hộ thể của Boss chặn lại: tiếng dội tinh thể/kim khí đanh lạnh. */
    enemyBlocked(spatial) {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.05);
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.22,
        attack: 0.003,
        peak: 0.22,
        type: 'triangle',
        freqStart: 820 * p,
        freqEnd: 760 * p,
        spatial,
      });
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.18,
        attack: 0.003,
        peak: 0.15,
        type: 'sine',
        freqStart: 1245 * p,
        freqEnd: 1180 * p,
        spatial,
      });
    },

    /** Quái bị tiêu diệt tan thành Hồn Tro (riêng Ám Trụ vỡ có tiếng đá tinh thể sụp nặng hơn). */
    enemyKilled(enemyType, spatial) {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.06);
      if (enemyType === 'pillar') {
        playFilteredNoise(ctx, noise.brown, sfxBus, {
          startTime: t,
          duration: 0.36,
          attack: 0.008,
          peak: 0.28,
          filterType: 'lowpass',
          freqStart: 920 * p,
          freqEnd: 140 * p,
          spatial,
        });
        playToneSweep(ctx, sfxBus, {
          startTime: t,
          duration: 0.32,
          attack: 0.005,
          peak: 0.22,
          type: 'triangle',
          freqStart: 520 * p,
          freqEnd: 155 * p,
          spatial,
        });
        return;
      }

      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t,
        duration: 0.21,
        attack: 0.008,
        peak: 0.17,
        filterType: 'bandpass',
        freqStart: 1350 * p,
        freqEnd: 310 * p,
        q: 1.4,
        spatial,
        offset: rng() * 0.8,
      });
      playToneSweep(ctx, sfxBus, {
        startTime: t + 0.015,
        duration: 0.18,
        attack: 0.008,
        peak: 0.10,
        type: 'sine',
        freqStart: 587.3 * p,
        freqEnd: 784.0 * p,
        spatial,
      });
    },

    /** Tiếng phóng đạn: tia lửa Ngọn Lửa Xuyên (player) hoặc đạn bóng Độc Ảnh (enemy). */
    projectileFired(owner, spatial) {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.05);
      if (owner === 'player') {
        playToneSweep(ctx, sfxBus, {
          startTime: t,
          duration: 0.13,
          attack: 0.005,
          peak: 0.16,
          type: 'triangle',
          freqStart: 580 * p,
          freqEnd: 1060 * p,
        });
        playFilteredNoise(ctx, noise.white, sfxBus, {
          startTime: t,
          duration: 0.11,
          attack: 0.005,
          peak: 0.12,
          filterType: 'bandpass',
          freqStart: 1800 * p,
          freqEnd: 900 * p,
          q: 2.0,
        });
      } else {
        playToneSweep(ctx, sfxBus, {
          startTime: t,
          duration: 0.13,
          attack: 0.005,
          peak: 0.18,
          type: 'sawtooth',
          freqStart: 490 * p,
          freqEnd: 175 * p,
          filterFreq: 1300,
          spatial,
        });
      }
    },

    /** Bạo Ảnh châm ngòi (0,8s): tiếng rít căng dần báo động người chơi lướt né! */
    fuseStarted(spatial) {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.04);
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.72,
        attack: 0.03,
        peak: 0.22,
        type: 'sawtooth',
        freqStart: 280 * p,
        freqEnd: 820 * p,
        filterFreq: 1850,
        spatial,
      });
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t,
        duration: 0.70,
        attack: 0.04,
        peak: 0.18,
        filterType: 'bandpass',
        freqStart: 900 * p,
        freqEnd: 2800 * p,
        q: 2.6,
        spatial,
      });
    },

    /** Bạo Ảnh phát nổ: tiếng nổ chấn động trầm kèm mảnh vỡ tàn lửa. */
    explosion(spatial) {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.05);
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.52,
        attack: 0.005,
        peak: 0.38,
        type: 'sine',
        freqStart: 112 * p,
        freqEnd: 28 * p,
        spatial,
      });
      playFilteredNoise(ctx, noise.brown, sfxBus, {
        startTime: t,
        duration: 0.54,
        attack: 0.008,
        peak: 0.36,
        filterType: 'lowpass',
        freqStart: 760 * p,
        freqEnd: 75 * p,
        q: 1.1,
        spatial,
      });
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t + 0.01,
        duration: 0.24,
        attack: 0.006,
        peak: 0.16,
        filterType: 'bandpass',
        freqStart: 1600 * p,
        freqEnd: 380 * p,
        q: 1.2,
        spatial,
      });
    },

    /** Bước sang phòng mới: tiếng vọng cửa đá ngầm mở ra thâm nghiêm. */
    roomTransition(isBoss = false) {
      const t = ctx.currentTime;
      playFilteredNoise(ctx, noise.brown, sfxBus, {
        startTime: t,
        duration: isBoss ? 0.85 : 0.38,
        attack: 0.05,
        peak: isBoss ? 0.24 : 0.11,
        filterType: 'lowpass',
        freqStart: isBoss ? 320 : 230,
        freqEnd: 65,
        q: 1.0,
      });
      if (isBoss) {
        playToneSweep(ctx, sfxBus, {
          startTime: t,
          duration: 0.95,
          attack: 0.04,
          peak: 0.20,
          type: 'triangle',
          freqStart: 110,
          freqEnd: 73.42,
        });
      }
    },

    /** Mở ống kính đèn lồng đầu phòng ('roomIntro'): hơi lửa ấm mở nhẹ kèm quãng 5 đi lên dịu. */
    lanternOpen(delaySec = 0) {
      const t = ctx.currentTime + Math.max(0, delaySec);
      const p = jitterPitch(rng, 0.025);
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t,
        duration: 0.24,
        attack: 0.03,
        peak: 0.085,
        filterType: 'bandpass',
        freqStart: 360 * p,
        freqEnd: 940 * p,
        q: 1.7,
        offset: rng() * 0.6,
      });
      playToneSweep(ctx, sfxBus, {
        startTime: t + 0.01,
        duration: 0.26,
        attack: 0.03,
        peak: 0.095,
        type: 'sine',
        freqStart: 293.66 * p,
        freqEnd: 440.0 * p,
      });
    },

    /** Khép ống kính đèn lồng sau khi chọn thẻ ('cardOutro'): hơi đèn thu nhẹ về sát bấc. */
    lanternClose(delaySec = 0) {
      const t = ctx.currentTime + Math.max(0, delaySec);
      const p = jitterPitch(rng, 0.025);
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t,
        duration: 0.24,
        attack: 0.025,
        peak: 0.08,
        filterType: 'bandpass',
        freqStart: 900 * p,
        freqEnd: 300 * p,
        q: 1.7,
        offset: rng() * 0.6,
      });
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.26,
        attack: 0.025,
        peak: 0.09,
        type: 'triangle',
        freqStart: 440.0 * p,
        freqEnd: 293.66 * p,
        filterFreq: 860,
      });
    },

    /** Ảnh triều dâng: tiếng tù và xương u ám từ xa báo trước đợt quái kế tiếp. */
    waveIncoming() {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.03);
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.78,
        attack: 0.16,
        peak: 0.18,
        type: 'sawtooth',
        freqStart: 146.83 * p,
        freqEnd: 138.59 * p,
        filterFreq: 480,
      });
      playFilteredNoise(ctx, noise.brown, sfxBus, {
        startTime: t,
        duration: 0.72,
        attack: 0.18,
        peak: 0.14,
        filterType: 'bandpass',
        freqStart: 260 * p,
        freqEnd: 180 * p,
        q: 2.0,
      });
    },

    /** Đợt quái vừa hiện hình: nhịp xung bóng tối trỗi dậy dưới sàn đá. */
    waveStarted() {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.04);
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.28,
        attack: 0.02,
        peak: 0.16,
        type: 'triangle',
        freqStart: 108 * p,
        freqEnd: 62 * p,
      });
    },

    /** Dọn sạch phòng: hợp âm chuông cổ ngũ cung thanh thoát (có thể dời sau nhịp khựng 0,1s của roomClear). */
    roomCleared(delaySec = 0) {
      const t = ctx.currentTime + Math.max(0, delaySec);
      const notes = [293.66, 440.0, 587.33, 739.99];
      for (let i = 0; i < notes.length; i++) {
        playToneSweep(ctx, sfxBus, {
          startTime: t + i * 0.075,
          duration: 0.52,
          attack: 0.012,
          peak: 0.13 - i * 0.014,
          type: 'sine',
          freqStart: notes[i],
          freqEnd: notes[i] * 0.998,
        });
      }
    },

    /** Chọn thẻ Đăng Tâm: tiếng bấc đèn bùng sáng kèm âm ngọc trong trẻo. */
    upgradeChosen() {
      const t = ctx.currentTime;
      const notes = [440.0, 659.25, 880.0];
      for (let i = 0; i < notes.length; i++) {
        playToneSweep(ctx, sfxBus, {
          startTime: t + i * 0.055,
          duration: 0.38,
          attack: 0.006,
          peak: 0.15,
          type: 'triangle',
          freqStart: notes[i],
          freqEnd: notes[i] * 1.002,
        });
      }
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t,
        duration: 0.22,
        attack: 0.015,
        peak: 0.14,
        filterType: 'bandpass',
        freqStart: 600,
        freqEnd: 1900,
        q: 1.6,
      });
    },

    /** Hồi Linh Quang sau mỗi phòng: tiếng lửa ấm ngân dịu. */
    lightRestored() {
      const t = ctx.currentTime;
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.36,
        attack: 0.02,
        peak: 0.13,
        type: 'sine',
        freqStart: 349.23,
        freqEnd: 523.25,
      });
      playToneSweep(ctx, sfxBus, {
        startTime: t + 0.06,
        duration: 0.38,
        attack: 0.02,
        peak: 0.11,
        type: 'sine',
        freqStart: 523.25,
        freqEnd: 659.25,
      });
    },

    /** Tiếng bấc đèn lập loè cạn dầu rồi tắt phụt ('defeat' / 'lightOut'). */
    wickExtinguish() {
      const t = ctx.currentTime;
      // Hai nhịp bấc dầu lép bép nhỏ trước khi ngọn lửa tắt hẳn
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t,
        duration: 0.045,
        attack: 0.003,
        peak: 0.13,
        filterType: 'bandpass',
        freqStart: 1380,
        freqEnd: 520,
        q: 2.4,
        offset: rng() * 0.7,
      });
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t + 0.075,
        duration: 0.042,
        attack: 0.003,
        peak: 0.11,
        filterType: 'bandpass',
        freqStart: 1120,
        freqEnd: 430,
        q: 2.2,
        offset: rng() * 0.7,
      });
      // Hơi bấc tắt phụt và tàn khói mảnh chìm vào đêm
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t + 0.13,
        duration: 0.34,
        attack: 0.012,
        peak: 0.17,
        filterType: 'bandpass',
        freqStart: 780,
        freqEnd: 150,
        q: 1.5,
        offset: rng() * 0.5,
      });
      playToneSweep(ctx, sfxBus, {
        startTime: t + 0.13,
        duration: 0.42,
        attack: 0.014,
        peak: 0.15,
        type: 'triangle',
        freqStart: 220.0,
        freqEnd: 73.42,
        filterFreq: 540,
      });
    },

    /** Đăng diệt (hết sáng, thua): dùng thống nhất tiếng bấc đèn tắt để không chồng tiếng với pha 'defeat'. */
    lightOut() {
      this.wickExtinguish();
    },

    /** Một hợp âm sáng ngắn ấm áp vang lên sau khi nhạc trận Boss lắng xuống ('bossVictory' / 'runWon'). */
    victoryChord(delaySec = 0) {
      const t = ctx.currentTime + Math.max(0, delaySec);
      const chord = [293.66, 369.99, 440.0, 587.33];
      const peaks = [0.115, 0.095, 0.10, 0.085];
      for (let i = 0; i < chord.length; i++) {
        playToneSweep(ctx, sfxBus, {
          startTime: t + i * 0.012,
          duration: 0.92,
          attack: 0.045,
          peak: peaks[i],
          type: i === 0 || i === 2 ? 'triangle' : 'sine',
          freqStart: chord[i],
          freqEnd: chord[i] * 0.999,
          filterFreq: 1850,
        });
      }
    },

    /** Quang phục (thắng cả lượt chơi): dùng chung hợp âm sáng ngắn để không chồng tiếng với 'bossVictory'. */
    runWon(delaySec = 0) {
      this.victoryChord(delaySec);
    },

    /** Boss Thôn Đăng Ma gồng đập đất (0,8s): tiếng tụ lực nghiền đá tăng cao độ rõ rệt! */
    bossWindup(spatial) {
      const t = ctx.currentTime;
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.78,
        attack: 0.04,
        peak: 0.28,
        type: 'sawtooth',
        freqStart: 62,
        freqEnd: 168,
        filterFreq: 620,
        spatial,
      });
      playFilteredNoise(ctx, noise.brown, sfxBus, {
        startTime: t,
        duration: 0.76,
        attack: 0.05,
        peak: 0.22,
        filterType: 'bandpass',
        freqStart: 140,
        freqEnd: 540,
        q: 2.2,
        spatial,
      });
    },

    /** Boss đập đất: chấn động địa chấn cực trầm kèm đá vỡ vang dội. */
    bossSlam(spatial) {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.04);
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.62,
        attack: 0.004,
        peak: 0.42,
        type: 'sine',
        freqStart: 118 * p,
        freqEnd: 25 * p,
        spatial,
      });
      playFilteredNoise(ctx, noise.brown, sfxBus, {
        startTime: t,
        duration: 0.64,
        attack: 0.006,
        peak: 0.38,
        filterType: 'lowpass',
        freqStart: 680 * p,
        freqEnd: 68 * p,
        q: 1.2,
        spatial,
      });
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t + 0.01,
        duration: 0.26,
        attack: 0.005,
        peak: 0.18,
        filterType: 'bandpass',
        freqStart: 1450 * p,
        freqEnd: 340 * p,
        q: 1.3,
        spatial,
      });
    },

    /** Phá phòng (phá hết 4 Ám Trụ, Boss lộ điểm yếu): khiên tối vỡ tan lanh lảnh + sụt áp. */
    bossExposed(spatial) {
      const t = ctx.currentTime;
      const shatter = [1318.5, 987.77, 659.25];
      for (let i = 0; i < shatter.length; i++) {
        playToneSweep(ctx, sfxBus, {
          startTime: t + i * 0.03,
          duration: 0.42,
          attack: 0.004,
          peak: 0.18,
          type: 'triangle',
          freqStart: shatter[i],
          freqEnd: shatter[i] * 0.72,
          spatial,
        });
      }
      playToneSweep(ctx, sfxBus, {
        startTime: t + 0.04,
        duration: 0.55,
        attack: 0.01,
        peak: 0.28,
        type: 'sawtooth',
        freqStart: 360,
        freqEnd: 68,
        filterFreq: 950,
        spatial,
      });
    },

    /** Ám trụ hộ thể mọc lại: 4 nốt trầm tối trỗi dậy từ vực sâu. */
    bossShieldRestored(spatial) {
      const t = ctx.currentTime;
      const notes = [146.83, 174.61, 207.65, 293.66];
      for (let i = 0; i < notes.length; i++) {
        playToneSweep(ctx, sfxBus, {
          startTime: t + i * 0.08,
          duration: 0.40,
          attack: 0.01,
          peak: 0.18,
          type: 'sawtooth',
          freqStart: notes[i],
          freqEnd: notes[i] * 1.02,
          filterFreq: 720,
          spatial,
        });
      }
    },

    /** Boss Cuồng hóa (dưới nửa máu): tiếng gầm ma mị vang rền khắp đại điện. */
    bossEnraged(spatial) {
      const t = ctx.currentTime;
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.92,
        attack: 0.04,
        peak: 0.30,
        type: 'sawtooth',
        freqStart: 148,
        freqEnd: 68,
        filterFreq: 780,
        spatial,
      });
      playToneSweep(ctx, sfxBus, {
        startTime: t + 0.01,
        duration: 0.90,
        attack: 0.04,
        peak: 0.26,
        type: 'sawtooth',
        freqStart: 153,
        freqEnd: 71,
        filterFreq: 820,
        spatial,
      });
      playFilteredNoise(ctx, noise.brown, sfxBus, {
        startTime: t,
        duration: 0.88,
        attack: 0.05,
        peak: 0.28,
        filterType: 'bandpass',
        freqStart: 420,
        freqEnd: 160,
        q: 1.5,
        spatial,
      });
    },

    /** Boss bắn vòng 8 viên đạn bóng: tiếng xoáy năng lượng hắc ám toả tròn. */
    bossVolley(spatial) {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.04);
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.28,
        attack: 0.01,
        peak: 0.24,
        type: 'sawtooth',
        freqStart: 640 * p,
        freqEnd: 185 * p,
        filterFreq: 1600,
        spatial,
      });
      playFilteredNoise(ctx, noise.white, sfxBus, {
        startTime: t,
        duration: 0.24,
        attack: 0.01,
        peak: 0.16,
        filterType: 'bandpass',
        freqStart: 1500 * p,
        freqEnd: 460 * p,
        q: 2.2,
        spatial,
      });
    },

    /** Thôn Đăng Ma bị tiêu diệt: tiếng lõi bóng tối tan rã trầm sâu, nhường khoảng lặng cho hợp âm thắng trận. */
    bossDefeated() {
      const t = ctx.currentTime;
      playToneSweep(ctx, sfxBus, {
        startTime: t,
        duration: 0.95,
        attack: 0.02,
        peak: 0.32,
        type: 'sawtooth',
        freqStart: 240,
        freqEnd: 32,
        filterFreq: 760,
      });
      playFilteredNoise(ctx, noise.brown, sfxBus, {
        startTime: t,
        duration: 0.98,
        attack: 0.03,
        peak: 0.28,
        filterType: 'lowpass',
        freqStart: 680,
        freqEnd: 52,
        q: 1.0,
      });
    },

    /** Tiếng lửa bùng rất nhẹ, ấm và êm khi Người giữ đèn khum tay che lửa ở sảnh (cycle ≈ 0,5, nhỏ hơn nhạc sảnh). */
    lobbyFlameBloom() {
      const t = ctx.currentTime;
      const p = jitterPitch(rng, 0.025);
      playFilteredNoise(ctx, noise.brown, sfxBus, {
        startTime: t,
        duration: 0.92,
        attack: 0.30,
        peak: 0.022,
        filterType: 'bandpass',
        freqStart: 210 * p,
        freqEnd: 380 * p,
        q: 1.35,
        offset: rng() * 0.4,
      });
      playToneSweep(ctx, sfxBus, {
        startTime: t + 0.04,
        duration: 0.78,
        attack: 0.28,
        peak: 0.011,
        type: 'sine',
        freqStart: 146.83 * p,
        freqEnd: 164.81 * p,
        filterFreq: 360,
      });
    },
  };
}
