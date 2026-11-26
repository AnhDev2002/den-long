// Đọc bàn phím và chuột, trả về một "ảnh chụp" đầu vào cho mỗi bước logic.
// Logic game chỉ thấy object InputState, không đụng tới DOM.

/**
 * @typedef {object} InputState
 * @property {{x: number, z: number}} move Hướng di chuyển trên mặt đất, độ dài 0 hoặc 1.
 * @property {{x: number, z: number} | null} aim Điểm chuột chỉ trên mặt đất, null nếu chưa có.
 * @property {boolean} attack Đang giữ chuột trái.
 * @property {boolean} burst Vừa bấm chuột phải (chỉ đúng trong một bước).
 * @property {boolean} dash Vừa bấm Shift (chỉ đúng trong một bước).
 */

export const KEY_BINDINGS = Object.freeze({
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  dash: ['ShiftLeft', 'ShiftRight'],
});

const SQRT1_2 = Math.SQRT1_2;

/**
 * Bộ gõ tiếng Việt (Unikey, EVKey, kiểu Telex) "nuốt" phím thật rồi gửi chữ có dấu thay vào.
 * Ví dụ bấm D hai lần: lần hai trình duyệt chỉ nhận được chữ "đ", không có mã KeyD.
 * Bảng này đoán lại phím vật lý từ dấu vừa được thêm vào chữ.
 */
const TELEX_MARK_TO_CODE = Object.freeze({
  '\u0301': 'KeyS', // dấu sắc
  '\u0300': 'KeyF', // dấu huyền
  '\u0309': 'KeyR', // dấu hỏi
  '\u0303': 'KeyX', // dấu ngã
  '\u0323': 'KeyJ', // dấu nặng
  '\u0306': 'KeyW', // ă
  '\u031b': 'KeyW', // ư, ơ
});
const TONE_MARKS = ['\u0301', '\u0300', '\u0309', '\u0303', '\u0323'];

/**
 * Đoán mã phím vật lý từ một chữ mà bộ gõ tiếng Việt gửi tới.
 * @param {string} key KeyboardEvent.key
 * @returns {string | null} Mã kiểu KeyboardEvent.code, hoặc null nếu không đoán được.
 */
export function codeFromImeKey(key) {
  if (typeof key !== 'string' || key.length !== 1) return null;
  const lower = key.toLowerCase();
  if (lower === 'đ') return 'KeyD';
  if (/^[a-z]$/.test(lower)) return `Key${lower.toUpperCase()}`;
  const parts = lower.normalize('NFD');
  const base = parts[0];
  const marks = parts.slice(1);
  // Dấu thanh luôn là phím bấm sau cùng (as -> á), nên ưu tiên dấu thanh.
  for (const m of TONE_MARKS) if (marks.includes(m)) return TELEX_MARK_TO_CODE[m];
  for (const m of marks) if (TELEX_MARK_TO_CODE[m]) return TELEX_MARK_TO_CODE[m];
  if (marks.includes('\u0302') && /^[aeo]$/.test(base)) return `Key${base.toUpperCase()}`; // aa -> â
  return null;
}

/** Sự kiện phím này có phải do bộ gõ tiếng Việt gửi thay phím thật không. */
export function isImeKeyEvent(e) {
  if (e.key === 'Process' || e.isComposing) return true;
  const noCode = e.code === '' || e.code === 'Unidentified';
  return typeof e.key === 'string' && e.key.length === 1 && (noCode || /[^\x00-\x7f]/.test(e.key));
}

/** Phím bộ gõ gửi thay chỉ là một cú chạm: giữ nó trong chừng này mili giây rồi tự nhả. */
const IME_TAP_MS = 150;

/**
 * Hướng trên màn hình từ các phím đang giữ. x sang phải, y lên trên. Đi chéo vẫn dài 1.
 * @param {Set<string>} pressed Các mã phím (KeyboardEvent.code) đang giữ.
 */
export function screenMoveFromKeys(pressed) {
  const has = (codes) => codes.some((c) => pressed.has(c));
  let x = (has(KEY_BINDINGS.right) ? 1 : 0) - (has(KEY_BINDINGS.left) ? 1 : 0);
  let y = (has(KEY_BINDINGS.up) ? 1 : 0) - (has(KEY_BINDINGS.down) ? 1 : 0);
  const len = Math.hypot(x, y);
  if (len > 0) {
    x /= len;
    y /= len;
  }
  return { x, y };
}

