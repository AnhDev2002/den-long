// Điểm khởi động: nạp dữ liệu, nối input -> logic -> hình vẽ và giao diện.

import playerData from '../data/player.json';
import lightData from '../data/light.json';
import enemiesData from '../data/enemies.json';
import upgradesData from '../data/upgrades.json';
import roomsData from '../data/rooms.json';
import metaData from '../data/meta.json';
import presentationData from '../data/presentation.json';
import feelData from '../data/feel.json';

import { LOGIC_STEP } from './core/constants.js';
import { createLoop } from './core/loop.js';
import { createInput } from './core/input.js';
import { createGame, stepGame, chooseUpgrade, jumpToRoom, abandonRun } from './core/game.js';
import { damageLight } from './systems/light/light.js';
import {
  createDirector,
  isBlocking,
  phaseForEvents,
  readPresentation,
  skipPhase,
  startPhase,
  stepDirector,
} from './core/presentation.js';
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
  feel: feelData,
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
// Chuyển cảnh (T25): director giữ cảnh hiện tại; presentation là object dùng lại mỗi khung hình.
const director = createDirector(presentationData);
const presentation = { phase: null, progress: 0, elapsed: 0, cycle: 0 };
let runsStarted = 0;
let pendingUpgrade = null; // thẻ vừa chọn, áp khi cảnh cardOutro xong
const ui = createGameUI({ onStart: restart, onResume: resume, onRestart: restart, onCamp: openCamp, onLobby: leaveToLobby, audio });
const camp = createCamp(metaData.upgrades, {
  onStart: restart,
  onBuy: item => updateSave(buyUpgrade(save, item)),
  onReset: () => updateSave(newSave()),
});

let closePicker = null;
openLobby();

/** Lượt đang dở (đang chơi hoặc đang chọn thẻ) thì kết thúc như thua và ghi Tro vào bản lưu. */
function endRunEarly() {
  if (runId && abandonRun(state)) updateSave(finishRun(save, runId, state));
}

/** Nút Về sảnh ở màn Tạm dừng, màn kết quả và Trại. */
function leaveToLobby() {
  if (closePicker) closePicker();
  closePicker = null;
  pendingUpgrade = null;
  endRunEarly();
  openLobby();
}

function openLobby() {
  session = 'menu';
  startPhase(director, 'menu');
  audio.setPaused(true);
  ui.showLobby(save.ash);
}

function handleEvents(events) {
  if (state.status === 'lost' || state.status === 'won') {
    updateSave(finishRun(save, runId, state));
  }
  renderer.handleEvents(events);
  audio.handleEvents(events, state);
  ui.handleEvents(events, state);
  const phase = phaseForEvents(events);
  if (phase) startPhase(director, phase);
}

/** Một cảnh chuyển vừa xong (hết giờ hoặc bị bỏ qua): làm bước kế của luồng chơi. */
function onPhaseEnd(phase) {
  if (phase === 'roomClear') openPicker();
  else if (phase === 'cardOutro') {
    const upgrade = pendingUpgrade;
    pendingUpgrade = null;
    if (upgrade) chooseUpgrade(state, upgrade);
    input.clearEdges();
  } else if (phase === 'bossVictory' || phase === 'defeat') {
    ui.showScreen(state.status, state);
  }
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
    pendingUpgrade = { id: 'none', effects: [] };
    startPhase(director, 'cardOutro');
    return;
  }
  const current = state;
  closePicker = showUpgradePicker(choices, (upgrade) => {
    closePicker = null;
    if (state === current) {
      pendingUpgrade = upgrade;
      startPhase(director, 'cardOutro');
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
  endRunEarly(); // Chơi lại từ màn Tạm dừng: vẫn giữ Tro của lượt đang dở.
  runId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  state = createGame(applyMeta(data, save, Math.random()));
  pendingUpgrade = null;
  startPhase(director, 'gameIntro', { repeat: runsStarted > 0 });
  runsStarted++;
  session = 'active';
  audio.setPaused(false);
  input.clearEdges();
  ui.newRun(data.upgrades.find(card => card.id === state.data.startingCard));
}

const loop = createLoop({
  step: LOGIC_STEP,
  update(dt) {
    // Màn hình đầu: chỉ chạy đồng hồ cảnh 'menu' (elapsed cho chuyển động lặp của sảnh).
    if (session === 'menu') stepDirector(director, dt);
    if (session !== 'active') return;
    const ended = stepDirector(director, dt);
    if (ended) onPhaseEnd(ended);
    if (isBlocking(director) || state.status !== 'playing') return;
    const events = stepGame(state, input.read(), dt);
    input.clearEdges();
    handleEvents(events);
  },
  render(alpha) {
    const moving = session === 'active' && state.status === 'playing' && !isBlocking(director);
    readPresentation(director, presentation);
    renderer.render(state, moving ? alpha : 1, presentation);
    ui.update(state, presentation);
    ui.updateStats(performance.now(), renderer.info);
  },
});

function pauseGame() {
  session = 'paused';
  audio.setPaused(true);
  ui.showScreen('paused', state);
}

/** Rời cửa sổ hoặc chuyển tab giữa lúc chơi: tự tạm dừng để quái không đánh khi người chơi không nhìn. */
function autoPause() {
  if (session === 'active' && state.status === 'playing') pauseGame();
}
window.addEventListener('blur', autoPause);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) autoPause();
});

/** Bấm phím hoặc chuột khi đang có cảnh chặn: bỏ qua cảnh (sau skipAfter giây). */
function trySkip() {
  return session === 'active' && skipPhase(director);
}

window.addEventListener('pointerdown', () => {
  audio.unlock();
  trySkip();
}, { capture: true, passive: true });

window.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  audio.unlock();
  if (e.target.closest?.('#settings') && e.code !== 'KeyM') return;
  if (e.code === 'F3') {
    e.preventDefault();
    if (!e.repeat) ui.toggleStats();
    return;
  }
  if (e.code === 'KeyM') {
    if (!e.repeat) {
      audio.toggleMute();
      ui.syncMute();
    }
    return;
  }
  if (e.repeat || session === 'menu' || session === 'camp') return;
  if (e.code !== 'KeyP' && trySkip()) return;
  if (e.code === 'KeyP' && state.status === 'playing') {
    if (session === 'paused') resume();
    else pauseGame();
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
    pendingUpgrade = null;
    startPhase(director, null);
    jumpToRoom(state, state.data.rooms.bossRoom);
    resume();
  }
}, true);

window.addEventListener('resize', renderer.resize);
renderer.resize();
loop.start();
