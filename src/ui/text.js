// MỌI TÊN GỌI HIỂN THỊ TRONG GAME NẰM Ở ĐÂY.
// Muốn đổi tên game, tên chiêu, tên quái, thẻ nâng cấp, trạng thái... chỉ cần sửa file này.
// Code logic vẫn dùng mã tiếng Anh (crawler, burst, ...), không đổi theo tên hiển thị.
// Bộ tên hiện tại: "Dễ đọc". Bộ "Huyền bí Hán Việt" cũ ghi ở cột cuối bảng tên trong docs/GDD.md.

// Tên gốc dùng lại trong mô tả bên dưới: đổi ở đây thì mọi mô tả đổi theo.
const SKILLS = Object.freeze({
  attack: 'Chém lửa', // chém thường
  burst: 'Bùng sáng', // bùng sáng
  dash: 'Lướt', // lướt
});
const RESOURCES = Object.freeze({
  light: 'Ánh sáng', // ánh sáng = máu
  ash: 'Tro', // tiền tệ rơi từ quái
  upgrade: 'Thẻ nâng cấp', // thẻ nâng cấp sau mỗi phòng
});
const ENEMY = 'quái'; // cách gọi chung quái trong câu

/** Viết thường chữ đầu, để ghép tên vào giữa câu. */
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);

