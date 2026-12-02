// Cầu nối nội bộ một chiều từ tầng hiển thị sang tầng âm thanh cho trạng thái chuyển cảnh (presentation).
// Giúp âm thanh phát đúng nhịp 'roomIntro', 'cardOutro', 'bossVictory', 'defeat' ngay cả khi main.js
// chỉ truyền tham số presentation vào renderer.render(state, alpha, presentation).
// Quy tắc bất biến: chỉ ĐỌC presentation và state, không bao giờ sửa state, không cấp phát mỗi khung hình.

const listeners = [];

/**
 * Đăng ký hàm nhận thông báo chuyển cảnh của phiên âm thanh hiện hành.
 * @param {(state: object, presentation: { phase: string | null, progress: number } | null | undefined) => void} fn
 */
export function setPresentationAudioListener(fn) {
  if (typeof fn === 'function' && listeners.indexOf(fn) === -1) {
    listeners.push(fn);
  }
}

/**
 * Xoá hàm nhận khi phiên âm thanh huỷ (dispose).
 * @param {Function} fn
 */
export function clearPresentationAudioListener(fn) {
  const idx = listeners.indexOf(fn);
  if (idx !== -1) {
    listeners.splice(idx, 1);
  }
}

/**
 * Thông báo trạng thái presentation hiện tại cho bộ âm thanh (vòng lặp chỉ số thuần, 0 cấp phát bộ nhớ).
 * @param {object} state
 * @param {{ phase: string | null, progress: number } | null | undefined} presentation
 */
export function notifyPresentationAudio(state, presentation) {
  for (let i = 0; i < listeners.length; i++) {
    listeners[i](state, presentation);
  }
}
