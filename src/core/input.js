// Đọc bàn phím và chuột, trả về một "ảnh chụp" đầu vào cho mỗi bước logic.
// Logic game chỉ thấy object InputState, không đụng tới DOM.

/**
 * @typedef {object} InputState
 * @property {{x: number, z: number}} move Hướng di chuyển trên mặt đất, độ dài 0 hoặc 1.
 * @property {{x: number, z: number} | null} aim Điểm chuột chỉ trên mặt đất, null nếu chưa có.
 * @property {boolean} attack Đang giữ chuột trái.
 * @property {boolean} burst Vừa bấm chuột phải (chỉ đúng trong một bước).
 * @property {boolean} dash Vừa bấm Space (chỉ đúng trong một bước).
 */

export const KEY_BINDINGS = Object.freeze({
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  dash: ['Space'],
});

const SQRT1_2 = Math.SQRT1_2;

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
 */
export function createInput(target, { getAimPoint } = {}) {
  const pressed = new Set();
  const pointer = { x: 0, y: 0, known: false };
  let attackHeld = false;
  let burstPressed = false;
  let dashPressed = false;

  function onKeyDown(e) {
    if (KEY_BINDINGS.dash.includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) dashPressed = true;
    }
    pressed.add(e.code);
  }
  function onKeyUp(e) {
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
