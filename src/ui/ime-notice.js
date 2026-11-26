// Thông báo khi phát hiện bộ gõ tiếng Việt (Unikey, EVKey) đang bật trong lúc chơi.
// Bộ gõ nuốt phím W, A, D... khi bấm liên tiếp; game đã cố đoán lại phím nhưng không hoàn hảo,
// nên vẫn nhắc người chơi chuyển sang chế độ gõ tiếng Anh.

const MESSAGE = 'Bộ gõ tiếng Việt (Unikey/EVKey) đang bật nên có thể mất phím khi bấm liên tục. '
  + 'Nhấn Ctrl+Shift hoặc Alt+Z để chuyển sang chế độ E (tiếng Anh) khi chơi.';

/** Hiện thông báo trong 8 giây. Gọi nhiều lần cũng chỉ có một thông báo. */
export function showImeNotice() {
  let el = document.getElementById('ime-notice');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ime-notice';
    el.setAttribute('role', 'status');
    Object.assign(el.style, {
      position: 'fixed', left: '50%', bottom: '24px', transform: 'translateX(-50%)', zIndex: '50',
      maxWidth: '560px', padding: '12px 16px', borderRadius: '10px', pointerEvents: 'none',
      background: 'rgba(24, 18, 28, 0.94)', border: '1px solid rgba(255, 196, 120, 0.45)',
      color: '#f6e7cf', font: '14px/1.45 system-ui, sans-serif', textAlign: 'center',
      boxShadow: '0 8px 30px rgba(0, 0, 0, 0.5)',
    });
    el.textContent = MESSAGE;
    document.body.append(el);
  }
  el.hidden = false;
  clearTimeout(showImeNotice.timer);
  showImeNotice.timer = setTimeout(() => { el.hidden = true; }, 8000);
}
