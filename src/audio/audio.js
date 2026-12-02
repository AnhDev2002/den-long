// Hệ thống âm thanh tổng tâm (T16): quản lý AudioContext duy nhất, 3 kênh GainNode ('master', 'music', 'sfx'),
// lưu âm lượng & trạng thái tắt tiếng vào localStorage ('den-long.audio.v1'),
// chống ồn khi đánh nhiều quái cùng lúc và điều phối nhạc nền + hiệu ứng âm thanh không gian theo sự kiện.
// Quy tắc bất biến: chỉ ĐỌC events và state, không bao giờ sửa state.

import { createSharedNoiseBuffers, computeSpatialMix, createSfxBank } from './synth-sfx.js';
import { createMusicEngine } from './music.js';
import { setPresentationAudioListener, clearPresentationAudioListener } from './transition-bridge.js';

export const AUDIO_STORAGE_KEY = 'den-long.audio.v1';

const DEFAULT_SETTINGS = Object.freeze({
  master: 0.85,
  music: 0.55,
  sfx: 0.85,
  muted: false,
});

const VALID_CHANNELS = new Set(['master', 'music', 'sfx']);

// Giới hạn số âm cùng loại được phép phát trong một cửa sổ thời gian ngắn (ms) để chống ồn/rè.
const RATE_LIMITS = Object.freeze({
  attack: { max: 2, windowMs: 45 },
  dash: { max: 2, windowMs: 60 },
  lightBurst: { max: 1, windowMs: 80 },
  lightBurstFailed: { max: 1, windowMs: 180 },
  playerHit: { max: 2, windowMs: 70 },
  enemyAttack: { max: 3, windowMs: 80 },
  enemyDamaged: { max: 4, windowMs: 50 },
  enemyBlocked: { max: 3, windowMs: 75 },
  enemyKilled: { max: 4, windowMs: 60 },
  projectileFired: { max: 4, windowMs: 65 },
  fuseStarted: { max: 3, windowMs: 80 },
  explosion: { max: 3, windowMs: 70 },
  bossVolley: { max: 2, windowMs: 100 },
  roomIntro: { max: 1, windowMs: 220 },
  cardOutro: { max: 1, windowMs: 220 },
  victoryChord: { max: 1, windowMs: 600 },
  defeat: { max: 1, windowMs: 600 },
  lobbyFlame: { max: 1, windowMs: 2500 },
});

function clampUnit(value, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, value));
}

/** Đọc cấu hình âm lượng & mute từ localStorage (an toàn tuyệt đối khi trình duyệt chặn storage). */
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

/** Ghi cấu hình âm lượng & mute xuống localStorage (bọc try/catch). */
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
 * Khởi tạo hệ thống âm thanh cho game.
 * @param {object} [options]
 * @param {Storage} [options.storage] Bộ nhớ tuỳ chọn (phục vụ unit test trong Node).
 * @param {() => BaseAudioContext} [options.createContext] Hàm tạo AudioContext tuỳ chọn (phục vụ unit test).
 * @param {() => number} [options.now] Đồng hồ mili-giây tuỳ chọn (mặc định performance.now).
 * @param {() => number} [options.rng] Hàm ngẫu nhiên cao độ ±5% (mặc định Math.random).
 */
