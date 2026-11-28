// Khai báo tĩnh toàn bộ URL file âm thanh .ogg (Vite tự đóng gói đúng base '/den-long/' khi build)
// và bộ tải trước bất đồng bộ (fetch lúc vào menu -> decodeAudioData ngay khi có AudioContext).
// Nếu bất kỳ file nào thiếu hoặc lỗi mạng, đánh dấu thiếu nhẹ nhàng để hệ thống tự rơi về âm tổng hợp.

export const AUDIO_ASSET_URLS = Object.freeze({
  // Nhạc nền stereo lặp liền mạch
  music_normal: new URL('../../assets/audio/music/normal_cavern.ogg', import.meta.url).href,
  music_boss: new URL('../../assets/audio/music/boss_drums.ogg', import.meta.url).href,

  // Hỏa Trảm: 4 biến thể chạm vung + 4 biến thể thân lửa
  attack_swing_1: new URL('../../assets/audio/sfx/attack_swing_1.ogg', import.meta.url).href,
  attack_swing_2: new URL('../../assets/audio/sfx/attack_swing_2.ogg', import.meta.url).href,
  attack_swing_3: new URL('../../assets/audio/sfx/attack_swing_3.ogg', import.meta.url).href,
  attack_swing_4: new URL('../../assets/audio/sfx/attack_swing_4.ogg', import.meta.url).href,
  fire_whoosh_1: new URL('../../assets/audio/sfx/fire_whoosh_1.ogg', import.meta.url).href,
  fire_whoosh_2: new URL('../../assets/audio/sfx/fire_whoosh_2.ogg', import.meta.url).href,
  fire_whoosh_3: new URL('../../assets/audio/sfx/fire_whoosh_3.ogg', import.meta.url).href,
  fire_whoosh_4: new URL('../../assets/audio/sfx/fire_whoosh_4.ogg', import.meta.url).href,

  // Ảnh Bộ: 4 biến thể lướt gió/áo choàng
  dash_1: new URL('../../assets/audio/sfx/dash_1.ogg', import.meta.url).href,
  dash_2: new URL('../../assets/audio/sfx/dash_2.ogg', import.meta.url).href,
  dash_3: new URL('../../assets/audio/sfx/dash_3.ogg', import.meta.url).href,
  dash_4: new URL('../../assets/audio/sfx/dash_4.ogg', import.meta.url).href,

  // Quái trúng đòn: 4 biến thể chạm thịt/giáp
  hit_flesh_1: new URL('../../assets/audio/sfx/hit_flesh_1.ogg', import.meta.url).href,
  hit_flesh_2: new URL('../../assets/audio/sfx/hit_flesh_2.ogg', import.meta.url).href,
  hit_flesh_3: new URL('../../assets/audio/sfx/hit_flesh_3.ogg', import.meta.url).href,
  hit_flesh_4: new URL('../../assets/audio/sfx/hit_flesh_4.ogg', import.meta.url).href,

  // Quái chết & vỡ Ám Trụ
  enemy_die_1: new URL('../../assets/audio/sfx/enemy_die_1.ogg', import.meta.url).href,
  enemy_die_2: new URL('../../assets/audio/sfx/enemy_die_2.ogg', import.meta.url).href,
  enemy_die_3: new URL('../../assets/audio/sfx/enemy_die_3.ogg', import.meta.url).href,
  enemy_die_4: new URL('../../assets/audio/sfx/enemy_die_4.ogg', import.meta.url).href,
  rock_break_1: new URL('../../assets/audio/sfx/rock_break_1.ogg', import.meta.url).href,
  rock_break_2: new URL('../../assets/audio/sfx/rock_break_2.ogg', import.meta.url).href,
  rock_break_3: new URL('../../assets/audio/sfx/rock_break_3.ogg', import.meta.url).href,

  // Người chơi trúng đòn & rung lồng đèn
  player_hit_1: new URL('../../assets/audio/sfx/player_hit_1.ogg', import.meta.url).href,
  player_hit_2: new URL('../../assets/audio/sfx/player_hit_2.ogg', import.meta.url).href,
  player_hit_3: new URL('../../assets/audio/sfx/player_hit_3.ogg', import.meta.url).href,
  player_hit_4: new URL('../../assets/audio/sfx/player_hit_4.ogg', import.meta.url).href,
  lantern_clatter_1: new URL('../../assets/audio/sfx/lantern_clatter_1.ogg', import.meta.url).href,
  lantern_clatter_2: new URL('../../assets/audio/sfx/lantern_clatter_2.ogg', import.meta.url).href,

  // Đòn nặng, khiên, đạn, Boss & sự kiện phòng
  burst_magic: new URL('../../assets/audio/sfx/burst_magic.ogg', import.meta.url).href,
  explosion_blast_1: new URL('../../assets/audio/sfx/explosion_blast_1.ogg', import.meta.url).href,
  explosion_blast_2: new URL('../../assets/audio/sfx/explosion_blast_2.ogg', import.meta.url).href,
  stone_impact_heavy: new URL('../../assets/audio/sfx/stone_impact_heavy.ogg', import.meta.url).href,
  metal_chime: new URL('../../assets/audio/sfx/metal_chime.ogg', import.meta.url).href,
  shield_clang_1: new URL('../../assets/audio/sfx/shield_clang_1.ogg', import.meta.url).href,
  shield_clang_2: new URL('../../assets/audio/sfx/shield_clang_2.ogg', import.meta.url).href,
  crystal_shatter: new URL('../../assets/audio/sfx/crystal_shatter.ogg', import.meta.url).href,
  crawler_bite_1: new URL('../../assets/audio/sfx/crawler_bite_1.ogg', import.meta.url).href,
  crawler_bite_2: new URL('../../assets/audio/sfx/crawler_bite_2.ogg', import.meta.url).href,
  spitter_shot: new URL('../../assets/audio/sfx/spitter_shot.ogg', import.meta.url).href,
  fuse_hiss: new URL('../../assets/audio/sfx/fuse_hiss.ogg', import.meta.url).href,
  boss_growl_windup: new URL('../../assets/audio/sfx/boss_growl_windup.ogg', import.meta.url).href,
  boss_roar_enrage: new URL('../../assets/audio/sfx/boss_roar_enrage.ogg', import.meta.url).href,
  boss_death_roar: new URL('../../assets/audio/sfx/boss_death_roar.ogg', import.meta.url).href,
  stone_door: new URL('../../assets/audio/sfx/stone_door.ogg', import.meta.url).href,
  ui_relic: new URL('../../assets/audio/sfx/ui_relic.ogg', import.meta.url).href,
});

