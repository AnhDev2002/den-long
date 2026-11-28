import test from 'node:test';
import assert from 'node:assert/strict';
import { AUDIO_STORAGE_KEY, createAudio, readAudioSettings } from '../../src/audio/audio.js';
import { computeSpatialMix } from '../../src/audio/synth-sfx.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
  };
}

function createMockAudioContext() {
  const created = {
    oscillators: [],
    bufferSources: [],
    gains: [],
    panners: [],
    resumeCalls: 0,
  };

  function makeParam(initial = 0) {
    const param = {
      value: initial,
      targets: [],
      ramps: [],
      setValueAtTime(v) {
        param.value = v;
      },
      linearRampToValueAtTime(v, t) {
        param.value = v;
        param.ramps.push({ type: 'linear', v, t });
      },
      exponentialRampToValueAtTime(v, t) {
        param.value = v;
        param.ramps.push({ type: 'exp', v, t });
      },
      setTargetAtTime(v, t, tc) {
        param.value = v;
        param.targets.push({ v, t, tc });
      },
      cancelScheduledValues() {},
    };
    return param;
  }

  function makeNode(kind) {
    return {
      kind,
      connected: 0,
      disconnected: 0,
      connect() {
        this.connected++;
      },
      disconnect() {
        this.disconnected++;
      },
    };
  }

  const ctx = {
    state: 'suspended',
    sampleRate: 22050,
    currentTime: 0,
    destination: makeNode('destination'),
    created,
    resume() {
      created.resumeCalls++;
      ctx.state = 'running';
      return Promise.resolve();
    },
    close() {
      ctx.state = 'closed';
      return Promise.resolve();
    },
    createBuffer(_channels, length, sampleRate) {
      const arr = new Float32Array(length);
      return {
        duration: length / sampleRate,
        getChannelData() {
          return arr;
        },
      };
    },
    createGain() {
      const g = { ...makeNode('gain'), gain: makeParam(1) };
      created.gains.push(g);
      return g;
    },
    createStereoPanner() {
      const p = { ...makeNode('panner'), pan: makeParam(0) };
      created.panners.push(p);
      return p;
    },
    createBiquadFilter() {
      return {
        ...makeNode('filter'),
        type: 'lowpass',
        frequency: makeParam(440),
        Q: makeParam(1),
      };
    },
    createDynamicsCompressor() {
      return {
        ...makeNode('compressor'),
        threshold: makeParam(-10),
        knee: makeParam(12),
        ratio: makeParam(4),
        attack: makeParam(0.004),
        release: makeParam(0.14),
      };
    },
    createOscillator() {
      const o = {
        ...makeNode('osc'),
        type: 'sine',
        frequency: makeParam(440),
        onended: null,
        start() {},
        stop() {},
      };
      created.oscillators.push(o);
      return o;
    },
    createBufferSource() {
      const s = {
        ...makeNode('bufSrc'),
        buffer: null,
        loop: false,
        playbackRate: makeParam(1),
        onended: null,
        start() {},
        stop() {},
      };
      created.bufferSources.push(s);
      return s;
    },
  };

  return ctx;
}

test('lưu và khôi phục âm lượng 3 kênh cùng trạng thái mute trong localStorage', () => {
  const storage = createMemoryStorage();
  let contextCount = 0;
  let lastCtx = null;

  const audio1 = createAudio({
    storage,
    createContext: () => {
      contextCount++;
      lastCtx = createMockAudioContext();
      return lastCtx;
    },
  });

  audio1.unlock();
  audio1.unlock();
  assert.equal(contextCount, 1, 'không được tạo AudioContext mới mỗi lần gọi');
  assert.equal(lastCtx.created.resumeCalls, 1);

  audio1.setVolume('master', 0.6);
  audio1.setVolume('music', 0.35);
  audio1.setVolume('sfx', 1.5); // tự kẹp về 1
  const muted = audio1.toggleMute();
  assert.equal(muted, true);

  const rawSaved = JSON.parse(storage.getItem(AUDIO_STORAGE_KEY));
  assert.deepEqual(rawSaved, { master: 0.6, music: 0.35, sfx: 1, muted: true });

  // Tải lại trang: khởi tạo instance mới từ cùng storage phải nhớ mute và âm lượng.
  const audio2 = createAudio({ storage, createContext: () => createMockAudioContext() });
  assert.equal(audio2.isMuted(), true);
  assert.deepEqual(audio2.getSettings(), { master: 0.6, music: 0.35, sfx: 1, muted: true });
  audio1.dispose();
  audio2.dispose();
});

