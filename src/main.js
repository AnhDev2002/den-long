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
import { createGameUI } from './ui/game-ui.js';
import { showImeNotice } from './ui/ime-notice.js';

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
const input = createInput(canvas, {
  getAimPoint: (ndc) => renderer.groundPointFromNdc(ndc),
  onImeDetected: showImeNotice,
});
let session = 'menu';
const ui = createGameUI({ onStart: resume, onResume: resume, onRestart: restart });

let closePicker = null;

function handleEvents(events) {
  renderer.handleEvents(events);
  for (const e of events) {
    if (e.type === 'roomCleared') openPicker();
  }
  ui.handleEvents(events, state);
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
    if (state === current) {
      chooseUpgrade(state, upgrade);
      resume();
    }
  });
}

function resume() {
  session = 'active';
  input.clearEdges();
  ui.play();
}

function restart() {
  if (closePicker) closePicker();
  closePicker = null;
  state = createGame(data);
  session = 'active';
  input.clearEdges();
  ui.newRun();
}

const loop = createLoop({
  step: LOGIC_STEP,
  update(dt) {
    if (session !== 'active' || state.status !== 'playing') return;
    const events = stepGame(state, input.read(), dt);
    input.clearEdges();
    handleEvents(events);
  },
  render(alpha) {
    const blend = session === 'active' && state.status === 'playing' ? alpha : 1;
    renderer.render(state, blend);
    ui.update(state);
    ui.updateStats(performance.now(), renderer.info);
  },
});

window.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.code === 'F3') {
    e.preventDefault();
    if (!e.repeat) ui.toggleStats();
    return;
  }
  if (e.repeat || session === 'menu') return;
  if (e.code === 'KeyP' && state.status === 'playing') {
    if (session === 'paused') resume();
    else {
      session = 'paused';
      ui.showScreen('paused', state);
    }
    return;
  }
  // Phím chỉ dùng khi phát triển.
  if (e.code === 'KeyR') restart();
  if (session !== 'active') return;
  if (e.code === 'KeyK' && state.status === 'playing') damageLight(state.light, 10);
  if (e.code === 'KeyB' && state.status !== 'lost') {
    if (closePicker) closePicker();
    closePicker = null;
    jumpToRoom(state, state.data.rooms.bossRoom);
    resume();
  }
}, true);

window.addEventListener('resize', renderer.resize);
renderer.resize();
loop.start();