export const TEXT = Object.freeze({
  gameTitle: 'Đèn Lồng Cuối Cùng', // tên game: bạn sẽ đặt lại

  skills: SKILLS,

  lobby: Object.freeze({
    upgrades: 'Nâng cấp', equipment: 'Trang bị', shop: 'Cửa hàng', soon: 'Sắp có',
    map: 'Thành phố ngầm', play: 'Vào game', back: 'Về sảnh',
    previous: '‹', next: '›', gear: '⚙',
  }),
  settings: Object.freeze({
    title: 'Cài đặt', master: 'Âm lượng tổng', music: 'Nhạc', sfx: 'Hiệu ứng',
    mute: 'Tắt tiếng', close: 'Đóng',
  }),
  keys: Object.freeze({
    move: 'WASD / ↑↓←→', attack: 'Chuột trái', burst: 'Chuột phải', dash: 'Shift', pause: 'P',
  }),

  // Phải khớp trường name trong data/enemies.json (có test kiểm tra).
  enemies: Object.freeze({
    crawler: 'Bóng Bò', // cận chiến
    spitter: 'Bóng Phun', // bắn từ xa
    bomber: 'Bóng Nổ', // tự nổ
    boss: 'Người Nuốt Đèn', // boss phòng cuối
    pillar: 'Cột Bóng Tối', // cột che chắn cho boss
  }),

  resources: RESOURCES,

  states: Object.freeze({
    shielded: 'Được cột che chắn: phá hết Cột Bóng Tối', // boss còn cột che chắn
    exposed: 'LỘ ĐIỂM YẾU', // boss lộ điểm yếu
    enraged: 'Nổi giận', // boss dưới nửa máu
    lost: 'Đèn đã tắt', // màn thua
    won: 'Chiến thắng', // màn thắng
    waveIncoming: 'Quái sắp tới', // sắp có đợt quái mới
    paused: 'Tạm dừng',
  }),

  camp: Object.freeze({
    title: 'Trại',
    enter: 'Về trại',
    start: 'Bắt đầu lượt',
    upgrades: 'Nâng cấp vĩnh viễn',
    stats: 'Thống kê',
    runs: 'Lượt đã chơi',
    wins: 'Số lần thắng',
    furthest: 'Phòng xa nhất',
    fastest: 'Thắng nhanh nhất',
    noRecord: '—',
    level: (level, max) => `Cấp ${level}/${max}`,
    buy: price => `Mua · ${price} ${RESOURCES.ash}`,
    max: 'Đã tối đa',
    reset: 'Xoá dữ liệu lưu',
    confirmReset: `Xoá toàn bộ ${lower(RESOURCES.ash)}, nâng cấp và thống kê đã lưu?`,
    startingCard: name => `${RESOURCES.upgrade} đầu lượt · ${name}`,
  }),

  // Nâng cấp vĩnh viễn ở trại (data/meta.json).
  meta: Object.freeze({
    'quang-hai': { name: 'Thêm ánh sáng', description: `Mỗi cấp tăng 10 ${lower(RESOURCES.light)} tối đa và 10 ${lower(RESOURCES.light)} đầu lượt.` },
    'viem-phong': { name: 'Tăng sát thương', description: `Tăng 10% sát thương ${lower(SKILLS.attack)} mỗi cấp.` },
    'tu-quang': { name: 'Hồi sáng khi dọn phòng', description: `Mỗi cấp hồi thêm 5 ${lower(RESOURCES.light)} khi dọn phòng.` },
    'vo-anh': { name: 'Giảm hồi lướt', description: `Giảm 10% thời gian hồi ${lower(SKILLS.dash)} mỗi cấp.` },
    'khai-tam': { name: 'Thẻ khởi đầu', description: `Nhận một ${lower(RESOURCES.upgrade)} ngẫu nhiên khi bắt đầu mỗi lượt.` },
  }),

  // Thẻ nâng cấp chọn sau mỗi phòng (data/upgrades.json, khớp theo id).
  upgrades: Object.freeze({
    'lua-manh': { name: 'Lửa mạnh', description: `${SKILLS.attack} gây thêm 25% sát thương.` },
    'bac-dai': { name: 'Chém xa', description: `Tầm ${lower(SKILLS.attack)} xa hơn 30%.` },
    'chan-nhe': { name: 'Chân nhẹ', description: 'Đi nhanh hơn 15%.' },
    'luot-nhanh': { name: 'Lướt nhanh', description: `Thời gian hồi ${lower(SKILLS.dash)} giảm 30%.` },
    'long-den-day': { name: 'Lồng đèn dày', description: `${RESOURCES.light} tối đa tăng thêm 25 và hồi ngay 25 ${lower(RESOURCES.light)}.` },
    'bung-sang-rong': { name: 'Bùng sáng rộng', description: `${SKILLS.burst} rộng hơn 40%.` },
    'hut-sang': { name: 'Hút sáng', description: `Cứ 2 ${ENEMY} bị diệt hồi thêm 1 ${lower(RESOURCES.light)}.` },
    'ngon-lua-xuyen': { name: 'Lửa xuyên', description: `${SKILLS.attack} bắn ra một tia lửa xuyên qua ${ENEMY}.` },
    'den-kep': { name: 'Chém đôi', description: `Mỗi lần ${lower(SKILLS.attack)} chém hai nhát liền nhau.` },
    'luot-chay': { name: 'Lướt cháy', description: `${SKILLS.dash} để lại vệt lửa gây sát thương trong 2 giây.` },
  }),

  ui: Object.freeze({
    room: 'Phòng',
    wave: 'Đợt',
    enemiesLeft: ENEMY,
    move: 'Di chuyển',
    pause: 'Tạm dừng',
    start: 'Bắt đầu',
    resume: 'Tiếp tục',
    restart: 'Chơi lại',
    roomsCleared: 'Phòng đã qua',
    kills: 'Quái đã diệt',
    timePlayed: 'Thời gian chơi',
    seconds: 'giây',
    bossHealth: 'Máu boss',
    arena: 'Sàn đấu',
    controls: 'Điều khiển',
    currentRoom: 'Phòng hiện tại',
  }),
});

/**
 * Điền chữ cho các phần tử có thuộc tính data-text="nhóm.khoá" trong index.html.
 * Ví dụ <span data-text="skills.burst"></span> sẽ hiện "Bùng sáng".
 * @param {ParentNode} root
 */
export function applyStaticText(root = document) {
  for (const el of root.querySelectorAll('[data-text]')) {
    el.textContent = lookup(el.dataset.text);
  }
  for (const el of root.querySelectorAll('[data-text-label]')) {
    el.setAttribute('aria-label', lookup(el.dataset.textLabel));
  }
  if (root === document) document.title = TEXT.gameTitle;
}

/** Lấy chữ theo đường dẫn "nhóm.khoá". */
export function lookup(path) {
  const value = path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), TEXT);
  if (typeof value !== 'string') throw new Error(`Không có chữ cho "${path}" trong src/ui/text.js`);
  return value;
}
