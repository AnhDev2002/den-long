import { formatTime } from './format.js';
import { TEXT } from './text.js';
import './camp.css';

/** @param {object[]} catalog @param {{onBuy: Function, onReset: Function, onStart: Function}} actions */
export function createCamp(catalog, { onBuy, onReset, onStart }) {
  const root = document.getElementById('camp');
  const list = document.getElementById('camp-items');
  let acceptAt = 0;
  function guard() {
    acceptAt = performance.now() + 400;
  }
  root.addEventListener('click', event => {
    if (performance.now() < acceptAt) {
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (event.target.closest('button')) guard();
  }, true);
  root.addEventListener('keydown', event => {
    if (event.repeat || performance.now() < acceptAt) event.preventDefault();
    event.stopPropagation();
  });

  const rows = catalog.map(item => {
    const copy = TEXT.meta[item.id];
    const row = document.createElement('li');
    const details = document.createElement('div');
    const name = document.createElement('strong');
    const level = document.createElement('small');
    const description = document.createElement('p');
    const buy = document.createElement('button');
    name.textContent = copy.name;
    description.textContent = copy.description;
    buy.type = 'button';
    buy.addEventListener('click', () => onBuy(item));
    details.append(name, level, description);
    row.append(details, buy);
    list.append(row);
    return { item, level, buy };
  });

  document.getElementById('camp-start').addEventListener('click', onStart);
  document.getElementById('camp-reset').addEventListener('click', () => {
    if (window.confirm(TEXT.camp.confirmReset)) onReset();
    guard();
  });

  function render(save) {
    document.getElementById('camp-ash').textContent = save.ash;
    document.getElementById('camp-runs').textContent = save.completedRuns.length;
    document.getElementById('camp-wins').textContent = save.wins;
    document.getElementById('camp-furthest').textContent = save.furthestRoom || TEXT.camp.noRecord;
    document.getElementById('camp-fastest').textContent = save.bestTime === null ? TEXT.camp.noRecord : formatTime(save.bestTime);
    for (const { item, level, buy } of rows) {
      const current = save.levels[item.id] ?? 0;
      const price = item.prices[current];
      level.textContent = TEXT.camp.level(current, item.prices.length);
      buy.disabled = price === undefined || save.ash < price;
      buy.textContent = price === undefined ? TEXT.camp.max : TEXT.camp.buy(price);
      buy.setAttribute('aria-label', `${TEXT.meta[item.id].name} · ${buy.textContent}`);
    }
  }
  return { render, open(save) { guard(); render(save); } };
}
