import { bossStatus, formatTime, healthPercent } from './format.js';
import { TEXT, applyStaticText } from './text.js';
import { createAudioSettings, createComingSoon } from './lobby.js';

const byId = (id) => document.getElementById(id);
const isBoss = (enemy) => enemy.type === 'boss';
const RESULT_GUARD_MS = 800;

/** @param {number} elapsedMs Thời gian từ lúc mở kết quả. @param {string} [key] */
export function blocksResultInput(elapsedMs, key) {
  return elapsedMs < RESULT_GUARD_MS || key === ' ' || key === 'Enter';
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

/** @param {{onStart: Function, onResume: Function, onRestart: Function, onCamp: Function, onLobby: Function, audio: object}} actions */
export function createGameUI({ onStart, onResume, onRestart, onCamp, onLobby, audio }) {
  const hud = byId('hud');
  const screen = byId('screen');
  const light = byId('light-panel');
  const lightBar = byId('light-bar');
  const lightValue = byId('light-value');
  const room = byId('room');
  const enemies = byId('enemies');
  const ash = byId('ash');
  const bossPanel = byId('boss-panel');
  const bossName = byId('boss-name');
  const bossBar = byId('boss-bar');
  const bossHealth = byId('boss-health');
  const phase = byId('boss-status');
  const restore = byId('restore');
  const stats = byId('performance');
  const start = byId('start');
  const resume = byId('resume');
  const restart = byId('restart');
  const waveBanner = byId('wave-banner');
  let waveTimer;
  let restoreTimer;
  let frames = 0;
  let lastSample = 0;
  let cleared = 0;
  let resultOpenedAt = null;

  applyStaticText();
  const settings = createAudioSettings(byId('settings'), audio);
  const soon = createComingSoon(byId('coming-soon'));
  for (const button of screen.querySelectorAll('.locked')) {
    button.addEventListener('click', () => soon.show(button));
  }
  byId('lobby-settings').addEventListener('click', settings.open);
  byId('pause-settings').addEventListener('click', settings.open);
  byId('result-lobby').addEventListener('click', onLobby);
  byId('camp-lobby').addEventListener('click', onLobby);
  start.addEventListener('click', onStart);
  resume.addEventListener('click', onResume);
  restart.addEventListener('click', onRestart);
  byId('enter-camp').addEventListener('click', onCamp);
  screen.addEventListener('cancel', event => {
    event.preventDefault();
    if (screen.dataset.mode === 'menu' || screen.dataset.mode === 'paused') settings.open();
  });
  function guardResultInput(event) {
    const key = event.target.closest?.('button') ? undefined : event.key;
    if (resultOpenedAt === null || !blocksResultInput(performance.now() - resultOpenedAt, key)) return;
    event.preventDefault();
    // Vẫn cho input nhận keyup để xoá phím di chuyển đã giữ từ trước khi thua.
    if (event.type !== 'keyup') event.stopImmediatePropagation();
  }
  // Chặn cả phím tắt ở window trước khi chúng tới trình điều khiển lượt chơi.
  window.addEventListener('keydown', guardResultInput, true);
  screen.addEventListener('keyup', guardResultInput);
  screen.addEventListener('pointerdown', guardResultInput, true);
  screen.addEventListener('click', guardResultInput, true);
  // Giữ các phím điều hướng trong dialog. Enter khởi động từ nút chính hoặc nền sảnh.
  screen.addEventListener('keydown', (event) => {
    const button = event.target.closest('button');
    if (screen.dataset.mode === 'menu' && event.key === 'Enter' && (!button || button === start)) {
      event.preventDefault();
      if (!event.repeat) onStart();
    }
    event.stopPropagation();
  });

  function showScreen(mode, state) {
    const results = mode === 'lost' || mode === 'won';
    const inCamp = mode === 'camp';
    const inLobby = mode === 'menu';
    soon.hide();
    screen.dataset.mode = mode;
    byId('lobby').hidden = !inLobby;
    screen.querySelector('.screen-layout').hidden = inCamp || inLobby;
    byId('camp').hidden = !inCamp;
    screen.setAttribute('aria-labelledby', inLobby ? 'lobby-title' : inCamp ? 'camp-title' : 'screen-title');
    byId('screen-title').textContent = {
      menu: TEXT.gameTitle, paused: TEXT.states.paused, lost: TEXT.states.lost, won: TEXT.states.won, camp: TEXT.camp.title,
    }[mode];
    byId('controls').hidden = mode !== 'paused';
    byId('results').hidden = !results;
    resume.hidden = mode !== 'paused';
    byId('pause-settings').hidden = mode !== 'paused';
    restart.hidden = !(mode === 'paused' || results);
    byId('result-lobby').hidden = !(results || mode === 'paused');
    hud.hidden = mode !== 'paused';
    if (results) {
      byId('result-rooms').textContent = `${cleared}/${state.room.total}`;
      byId('result-kills').textContent = state.kills;
      byId('result-ash').textContent = state.ash;
      byId('result-time').textContent = formatTime(state.time);
    }
    resultOpenedAt = results ? performance.now() : null;
    if (!screen.open) screen.showModal();
    if (results || inCamp) {
      screen.tabIndex = -1;
      screen.focus();
    } else {
      (inLobby ? start : resume).focus();
    }
    if (!stats.hidden) screen.append(stats);
  }

  function play() {
    resultOpenedAt = null;
    soon.hide();
    if (screen.open) screen.close();
    hud.hidden = false;
    if (!stats.hidden) document.body.append(stats);
    byId('game').focus();
  }

  function update(state) {
    if (hud.hidden) return;
    const percent = healthPercent(state.light.value, state.light.max);
    if (lightBar.value !== percent) lightBar.value = percent;
    setText(lightValue, `${Math.ceil(state.light.value)} / ${state.light.max}`);
    const wave = state.room.totalWaves > 1 ? ` · ${TEXT.ui.wave} ${Math.max(1, state.room.wave)}/${state.room.totalWaves}` : '';
    setText(room, `${TEXT.ui.room} ${state.room.index}/${state.room.total}${wave}`);
    setText(enemies, `${state.enemies.length} ${TEXT.ui.enemiesLeft}`);
    setText(ash, `${state.ash} ${TEXT.resources.ash}`);
    const boss = state.room.isBoss && state.enemies.find(isBoss);
    bossPanel.hidden = !boss;
    if (!boss) return;
    const hp = healthPercent(boss.hp, boss.maxHp);
    if (bossBar.value !== hp) bossBar.value = hp;
    bossPanel.classList.toggle('enraged', boss.enraged);
    setText(bossName, boss.enraged ? `${TEXT.enemies.boss} · ${TEXT.states.enraged}` : TEXT.enemies.boss);
    setText(bossHealth, `${hp}%`);
    setText(phase, bossStatus(boss));
  }

  function handleEvents(events, state) {
    for (const event of events) {
      if (event.type === 'playerHit') {
        light.classList.remove('hit');
        void light.offsetWidth;
        light.classList.add('hit');
      }
      if (event.type === 'roomCleared' || event.type === 'runWon') cleared++;
    }
    // Màn "Chiến thắng" / "Đèn đã tắt" do main.js mở khi cảnh bossVictory / defeat xong (T25).
    // Hồi sáng cùng bước với lúc mở màn chọn thẻ hoặc màn thắng.
    const healed = events.find((event) => event.type === 'lightRestored');
    if (healed?.amount > 0) {
      (document.querySelector('dialog:modal') ?? light).append(restore);
      restore.textContent = `+${Math.round(healed.amount)}`;
      restore.setAttribute('aria-label', `Hồi ${Math.round(healed.amount)} ${TEXT.resources.light}`);
      restore.hidden = false;
      clearTimeout(restoreTimer);
      restoreTimer = setTimeout(() => { restore.hidden = true; }, 2000);
    }
    const incoming = events.find((event) => event.type === 'waveIncoming');
    if (incoming) {
      waveBanner.textContent = `${TEXT.states.waveIncoming} · ${TEXT.ui.wave} ${incoming.wave}/${incoming.totalWaves}`;
      waveBanner.hidden = false;
      clearTimeout(waveTimer);
      waveTimer = setTimeout(() => { waveBanner.hidden = true; }, Math.max(1200, incoming.delay * 1000 + 600));
    }
    if (!stats.hidden && events.some((event) => event.type === 'roomCleared')) {
      (document.querySelector('dialog:modal') ?? document.body).append(stats);
    }
  }

  function toggleStats() {
    stats.hidden = !stats.hidden;
    if (stats.hidden) return;
    (document.querySelector('dialog:modal') ?? document.body).append(stats);
    stats.textContent = '… FPS';
    frames = 0;
    lastSample = performance.now();
  }

  function updateStats(now, readInfo) {
    if (stats.hidden) return;
    frames++;
    if (now - lastSample < 500) return;
    const fps = Math.round(frames * 1000 / (now - lastSample));
    setText(stats, `${fps} FPS · ${readInfo().drawCalls} draw call`);
    frames = 0;
    lastSample = now;
  }

  function newRun(startingCard) {
    cleared = 0;
    clearTimeout(restoreTimer);
    restore.hidden = true;
    clearTimeout(waveTimer);
    waveBanner.hidden = true;
    light.classList.remove('hit');
    play();
    if (startingCard) {
      waveBanner.textContent = TEXT.camp.startingCard(TEXT.upgrades[startingCard.id].name);
      waveBanner.hidden = false;
      waveTimer = setTimeout(() => { waveBanner.hidden = true; }, 2500);
    }
  }

  function showLobby(ashBalance) {
    byId('lobby-ash').textContent = ashBalance;
    showScreen('menu');
  }
  return { play, newRun, update, showScreen, showLobby, handleEvents, toggleStats, updateStats, syncMute: settings.syncMute };
}
