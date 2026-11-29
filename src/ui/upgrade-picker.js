import './upgrade-picker.css';
import { TEXT } from './text.js';

const OPENING_GUARD_MS = 400;

/**
 * Hiện các thẻ đã rút. Bên gọi tạm dừng lượt chơi và xử lý thẻ được chọn.
 * @param {import('../upgrades/upgrades.js').Upgrade[]} choices Từ một đến ba thẻ.
 * @param {(upgrade: import('../upgrades/upgrades.js').Upgrade) => void} onChoose
 * @returns {() => void} Đóng màn hình khi huỷ lượt chơi.
 */
export function showUpgradePicker(choices, onChoose) {
  if (choices.length < 1 || choices.length > 3) {
    throw new RangeError('Cần từ một đến ba thẻ nâng cấp.');
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'upgrade-picker';
  dialog.tabIndex = -1;
  const title = document.createElement('h2');
  title.textContent = `Chọn ${TEXT.resources.upgrade}`;
  dialog.setAttribute('aria-label', title.textContent);
  const cards = document.createElement('div');
  cards.className = 'upgrade-picker-cards';
  dialog.append(title, cards);

  function close() {
    dialog.close();
    dialog.remove();
  }
  function choose(upgrade) {
    if (!dialog.open) return;
    close();
    onChoose(upgrade);
  }

  choices.forEach((upgrade, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    const shortcut = String(index + 1);
    button.setAttribute('aria-keyshortcuts', shortcut);
    const key = document.createElement('kbd');
    key.textContent = shortcut;
    const name = document.createElement('strong');
    const copy = TEXT.upgrades[upgrade.id];
    name.textContent = copy.name;
    const description = document.createElement('span');
    description.textContent = copy.description;
    button.append(key, name, description);
    button.addEventListener('click', (event) => {
      // Click sinh từ bàn phím có detail bằng 0.
      if (event.detail > 0 && performance.now() >= acceptInputAt) choose(upgrade);
    });
    cards.append(button);
  });
  dialog.addEventListener('cancel', (event) => event.preventDefault());
  dialog.addEventListener('close', () => {
    // Khi chọn thẻ hoặc huỷ lượt, close() đã gỡ dialog khỏi DOM.
    if (dialog.isConnected && !dialog.open) {
      dialog.showModal();
      dialog.focus();
    }
  });
  dialog.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (performance.now() < acceptInputAt || event.key === ' ' || event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const index = ['1', '2', '3'].indexOf(event.key);
    if (!choices[index]) return;
    event.preventDefault();
    if (!event.repeat) choose(choices[index]);
  });
  document.body.append(dialog);
  dialog.showModal();
  const acceptInputAt = performance.now() + OPENING_GUARD_MS;
  dialog.focus();
  return close;
}
