import test from 'node:test';
import assert from 'node:assert/strict';
import { AUDIO_STORAGE_KEY, createAudio, readAudioSettings } from '../../src/audio/audio.js';
import { createAudioAssetBank } from '../../src/audio/asset-loader.js';
import {
  createVariantPicker,
  computeDistanceAcoustics,
  createReverbImpulseBuffer,
} from '../../src/audio/spatial-reverb.js';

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

function createMockAudioContext({ decodeShouldFail = false } = {}) {
  const created = {
    oscillators: [],
    bufferSources: [],
    gains: [],
    panners: [],
    convolvers: [],
    compressors: [],
    filters: [],
    resumeCalls: 0,
  };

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
    listener: {
      positionX: makeParam(0),
      positionY: makeParam(0),
      positionZ: makeParam(0),
      forwardX: makeParam(0),
      forwardY: makeParam(0),
      forwardZ: makeParam(-1),
      upX: makeParam(0),
      upY: makeParam(1),
      upZ: makeParam(0),
    },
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
    createBuffer(channels, length, sampleRate) {
      const chArrays = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData(c = 0) {
          return chArrays[c];
        },
      };
    },
    decodeAudioData(ab) {
      if (decodeShouldFail) return Promise.reject(new Error('Decode error'));
      const samples = Math.max(256, ab.byteLength * 32);
      return Promise.resolve(ctx.createBuffer(1, samples, ctx.sampleRate));
    },
    createGain() {
      const g = { ...makeNode('gain'), gain: makeParam(1) };
      created.gains.push(g);
      return g;
    },
    createPanner() {
      const p = {
        ...makeNode('panner3d'),
        panningModel: 'equalpower',
        distanceModel: 'linear',
        refDistance: 1,
        maxDistance: 10000,
        rolloffFactor: 1,
        coneInnerAngle: 360,
        coneOuterAngle: 360,
        positionX: makeParam(0),
        positionY: makeParam(0),
        positionZ: makeParam(0),
      };
      created.panners.push(p);
      return p;
    },
    createStereoPanner() {
      return { ...makeNode('stereoPanner'), pan: makeParam(0) };
    },
    createConvolver() {
      const c = { ...makeNode('convolver'), buffer: null };
      created.convolvers.push(c);
      return c;
    },
    createBiquadFilter() {
      const f = {
        ...makeNode('filter'),
        type: 'lowpass',
        frequency: makeParam(440),
        Q: makeParam(1),
      };
      created.filters.push(f);
      return f;
    },
    createDynamicsCompressor() {
      const comp = {
        ...makeNode('compressor'),
        threshold: makeParam(-10),
        knee: makeParam(12),
        ratio: makeParam(4),
        attack: makeParam(0.004),
        release: makeParam(0.14),
      };
      created.compressors.push(comp);
      return comp;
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

test('chọn biến thể ngẫu nhiên không bao giờ trùng lần phát liền trước', () => {
  let seed = 1234567;
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pick = createVariantPicker(rng);

  let prev4 = -1;
  const seen4 = new Set();
  for (let i = 0; i < 200; i++) {
    const idx = pick('attackSwing', 4);
    assert.ok(idx >= 0 && idx < 4, 'chỉ số phải nằm trong [0, 3]');
    assert.notEqual(idx, prev4, `lần ${i} không được trùng lần ${i - 1}`);
    prev4 = idx;
    seen4.add(idx);
  }
  assert.equal(seen4.size, 4, 'cả 4 biến thể đều phải được chọn qua thời gian');

  // Với 2 biến thể thì phải luân phiên nghiêm ngặt 0-1-0-1...
  let prev2 = -1;
  for (let i = 0; i < 30; i++) {
    const idx = pick('shieldClang', 2);
    assert.notEqual(idx, prev2);
    prev2 = idx;
  }

  // Nhóm chỉ có 1 biến thể vẫn an toàn trả về 0.
  assert.equal(pick('single', 1), 0);
  assert.equal(pick('single', 1), 0);
});

test('xử lý thiếu file âm thanh (404 / mạng lỗi / decode lỗi): không ném lỗi và tự rơi về âm tổng hợp thay vì im lặng', async (t) => {
  const mockCtx = createMockAudioContext();
  const brokenFetch = async () => ({ ok: false, status: 404 });

  const bank = createAudioAssetBank({
    assetUrls: { attack_swing_1: '/missing/attack_swing_1.ogg' },
    fetchImpl: brokenFetch,
  });
  await bank.preloadAll();
  await bank.attachContext(mockCtx);
  assert.equal(bank.get('attack_swing_1'), null);
  assert.equal(bank.hasFailed('attack_swing_1'), true);

  // Tích hợp trong createAudio: khi toàn bộ file thiếu (404), đánh/nổ vẫn phát ra âm tổng hợp (không im lặng!).
  const audio = createAudio({
    storage: createMemoryStorage(),
    createContext: () => mockCtx,
    fetchImpl: brokenFetch,
  });
  t.after(() => audio.dispose());

  audio.unlock();
  const state = { status: 'playing', room: { index: 1, isBoss: false }, player: { pos: { x: 0, z: 0 } } };
  audio.handleEvents([{ type: 'roomStarted', index: 1, isBoss: false }], state);
  await new Promise((r) => setTimeout(r, 10));

  const oscBefore = mockCtx.created.oscillators.length;
  const bufBefore = mockCtx.created.bufferSources.length;

  audio.handleEvents(
    [
      { type: 'attack', origin: { x: 0, z: 0 }, facing: 0, range: 1.8, arcDegrees: 110, damage: 10 },
      { type: 'explosion', id: 7, pos: { x: 4, z: -3 }, radius: 2.2 },
    ],
    state,
  );

  assert.ok(
    mockCtx.created.oscillators.length > oscBefore || mockCtx.created.bufferSources.length > bufBefore,
    'thiếu file .ogg vẫn phải rơi về bộ tổng hợp âm thay vì im lặng',
  );
});

test('khi nạp đủ file .ogg: ghép nhiều lớp sample + PannerNode HRTF + lọc thấp khoảng cách + đổi Reverb theo phòng', async (t) => {
  const mockCtx = createMockAudioContext();
  const fakeOggBytes = new Uint8Array(64).buffer;
  const okFetch = async () => ({
    ok: true,
    status: 200,
    arrayBuffer: async () => fakeOggBytes.slice(0),
  });

  const audio = createAudio({
    storage: createMemoryStorage(),
    createContext: () => mockCtx,
    fetchImpl: okFetch,
  });
  t.after(() => audio.dispose());

  audio.unlock();
  await new Promise((r) => setTimeout(r, 15));

  const state = { status: 'playing', room: { index: 1, isBoss: false }, player: { pos: { x: 0, z: 0 } } };
  audio.handleEvents([{ type: 'roomStarted', index: 1, isBoss: false }], state);

  // Kiểm tra Reverb phòng thường (~1,2s) chuyển sang phòng Boss (~2,5s).
  assert.equal(mockCtx.created.convolvers.length, 1);
  const conv = mockCtx.created.convolvers[0];
  assert.ok(Math.abs(conv.buffer.duration - 1.2) < 0.05, 'phòng thường dùng vang hầm đá ~1,2s');

  // Kiểm tra chuỗi Master có đủ 2 tầng Compressor + Limiter (-3 dB, ratio 20:1).
  assert.equal(mockCtx.created.compressors.length, 2);
  assert.equal(mockCtx.created.compressors[1].threshold.value, -3);
  assert.equal(mockCtx.created.compressors[1].ratio.value, 20);

  // Đòn nặng bossSlam trong phòng Boss: đổi sang vang đại điện 2,5s, ghép 3 lớp sample + 1 lớp sub-bass qua HRTF PannerNode!
  state.room = { index: 5, isBoss: true };
  const pannerBefore = mockCtx.created.panners.length;
  const bufBefore = mockCtx.created.bufferSources.length;

  audio.handleEvents(
    [
      { type: 'roomStarted', index: 5, isBoss: true, enemyCount: 1, totalWaves: 1 },
      { type: 'bossSlam', id: 1, pos: { x: -6, z: -8 }, radius: 2.6 },
    ],
    state,
  );

  assert.ok(Math.abs(conv.buffer.duration - 2.5) < 0.05, 'phòng Boss phải đổi sang vang đại điện rộng ~2,5s');
  assert.ok(mockCtx.created.bufferSources.length >= bufBefore + 3, 'phải ghép nhiều lớp sample thật');
  assert.ok(mockCtx.created.panners.length > pannerBefore, 'phải định vị không gian qua PannerNode');
  const samplePanner = mockCtx.created.panners[mockCtx.created.panners.length - 1];
  assert.equal(samplePanner.panningModel, 'HRTF');
  assert.equal(samplePanner.distanceModel, 'inverse');

  // Kiểm tra âm ở xa có tần số cắt lowpass thấp hơn và gửi vang (wetSend) nhiều hơn âm ở gần.
  const nearAc = computeDistanceAcoustics({ x: 1, z: 0 }, { x: 0, z: 0 });
  const farAc = computeDistanceAcoustics({ x: 12, z: -10 }, { x: 0, z: 0 });
  assert.ok(farAc.lowpassHz < nearAc.lowpassHz, 'âm ở xa phải cắt bớt tần số cao');
  assert.ok(farAc.wetSend > nearAc.wetSend, 'âm ở xa phải tăng tỉ lệ vang');
  assert.ok(farAc.dryGain < nearAc.dryGain, 'âm ở gần phải khô và rõ hơn');

  // Kiểm tra Impulse Response tự sinh suy giảm biên độ về cuối.
  const ir = createReverbImpulseBuffer(mockCtx, { duration: 1.2, decay: 5.4, startCutoff: 4000, endCutoff: 600 });
  const ch0 = ir.getChannelData(0);
  let headEnergy = 0;
  let tailEnergy = 0;
  for (let i = 500; i < 2500; i++) headEnergy += ch0[i] * ch0[i];
  for (let i = ch0.length - 2500; i < ch0.length - 500; i++) tailEnergy += ch0[i] * ch0[i];
  assert.ok(headEnergy > tailEnergy * 20, 'impulse response phải suy giảm theo hàm mũ');
});

test('ưu tiên âm nguy hiểm không bao giờ bị cắt mất, giới hạn enemyDamaged 4 lần / 50ms và ducking đòn nặng', (t) => {
  let clockMs = 1000;
  const mockCtx = createMockAudioContext();
  const audio = createAudio({
    storage: createMemoryStorage(),
    createContext: () => mockCtx,
    fetchImpl: null,
    now: () => clockMs,
  });
  t.after(() => audio.dispose());

  audio.unlock();
  const state = Object.freeze({
    status: 'playing',
    room: Object.freeze({ index: 1, isBoss: false }),
    player: Object.freeze({ pos: Object.freeze({ x: 0, z: 0 }) }),
  });
  audio.handleEvents([{ type: 'roomStarted', index: 1, isBoss: false }], state);

  // 10 sự kiện enemyDamaged cùng lúc: tối đa 4 lần.
  const oscBeforeHits = mockCtx.created.oscillators.length;
  const tenHits = Array.from({ length: 10 }, (_, i) => ({
    type: 'enemyDamaged',
    id: i + 1,
    pos: { x: 2, z: -2 },
    damage: 10,
  }));
  audio.handleEvents(tenHits, state);
  assert.equal(mockCtx.created.oscillators.length - oscBeforeHits, 4);

  // Ngược lại, 6 sự kiện ưu tiên fuseStarted / bossWindup / playerHit trong cùng 1 ms KHÔNG ĐƯỢC cắt bỏ cái nào!
  const oscBeforePriority = mockCtx.created.oscillators.length;
  audio.handleEvents(
    [
      { type: 'fuseStarted', id: 1, pos: { x: 2, z: 2 } },
      { type: 'fuseStarted', id: 2, pos: { x: -2, z: 2 } },
      { type: 'fuseStarted', id: 3, pos: { x: 2, z: -2 } },
      { type: 'fuseStarted', id: 4, pos: { x: -2, z: -2 } },
      { type: 'bossWindup', id: 9, pos: { x: 0, z: -4 }, radius: 2.6, duration: 0.8 },
      { type: 'playerHit', damage: 10, source: 'boss', pos: { x: 0, z: 0 } },
    ],
    state,
  );
  // Mỗi sự kiện ưu tiên ở chế độ fallback tạo ít nhất 1 oscillator -> cả 6 đều phát!
  assert.ok(mockCtx.created.oscillators.length >= oscBeforePriority + 7);

  // Kiểm tra impactDuckGain ([3]) đã thực hiện ramp hạ xuống 0.40 rồi trả về 1.0 trong 0.25s khi có playerHit!
  const impactDuckGain = mockCtx.created.gains[3];
  assert.ok(impactDuckGain.gain.ramps.some((r) => Math.abs(r.v - 0.4) < 1e-6));
  assert.ok(impactDuckGain.gain.ramps.some((r) => Math.abs(r.v - 1.0) < 1e-6));
});

test('lưu và khôi phục âm lượng 3 kênh cùng trạng thái mute trong localStorage và chịu lỗi storage', (t) => {
  const storage = createMemoryStorage();
  let contextCount = 0;

  const audio1 = createAudio({
    storage,
    fetchImpl: null,
    createContext: () => {
      contextCount++;
      return createMockAudioContext();
    },
  });
  t.after(() => audio1.dispose());

  audio1.unlock();
  audio1.unlock();
  assert.equal(contextCount, 1);

  audio1.setVolume('master', 0.6);
  audio1.setVolume('music', 0.35);
  audio1.setVolume('sfx', 1.5);
  assert.equal(audio1.toggleMute(), true);

  const audio2 = createAudio({ storage, fetchImpl: null, createContext: () => createMockAudioContext() });
  t.after(() => audio2.dispose());
  assert.equal(audio2.isMuted(), true);
  assert.deepEqual(audio2.getSettings(), { master: 0.6, music: 0.35, sfx: 1, muted: true });

  const brokenStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  assert.equal(readAudioSettings(brokenStorage).muted, false);
});
