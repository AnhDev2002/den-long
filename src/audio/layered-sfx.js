// Bộ ghép 2–3 lớp âm thanh thu thật (CHẠM transient + THÂN chất liệu + ĐUÔI/TRẦM sub-bass 40–80 Hz)
// định tuyến qua không gian 3D HRTF PannerNode + lọc thấp khoảng cách + ConvolverNode Reverb.
// Tự động chọn biến thể không trùng lần trước + lệch cao độ ±5%, và tự rơi về synth-sfx.js nếu thiếu file!

import { jitterPitch } from './synth-sfx.js';
import { createVariantPicker, computeDistanceAcoustics, routeVoice3D } from './spatial-reverb.js';

const GROUPS = Object.freeze({
  attackSwing: ['attack_swing_1', 'attack_swing_2', 'attack_swing_3', 'attack_swing_4'],
  fireWhoosh: ['fire_whoosh_1', 'fire_whoosh_2', 'fire_whoosh_3', 'fire_whoosh_4'],
  dash: ['dash_1', 'dash_2', 'dash_3', 'dash_4'],
  hitFlesh: ['hit_flesh_1', 'hit_flesh_2', 'hit_flesh_3', 'hit_flesh_4'],
  enemyDie: ['enemy_die_1', 'enemy_die_2', 'enemy_die_3', 'enemy_die_4'],
  rockBreak: ['rock_break_1', 'rock_break_2', 'rock_break_3'],
  playerHit: ['player_hit_1', 'player_hit_2', 'player_hit_3', 'player_hit_4'],
  lanternClatter: ['lantern_clatter_1', 'lantern_clatter_2'],
  shieldClang: ['shield_clang_1', 'shield_clang_2'],
  crawlerBite: ['crawler_bite_1', 'crawler_bite_2'],
});

/**
 * Tạo bộ phát hiệu ứng âm thanh đa lớp chất lượng thương mại.
 * @param {object} deps
 * @param {BaseAudioContext} deps.ctx
 * @param {ReturnType<import('./asset-loader.js').createAudioAssetBank>} deps.assets
 * @param {ReturnType<import('./synth-sfx.js').createSfxBank>} deps.fallbackSfx
 * @param {AudioNode} deps.priorityDryBus Bus cho đòn nặng / ưu tiên (không bị duck)
 * @param {AudioNode} deps.regularDryBus Bus cho âm thường (được duck nhẹ khi có cú nổ lớn)
 * @param {AudioNode} deps.reverbSendBus Đầu vào ConvolverNode của phòng hiện tại
 * @param {() => number} [deps.rng]
 */