export function createAudio(options = {}) {
  const storage = options.storage;
  const nowFn = options.now ?? (() => (globalThis.performance ? performance.now() : Date.now()));
  const rng = options.rng ?? Math.random;
  const settings = readAudioSettings(storage);

  /** @type {AudioContext | null} */
  let ctx = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let sfxBank = null;
  let musicEngine = null;

  // Trạng thái điều phối nhạc nền và chuyển cảnh (chỉ đọc state & presentation).
  let desiredTrack = 'normal'; // 'normal' | 'boss'
  let musicStarted = false;
  let paused = false;
  let lastStatus = 'playing';
  let lastStateRef = null;
  let lastPresentationPhase = null;
  let victoryChordScheduled = false;
  let defeatSfxPlayed = false;
  let menuBloomArmed = true;
  let lastUpgradeChosenMs = -1e9;
  let lastLanternOpenMs = -1e9;

  // Bộ nhớ dấu thời gian cho từng loại SFX để giới hạn số âm phát đồng thời.
  const recentStamps = Object.create(null);

  function syncRunReset(state) {
    if (state && state !== lastStateRef) {
      lastStateRef = state;
      lastPresentationPhase = null;
      victoryChordScheduled = false;
      defeatSfxPlayed = false;
    }
  }

  function canPlaySfx() {
    return Boolean(
      ctx &&
        sfxBank &&
        !settings.muted &&
        settings.master > 0 &&
        settings.sfx > 0 &&
        ctx.state !== 'closed',
    );
  }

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
    if (lastPresentationPhase === 'menu') {
      musicEngine.setDuckMode('menu');
    } else if (lastPresentationPhase === 'bossVictory' || lastStatus === 'won') {
      musicEngine.setDuckMode('victoryFade');
    } else if (lastStatus === 'lost') {
      musicEngine.setDuckMode('low');
    } else if (paused || lastStatus === 'choosing') {
      musicEngine.setDuckMode('ducked');
    } else {
      musicEngine.setDuckMode('full');
    }
  }

  /** Khởi tạo duy nhất 1 AudioContext cùng cây GainNode và bộ giải nén chống rè. */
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

    masterGain = ctx.createGain();
    musicGain = ctx.createGain();
    sfxGain = ctx.createGain();

    const effectiveMaster = settings.muted ? 0.0 : settings.master;
    masterGain.gain.setValueAtTime(effectiveMaster, ctx.currentTime);
    musicGain.gain.setValueAtTime(settings.music, ctx.currentTime);
    sfxGain.gain.setValueAtTime(settings.sfx, ctx.currentTime);

    // Bộ nén động nhẹ giúp gom nhiều tiếng nổ/chém cùng lúc không bao giờ vượt ngưỡng gây rè loa.
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-8, ctx.currentTime);
      compressor.knee.setValueAtTime(12, ctx.currentTime);
      compressor.ratio.setValueAtTime(4, ctx.currentTime);
      compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);

      musicGain.connect(compressor);
      sfxGain.connect(compressor);
      compressor.connect(masterGain);
    } else {
      musicGain.connect(masterGain);
      sfxGain.connect(masterGain);
    }
    masterGain.connect(ctx.destination);

    const noise = createSharedNoiseBuffers(ctx);
    sfxBank = createSfxBank(ctx, sfxGain, noise, rng);
    musicEngine = createMusicEngine(ctx, musicGain, noise);
    refreshDucking();
    return true;
  }

  /** Kiểm tra hạn mức chống ồn cho từng loại event (ví dụ enemyDamaged tối đa 4 lần trong 50ms). */
  function acquireSlot(type, nowMs) {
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

  /**
   * Mở khoá AudioContext ở thao tác đầu tiên của người chơi (click / phím).
   * An toàn khi gọi lặp lại nhiều lần.
   */
  function unlock() {
    if (!ensureGraph()) return false;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      Promise.resolve(ctx.resume())
        .then(() => {
          if (musicStarted && musicEngine) {
            musicEngine.switchTrack(desiredTrack);
            refreshDucking();
            musicEngine.tickScheduler();
          }
        })
        .catch(() => {});
    }
    if (musicStarted && musicEngine) {
      musicEngine.switchTrack(desiredTrack);
      refreshDucking();
    }
    return true;
  }

  /**
   * Đặt âm lượng cho kênh 'master', 'music' hoặc 'sfx' trong khoảng [0, 1] và lưu localStorage.
   * @param {'master' | 'music' | 'sfx'} channel
   * @param {number} value
   */
  function setVolume(channel, value) {
    if (!VALID_CHANNELS.has(channel)) return;
    settings[channel] = clampUnit(Number(value), settings[channel]);
    applyGainValues();
    writeAudioSettings(settings, storage);
  }

  /**
   * Bật/tắt tiếng toàn cục (phím M), lưu vào localStorage và trả về trạng thái muted mới.
   * @returns {boolean}
   */
  function toggleMute() {
    settings.muted = !settings.muted;
    applyGainValues();
    writeAudioSettings(settings, storage);
    return settings.muted;
  }

  /** Báo trạng thái tạm dừng (KeyP / khu trại) để hạ nhỏ nhạc nền mượt mà. */
  function setPaused(nextPaused) {
    const flag = Boolean(nextPaused);
    if (paused === flag) return;
    paused = flag;
    refreshDucking();
  }

  /**
   * Đồng bộ âm thanh chuyển cảnh theo presentation = { phase, progress } (không sửa state, không cấp phát).
   * Tự động được renderer gọi qua transition-bridge hoặc do main.js gọi trực tiếp.
   * @param {object} [state]
   * @param {{ phase: string | null, progress: number } | null} [presentation]
   */
  function update(state, presentation = null) {
    syncRunReset(state);
    const phase = presentation?.phase ?? null;
    const progress = Number.isFinite(presentation?.progress) ? presentation.progress : 0;

    if (phase === 'menu') {
      // Ở sảnh chính luôn dùng bản nhạc phòng thường dịu nhẹ, bất kể lượt trước dừng ở phòng Boss hay thua/thắng.
      desiredTrack = 'normal';
      musicStarted = true;
    } else {
      if (state && typeof state.status === 'string' && state.status !== lastStatus) {
        lastStatus = state.status;
        refreshDucking();
      }
      if (state?.room) {
        desiredTrack = state.room.isBoss ? 'boss' : 'normal';
      }
    }

    const prevPhase = lastPresentationPhase;
    const phaseChanged = phase !== lastPresentationPhase;
    if (phaseChanged) {
      lastPresentationPhase = phase;
      if (phase === 'menu') {
        menuBloomArmed = true;
      } else if (phase === 'defeat') {
        lastStatus = 'lost';
      } else if (state && typeof state.status === 'string') {
        lastStatus = state.status;
      }
      if (musicStarted && musicEngine) {
        musicEngine.switchTrack(desiredTrack);
      }
      refreshDucking();
    } else if (phase === 'menu' && musicEngine && musicEngine.getActiveTrack() !== 'normal') {
      musicEngine.switchTrack('normal');
      refreshDucking();
    }

    if (phase === 'menu') {
      const cycle = Number.isFinite(presentation?.cycle) ? presentation.cycle : 0;
      if (cycle < 0.35) {
        menuBloomArmed = true;
      } else if (menuBloomArmed && cycle >= 0.45 && cycle <= 0.58) {
        menuBloomArmed = false;
        if (ctx && ctx.state === 'running' && canPlaySfx() && acquireSlot('lobbyFlame', nowFn()) > 0) {
          sfxBank.lobbyFlameBloom();
        }
      }
      return;
    }

    if (
      phase !== 'roomIntro' &&
      phase !== 'cardOutro' &&
      phase !== 'bossVictory' &&
      phase !== 'defeat'
    ) {
      return;
    }

    if (!ctx && !ensureGraph()) return;
    if (!canPlaySfx()) return;

    const nowMs = nowFn();

    if (phaseChanged) {
      if (phase === 'roomIntro') {
        if (prevPhase !== 'gameIntro' && acquireSlot('roomIntro', nowMs) > 0) {
          const delaySec = nowMs - lastUpgradeChosenMs < 140 ? 0.14 : 0;
          lastLanternOpenMs = nowMs;
          sfxBank.lanternOpen(delaySec);
        }
      } else if (phase === 'cardOutro') {
        if (acquireSlot('cardOutro', nowMs) > 0) {
          const delaySec = nowMs - lastUpgradeChosenMs < 140 ? 0.14 : 0;
          sfxBank.lanternClose(delaySec);
        }
      } else if (phase === 'defeat') {
        if (!defeatSfxPlayed && acquireSlot('defeat', nowMs) > 0) {
          defeatSfxPlayed = true;
          sfxBank.wickExtinguish();
        }
      }
    }

    // Khi 'bossVictory' chạy độc lập chưa có sự kiện 'runWon': ngân hợp âm sáng ngắn lúc ánh sáng toả khắp đại điện.
    if (phase === 'bossVictory' && !victoryChordScheduled && progress >= 0.42) {
      if (acquireSlot('victoryChord', nowMs) > 0) {
        victoryChordScheduled = true;
        sfxBank.victoryChord(0);
      }
    }
  }

  /**
   * Phát hiệu ứng âm thanh và điều phối nhạc nền theo danh sách sự kiện từ stepGame.
   * Tuyệt đối chỉ ĐỌC events và state, không sửa bất kỳ trường nào.
   * @param {Array<object>} events
   * @param {object} [state]
   * @param {{ phase: string | null, progress: number } | null} [presentation]
   */
  function handleEvents(events, state, presentation) {
    syncRunReset(state);
    if (presentation !== undefined) {
      update(state, presentation);
    }

    if (state && typeof state.status === 'string' && state.status !== lastStatus) {
      lastStatus = state.status;
      refreshDucking();
    }
    if (state?.room) {
      desiredTrack = state.room.isBoss ? 'boss' : 'normal';
    }

    if (!Array.isArray(events) || events.length === 0) {
      if (musicStarted && musicEngine && musicEngine.getActiveTrack() !== desiredTrack) {
        musicEngine.switchTrack(desiredTrack);
      }
      return;
    }

    let hasRoomCleared = false;
    let hasBossDefeated = false;
    let hasRunWon = false;
    let hasUpgradeChosen = false;

    // Kiểm tra sự kiện chuyển phòng trước cả khi context chưa mở để nhớ đúng bản nhạc cần phát.
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'roomStarted') {
        desiredTrack = ev.isBoss || state?.room?.isBoss ? 'boss' : 'normal';
        musicStarted = true;
        victoryChordScheduled = false;
        defeatSfxPlayed = false;
      } else if (ev.type === 'roomCleared') {
        hasRoomCleared = true;
        lastStatus = state?.status ?? 'choosing';
      } else if (ev.type === 'upgradeChosen') {
        hasUpgradeChosen = true;
        lastStatus = state?.status ?? 'playing';
      } else if (ev.type === 'lightOut') {
        lastStatus = 'lost';
      } else if (ev.type === 'bossDefeated') {
        hasBossDefeated = true;
      } else if (ev.type === 'runWon') {
        hasRunWon = true;
      }
    }

    if (!ctx && !ensureGraph()) return;

    if (!musicStarted && state?.status === 'playing') {
      musicStarted = true;
    }
    if (musicStarted && musicEngine) {
      musicEngine.switchTrack(desiredTrack);
    }
    refreshDucking();

    // Khi đang mute hoàn toàn hoặc context đã đóng thì không sinh thêm node SFX.
    if (!canPlaySfx()) {
      return;
    }

    const listenerPos = state?.player?.pos ?? null;
    const nowMs = nowFn();

    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      const slotIndex = acquireSlot(e.type, nowMs);
      if (slotIndex === 0) continue;

      switch (e.type) {
        case 'attack':
          sfxBank.attack(Boolean(e.followUp));
          break;
        case 'dash':
          sfxBank.dash();
          break;
        case 'lightBurst':
          sfxBank.lightBurst();
          break;
        case 'lightBurstFailed':
          sfxBank.lightBurstFailed();
          break;
        case 'playerHit':
          sfxBank.playerHit();
          break;
        case 'enemyAttack':
          sfxBank.enemyAttack(computeSpatialMix(e.pos, listenerPos));
          break;
        case 'enemyDamaged':
          sfxBank.enemyDamaged(computeSpatialMix(e.pos, listenerPos), 1.0 / Math.sqrt(slotIndex));
          break;
        case 'enemyBlocked':
          sfxBank.enemyBlocked(computeSpatialMix(e.pos, listenerPos));
          break;
        case 'enemyKilled':
          if (e.enemyType === 'boss' && hasBossDefeated) break;
          sfxBank.enemyKilled(e.enemyType, computeSpatialMix(e.pos, listenerPos));
          break;
        case 'projectileFired':
          sfxBank.projectileFired(e.owner, computeSpatialMix(e.pos, listenerPos));
          break;
        case 'fuseStarted':
          sfxBank.fuseStarted(computeSpatialMix(e.pos, listenerPos));
          break;
        case 'explosion':
          sfxBank.explosion(computeSpatialMix(e.pos, listenerPos));
          break;
        case 'roomStarted':
          if ((e.index ?? 1) > 1 || e.isBoss) {
            // Tránh đè tiếng cửa đá phòng thường lên tiếng mở đèn nhẹ của 'roomIntro' / chọn thẻ.
            if (
              e.isBoss ||
              (lastPresentationPhase !== 'roomIntro' &&
                !hasUpgradeChosen &&
                nowMs - lastLanternOpenMs > 250)
            ) {
              sfxBank.roomTransition(Boolean(e.isBoss));
            }
          }
          break;
        case 'waveIncoming':
          sfxBank.waveIncoming();
          break;
        case 'waveStarted':
          if ((e.wave ?? 1) > 1) {
            sfxBank.waveStarted();
          }
          break;
        case 'roomCleared':
          // Dời 0,12s qua nhịp khựng hình 0,10s đầu pha 'roomClear' để chuông vang đúng lúc đốm lửa bay về đèn.
          sfxBank.roomCleared(0.12);
          break;
        case 'upgradeChosen':
          lastUpgradeChosenMs = nowMs;
          sfxBank.upgradeChosen();
          break;
        case 'lightRestored':
          // Không phát chồng lên hợp âm 'roomCleared' hoặc cảnh thắng trận 'runWon'.
          if (!hasRoomCleared && !hasBossDefeated && !hasRunWon) {
            sfxBank.lightRestored();
          }
          break;
        case 'lightOut':
          if (!defeatSfxPlayed) {
            defeatSfxPlayed = true;
            sfxBank.wickExtinguish();
          }
          break;
        case 'runWon':
          if (!victoryChordScheduled) {
            victoryChordScheduled = true;
            // Đợi nhạc trận Boss và tiếng lõi tối tan rã lắng xuống (~1,05s) rồi mới ngân 1 hợp âm sáng ngắn.
            const chordDelay =
              hasBossDefeated ||
              state?.status === 'won' ||
              lastPresentationPhase === 'bossVictory'
                ? 1.05
                : 0;
            sfxBank.victoryChord(chordDelay);
          }
          break;
        case 'bossWindup':
          sfxBank.bossWindup(computeSpatialMix(e.pos, listenerPos));
          break;
        case 'bossSlam':
          sfxBank.bossSlam(computeSpatialMix(e.pos, listenerPos));
          break;
        case 'bossExposed':
          sfxBank.bossExposed(computeSpatialMix(e.pos, listenerPos));
          break;
        case 'bossShieldRestored':
          sfxBank.bossShieldRestored(computeSpatialMix(e.pos, listenerPos));
          break;
        case 'bossEnraged':
          sfxBank.bossEnraged(computeSpatialMix(e.pos, listenerPos));
          break;
        case 'bossVolley':
          sfxBank.bossVolley(computeSpatialMix(e.pos, listenerPos));
          break;
        case 'bossDefeated':
          sfxBank.bossDefeated();
          break;
        default:
          break;
      }
    }
  }

  /** Đọc bản sao cấu hình hiện hành (phục vụ giao diện thanh âm lượng của Codex và kiểm thử). */
  function getSettings() {
    return { ...settings };
  }

  function isMuted() {
    return settings.muted;
  }

  function dispose() {
    clearPresentationAudioListener(update);
    if (musicEngine) {
      musicEngine.dispose();
      musicEngine = null;
    }
    if (ctx && typeof ctx.close === 'function') {
      Promise.resolve(ctx.close()).catch(() => {});
    }
    ctx = null;
  }

  setPresentationAudioListener(update);

  return {
    handleEvents,
    update,
    setVolume,
    toggleMute,
    unlock,
    setPaused,
    getSettings,
    isMuted,
    dispose,
  };
}
