// Điểm khởi động: nạp dữ liệu, nối input -> logic -> hình vẽ và giao diện.

import playerData from '../data/player.json';
import lightData from '../data/light.json';
import enemiesData from '../data/enemies.json';
import upgradesData from '../data/upgrades.json';
import roomsData from '../data/rooms.json';

import { LOGIC_STEP } from './core/constants.js';
import { createLoop } from './core/loop.js';
import { createInput } from './core/input.js';
import { createGame, stepGame, chooseUpgrade, jumpToRoom } from './core/game.js';
import { damageLight } from './systems/light/light.js';
import { availableUpgrades, rollChoices } from './upgrades/upgrades.js';
import { createRenderer } from './render/renderer.js';
import { showUpgradePicker } from './ui/upgrade-picker.js';
import { createDebugHud } from './debug/hud.js';
import { createPlaceholders } from './debug/placeholders.js';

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
const placeholders = createPlaceholders(renderer.scene, renderer.sharedUniforms);
const input = createInput(canvas, { getAimPoint: (ndc) => renderer.groundPointFromNdc(ndc) });
const hud = createDebugHud(document.getElementById('hud'));

let closePicker = null;
let lastRender = performance.now();

function handleEvents(events) {
  renderer.handleEvents(events);
  placeholders.handleEvents(events);
  for (const e of events) {
    if (e.type === 'roomCleared') openPicker();
  }
}

function openPicker() {
  const pool = availableUpgrades(state.data.upgrades, state.data);
  const choices = rollChoices(pool, state.data.rooms.upgradeChoices, state.rng);
  if (choices.length === 0) {
    chooseUpgrade(state, { id: 'none', effects: [] });
    return;
  }
  const current = state;
  closePicker = showUpgradePicker(choices, (upgrade) => {
    closePicker = null;
    if (state === current) chooseUpgrade(state, upgrade);
  });
}

function restart() {
  if (closePicker) closePicker();
  closePicker = null;
  placeholders.clear();
  state = createGame(data);
}

const loop = createLoop({
  step: LOGIC_STEP,
  update(dt) {
    const events = stepGame(state, input.read(), dt);
    input.clearEdges();
    handleEvents(events);
  },
  render(alpha) {
    const now = performance.now();
    const frameDt = Math.min(0.05, (now - lastRender) / 1000);
    lastRender = now;
    placeholders.sync(state, alpha, frameDt);
    renderer.render(state, alpha);
    hud.update(state, renderer.info());
  },
});

// Phím chỉ dùng khi phát triển.
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyK' && state.status === 'playing') damageLight(state.light, 10);
  if (e.code === 'KeyR') restart();
  if (e.code === 'KeyB' && state.status !== 'lost') {
    if (closePicker) closePicker();
    closePicker = null;
    jumpToRoom(state, state.data.rooms.bossRoom);
  }
});

window.addEventListener('resize', renderer.resize);
renderer.resize();
loop.start();
