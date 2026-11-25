/** @param {number} seconds Thời gian chơi, tính theo bước logic. */
export function formatTime(seconds) {
  const whole = Math.floor(seconds);
  return [Math.floor(whole / 60), whole % 60]
    .map((part) => String(part).padStart(2, '0')).join(':');
}

/** @param {number} value @param {number} max */
export function healthPercent(value, max) {
  if (max <= 0) return 0;
  return Math.round(100 * Math.max(0, Math.min(1, value / max)));
}

/** @param {{phase: string, exposedTime: number}} boss */
export function bossStatus(boss) {
  if (boss.phase === 'exposed') return `LỘ ĐIỂM YẾU · ${Math.ceil(boss.exposedTime)} giây`;
  return 'Được che chắn: phá hết cột';
}