test('chịu được localStorage bị chặn hoặc chứa dữ liệu hỏng mà không ném lỗi', () => {
  const brokenStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  const settings = readAudioSettings(brokenStorage);
  assert.equal(settings.muted, false);
  assert.ok(settings.master > 0);

  const audio = createAudio({ storage: brokenStorage, createContext: () => createMockAudioContext() });
  assert.doesNotThrow(() => {
    audio.setVolume('sfx', 0.4);
    audio.toggleMute();
  });
  audio.dispose();
});

test('định vị âm thanh không gian theo góc camera chéo 45 độ: lệch trái/phải và nhỏ dần khi ở xa', () => {
  const listener = { x: 0, z: 0 };
  // Sang phải màn hình ứng với (+x, -z)
  const rightSound = computeSpatialMix({ x: 5, z: -5 }, listener);
  // Sang trái màn hình ứng với (-x, +z)
  const leftSound = computeSpatialMix({ x: -5, z: 5 }, listener);
  const nearSound = computeSpatialMix({ x: 0.5, z: 0.5 }, listener);
  const farSound = computeSpatialMix({ x: 12, z: 12 }, listener);

  assert.ok(rightSound.pan > 0.4, 'quái bên phải màn hình phải lệch sang loa phải');
  assert.ok(leftSound.pan < -0.4, 'quái bên trái màn hình phải lệch sang loa trái');
  assert.ok(farSound.gain < nearSound.gain, 'âm ở xa phải nhỏ hơn âm ở gần');
  assert.ok(farSound.gain >= 0.12, 'âm ở rìa phòng tối vẫn nghe được tín hiệu báo trước');
});

test('chống ồn: giới hạn tối đa 4 âm enemyDamaged trong cửa sổ 50 ms và tự ngắt kết nối node sau khi phát', (t) => {
  let clockMs = 1000;
  const mockCtx = createMockAudioContext();
  const audio = createAudio({
    storage: createMemoryStorage(),
    createContext: () => mockCtx,
    now: () => clockMs,
  });
  t.after(() => audio.dispose());

  audio.unlock();
  const state = Object.freeze({
    status: 'playing',
    room: Object.freeze({ index: 1, isBoss: false }),
    player: Object.freeze({ pos: Object.freeze({ x: 0, z: 0 }) }),
  });
  // Khởi động sẵn nhạc nền trước khi đếm số oscillator riêng của SFX enemyDamaged.
  audio.handleEvents([{ type: 'roomStarted', index: 1, isBoss: false }], state);
  const baseOscCount = mockCtx.created.oscillators.length;

  // 10 quái trúng đòn trong cùng 1 bước (0 ms): chỉ được phát tối đa 4 tiếng.
  const burstHits = Array.from({ length: 10 }, (_, i) => ({
    type: 'enemyDamaged',
    id: i + 1,
    pos: { x: 2, z: -2 },
    damage: 10,
  }));

  audio.handleEvents(burstHits, state);
  const spawnedOscFirstBatch = mockCtx.created.oscillators.length - baseOscCount;
  assert.equal(spawnedOscFirstBatch, 4, 'mỗi enemyDamaged tạo 1 osc, tối đa 4 lần trong 50 ms');

  // Sau 60 ms cửa sổ trượt qua, phát tiếp được bình thường.
  clockMs += 60;
  audio.handleEvents([{ type: 'enemyDamaged', id: 99, pos: { x: 1, z: 0 }, damage: 10 }], state);
  assert.equal(mockCtx.created.oscillators.length - baseOscCount, 5);

  // Mô phỏng kết thúc phát (onended) -> mọi node phụ trợ được disconnect gọn gàng.
  const sampleOsc = mockCtx.created.oscillators[baseOscCount];
  assert.equal(typeof sampleOsc.onended, 'function');
  sampleOsc.onended();
  assert.ok(sampleOsc.disconnected >= 1);

  audio.dispose();
});

