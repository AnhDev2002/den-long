// Hệ thống âm thanh thương mại (T16b):
// - Tải trước 48 file .ogg CC0 ngay khi vào menu (mono cho SFX 3D, stereo lặp liền mạch cho nhạc nền),
//   tự rơi về bộ tổng hợp synth-sfx.js nếu bất kỳ file nào thiếu/lỗi.
// - Không gian 3D bằng PannerNode ('HRTF', 'inverse') bám theo vị trí & hướng camera, kèm lọc thấp khoảng cách.
// - Reverb ConvolverNode qua nhánh send/return riêng: hầm đá vừa (~1,2s) cho phòng thường, đại điện rộng (~2,5s) cho phòng Boss.
// - Chuỗi master: Compressor nhẹ -> Limiter (-3 dB, ratio 20:1) chống vỡ tiếng + Ducking 40% trong 0,25s khi có đòn nặng.
// - Ưu tiên tuyệt đối: playerHit, bossWindup, fuseStarted không bao giờ bị giới hạn số lượng cắt mất.

import { createSharedNoiseBuffers, createSfxBank } from './synth-sfx.js';
import { createAudioAssetBank } from './asset-loader.js';
import { createReverbImpulseBuffer, updateAudioListener } from './spatial-reverb.js';
import { createLayeredSfxBank } from './layered-sfx.js';
import { createMusicEngine } from './music.js';

export const AUDIO_STORAGE_KEY = 'den-long.audio.v1';

const DEFAULT_SETTINGS = Object.freeze({
  master: 0.85,
  music: 0.55,
  sfx: 0.85,
  muted: false,
});

const VALID_CHANNELS = new Set(['master', 'music', 'sfx']);

// Các âm cảnh báo nguy hiểm & sinh tử: KHÔNG BAO GIỜ bị giới hạn số lượng cắt mất!
const PRIORITY_EVENTS = new Set([
  'playerHit',
  'bossWindup',
  'fuseStarted',
  'lightBurst',
  'bossSlam',
  'bossExposed',
  'bossEnraged',
  'bossDefeated',
  'lightOut',
  'runWon',
]);

// Các đòn nặng kích hoạt hạ nhanh (duck) nhạc nền & âm phụ xuống ~40% trong 0,25 giây để cú đánh nổi bật.
const IMPACT_DUCK_EVENTS = new Set(['lightBurst', 'bossSlam', 'explosion', 'playerHit']);

// Giới hạn số âm lặp thường phát cùng lúc trong cửa sổ ngắn (ms).
const RATE_LIMITS = Object.freeze({
  attack: { max: 2, windowMs: 45 },
  dash: { max: 2, windowMs: 60 },
  lightBurstFailed: { max: 1, windowMs: 180 },
  enemyAttack: { max: 3, windowMs: 80 },
  enemyDamaged: { max: 4, windowMs: 50 },
  enemyBlocked: { max: 3, windowMs: 75 },
  enemyKilled: { max: 4, windowMs: 60 },
  projectileFired: { max: 4, windowMs: 65 },
  explosion: { max: 3, windowMs: 70 },
  bossVolley: { max: 2, windowMs: 100 },
});

// Cấu hình Impulse Response riêng theo chủ đề phòng (phòng thường ~1,2s hầm đá, phòng Boss ~2,5s đại điện rộng).
const REVERB_PRESETS = Object.freeze({
  normal: { duration: 1.2, decay: 5.4, startCutoff: 4200, endCutoff: 620, preDelayMs: 14, returnGain: 0.36, seed: 0x31a9c411 },
  canal: { duration: 1.45, decay: 5.0, startCutoff: 4600, endCutoff: 720, preDelayMs: 18, returnGain: 0.44, seed: 0x62b7d523 },
  boss: { duration: 2.5, decay: 4.8, startCutoff: 3800, endCutoff: 480, preDelayMs: 26, returnGain: 0.62, seed: 0x77e1f895 },
});

