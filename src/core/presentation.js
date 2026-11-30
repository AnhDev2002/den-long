// Bộ điều phối chuyển cảnh (T25). Thuần logic, không đụng DOM hay Three.js:
// main.js gọi các hàm ở đây, rồi đưa presentation = { phase, progress, elapsed } cho renderer và UI.
// Thời lượng từng cảnh nằm trong data/presentation.json. Xem CONVENTIONS.md mục 5.

/**
 * Cảnh "chặn" thì logic game đứng yên tới khi cảnh xong (hoặc bị bỏ qua).
 * roomIntro không chặn: người chơi đi lại được trong khoảng nghỉ đầu phòng.
 * menu không có thời lượng: chạy mãi tới khi bắt đầu lượt.
 */
export const BLOCKING_PHASES = Object.freeze({
  menu: false,
  gameIntro: true,
  roomIntro: false,
  roomClear: true,
  cardOutro: true,
  bossVictory: true,
  defeat: true,
});

/** @typedef {'menu'|'gameIntro'|'roomIntro'|'roomClear'|'cardOutro'|'bossVictory'|'defeat'} Phase */

/**
 * @param {object} config data/presentation.json
 */
export function createDirector(config) {
  return { config, phase: /** @type {Phase|null} */ (null), time: 0, duration: 0 };
}

/**
 * Bắt đầu một cảnh. Cảnh đang chạy (nếu có) bị thay thế.
 * @param {ReturnType<typeof createDirector>} d
 * @param {Phase|null} phase null = chơi bình thường.
 * @param {{repeat?: boolean}} [options] repeat: intro của lượt thứ hai trở đi (ngắn hơn).
 */
export function startPhase(d, phase, { repeat = false } = {}) {
  d.phase = phase;
  d.time = 0;
  if (phase === null || phase === 'menu') d.duration = 0;
  else if (phase === 'gameIntro' && repeat) d.duration = d.config.gameIntroRepeat;
  else d.duration = d.config[phase];
}

/** Cảnh hiện tại có giữ logic game đứng yên không. */
export function isBlocking(d) {
  return d.phase !== null && BLOCKING_PHASES[d.phase] === true;
}

/**
 * Chạy đồng hồ cảnh. Trả về tên cảnh vừa xong ở bước này (để main.js làm bước kế), hoặc null.
 * Cảnh xong thì director về null (chơi bình thường).
 * @returns {Phase|null}
 */
export function stepDirector(d, dt) {
  if (d.phase === null) return null;
  d.time += dt;
  if (d.phase === 'menu' || d.time < d.duration) return null;
  const done = d.phase;
  d.phase = null;
  d.time = 0;
  d.duration = 0;
  return done;
}

/**
 * Người chơi bấm phím hoặc chuột: bỏ qua cảnh chặn đã chạy được skipAfter giây.
 * Cảnh kết thúc ở lần stepDirector kế tiếp. Trả về true nếu đã bỏ qua.
 */
export function skipPhase(d) {
  if (!isBlocking(d) || d.time < d.config.skipAfter) return false;
  d.time = d.duration;
  return true;
}

/**
 * Ghi trạng thái cảnh vào out (dùng lại một object, không cấp phát mỗi khung hình).
 * progress 0..1 theo thời lượng cảnh (menu luôn 0); elapsed là số giây từ đầu cảnh.
 * @param {ReturnType<typeof createDirector>} d
 * @param {{phase: Phase|null, progress: number, elapsed: number}} out
 */
export function readPresentation(d, out) {
  out.phase = d.phase;
  out.elapsed = d.time;
  out.progress = d.duration > 0 ? Math.min(1, d.time / d.duration) : 0;
  return out;
}

/**
 * Cảnh nên mở sau một bước logic, theo sự kiện của bước đó. Ưu tiên kết lượt trước.
 * @param {Array<{type: string}>} events
 * @returns {Phase|null}
 */
export function phaseForEvents(events) {
  let room = false;
  let cleared = false;
  for (const e of events) {
    if (e.type === 'runWon') return 'bossVictory';
    if (e.type === 'lightOut') return 'defeat';
    if (e.type === 'roomCleared') cleared = true;
    if (e.type === 'roomStarted') room = true;
  }
  if (cleared) return 'roomClear';
  return room ? 'roomIntro' : null;
}
