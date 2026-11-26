import { bossStatus, formatTime, healthPercent } from './format.js';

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

/** @param {{onStart: Function, onResume: Function, onRestart: Function}} actions */
export function createGameUI({ onStart, onResume, onRestart }) {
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
  let restoreTimer;
  let frames = 0;
  let lastSample = 0;
  let cleared = 0;
  let resultOpenedAt = null;

  start.addEventListener('click', onStart);
  resume.addEventListener('click', onResume);
  restart.addEventListener('click', onRestart);
  screen.addEventListener('cancel', (event) => event.preventDefault());
  function guardResultInput(event) {
    if (resultOpenedAt === null || !blocksResultInput(performance.now() - resultOpenedAt, event.key)) return;
    event.preventDefault();
    // Vẫn cho input nhận keyup để xoá phím di chuyển đã giữ từ trước khi thua.
    if (event.type !== 'keyup') event.stopImmediatePropagation();
  }
  // Chặn cả phím tắt ở window trước khi chúng tới trình điều khiển lượt chơi.
  window.addEventListener('keydown', guardResultInput, true);
  screen.addEventListener('keyup', guardResultInput);
  screen.addEventListener('pointerdown', guardResultInput, true);
  screen.addEventListener('click', guardResultInput, true);
  // Space trên nút của menu phải kích hoạt nút, tránh lọt vào input lướt.
  screen.addEventListener('keydown', (event) => {
    if (event.code === 'Space') event.stopPropagation();
  });

  function showScreen(mode, state) {
    const results = mode === 'lost' || mode === 'won';
    screen.dataset.mode = mode;
    byId('screen-title').textContent = {
      menu: 'Đèn Lồng Cuối Cùng', paused: 'Tạm dừng', lost: 'Đèn đã tắt', won: 'Ngọn lửa đã trở lại',
    }[mode];
    byId('controls').hidden = mode !== 'menu';
    byId('results').hidden = !results;
    start.hidden = mode !== 'menu';
    resume.hidden = mode !== 'paused';
    restart.hidden = mode === 'menu';
    hud.hidden = mode !== 'paused';
    if (results) {
      byId('result-rooms').textContent = `${cleared}/${state.room.total}`;
      byId('result-kills').textContent = state.kills;
      byId('result-ash').textContent = state.ash;
      byId('result-time').textContent = formatTime(state.time);
    }
    resultOpenedAt = results ? performance.now() : null;
    if (!screen.open) screen.showModal();
    if (results) {
      screen.tabIndex = -1;
      screen.focus();
    } else {
      screen.querySelector('button:not([hidden])').focus();
    }
    if (!stats.hidden) screen.append(stats);
  }

  function play() {
    resultOpenedAt = null;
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
    setText(room, `Phòng ${state.room.index}/${state.room.total}`);
    setText(enemies, `${state.enemies.length} quái`);
    setText(ash, `${state.ash} tro`);
    const boss = state.room.isBoss && state.enemies.find(isBoss);
    bossPanel.hidden = !boss;
    if (!boss) return;
    const hp = healthPercent(boss.hp, boss.maxHp);
    if (bossBar.value !== hp) bossBar.value = hp;
    bossPanel.classList.toggle('enraged', boss.enraged);
    setText(bossName, boss.enraged ? 'Người Nuốt Đèn · Nổi giận' : 'Người Nuốt Đèn');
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
      if (event.type === 'runWon') showScreen('won', state);
    }
    if (state.status === 'lost') showScreen('lost', state);
    // Hồi sáng cùng bước với lúc mở màn chọn thẻ hoặc màn thắng.
    const healed = events.find((event) => event.type === 'lightRestored');
    if (healed?.amount > 0) {
      (document.querySelector('dialog:modal') ?? light).append(restore);
      restore.textContent = `+${Math.round(healed.amount)}`;
      restore.setAttribute('aria-label', `Hồi ${Math.round(healed.amount)} ánh sáng`);
      restore.hidden = false;
      clearTimeout(restoreTimer);
      restoreTimer = setTimeout(() => { restore.hidden = true; }, 2000);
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

  function newRun() {
    cleared = 0;
    clearTimeout(restoreTimer);
    restore.hidden = true;
    light.classList.remove('hit');
    play();
  }

  showScreen('menu');
  return { play, newRun, update, showScreen, handleEvents, toggleStats, updateStats };
}