function clampUnit(value, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

export function readAudioSettings(storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    if (!store) return { ...DEFAULT_SETTINGS };
    const raw = store.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SETTINGS };
    return {
      master: clampUnit(parsed.master, DEFAULT_SETTINGS.master),
      music: clampUnit(parsed.music, DEFAULT_SETTINGS.music),
      sfx: clampUnit(parsed.sfx, DEFAULT_SETTINGS.sfx),
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function writeAudioSettings(settings, storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    if (!store) return false;
    store.setItem(
      AUDIO_STORAGE_KEY,
      JSON.stringify({
        master: settings.master,
        music: settings.music,
        sfx: settings.sfx,
        muted: settings.muted,
      }),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Khởi tạo hệ thống âm thanh cho game (giữ nguyên toàn bộ API công khai của T16).
 * @param {object} [options]
 * @param {Storage} [options.storage]
 * @param {() => BaseAudioContext} [options.createContext]
 * @param {typeof fetch | null} [options.fetchImpl]
 * @param {Record<string, string>} [options.assetUrls]
 * @param {boolean} [options.autoPreload]
 * @param {() => number} [options.now]
 * @param {() => number} [options.rng]
 */
export function createAudio(options = {}) {
  const storage = options.storage;
  const nowFn = options.now ?? (() => (globalThis.performance ? performance.now() : Date.now()));
  const rng = options.rng ?? Math.random;
  const settings = readAudioSettings(storage);

  // Tải trước toàn bộ file .ogg ngay lúc vào menu.
  const assets = createAudioAssetBank({
    assetUrls: options.assetUrls,
    fetchImpl: options.fetchImpl,
    autoPreload: options.autoPreload,
  });

  /** @type {AudioContext | null} */
  let ctx = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let impactDuckGain = null;
  let priorityDryBus = null;
  let regularDryBus = null;
  let reverbSendBus = null;
  let reverbConvolver = null;
  let reverbReturnGain = null;
  let impulseBank = null;
  let currentReverbKey = null;

  let layeredSfx = null;
  let musicEngine = null;

  let desiredTrack = 'normal';
  let desiredReverbKey = 'normal';
  let musicStarted = false;
  let paused = false;
  let lastStatus = 'playing';

  const recentStamps = Object.create(null);

  function resolveContextFactory() {
    if (typeof options.createContext === 'function') return options.createContext;
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    return Ctor ? () => new Ctor() : null;
  }

  function applyGainValues() {
    if (!ctx || !masterGain || !musicGain || !sfxGain) return;
    const t = ctx.currentTime;
    const targetMaster = settings.muted ? 0.0 : settings.master;
    masterGain.gain.cancelScheduledValues(t);
    masterGain.gain.setTargetAtTime(targetMaster, t, 0.015);

    musicGain.gain.cancelScheduledValues(t);
    musicGain.gain.setTargetAtTime(settings.music, t, 0.015);

    sfxGain.gain.cancelScheduledValues(t);
    sfxGain.gain.setTargetAtTime(settings.sfx, t, 0.015);
  }

  function refreshDucking() {
    if (!musicEngine) return;
    if (lastStatus === 'lost') {
      musicEngine.setDuckMode('low');
    } else if (paused || lastStatus === 'choosing') {
      musicEngine.setDuckMode('ducked');
    } else {
      musicEngine.setDuckMode('full');
    }
  }

  /** Đổi không gian vang (Impulse Response) theo chủ đề phòng: hầm đá (~1,2s), kênh nước (~1,45s), đại điện Boss (~2,5s). */
  function applyReverbSpace(spaceKey) {
    if (!ctx || !reverbReturnGain) return;
    const preset = REVERB_PRESETS[spaceKey] || REVERB_PRESETS.normal;
    if (reverbConvolver && impulseBank && currentReverbKey !== spaceKey) {
      reverbConvolver.buffer = impulseBank[spaceKey] || impulseBank.normal;
      currentReverbKey = spaceKey;
    }
    reverbReturnGain.gain.cancelScheduledValues(ctx.currentTime);
    reverbReturnGain.gain.setTargetAtTime(preset.returnGain, ctx.currentTime, 0.12);
  }

  /**
   * Hạ nhanh nhạc nền và các âm phụ xuống 40% trong 0,25 giây khi có đòn nặng
   * (lightBurst, bossSlam, explosion, playerHit) để cú đánh bật hẳn lên rõ nét.
   */
  function triggerImpactDuck() {
    if (!ctx || !impactDuckGain) return;
    const t = ctx.currentTime;
    impactDuckGain.gain.cancelScheduledValues(t);
    impactDuckGain.gain.setValueAtTime(Math.min(impactDuckGain.gain.value, 1.0), t);
    impactDuckGain.gain.linearRampToValueAtTime(0.40, t + 0.014);
    impactDuckGain.gain.linearRampToValueAtTime(1.0, t + 0.25);
  }

  function ensureGraph() {
    if (ctx) return true;
    const factory = resolveContextFactory();
    if (!factory) return false;
    try {
      ctx = factory();
    } catch {
      ctx = null;
      return false;
    }

    // Gắn AudioContext vào kho asset để giải mã ngay mọi file .ogg đã tải ở menu.
    assets.attachContext(ctx);

    // Giữ đúng thứ tự tạo GainNode nền tảng ([0]=master, [1]=music, [2]=sfx) để rõ ràng và tương thích kiểm thử.
    masterGain = ctx.createGain();
    musicGain = ctx.createGain();
    sfxGain = ctx.createGain();

    const effectiveMaster = settings.muted ? 0.0 : settings.master;
    masterGain.gain.setValueAtTime(effectiveMaster, ctx.currentTime);
    musicGain.gain.setValueAtTime(settings.music, ctx.currentTime);
    sfxGain.gain.setValueAtTime(settings.sfx, ctx.currentTime);

    // Chuỗi Master chuyên nghiệp: Glue Compressor nhẹ (-12 dB, 3:1) -> Brickwall Limiter (-3 dB, 20:1) -> masterGain -> loa.
    let mixSummingNode = masterGain;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const glueComp = ctx.createDynamicsCompressor();
      glueComp.threshold.setValueAtTime(-12, ctx.currentTime);
      glueComp.knee.setValueAtTime(10, ctx.currentTime);
      glueComp.ratio.setValueAtTime(3.0, ctx.currentTime);
      glueComp.attack.setValueAtTime(0.008, ctx.currentTime);
      glueComp.release.setValueAtTime(0.14, ctx.currentTime);

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.setValueAtTime(-3, ctx.currentTime);
      limiter.knee.setValueAtTime(0, ctx.currentTime);
      limiter.ratio.setValueAtTime(20.0, ctx.currentTime);
      limiter.attack.setValueAtTime(0.001, ctx.currentTime);
      limiter.release.setValueAtTime(0.06, ctx.currentTime);

      glueComp.connect(limiter);
      limiter.connect(masterGain);
      mixSummingNode = glueComp;
    }
    masterGain.connect(ctx.destination);

    // Nhánh Ducking đòn nặng: ôm cả musicGain và nhánh SFX thường (regularDryBus), còn đòn nặng đi thẳng vào sfxGain!
    impactDuckGain = ctx.createGain();
    impactDuckGain.gain.setValueAtTime(1.0, ctx.currentTime);
    impactDuckGain.connect(mixSummingNode);

    musicGain.connect(impactDuckGain);
    sfxGain.connect(mixSummingNode);

    priorityDryBus = ctx.createGain();
    priorityDryBus.gain.setValueAtTime(1.0, ctx.currentTime);
    priorityDryBus.connect(sfxGain);

    regularDryBus = ctx.createGain();
    regularDryBus.gain.setValueAtTime(1.0, ctx.currentTime);
    regularDryBus.connect(sfxGain);

    // Kênh Send/Return Reverb dùng ConvolverNode với Impulse Response tự sinh.
    reverbSendBus = ctx.createGain();
    reverbSendBus.gain.setValueAtTime(1.0, ctx.currentTime);
    reverbReturnGain = ctx.createGain();
    reverbReturnGain.gain.setValueAtTime(REVERB_PRESETS.normal.returnGain, ctx.currentTime);

    impulseBank = {
      normal: createReverbImpulseBuffer(ctx, REVERB_PRESETS.normal),
      canal: createReverbImpulseBuffer(ctx, REVERB_PRESETS.canal),
      boss: createReverbImpulseBuffer(ctx, REVERB_PRESETS.boss),
    };

    if (typeof ctx.createConvolver === 'function') {
      reverbConvolver = ctx.createConvolver();
      reverbConvolver.buffer = impulseBank.normal;
      currentReverbKey = 'normal';
      reverbSendBus.connect(reverbConvolver);
      reverbConvolver.connect(reverbReturnGain);
      reverbReturnGain.connect(sfxGain);
    }

    const noise = createSharedNoiseBuffers(ctx);
    const fallbackSfx = createSfxBank(ctx, priorityDryBus, noise, rng);
    layeredSfx = createLayeredSfxBank({
      ctx,
      assets,
      fallbackSfx,
      priorityDryBus,
      regularDryBus,
      reverbSendBus,
      rng,
    });
    musicEngine = createMusicEngine(ctx, musicGain, noise, assets, reverbSendBus);

    applyReverbSpace(desiredReverbKey);
    refreshDucking();
    return true;
  }

  function triggerFullImpactDuck() {
    triggerImpactDuck();
    if (ctx && regularDryBus) {
      const t = ctx.currentTime;
      regularDryBus.gain.cancelScheduledValues(t);
      regularDryBus.gain.setValueAtTime(Math.min(regularDryBus.gain.value, 1.0), t);
      regularDryBus.gain.linearRampToValueAtTime(0.40, t + 0.014);
      regularDryBus.gain.linearRampToValueAtTime(1.0, t + 0.25);
    }
  }

  /** Kiểm tra giới hạn số lượng phát đồng thời; các âm ưu tiên (PRIORITY_EVENTS) luôn được phép phát! */
  function acquireSlot(type, nowMs) {
    if (PRIORITY_EVENTS.has(type)) return 1;
    const rule = RATE_LIMITS[type];
    if (!rule) return 1;
    let list = recentStamps[type];
    if (!list) {
      list = [];
      recentStamps[type] = list;
    }
    const cutoff = nowMs - rule.windowMs;
    while (list.length > 0 && list[0] <= cutoff) {
      list.shift();
    }
    if (list.length >= rule.max) return 0;
    list.push(nowMs);
    return list.length;
  }

  function resolveReverbKeyForRoom(roomIndex, isBoss) {
    if (isBoss || roomIndex === 5) return 'boss';
    if (roomIndex === 3) return 'canal';
    return 'normal';
  }

  function unlock() {
    if (!ensureGraph()) return false;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      Promise.resolve(ctx.resume())
        .then(() => {
          if (musicStarted && musicEngine) {
            musicEngine.switchTrack(desiredTrack);
            musicEngine.tickScheduler();
          }
        })
        .catch(() => {});
    }
    if (musicStarted && musicEngine) {
      musicEngine.switchTrack(desiredTrack);
    }
    return true;
  }

  function setVolume(channel, value) {
    if (!VALID_CHANNELS.has(channel)) return;
    settings[channel] = clampUnit(Number(value), settings[channel]);
    applyGainValues();
    writeAudioSettings(settings, storage);
  }

  function toggleMute() {
    settings.muted = !settings.muted;
    applyGainValues();
    writeAudioSettings(settings, storage);
    return settings.muted;
  }

  function setPaused(nextPaused) {
    const flag = Boolean(nextPaused);
    if (paused === flag) return;
    paused = flag;
    refreshDucking();
  }

  function handleEvents(events, state) {
    if (state && typeof state.status === 'string' && state.status !== lastStatus) {
      lastStatus = state.status;
      refreshDucking();
    }
    if (state?.room) {
      const isBoss = Boolean(state.room.isBoss);
      desiredTrack = isBoss ? 'boss' : 'normal';
      desiredReverbKey = resolveReverbKeyForRoom(state.room.index ?? 1, isBoss);
    }

    if (ctx && state?.player?.pos) {
      updateAudioListener(ctx, state.player.pos);
    }

    if (!Array.isArray(events) || events.length === 0) {
      if (musicStarted && musicEngine && musicEngine.getActiveTrack() !== desiredTrack) {
        musicEngine.switchTrack(desiredTrack);
      }
      if (ctx && currentReverbKey !== desiredReverbKey) {
        applyReverbSpace(desiredReverbKey);
      }
      return;
    }

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'roomStarted') {
        const isBoss = Boolean(ev.isBoss || state?.room?.isBoss);
        desiredTrack = isBoss ? 'boss' : 'normal';
        desiredReverbKey = resolveReverbKeyForRoom(ev.index ?? state?.room?.index ?? 1, isBoss);
        musicStarted = true;
      } else if (ev.type === 'roomCleared') {
        lastStatus = state?.status ?? 'choosing';
      } else if (ev.type === 'upgradeChosen') {
        lastStatus = state?.status ?? 'playing';
      } else if (ev.type === 'lightOut') {
        lastStatus = 'lost';
      }
    }

    if (!ctx && !ensureGraph()) return;

    const playerPos = state?.player?.pos ?? null;
    updateAudioListener(ctx, playerPos);
    applyReverbSpace(desiredReverbKey);

    if (!musicStarted && state?.status === 'playing') {
      musicStarted = true;
    }
    if (musicStarted && musicEngine) {
      musicEngine.switchTrack(desiredTrack);
    }
    refreshDucking();

    if (settings.muted || settings.master <= 0 || settings.sfx <= 0 || ctx.state === 'closed') {
      return;
    }

    const nowMs = nowFn();

    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      const slotIndex = acquireSlot(e.type, nowMs);
      if (slotIndex === 0) continue;

      if (IMPACT_DUCK_EVENTS.has(e.type)) {
        triggerFullImpactDuck();
      }

      switch (e.type) {
        case 'attack':
          layeredSfx.attack(Boolean(e.followUp), playerPos);
          break;
        case 'dash':
          layeredSfx.dash(playerPos);
          break;
        case 'lightBurst':
          layeredSfx.lightBurst(playerPos);
          break;
        case 'lightBurstFailed':
          layeredSfx.lightBurstFailed(playerPos);
          break;
        case 'playerHit':
          layeredSfx.playerHit(playerPos);
          break;
        case 'enemyAttack':
          layeredSfx.enemyAttack(e.pos, playerPos);
          break;
        case 'enemyDamaged':
          layeredSfx.enemyDamaged(e.pos, playerPos, 1.0 / Math.sqrt(slotIndex));
          break;
        case 'enemyBlocked':
          layeredSfx.enemyBlocked(e.pos, playerPos);
          break;
        case 'enemyKilled':
          layeredSfx.enemyKilled(e.enemyType, e.pos, playerPos);
          break;
        case 'projectileFired':
          layeredSfx.projectileFired(e.owner, e.pos, playerPos);
          break;
        case 'fuseStarted':
          layeredSfx.fuseStarted(e.pos, playerPos);
          break;
        case 'explosion':
          layeredSfx.explosion(e.pos, playerPos);
          break;
        case 'roomStarted':
          if ((e.index ?? 1) > 1 || e.isBoss) {
            layeredSfx.roomTransition(Boolean(e.isBoss), playerPos);
          }
          break;
        case 'waveIncoming':
          layeredSfx.waveIncoming(playerPos);
          break;
        case 'waveStarted':
          if ((e.wave ?? 1) > 1) {
            layeredSfx.waveStarted(playerPos);
          }
          break;
        case 'roomCleared':
          layeredSfx.roomCleared(playerPos);
          break;
        case 'upgradeChosen':
          layeredSfx.upgradeChosen(playerPos);
          break;
        case 'lightRestored':
          layeredSfx.lightRestored(playerPos);
          break;
        case 'lightOut':
          layeredSfx.lightOut(playerPos);
          break;
        case 'runWon':
          layeredSfx.runWon(playerPos);
          break;
        case 'bossWindup':
          layeredSfx.bossWindup(e.pos, playerPos);
          break;
        case 'bossSlam':
          layeredSfx.bossSlam(e.pos, playerPos);
          break;
        case 'bossExposed':
          layeredSfx.bossExposed(e.pos, playerPos);
          break;
        case 'bossShieldRestored':
          layeredSfx.bossShieldRestored(e.pos, playerPos);
          break;
        case 'bossEnraged':
          layeredSfx.bossEnraged(e.pos, playerPos);
          break;
        case 'bossVolley':
          layeredSfx.bossVolley(e.pos, playerPos);
          break;
        case 'bossDefeated':
          layeredSfx.bossDefeated(playerPos);
          break;
        default:
          break;
      }
    }
  }

  function getSettings() {
    return { ...settings };
  }

  function isMuted() {
    return settings.muted;
  }

  function dispose() {
    if (musicEngine) {
      musicEngine.dispose();
      musicEngine = null;
    }
    if (ctx && typeof ctx.close === 'function') {
      Promise.resolve(ctx.close()).catch(() => {});
    }
    ctx = null;
  }

  return {
    handleEvents,
    setVolume,
    toggleMute,
    unlock,
    setPaused,
    getSettings,
    isMuted,
    dispose,
  };
}
