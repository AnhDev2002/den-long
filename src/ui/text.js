// MỌI TÊN GỌI HIỂN THỊ TRONG GAME NẰM Ở ĐÂY.
// Muốn đổi tên game, tên chiêu, tên quái, trạng thái... chỉ cần sửa file này.
// Code logic vẫn dùng mã tiếng Anh (crawler, burst, ...), không đổi theo tên hiển thị.
// Bộ tên hiện tại: "Huyền bí Hán Việt".

export const TEXT = Object.freeze({
  gameTitle: 'Đèn Lồng Cuối Cùng', // tên game: bạn sẽ đặt lại

  skills: Object.freeze({
    attack: 'Hỏa Trảm', // chém thường
    burst: 'Quang Bộc', // bùng sáng
    dash: 'Ảnh Bộ', // lướt
  }),

  enemies: Object.freeze({
    crawler: 'Ảnh Trùng', // cận chiến
    spitter: 'Độc Ảnh', // bắn từ xa
    bomber: 'Bạo Ảnh', // tự nổ
    boss: 'Thôn Đăng Ma', // boss phòng cuối
    pillar: 'Ám Trụ', // cột che chắn cho boss
  }),

  resources: Object.freeze({
    light: 'Linh Quang', // ánh sáng = máu
    ash: 'Hồn Tro', // tiền tệ rơi từ quái
    upgrade: 'Đăng Tâm', // thẻ nâng cấp sau mỗi phòng
  }),

  states: Object.freeze({
    shielded: 'Ám trụ hộ thể: phá hết Ám Trụ', // boss còn cột che chắn
    exposed: 'PHÁ PHÒNG', // boss lộ điểm yếu
    enraged: 'Cuồng hóa', // boss dưới nửa máu
    lost: 'Đăng diệt', // màn thua
    won: 'Quang phục', // màn thắng
    waveIncoming: 'Ảnh triều dâng', // sắp có đợt quái mới
    paused: 'Tạm dừng',
  }),

  ui: Object.freeze({
    room: 'Phòng',
    wave: 'Đợt',
    enemiesLeft: 'yêu vật',
    move: 'Di chuyển',
    pause: 'Tạm dừng',
    start: 'Bắt đầu',
    resume: 'Tiếp tục',
    restart: 'Chơi lại',
    roomsCleared: 'Phòng đã qua',
    kills: 'Yêu vật đã diệt',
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
 * Ví dụ <span data-text="skills.burst"></span> sẽ hiện "Quang Bộc".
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
