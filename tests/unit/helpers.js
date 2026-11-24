// Nạp data/*.json cho test (Node không import JSON giống Vite nên đọc file trực tiếp).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'data');

export function loadJson(name) {
  return JSON.parse(readFileSync(join(dataDir, `${name}.json`), 'utf8'));
}

export function loadData() {
  return {
    player: loadJson('player'),
    light: loadJson('light'),
    enemies: loadJson('enemies'),
    upgrades: loadJson('upgrades'),
    rooms: loadJson('rooms'),
  };
}

export function input(overrides = {}) {
  return { move: { x: 0, z: 0 }, aim: null, attack: false, burst: false, dash: false, ...overrides };
}

export const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
