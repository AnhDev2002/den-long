// Điểm khởi động: nạp dữ liệu, nối input -> logic -> hình vẽ.

import playerData from '../data/player.json';
import lightData from '../data/light.json';
import enemiesData from '../data/enemies.json';
import upgradesData from '../data/upgrades.json';
import roomsData from '../data/rooms.json';

import { LOGIC_STEP } from './core/constants.js';
import { createLoop } from './core/loop.js';
import { createInput } from './core/input.js';
import { createGame, stepGame } from './core/game.js';
import { damageLight } from './systems/light/light.js';
import { createRenderer } from './render/renderer.js';
import { createDebugHud } from './debug/hud.js';

const data = {
  player: playerData,
  light: lightData,
  enemies: enemiesData,
  upgrades: upgradesData,
  rooms: roomsData,
};

const canvas = document.getElementById('game');
let state = createGame(data);

const renderer = createRenderer(canvas, state);
const input = createInput(canvas, { getAimPoint: (ndc) => renderer.groundPointFromNdc(ndc) });
const hud = createDebugHud(document.getElementById('hud'));

const loop = createLoop({
  step: LOGIC_STEP,
  update(dt) {
    const events = stepGame(state, input.read(), dt);
    input.clearEdges();
    renderer.handleEvents(events);
  },
  render(alpha) {
    renderer.render(state, alpha);
    hud.update(state, renderer.info());
  },
});

// Phím chỉ dùng khi phát triển.
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyK' && state.status === 'playing') damageLight(state.light, 10);
  if (e.code === 'KeyR') state = createGame(data);
});

window.addEventListener('resize', renderer.resize);
renderer.resize();
loop.start();