test('phát đủ mọi sự kiện gameplay, đổi nhạc phòng boss, hạ nhạc khi choosing/paused và không sửa state', () => {
  const mockCtx = createMockAudioContext();
  const audio = createAudio({
    storage: createMemoryStorage(),
    createContext: () => mockCtx,
    now: () => 5000,
  });
  audio.unlock();

  // Cấu trúc GainNode khi khởi tạo: [0]=master, [1]=music, [2]=sfx, [3]=duckGain, [4]=normalGain, [5]=bossGain
  const duckGain = mockCtx.created.gains[3];
  const normalTrackGain = mockCtx.created.gains[4];
  const bossTrackGain = mockCtx.created.gains[5];

  const state = {
    status: 'playing',
    room: { index: 1, isBoss: false },
    player: { pos: { x: 0, z: 0 } },
  };
  const snapshot = JSON.stringify(state);

  const allEvents = [
    { type: 'roomStarted', index: 1, isBoss: false, enemyCount: 3, totalWaves: 4 },
    { type: 'attack', origin: { x: 0, z: 0 }, facing: 0, range: 1.8, arcDegrees: 110, damage: 10 },
    { type: 'attack', origin: { x: 0, z: 0 }, facing: 0, range: 1.8, arcDegrees: 110, damage: 10, followUp: true },
    { type: 'dash', pos: { x: 0, z: 0 }, dir: { x: 1, z: 0 } },
    { type: 'lightBurst', pos: { x: 0, z: 0 }, radius: 5, damage: 25 },
    { type: 'lightBurstFailed' },
    { type: 'playerHit', damage: 4, source: 'crawler', pos: { x: 0, z: 0 } },
    { type: 'enemyAttack', id: 1, pos: { x: 2, z: -1 }, facing: 0 },
    { type: 'enemyBlocked', id: 2, pos: { x: -3, z: 2 } },
    { type: 'enemyKilled', id: 3, enemyType: 'crawler', pos: { x: 3, z: -2 } },
    { type: 'enemyKilled', id: 4, enemyType: 'pillar', pos: { x: 4, z: 4 } },
    { type: 'projectileFired', owner: 'player', pos: { x: 0, z: 0 } },
    { type: 'projectileFired', owner: 'enemy', pos: { x: -4, z: 3 } },
    { type: 'fuseStarted', id: 5, pos: { x: 2, z: 2 } },
    { type: 'explosion', id: 5, pos: { x: 2, z: 2 }, radius: 2.2 },
    { type: 'waveIncoming', room: 1, wave: 2, totalWaves: 4, delay: 1.5 },
    { type: 'waveStarted', room: 1, wave: 2, totalWaves: 4, enemyCount: 4 },
    { type: 'lightRestored', amount: 20 },
  ];

  audio.handleEvents(allEvents, state);
  assert.equal(JSON.stringify(state), snapshot, 'audio tuyệt đối không được sửa state');
  assert.equal(normalTrackGain.gain.value, 1);
  assert.equal(bossTrackGain.gain.value, 0);

  // Sang trạng thái chọn nâng cấp -> nhạc nhỏ lại.
  state.status = 'choosing';
  audio.handleEvents([{ type: 'roomCleared', index: 1 }], state);
  assert.ok(duckGain.gain.value < 0.5, 'nhạc phải nhỏ lại khi đang chọn thẻ nâng cấp');

  // Chọn nâng cấp và vào phòng Boss -> nhạc trở lại mức thường và crossfade sang bản Boss.
  state.status = 'playing';
  state.room = { index: 5, isBoss: true };
  audio.handleEvents(
    [
      { type: 'upgradeChosen', id: 'sharp-flame' },
      { type: 'roomStarted', index: 5, isBoss: true, enemyCount: 1, totalWaves: 1 },
      { type: 'bossWindup', id: 10, pos: { x: 0, z: -4 }, radius: 2.6, duration: 0.8 },
      { type: 'bossSlam', id: 10, pos: { x: 0, z: -4 }, radius: 2.6 },
      { type: 'bossExposed', id: 10, pos: { x: 0, z: -4 }, duration: 7 },
      { type: 'bossShieldRestored', id: 10, pos: { x: 0, z: -4 } },
      { type: 'bossEnraged', id: 10, pos: { x: 0, z: -4 } },
      { type: 'bossVolley', id: 10, pos: { x: 0, z: -4 }, count: 8 },
      { type: 'bossDefeated' },
      { type: 'runWon', ash: 42 },
    ],
    state,
  );
  assert.equal(duckGain.gain.value, 1);
  assert.equal(bossTrackGain.gain.value, 1);
  assert.equal(normalTrackGain.gain.value, 0);

  // Tạm dừng bằng phím P -> nhạc nhỏ lại.
  audio.setPaused(true);
  assert.ok(duckGain.gain.value < 0.5);
  audio.setPaused(false);
  assert.equal(duckGain.gain.value, 1);

  // Hết sáng thua -> phát lightOut và hạ thấp nhạc.
  state.status = 'lost';
  audio.handleEvents([{ type: 'lightOut' }], state);
  assert.ok(duckGain.gain.value < 0.25);

  audio.dispose();
});
