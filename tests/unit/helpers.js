// Nạp data/*.json cho test (Node không import JSON giống Vite nên đọc file trực tiếp).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');

export function loadJson(name) {
  return JSON.parse(readFileSync(join(dataDir, `${name}.json`), 'utf8'));
}

/**
 * Dữ liệu thật trong data/*.json.
 * Mặc định tắt khoảng nghỉ đầu phòng (introDelay = 0) để test chiến đấu có quái ngay khi vào phòng.
 * Test về khoảng nghỉ gọi loadData({ introDelay: true }) để giữ giá trị thật.
 */
export function loadData({ introDelay = false } = {}) {
  const rooms = loadJson('rooms');
  if (!introDelay) rooms.introDelay = 0;
  return {
    player: loadJson('player'),
    light: loadJson('light'),
    enemies: loadJson('enemies'),
    upgrades: loadJson('upgrades'),
    rooms,
    feel: loadJson('feel'),
  };
}

export function input(overrides = {}) {
  return { move: { x: 0, z: 0 }, aim: null, attack: false, burst: false, dash: false, ...overrides };
}

export const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