/**
 * Đổi hướng trên màn hình sang hướng trên mặt đất, cho camera nhìn chéo 45 độ
 * từ phía +x, +z (xem CAMERA_OFFSET). Bấm W thì nhân vật đi "lên" màn hình.
 * @param {{x: number, y: number}} screen
 */
export function screenToWorldMove(screen) {
  return {
    x: (screen.x - screen.y) * SQRT1_2,
    z: (-screen.x - screen.y) * SQRT1_2,
  };
}

/**
 * @param {HTMLElement} target Phần tử nhận sự kiện chuột (canvas).
 * @param {object} [options]
 * @param {(ndc: {x: number, y: number}) => ({x: number, z: number} | null)} [options.getAimPoint]
 *   Đổi toạ độ chuột chuẩn hoá (-1..1) sang điểm trên mặt đất. Renderer cung cấp hàm này.
 * @param {() => void} [options.onImeDetected] Gọi một lần khi phát hiện bộ gõ tiếng Việt đang bật.
 */
export function createInput(target, { getAimPoint, onImeDetected } = {}) {
  const pressed = new Set();
  const pointer = { x: 0, y: 0, known: false };
  let attackHeld = false;
  let burstPressed = false;
  let dashPressed = false;

  const imeTaps = new Map(); // mã phím -> hẹn giờ tự nhả
  let imeWarned = false;

  function onKeyDown(e) {
    if (isImeKeyEvent(e)) {
      if (!imeWarned) {
        imeWarned = true;
        if (onImeDetected) onImeDetected();
      }
      const code = codeFromImeKey(e.key);
      if (!code) return;
      // Coi như một cú chạm ngắn: phím thật đã bị bộ gõ nuốt nên không có keyup tương ứng.
      if (!pressed.has(code) || imeTaps.has(code)) {
        pressed.add(code);
        clearTimeout(imeTaps.get(code));
        imeTaps.set(code, setTimeout(() => {
          imeTaps.delete(code);
          pressed.delete(code);
        }, IME_TAP_MS));
      }
      return;
    }
    if (e.code === 'Backspace') return; // bộ gõ gửi Backspace để xoá chữ cũ: bỏ qua
    if (KEY_BINDINGS.dash.includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) dashPressed = true;
    }
    if (imeTaps.has(e.code)) {
      clearTimeout(imeTaps.get(e.code));
      imeTaps.delete(e.code);
    }
    pressed.add(e.code);
  }
  function onKeyUp(e) {
    if (isImeKeyEvent(e)) return; // keyup giả của bộ gõ: để hẹn giờ tự nhả lo
    pressed.delete(e.code);
  }
  function onPointerMove(e) {
    const rect = target.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    pointer.known = true;
  }
  function onPointerDown(e) {
    onPointerMove(e);
    if (e.button === 0) attackHeld = true;
    if (e.button === 2) burstPressed = true;
  }
  function onPointerUp(e) {
    if (e.button === 0) attackHeld = false;
  }
  function onBlur() {
    for (const t of imeTaps.values()) clearTimeout(t);
    imeTaps.clear();
    pressed.clear();
    attackHeld = false;
  }
  const onContextMenu = (e) => e.preventDefault();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  target.addEventListener('pointermove', onPointerMove);
  target.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  target.addEventListener('contextmenu', onContextMenu);

  return {
    /** @returns {InputState} */
    read() {
      const aim = pointer.known && getAimPoint ? getAimPoint({ x: pointer.x, y: pointer.y }) : null;
      return {
        move: screenToWorldMove(screenMoveFromKeys(pressed)),
        aim,
        attack: attackHeld,
        burst: burstPressed,
        dash: dashPressed,
      };
    },
    /** Gọi sau bước logic đầu tiên của khung hình để các phím "vừa bấm" chỉ có tác dụng một lần. */
    clearEdges() {
      burstPressed = false;
      dashPressed = false;
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      target.removeEventListener('pointermove', onPointerMove);
      target.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      target.removeEventListener('contextmenu', onContextMenu);
    },
  };
}

/** InputState rỗng, tiện cho test và cho lúc game tạm dừng. */
export function emptyInput() {
  return { move: { x: 0, z: 0 }, aim: null, attack: false, burst: false, dash: false };
}
