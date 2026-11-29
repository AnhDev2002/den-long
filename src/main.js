// Điểm khởi động: nạp dữ liệu, nối input -> logic -> hình vẽ và giao diện.

import playerData from '../data/player.json';
import lightData from '../data/light.json';
import enemiesData from '../data/enemies.json';
import upgradesData from '../data/upgrades.json';
import roomsData from '../data/rooms.json';
import metaData from '../data/meta.json';

import { LOGIC_STEP } from './core/constants.js';
import { createLoop } from './core/loop.js';
import { createInput } from './core/input.js';
import { createGame, stepGame, chooseUpgrade, jumpToRoom } from './core/game.js';
import { damageLight } from './systems/light/light.js';
import { availableUpgrades, rollChoices } from './upgrades/upgrades.js';
import { createRenderer } from './render/renderer.js';
import { createAudio } from './audio/audio.js';
import { showUpgradePicker } from './ui/upgrade-picker.js';
import { createGameUI } from './ui/game-ui.js';
import { showImeNotice } from './ui/ime-notice.js';
import { applyMeta, buyUpgrade, finishRun, newSave, readSave, writeSave } from './meta/meta.js';
import { createCamp } from './ui/camp.js';

const data = {
  player: playerData,
  light: lightData,
  enemies: enemiesData,
  upgrades: upgradesData,
  rooms: roomsData,
  meta: metaData,
};

const canvas = document.getElementById('game');
let state = createGame(data);
let save = readSave(metaData.upgrades);
let runId;

const renderer = createRenderer(canvas, state);
const audio = createAudio();
const input = createInput(canvas, {
  getAimPoint: (ndc) => renderer.groundPointFromNdc(ndc),
  onImeDetected: showImeNotice,
});
let session = 'menu';
const ui = createGameUI({ onStart: restart, onResume: resume, onRestart: restart, onCamp: openCamp });
const camp = createCamp(metaData.upgrades, {
  onStart: restart,
  onBuy: item => updateSave(buyUpgrade(save, item)),
  onReset: () => updateSave(newSave()),
});

let closePicker = null;

function handleEvents(events) {
  if (state.status === 'lost' || state.status === 'won') {
    updateSave(finishRun(save, runId, state));
  }
  renderer.handleEvents(events);
  audio.handleEvents(events, state);
  for (const e of events) {
    if (e.type === 'roomCleared') openPicker();
  }
  ui.handleEvents(events, state);
}

function updateSave(next) {
  if (next === save) return;
  save = next;
  writeSave(save);
  if (session === 'camp') camp.render(save);
}

function openCamp() {
  session = 'camp';
  audio.setPaused(true);
  camp.open(save);
  ui.showScreen('camp');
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
  audio.setPaused(false);
  input.clearEdges();
  ui.play();
}

function restart() {
  if (closePicker) closePicker();
  closePicker = null;
  runId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  state = createGame(applyMeta(data, save, Math.random()));
  session = 'active';
  audio.setPaused(false);
  input.clearEdges();
  ui.newRun(data.upgrades.find(card => card.id === state.data.startingCard));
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

window.addEventListener('pointerdown', () => audio.unlock(), { capture: true, passive: true });

window.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  audio.unlock();
  if (e.code === 'F3') {
    e.preventDefault();
    if (!e.repeat) ui.toggleStats();
    return;
  }
  if (e.code === 'KeyM') {
    if (!e.repeat) audio.toggleMute();
    return;
  }
  if (e.repeat || session === 'menu' || session === 'camp') return;
  if (e.code === 'KeyP' && state.status === 'playing') {
    if (session === 'paused') resume();
    else {
      session = 'paused';
      audio.setPaused(true);
      ui.showScreen('paused', state);
    }
    return;
  }
  // Phím chỉ dùng khi phát triển: bản build (GitHub Pages) không có R, K, B.
  if (!import.meta.env.DEV) return;
  if (e.code === 'KeyR') restart();
  if (session !== 'active') return;
  if (e.code === 'KeyK' && state.status === 'playing') damageLight(state.light, 10);
  if (e.code === 'KeyB' && state.status !== 'lost' && state.status !== 'won') {
    if (closePicker) closePicker();
    closePicker = null;
    jumpToRoom(state, state.data.rooms.bossRoom);
    resume();
  }
}, true);

window.addEventListener('resize', renderer.resize);
renderer.resize();
loop.start();