export function createLayeredSfxBank(deps) {
  const { ctx, assets, fallbackSfx, priorityDryBus, regularDryBus, reverbSendBus } = deps;
  const rng = deps.rng ?? Math.random;
  const pickVariant = createVariantPicker(rng);

  /** Lấy các buffer đã sẵn sàng trong một danh sách khoá. */
  function readyBuffers(keys) {
    const out = [];
    for (let i = 0; i < keys.length; i++) {
      const b = assets.get(keys[i]);
      if (b) out.push(b);
    }
    return out;
  }

  /** Chọn 1 AudioBuffer ngẫu nhiên không trùng lần trước trong nhóm. */
  function pickGroupBuffer(groupName, keys) {
    const list = readyBuffers(keys);
    if (list.length === 0) return null;
    const idx = pickVariant(groupName, list.length);
    return list[idx];
  }

  /**
   * Phát 1 lớp sample (.ogg) qua không gian 3D HRTF + lọc thấp khoảng cách + Reverb send.
   */
  function playSampleLayer(buffer, opts) {
    const {
      delay = 0,
      gain = 0.65,
      rate = 1.0,
      maxDur = 0,
      offset = 0,
      highpassHz = 0,
      lowpassHz = 0,
      acoustics,
      priority = false,
      wetScale = 1.0,
    } = opts;

    const startTime = ctx.currentTime + Math.max(0, delay);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(Math.max(0.25, Math.min(3.0, rate)), startTime);

    const extraNodes = [];
    let chainTail = src;

    if (highpassHz > 0) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(highpassHz, startTime);
      chainTail.connect(hp);
      chainTail = hp;
      extraNodes.push(hp);
    }

    if (lowpassHz > 0) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(lowpassHz, startTime);
      chainTail.connect(lp);
      chainTail = lp;
      extraNodes.push(lp);
    }

    const env = ctx.createGain();
    extraNodes.push(env);
    chainTail.connect(env);

    const dryBus = priority ? priorityDryBus : regularDryBus;
    const spatialEntry = routeVoice3D(ctx, src, extraNodes, dryBus, reverbSendBus, acoustics, wetScale);
    env.connect(spatialEntry);

    const safeOffset = Math.max(0, Math.min(Math.max(0, buffer.duration - 0.02), offset));
    const naturalDur = Math.max(0.03, (buffer.duration - safeOffset) / Math.max(0.25, rate));
    const playDur = maxDur > 0 ? Math.min(naturalDur, maxDur) : naturalDur;

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.001, gain), startTime + 0.004);
    if (maxDur > 0 && maxDur < naturalDur) {
      const fadeStart = startTime + Math.max(0.01, playDur * 0.62);
      env.gain.setValueAtTime(Math.max(0.001, gain), fadeStart);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + playDur);
    }

    src.start(startTime, safeOffset);
    if (maxDur > 0 && maxDur < naturalDur) {
      src.stop(startTime + playDur + 0.02);
    }
  }

  /**
   * Phát lớp ĐUÔI/TRẦM (sub-bass sine sweep 40–80 Hz) tăng lực đầm chắc cho đòn nặng,
   * định tuyến qua cùng không gian 3D HRTF với thân âm.
   */
  function playSubBassLayer(opts) {
    const {
      delay = 0,
      duration = 0.5,
      freqStart = 78,
      freqEnd = 40,
      gain = 0.48,
      acoustics,
      priority = true,
      wetScale = 0.35,
    } = opts;

    const startTime = ctx.currentTime + Math.max(0, delay);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.max(24, freqStart), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), startTime + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(Math.max(0.001, gain), startTime + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(env);
    const dryBus = priority ? priorityDryBus : regularDryBus;
    const spatialEntry = routeVoice3D(ctx, osc, [env], dryBus, reverbSendBus, acoustics, wetScale);
    env.connect(spatialEntry);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  return {
    /** Hỏa Trảm (3 lớp): CHẠM vung vũ khí + THÂN lửa bùng + ẤM cộng hưởng đèn (4 biến thể không trùng). */
    attack(followUp, playerPos) {
      const swingBuf = pickGroupBuffer('attackSwing', GROUPS.attackSwing);
      const fireBuf = pickGroupBuffer('fireWhoosh', GROUPS.fireWhoosh);
      if (!swingBuf && !fireBuf) {
        fallbackSfx.attack(followUp);
        return;
      }
      const ac = computeDistanceAcoustics(null, playerPos);
      const p = jitterPitch(rng, 0.05) * (followUp ? 1.10 : 1.0);
      if (swingBuf) {
        playSampleLayer(swingBuf, { gain: 0.52, rate: p, acoustics: ac, wetScale: 0.75 });
      }
      if (fireBuf) {
        playSampleLayer(fireBuf, { delay: 0.012, gain: 0.46, rate: p * 1.04, maxDur: 0.28, acoustics: ac, wetScale: 0.85 });
      }
      playSubBassLayer({ duration: 0.14, freqStart: 135 * p, freqEnd: 62, gain: 0.16, acoustics: ac, priority: false, wetScale: 0.2 });
    },

    /** Ảnh Bộ (2 lớp): CHẠM áo choàng vút + THÂN gió cuốn (4 biến thể không trùng). */
    dash(playerPos) {
      const dashBuf = pickGroupBuffer('dash', GROUPS.dash);
      if (!dashBuf) {
        fallbackSfx.dash();
        return;
      }
      const ac = computeDistanceAcoustics(null, playerPos);
      const p = jitterPitch(rng, 0.05);
      playSampleLayer(dashBuf, { gain: 0.55, rate: 1.08 * p, maxDur: 0.22, highpassHz: 180, acoustics: ac, wetScale: 0.7 });
      const swingAir = pickGroupBuffer('dashAir', GROUPS.attackSwing);
      if (swingAir) {
        playSampleLayer(swingAir, { delay: 0.01, gain: 0.26, rate: 1.32 * p, maxDur: 0.18, highpassHz: 420, acoustics: ac, wetScale: 0.6 });
      }
    },

    /** Quang Bộc (3 lớp đòn nặng): CHẠM nổ lửa + THÂN bùng phép & chuông đồng + ĐUÔI TRẦM 80->40 Hz! */
    lightBurst(playerPos) {
      const burstBuf = assets.get('burst_magic');
      const blastBuf = assets.get('explosion_blast_1');
      const chimeBuf = assets.get('metal_chime');
      if (!burstBuf && !blastBuf) {
        fallbackSfx.lightBurst();
        return;
      }
      const ac = computeDistanceAcoustics(null, playerPos);
      const p = jitterPitch(rng, 0.04);
      if (blastBuf) {
        playSampleLayer(blastBuf, { gain: 0.48, rate: 1.12 * p, maxDur: 0.34, highpassHz: 110, acoustics: ac, priority: true, wetScale: 1.15 });
      }
      if (burstBuf) {
        playSampleLayer(burstBuf, { delay: 0.008, gain: 0.62, rate: 0.96 * p, acoustics: ac, priority: true, wetScale: 1.25 });
      }
      if (chimeBuf) {
        playSampleLayer(chimeBuf, { delay: 0.018, gain: 0.30, rate: 0.92 * p, maxDur: 0.65, acoustics: ac, priority: true, wetScale: 1.35 });
      }
      playSubBassLayer({ duration: 0.56, freqStart: 80, freqEnd: 40, gain: 0.55, acoustics: ac, priority: true, wetScale: 0.45 });
    },

    /** Hụt Quang Bộc: tiếng khung sắt đèn khục khô. */
    lightBurstFailed(playerPos) {
      const clatter = assets.get('lantern_clatter_2');
      if (!clatter) {
        fallbackSfx.lightBurstFailed();
        return;
      }
      const ac = computeDistanceAcoustics(null, playerPos);
      playSampleLayer(clatter, { gain: 0.34, rate: 0.78 * jitterPitch(rng, 0.04), maxDur: 0.14, lowpassHz: 1800, acoustics: ac, wetScale: 0.4 });
    },

    /** Người chơi trúng đòn (3 lớp ưu tiên): CHẠM va đập thịt + THÂN lồng kính/sắt đèn rung + TRẦM 78->38 Hz (4 biến thể). */
    playerHit(playerPos) {
      const hitBuf = pickGroupBuffer('playerHit', GROUPS.playerHit);
      const clatterBuf = pickGroupBuffer('lanternClatter', GROUPS.lanternClatter);
      if (!hitBuf && !clatterBuf) {
        fallbackSfx.playerHit();
        return;
      }
      const ac = computeDistanceAcoustics(null, playerPos);
      const p = jitterPitch(rng, 0.05);
      if (hitBuf) {
        playSampleLayer(hitBuf, { gain: 0.68, rate: 0.92 * p, acoustics: ac, priority: true, wetScale: 0.85 });
      }
      if (clatterBuf) {
        playSampleLayer(clatterBuf, { delay: 0.01, gain: 0.42, rate: 1.05 * p, maxDur: 0.28, acoustics: ac, priority: true, wetScale: 0.95 });
      }
      playSubBassLayer({ duration: 0.28, freqStart: 78, freqEnd: 38, gain: 0.48, acoustics: ac, priority: true, wetScale: 0.3 });
    },

    /** Ảnh Trùng vung kìm cắn cận chiến (HRTF 3D tại vị trí quái). */
    enemyAttack(sourcePos, playerPos) {
      const biteBuf = pickGroupBuffer('crawlerBite', GROUPS.crawlerBite);
      if (!biteBuf) {
        fallbackSfx.enemyAttack({ gain: 0.8, pan: 0 });
        return;
      }
      const ac = computeDistanceAcoustics(sourcePos, playerPos);
      playSampleLayer(biteBuf, { gain: 0.46, rate: jitterPitch(rng, 0.06), acoustics: ac, wetScale: 0.9 });
    },

    /** Quái trúng đòn (2 lớp, 4 biến thể không trùng): CHẠM thịt/vỏ + THÂN lửa xém. */
    enemyDamaged(sourcePos, playerPos, crowdScale = 1.0) {
      const hitBuf = pickGroupBuffer('hitFlesh', GROUPS.hitFlesh);
      const searBuf = pickGroupBuffer('hitFireSear', GROUPS.fireWhoosh);
      if (!hitBuf && !searBuf) {
        fallbackSfx.enemyDamaged({ gain: 0.8, pan: 0 }, crowdScale);
        return;
      }
      const ac = computeDistanceAcoustics(sourcePos, playerPos);
      const p = jitterPitch(rng, 0.05);
      const scale = Math.max(0.45, Math.min(1.0, crowdScale));
      if (hitBuf) {
        playSampleLayer(hitBuf, { gain: 0.56 * scale, rate: p, acoustics: ac, wetScale: 0.85 });
      }
      if (searBuf) {
        playSampleLayer(searBuf, { delay: 0.006, gain: 0.30 * scale, rate: 1.28 * p, maxDur: 0.14, highpassHz: 350, acoustics: ac, wetScale: 0.75 });
      }
    },

    /** Đòn bị khiên Boss chặn lại: tiếng dội kim khí/tinh thể sắc lạnh. */
    enemyBlocked(sourcePos, playerPos) {
      const clangBuf = pickGroupBuffer('shieldClang', GROUPS.shieldClang);
      const chimeBuf = assets.get('metal_chime');
      if (!clangBuf) {
        fallbackSfx.enemyBlocked({ gain: 0.8, pan: 0 });
        return;
      }
      const ac = computeDistanceAcoustics(sourcePos, playerPos);
      const p = jitterPitch(rng, 0.05);
      playSampleLayer(clangBuf, { gain: 0.58, rate: 1.08 * p, acoustics: ac, wetScale: 1.1 });
      if (chimeBuf) {
        playSampleLayer(chimeBuf, { delay: 0.005, gain: 0.22, rate: 1.45 * p, maxDur: 0.24, acoustics: ac, wetScale: 1.2 });
      }
    },

    /** Quái chết (4 biến thể không trùng) & Phá vỡ Ám Trụ (3 lớp: vỡ tinh thể + đá sụp + sub-bass 40–80 Hz!). */
    enemyKilled(enemyType, sourcePos, playerPos) {
      const ac = computeDistanceAcoustics(sourcePos, playerPos);
      const p = jitterPitch(rng, 0.05);

      if (enemyType === 'pillar') {
        const rockBuf = pickGroupBuffer('rockBreak', GROUPS.rockBreak);
        const crystalBuf = assets.get('crystal_shatter');
        if (!rockBuf && !crystalBuf) {
          fallbackSfx.enemyKilled(enemyType, { gain: 0.9, pan: 0 });
          return;
        }
        if (crystalBuf) {
          playSampleLayer(crystalBuf, { gain: 0.52, rate: 0.95 * p, acoustics: ac, priority: true, wetScale: 1.25 });
        }
        if (rockBuf) {
          playSampleLayer(rockBuf, { delay: 0.012, gain: 0.68, rate: 0.90 * p, acoustics: ac, priority: true, wetScale: 1.3 });
        }
        playSubBassLayer({ duration: 0.48, freqStart: 76, freqEnd: 40, gain: 0.50, acoustics: ac, priority: true, wetScale: 0.4 });
        return;
      }

      const dieBuf = pickGroupBuffer('enemyDie', GROUPS.enemyDie);
      const relicBuf = assets.get('ui_relic');
      if (!dieBuf) {
        fallbackSfx.enemyKilled(enemyType, { gain: 0.8, pan: 0 });
        return;
      }
      playSampleLayer(dieBuf, { gain: 0.48, rate: 1.06 * p, acoustics: ac, wetScale: 1.05 });
      if (relicBuf) {
        playSampleLayer(relicBuf, { delay: 0.03, gain: 0.16, rate: 1.25 * p, maxDur: 0.22, acoustics: ac, wetScale: 1.1 });
      }
    },

    /** Bắn đạn: tia lửa Ngọn Lửa Xuyên (player) hoặc đạn bóng Độc Ảnh (enemy 3D HRTF). */
    projectileFired(owner, sourcePos, playerPos) {
      const p = jitterPitch(rng, 0.05);
      if (owner === 'player') {
        const fireBuf = pickGroupBuffer('projFire', GROUPS.fireWhoosh);
        if (!fireBuf) {
          fallbackSfx.projectileFired(owner, null);
          return;
        }
        const ac = computeDistanceAcoustics(null, playerPos);
        playSampleLayer(fireBuf, { gain: 0.40, rate: 1.45 * p, maxDur: 0.18, highpassHz: 380, acoustics: ac, wetScale: 0.7 });
      } else {
        const spitBuf = assets.get('spitter_shot');
        if (!spitBuf) {
          fallbackSfx.projectileFired(owner, { gain: 0.8, pan: 0 });
          return;
        }
        const ac = computeDistanceAcoustics(sourcePos, playerPos);
        playSampleLayer(spitBuf, { gain: 0.54, rate: 1.12 * p, acoustics: ac, wetScale: 0.95 });
      }
    },

    /** Bạo Ảnh châm ngòi (ưu tiên tuyệt đối, không bao giờ bị cắt mất!): tiếng rít bóng tối + lửa bén ngòi căng dần. */
    fuseStarted(sourcePos, playerPos) {
      const fuseBuf = assets.get('fuse_hiss');
      const fireBuf = assets.get('fire_whoosh_2');
      if (!fuseBuf) {
        fallbackSfx.fuseStarted({ gain: 0.9, pan: 0 });
        return;
      }
      const ac = computeDistanceAcoustics(sourcePos, playerPos);
      const p = jitterPitch(rng, 0.04);
      playSampleLayer(fuseBuf, { gain: 0.62, rate: 1.28 * p, maxDur: 0.74, highpassHz: 280, acoustics: ac, priority: true, wetScale: 1.0 });
      if (fireBuf) {
        playSampleLayer(fireBuf, { delay: 0.12, gain: 0.45, rate: 1.55 * p, maxDur: 0.58, acoustics: ac, priority: true, wetScale: 0.9 });
      }
      // Tăng cao độ cảnh báo trong 0,72 giây để người chơi nghe rõ nhịp sắp nổ dù ở ngoài vùng sáng.
      playSubBassLayer({ duration: 0.72, freqStart: 220 * p, freqEnd: 680 * p, gain: 0.14, acoustics: ac, priority: true, wetScale: 0.5 });
    },

    /** Bạo Ảnh phát nổ (3 lớp đòn nặng, cảm nhận rõ gần khô đanh / xa trầm vang!): CHẠM nổ + THÂN đất đá + ĐUÔI TRẦM 80->38 Hz! */
    explosion(sourcePos, playerPos) {
      const blast1 = assets.get('explosion_blast_1');
      const blast2 = assets.get('explosion_blast_2');
      const rockBuf = pickGroupBuffer('rockBreak', GROUPS.rockBreak);
      if (!blast1 && !blast2) {
        fallbackSfx.explosion({ gain: 0.9, pan: 0 });
        return;
      }
      const ac = computeDistanceAcoustics(sourcePos, playerPos);
      const p = jitterPitch(rng, 0.05);
      if (blast1) {
        playSampleLayer(blast1, { gain: 0.78, rate: 0.96 * p, acoustics: ac, priority: true, wetScale: 1.35 });
      }
      if (blast2) {
        playSampleLayer(blast2, { delay: 0.015, gain: 0.52, rate: 0.92 * p, acoustics: ac, priority: true, wetScale: 1.35 });
      }
      if (rockBuf) {
        playSampleLayer(rockBuf, { delay: 0.035, gain: 0.40, rate: 0.88 * p, acoustics: ac, priority: true, wetScale: 1.4 });
      }
      playSubBassLayer({ duration: 0.62, freqStart: 80, freqEnd: 38, gain: 0.62, acoustics: ac, priority: true, wetScale: 0.55 });
    },

    /** Chuyển sang phòng mới: tiếng cửa đá cổ hầm ngầm rền vang. */
    roomTransition(isBoss, playerPos) {
      const doorBuf = assets.get('stone_door');
      if (!doorBuf) {
        fallbackSfx.roomTransition(isBoss);
        return;
      }
      const ac = computeDistanceAcoustics(null, playerPos);
      playSampleLayer(doorBuf, {
        gain: isBoss ? 0.58 : 0.42,
        rate: isBoss ? 0.74 : 0.92,
        acoustics: ac,
        wetScale: isBoss ? 1.6 : 1.2,
      });
      if (isBoss) {
        playSubBassLayer({ duration: 0.85, freqStart: 72, freqEnd: 38, gain: 0.40, acoustics: ac, priority: true, wetScale: 0.6 });
      }
    },

    /** Ảnh triều dâng: tiếng cửa đá rền từ xa + hơi thở bóng tối báo đợt quái sắp tới. */
    waveIncoming(playerPos) {
      const shadeBuf = assets.get('enemy_die_2');
      const doorBuf = assets.get('stone_door');
      if (!shadeBuf && !doorBuf) {
        fallbackSfx.waveIncoming();
        return;
      }
      const ac = computeDistanceAcoustics({ x: 0, z: -9 }, playerPos);
      if (doorBuf) {
        playSampleLayer(doorBuf, { gain: 0.34, rate: 0.65, maxDur: 0.78, lowpassHz: 900, acoustics: ac, wetScale: 1.5 });
      }
      if (shadeBuf) {
        playSampleLayer(shadeBuf, { delay: 0.06, gain: 0.36, rate: 0.68, acoustics: ac, wetScale: 1.6 });
      }
    },

    /** Đợt quái mới xuất hiện. */
    waveStarted(playerPos) {
      const fireBuf = assets.get('fire_whoosh_3');
      if (!fireBuf) {
        fallbackSfx.waveStarted();
        return;
      }
      const ac = computeDistanceAcoustics(null, playerPos);
      playSampleLayer(fireBuf, { gain: 0.32, rate: 0.66, lowpassHz: 950, acoustics: ac, wetScale: 1.2 });
      playSubBassLayer({ duration: 0.28, freqStart: 74, freqEnd: 42, gain: 0.26, acoustics: ac, priority: false, wetScale: 0.4 });
    },

    /** Dọn sạch phòng: chuông đồng cổ ngân vang trong vòm đá. */
    roomCleared(playerPos) {
      const chimeBuf = assets.get('metal_chime');
      const relicBuf = assets.get('ui_relic');
      if (!chimeBuf) {
        fallbackSfx.roomCleared();
        return;
      }
      const ac = computeDistanceAcoustics(null, playerPos);
      playSampleLayer(chimeBuf, { gain: 0.44, rate: 1.0, acoustics: ac, priority: true, wetScale: 1.45 });
      playSampleLayer(chimeBuf, { delay: 0.14, gain: 0.34, rate: 1.25, acoustics: ac, priority: true, wetScale: 1.55 });
      if (relicBuf) {
        playSampleLayer(relicBuf, { delay: 0.04, gain: 0.32, rate: 1.05, acoustics: ac, priority: true, wetScale: 1.2 });
      }
    },

    /** Chọn thẻ Đăng Tâm: tiếng ngọc/chuỗi hạt cổ + lửa đèn bùng sáng ấm áp. */
    upgradeChosen(playerPos) {
      const relicBuf = assets.get('ui_relic');
      const fireBuf = assets.get('fire_whoosh_1');
      if (!relicBuf && !fireBuf) {
        fallbackSfx.upgradeChosen();
        return;
      }
      const ac = computeDistanceAcoustics(null, playerPos);
      if (relicBuf) {
        playSampleLayer(relicBuf, { gain: 0.50, rate: 1.08, acoustics: ac, priority: true, wetScale: 1.1 });
      }
      if (fireBuf) {
        playSampleLayer(fireBuf, { delay: 0.02, gain: 0.38, rate: 1.18, maxDur: 0.32, acoustics: ac, priority: true, wetScale: 1.0 });
      }
    },

    /** Hồi Linh Quang: tiếng ngân chuông ấm dịu. */
    lightRestored(playerPos) {
      const chimeBuf = assets.get('metal_chime');
      if (!chimeBuf) {
        fallbackSfx.lightRestored();
        return;
      }
      const ac = computeDistanceAcoustics(null, playerPos);
      playSampleLayer(chimeBuf, { gain: 0.30, rate: 1.33, maxDur: 0.55, acoustics: ac, wetScale: 1.3 });
    },

    /** Đăng diệt (thua): tiếng kính đèn rạn tắt + lửa lụi dần trong hầm tối. */
    lightOut(playerPos) {
      const clatter = assets.get('lantern_clatter_1');
      const shade = assets.get('enemy_die_1');
      if (!clatter && !shade) {
        fallbackSfx.lightOut();
        return;
      }
      const ac = computeDistanceAcoustics(null, playerPos);
      if (clatter) {
        playSampleLayer(clatter, { gain: 0.48, rate: 0.76, acoustics: ac, priority: true, wetScale: 1.5 });
      }
      if (shade) {
        playSampleLayer(shade, { delay: 0.08, gain: 0.46, rate: 0.62, acoustics: ac, priority: true, wetScale: 1.7 });
      }
      playSubBassLayer({ duration: 0.75, freqStart: 72, freqEnd: 34, gain: 0.36, acoustics: ac, priority: true, wetScale: 0.5 });
    },

    /** Quang phục (thắng lượt): hồi chuông khải hoàn rực sáng vang khắp đại điện. */
    runWon(playerPos) {
      const chime = assets.get('metal_chime');
      const magic = assets.get('burst_magic');
      if (!chime) {
        fallbackSfx.runWon();
        return;
      }
      const ac = computeDistanceAcoustics(null, playerPos);
      const ratios = [1.0, 1.25, 1.5, 2.0];
      for (let i = 0; i < ratios.length; i++) {
        playSampleLayer(chime, {
          delay: i * 0.12,
          gain: 0.42 - i * 0.05,
          rate: ratios[i],
          acoustics: ac,
          priority: true,
          wetScale: 1.6,
        });
      }
      if (magic) {
        playSampleLayer(magic, { gain: 0.46, rate: 1.05, acoustics: ac, priority: true, wetScale: 1.5 });
      }
    },

    /** Thôn Đăng Ma gồng đập đất (ưu tiên tuyệt đối!): tiếng gầm khổng lồ + đá nghiền căng tức! */
    bossWindup(sourcePos, playerPos) {
      const growl = assets.get('boss_growl_windup');
      const door = assets.get('stone_door');
      if (!growl) {
        fallbackSfx.bossWindup({ gain: 0.9, pan: 0 });
        return;
      }
      const ac = computeDistanceAcoustics(sourcePos, playerPos);
      playSampleLayer(growl, { gain: 0.74, rate: 0.88, maxDur: 0.80, acoustics: ac, priority: true, wetScale: 1.35 });
      if (door) {
        playSampleLayer(door, { delay: 0.04, gain: 0.42, rate: 1.15, maxDur: 0.74, acoustics: ac, priority: true, wetScale: 1.2 });
      }
      playSubBassLayer({ duration: 0.76, freqStart: 48, freqEnd: 118, gain: 0.34, acoustics: ac, priority: true, wetScale: 0.4 });
    },

    /** Thôn Đăng Ma dậm đất (3 lớp đòn nặng + ducking): CHẠM đá tảng + THÂN nền đá vỡ + ĐUÔI TRẦM 78->36 Hz! */
    bossSlam(sourcePos, playerPos) {
      const impact = assets.get('stone_impact_heavy');
      const rock = pickGroupBuffer('rockBreak', GROUPS.rockBreak);
      const blast = assets.get('explosion_blast_2');
      if (!impact && !rock) {
        fallbackSfx.bossSlam({ gain: 0.95, pan: 0 });
        return;
      }
      const ac = computeDistanceAcoustics(sourcePos, playerPos);
      const p = jitterPitch(rng, 0.04);
      if (impact) {
        playSampleLayer(impact, { gain: 0.82, rate: 0.86 * p, acoustics: ac, priority: true, wetScale: 1.45 });
      }
      if (rock) {
        playSampleLayer(rock, { delay: 0.014, gain: 0.64, rate: 0.84 * p, acoustics: ac, priority: true, wetScale: 1.5 });
      }
      if (blast) {
        playSampleLayer(blast, { delay: 0.025, gain: 0.52, rate: 0.82 * p, acoustics: ac, priority: true, wetScale: 1.5 });
      }
      playSubBassLayer({ duration: 0.72, freqStart: 78, freqEnd: 36, gain: 0.68, acoustics: ac, priority: true, wetScale: 0.6 });
    },

    /** Phá phòng (`bossExposed`): vỡ khiên tinh thể lanh lảnh + tiếng rống choáng váng + sụt trầm! */
    bossExposed(sourcePos, playerPos) {
      const shatter = assets.get('crystal_shatter');
      const growl = assets.get('boss_growl_windup');
      if (!shatter) {
        fallbackSfx.bossExposed({ gain: 0.9, pan: 0 });
        return;
      }
      const ac = computeDistanceAcoustics(sourcePos, playerPos);
      playSampleLayer(shatter, { gain: 0.74, rate: 0.96, acoustics: ac, priority: true, wetScale: 1.5 });
      if (growl) {
        playSampleLayer(growl, { delay: 0.05, gain: 0.54, rate: 0.72, acoustics: ac, priority: true, wetScale: 1.4 });
      }
      playSubBassLayer({ duration: 0.55, freqStart: 92, freqEnd: 40, gain: 0.48, acoustics: ac, priority: true, wetScale: 0.45 });
    },

    /** Khiên Ám Trụ mọc lại: tiếng đá hắc diện thạch trỗi dậy + kim khí khoá ấn. */
    bossShieldRestored(sourcePos, playerPos) {
      const door = assets.get('stone_door');
      const clang = assets.get('shield_clang_1');
      if (!door) {
        fallbackSfx.bossShieldRestored({ gain: 0.9, pan: 0 });
        return;
      }
      const ac = computeDistanceAcoustics(sourcePos, playerPos);
      playSampleLayer(door, { gain: 0.58, rate: 0.82, maxDur: 0.72, acoustics: ac, priority: true, wetScale: 1.4 });
      if (clang) {
        playSampleLayer(clang, { delay: 0.12, gain: 0.44, rate: 0.78, acoustics: ac, priority: true, wetScale: 1.35 });
      }
    },

    /** Boss Cuồng hóa: tiếng gầm quái thú vang dội khắp đại điện 2,5 giây vang! */
    bossEnraged(sourcePos, playerPos) {
      const roar = assets.get('boss_roar_enrage');
      const blast = assets.get('burst_magic');
      if (!roar) {
        fallbackSfx.bossEnraged({ gain: 0.95, pan: 0 });
        return;
      }
      const ac = computeDistanceAcoustics(sourcePos, playerPos);
      playSampleLayer(roar, { gain: 0.80, rate: 0.84, acoustics: ac, priority: true, wetScale: 1.65 });
      if (blast) {
        playSampleLayer(blast, { delay: 0.04, gain: 0.44, rate: 0.72, acoustics: ac, priority: true, wetScale: 1.4 });
      }
      playSubBassLayer({ duration: 0.68, freqStart: 76, freqEnd: 38, gain: 0.52, acoustics: ac, priority: true, wetScale: 0.5 });
    },

    /** Boss bắn vòng 8 viên đạn bóng: tiếng tống lực bóng tối toả rộng. */
    bossVolley(sourcePos, playerPos) {
      const spit = assets.get('spitter_shot');
      const swing = assets.get('attack_swing_3');
      if (!spit) {
        fallbackSfx.bossVolley({ gain: 0.85, pan: 0 });
        return;
      }
      const ac = computeDistanceAcoustics(sourcePos, playerPos);
      const p = jitterPitch(rng, 0.04);
      playSampleLayer(spit, { gain: 0.62, rate: 0.82 * p, acoustics: ac, wetScale: 1.25 });
      if (swing) {
        playSampleLayer(swing, { delay: 0.015, gain: 0.46, rate: 0.76 * p, acoustics: ac, wetScale: 1.2 });
      }
    },

    /** Thôn Đăng Ma bị tiêu diệt (3 lớp đại cảnh): tiếng rống sụp đổ + nổ vỡ tinh thể + ĐUÔI TRẦM 80->34 Hz! */
    bossDefeated(playerPos) {
      const deathRoar = assets.get('boss_death_roar');
      const shatter = assets.get('crystal_shatter');
      const blast = assets.get('explosion_blast_1');
      if (!deathRoar && !blast) {
        fallbackSfx.bossDefeated();
        return;
      }
      const ac = computeDistanceAcoustics({ x: 0, z: -2 }, playerPos);
      if (blast) {
        playSampleLayer(blast, { gain: 0.72, rate: 0.82, acoustics: ac, priority: true, wetScale: 1.6 });
      }
      if (deathRoar) {
        playSampleLayer(deathRoar, { delay: 0.03, gain: 0.80, rate: 0.78, acoustics: ac, priority: true, wetScale: 1.75 });
      }
      if (shatter) {
        playSampleLayer(shatter, { delay: 0.12, gain: 0.58, rate: 0.88, acoustics: ac, priority: true, wetScale: 1.65 });
      }
      playSubBassLayer({ duration: 0.95, freqStart: 80, freqEnd: 34, gain: 0.68, acoustics: ac, priority: true, wetScale: 0.65 });
    },
  };
}