/**
 * Bộ quản lý tải trước và giải mã AudioBuffer an toàn:
 * - Tự động fetch ArrayBuffer ngay khi khởi tạo ở màn hình menu (nếu có fetch).
 * - Giải mã bằng ctx.decodeAudioData ngay khi có AudioContext.
 * - Không bao giờ ném lỗi ra ngoài nếu file thiếu/hỏng (trả null để bộ phát tự rơi về âm tổng hợp).
 */
export function createAudioAssetBank(options = {}) {
  const urls = options.assetUrls ?? AUDIO_ASSET_URLS;
  const fetchFn =
    options.fetchImpl !== undefined
      ? options.fetchImpl
      : typeof globalThis.fetch === 'function' && globalThis.window
        ? globalThis.fetch.bind(globalThis)
        : null;

  /** @type {Map<string, ArrayBuffer>} */
  const rawBytes = new Map();
  /** @type {Map<string, AudioBuffer>} */
  const decoded = new Map();
  /** @type {Set<string>} */
  const failed = new Set();
  /** @type {Map<string, Promise<ArrayBuffer | null>>} */
  const inFlightFetch = new Map();
  /** @type {Map<string, Promise<AudioBuffer | null>>} */
  const inFlightDecode = new Map();

  let boundCtx = null;
  const readyListeners = [];

  function notifyBufferReady(key, buffer) {
    for (let i = 0; i < readyListeners.length; i++) {
      try {
        readyListeners[i](key, buffer);
      } catch {
        // Bỏ qua lỗi callback ngoài.
      }
    }
  }

  function fetchOne(key) {
    if (rawBytes.has(key)) return Promise.resolve(rawBytes.get(key));
    if (failed.has(key) || !fetchFn || !urls[key]) return Promise.resolve(null);
    if (inFlightFetch.has(key)) return inFlightFetch.get(key);

    const p = Promise.resolve()
      .then(() => fetchFn(urls[key]))
      .then((res) => {
        if (!res || !res.ok) throw new Error(`HTTP ${res?.status ?? 0}`);
        return res.arrayBuffer();
      })
      .then((ab) => {
        if (!ab || ab.byteLength === 0) throw new Error('Empty audio file');
        rawBytes.set(key, ab);
        inFlightFetch.delete(key);
        if (boundCtx) {
          decodeOne(boundCtx, key);
        }
        return ab;
      })
      .catch(() => {
        failed.add(key);
        inFlightFetch.delete(key);
        return null;
      });

    inFlightFetch.set(key, p);
    return p;
  }

  function decodeOne(ctx, key) {
    if (decoded.has(key)) return Promise.resolve(decoded.get(key));
    if (failed.has(key) || !ctx || typeof ctx.decodeAudioData !== 'function') {
      return Promise.resolve(null);
    }
    if (inFlightDecode.has(key)) return inFlightDecode.get(key);

    const p = fetchOne(key)
      .then((ab) => {
        if (!ab) return null;
        // Sao chép ArrayBuffer để tránh bị detach nếu cần decode lại.
        const copy = ab.slice(0);
        return ctx.decodeAudioData(copy);
      })
      .then((audioBuf) => {
        inFlightDecode.delete(key);
        if (!audioBuf) {
          failed.add(key);
          return null;
        }
        decoded.set(key, audioBuf);
        notifyBufferReady(key, audioBuf);
        return audioBuf;
      })
      .catch(() => {
        failed.add(key);
        inFlightDecode.delete(key);
        return null;
      });

    inFlightDecode.set(key, p);
    return p;
  }

  /** Bắt đầu tải trước toàn bộ file ngay lúc vào menu. */
  function preloadAll() {
    if (!fetchFn) return Promise.resolve();
    const keys = Object.keys(urls);
    return Promise.all(keys.map((k) => fetchOne(k))).then(() => undefined);
  }

  /** Gắn AudioContext để giải mã toàn bộ dữ liệu đã tải và đang tải. */
  function attachContext(ctx) {
    boundCtx = ctx;
    const keys = Object.keys(urls);
    return Promise.all(keys.map((k) => decodeOne(ctx, k))).then(() => undefined);
  }

  /** Lấy ngay AudioBuffer đã giải mã (hoặc null nếu chưa sẵn sàng / thiếu file). */
  function get(key) {
    return decoded.get(key) ?? null;
  }

  function hasFailed(key) {
    return failed.has(key);
  }

  function onBufferDecoded(fn) {
    readyListeners.push(fn);
  }

  // Tự động kích hoạt tải trước ở nền ngay khi module khởi tạo trên trình duyệt.
  if (options.autoPreload !== false) {
    preloadAll();
  }

  return {
    preloadAll,
    attachContext,
    get,
    hasFailed,
    onBufferDecoded,
  };
}
