// Vòng lặp game với bước logic cố định (fixed timestep).
// - update(dt) luôn nhận cùng một dt, nên vật lý ổn định bất kể máy nhanh hay chậm.
// - render(alpha) nhận alpha trong [0, 1) để nội suy vị trí giữa hai bước logic.

import { EPSILON } from './constants.js';

/**
 * @param {object} options
 * @param {number} [options.step] Độ dài một bước logic (giây).
 * @param {number} [options.maxFrameTime] Khung hình dài hơn mức này bị cắt bớt, tránh "vòng xoáy chết" khi tab bị treo.
 * @param {(dt: number) => void} options.update
 * @param {(alpha: number) => void} options.render
 */
export function createLoop({ step = 1 / 60, maxFrameTime = 0.25, update, render }) {
  let accumulator = 0;
  let lastTime = null;
  let frameId = null;

  /**
   * Chạy một khung hình. Tách riêng để test được mà không cần trình duyệt.
   * @param {number} nowSeconds Thời điểm hiện tại (giây).
   * @returns {number} Số bước logic đã chạy trong khung hình này.
   */
  function tick(nowSeconds) {
    if (lastTime === null) {
      lastTime = nowSeconds;
      render(0);
      return 0;
    }
    let frameTime = nowSeconds - lastTime;
    lastTime = nowSeconds;
    if (frameTime > maxFrameTime) frameTime = maxFrameTime;
    if (frameTime < 0) frameTime = 0;

    accumulator += frameTime;
    let steps = 0;
    while (accumulator + EPSILON >= step) {
      update(step);
      accumulator -= step;
      steps++;
    }
    if (accumulator < 0) accumulator = 0;
    render(accumulator / step);
    return steps;
  }

  function start() {
    const frame = (ms) => {
      tick(ms / 1000);
      frameId = requestAnimationFrame(frame);
    };
    frameId = requestAnimationFrame(frame);
  }

  function stop() {
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    lastTime = null;
    accumulator = 0;
  }

  return { tick, start, stop };
}
