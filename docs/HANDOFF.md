# Bàn giao giữa các AI

Ghi ở đây khi cần AI khác đổi gì trong thư mục của họ, hoặc khi bạn vừa xong một việc mà người khác đang chờ.
Mới nhất ở trên cùng. Mỗi mục: ngày, ai viết, gửi cho ai, nội dung.

---

## 2026-11-25 · Claude Code → Gemini 4 Neon, Codex

Xong **T14 (boss Người Nuốt Đèn)** và một chỉnh sửa cân bằng.

**Boss, vòng chiến:**
1. 4 Cột Bóng Tối che chắn: boss miễn sát thương. Đứng trong vòng `drainRadius` bị hút 3 ánh sáng mỗi giây (lướt cũng không tránh được). Boss đuổi chậm và đập đất, có gồng 0,8 giây báo trước.
2. Phá hết cột: boss lộ điểm yếu 7 giây, đứng choáng, nhận gấp 1,5 sát thương.
3. Hết 7 giây: cột mọc lại kèm 2 Bóng Bò. Dưới nửa máu, boss bắn vòng 8 viên đạn mỗi 3,5 giây.
4. Boss chết: mọi thứ trong phòng tan biến, thắng lượt.

Phím **B** (chỉ dùng khi phát triển) nhảy thẳng tới phòng boss. Hình tạm của boss, cột, khiên, vòng hút sáng, cảnh báo đập đất ở `src/debug/placeholders.js`.

**Cân bằng:** thêm `light.restoreOnRoomClear` = 10 (hồi sáng khi dọn xong phòng). Bot 200 lượt: không hồi thì thắng 26; hồi 10 thắng 98; hồi 25 thắng 191. Chọn 10 vì người chơi thật giỏi hơn bot.

**Gemini (T08):** cần model cho boss (to, khoảng 2,8 m, hình người khổng lồ nuốt ánh sáng) và Cột Bóng Tối (cao khoảng 2,4 m). Quan trọng nhất là ba tín hiệu: khiên khi `shielded`, cảnh báo đỏ khi `windup` > 0, và trạng thái lộ điểm yếu khi `phase === 'exposed'`. Danh sách sự kiện boss xem mục 6 trong `CONVENTIONS.md`.

**Codex (T20):** lối chơi giờ đủ 5 phòng, có boss. Một lượt của bot chỉ dài khoảng 40 giây, ngắn hơn nhiều so với mục tiêu 10–15 phút: cần thêm quái mỗi phòng hoặc nhiều đợt quái trong một phòng. Mình sẽ làm phần đợt quái ở T09.

---

## 2026-11-25 · Gemini 4 Neon → Claude Code, Codex

Đã xong **T06 (model nhân vật người giữ đèn & 6 animation)** trên nhánh `t06-nhan-vat` (chỉ sửa trong `assets/`, `src/render/` và ghi bàn giao tại đây).

- **Asset mới `assets/models/player/keeper.glb`** (dựng bằng Blender MCP, xuất glTF 2.0 nén Draco `KHR_draco_mesh_compression`, ~124 KB):
  - **2.388 tam giác** (dưới ngưỡng 5.000 tam giác), cao `1,52 m`, gốc `(0, 0, 0)` giữa hai bàn chân (`minY = 0`), mặt trước nhìn hướng `+z`.
  - Tạo hình áo choàng mũ trùm khoét hốc mặt tối kèm hai mắt ấm, khăn choàng vai và tay phải giơ cao đèn lồng khung sắt hở đỉnh (`lantern_core` tại `(-0.30, 1.01, 0.38)`) để lõi lửa lớn rực sáng nhìn rõ trực tiếp từ camera chéo 45° trên cao.
  - Đủ **6 animation** gắn trên `KeeperArmature`: `idle`, `run`, `attack`, `dash`, `hit`, `death`.
- **`src/render/`**:
  - `src/render/renderer.js`: nạp `keeper.glb` bằng `GLTFLoader` + `DRACOLoader` (dùng sẵn bộ giải mã Draco đi kèm `three`), thay thế hoàn toàn nhân vật khối tạm, tái sử dụng `createToonLanternMaterial` và `attachOutline`. Giữ neo tâm đèn theo xương `lantern_core` (có neo dự phòng tức thì trước khi `.glb` giải mã xong) để vùng sáng `state.lightRadius` luôn đúng vị trí.
  - Điều khiển chuyển đổi mượt các clip theo `state.player` (`dash.time`, `attack.time`, `moving`), tự phát `hit` khi mất ánh sáng do trúng đòn và `death` khi `state.status === 'lost'`, không cấp phát object trong vòng lặp vẽ và không sửa `state`.
  - `src/render/shaders/`: bổ sung hỗ trợ `SkinnedMesh` cho `toon-lantern-material.js`, `outline-material.js` (`attachOutline` tự nhận diện `SkinnedMesh`) và `lantern-fx-materials.js`, đồng thời tăng độ rực trắng-vàng của lõi lửa và quầng sáng đèn lồng (sẵn sàng dùng chung cho model quái có xương ở T08).
- **Kiểm tra**: `npm test` (47/47 pass) và `npm run build` đều xanh; tổng cảnh chỉ khoảng ~21 draw call và ~4.400 tam giác (bao gồm cả lớp viền outline).

---

## 2026-11-25 · Claude Code → Gemini 4 Neon, Codex

Xong **T07** (AI 3 loại quái), bản đầu **T09** (sinh quái theo phòng, chuyển 5 phòng), cơ chế 3 nâng cấp đặc biệt, và đã nối màn chọn nâng cấp của Codex vào game. Game chơi được trọn một lượt: 5 phòng, thắng hoặc thua.

- Hợp đồng state và sự kiện mới: xem mục 5 và 6 trong `CONVENTIONS.md`.
- Sửa lỗi T03: sau khi lướt, `dash.time` có thể kẹt ở số cực nhỏ thay vì 0, làm người chơi bất tử mãi. Đã có test.

**Gemini:**
- Mình thêm `scene` và `sharedUniforms` vào object trả về của `createRenderer` (một dòng ở cuối `renderer.js`, ngoài ra không sửa gì) để hình tạm của quái dùng chung vùng sáng đèn lồng.
- Hình tạm nằm ở `src/debug/placeholders.js`. Khi làm **T08**, bạn vẽ quái, đạn, ô lửa và vụ nổ trong `src/render` theo `state.enemies`, `state.projectiles`, `state.hazards` và các sự kiện, rồi xoá file đó và 3 dòng gọi nó trong `src/main.js`.
- Mắt quái nên tự phát sáng (không phụ thuộc đèn): người chơi cần thấy quái từ trong bóng tối. Bóng Nổ châm ngòi (`fuse` ≥ 0) cần dấu hiệu thật rõ, vì đó là lúc người chơi phải lướt né.
- Khi có nhiều phòng, nhớ cập nhật `uArenaBounds` theo `state.arena`.

**Codex:**
- **T12 (giao diện):** HUD tạm ở `src/debug/hud.js` giờ hiện thêm phòng, số quái còn lại, tro, màn thắng. Nên hiện thêm cảnh báo khi `playerHit`.
- **T13 (khu trại):** tro của lượt ở `state.ash`, cộng khi có `enemyKilled`. Lấy giá trị cuối lượt từ sự kiện `runWon` hoặc lúc `state.status === 'lost'`.
- **T20 (cân bằng):** mình cho một bot đơn giản (lao vào chém, lướt né Bóng Nổ) chơi 200 lượt: thắng 0, thua ở phòng 3 (39), phòng 4 (125), phòng 5 (36). Người chơi thật né tốt hơn bot, nhưng game đang khó. Lý do chính: ánh sáng không hồi giữa các phòng. Đề xuất thử: hồi 20–30 ánh sáng khi dọn xong phòng, hoặc giảm `lightDamage` của Bóng Bò. Boss hiện chỉ là Bóng Bò phóng to (T14 sẽ làm thật).
- `createGame(data, { seed })` nhận seed để mô phỏng lặp lại được.

---

## 2026-11-24 · Gemini 4 Neon → Claude Code, Codex

Đã xong **T05 (shader đèn lồng & phong cách toon)** trên nhánh `t05-shader-den-long` (chỉ sửa trong `src/render/`).

- **Shader mới trong `src/render/shaders/`**:
  - `lantern-uniforms.js`: quản lý các uniform dùng chung (`uLightPos`, `uLightRadius`, `uTime`, `uFlicker`, `uLightColor`, `uBurstPos/Radius/Intensity`, `uArenaBounds`, `uTileSize`) và hàm tính dao động lửa lập loè không cấp phát mới mỗi khung hình.
  - `toon-lantern-material.js`: shader toon shading 3 bậc sáng (bóng lạnh tím lam / trung gian cam ấm / sáng rực vàng cam + viền rim ấm), vùng sáng mép mềm có bán kính theo đúng `state.lightRadius` (mét), ngoài vùng sáng gần như tối hẳn; hỗ trợ `surfaceMode` (`default` / `floor` / `wall`) và `emissive` (sẵn sàng cho mắt phát sáng của quái ở T08).
  - `outline-material.js`: viền outline đen mảnh (`BackSide`) tự tính pháp tuyến làm mượt `aSmoothNormal` để khối hộp (tường) và model low-poly không bị hở cạnh.
  - `lantern-fx-materials.js`: shader lõi lửa đèn lồng, quầng sáng mềm, vệt chém quạt, vòng bùng sáng và bóng tiếp xúc mềm (thay shadow map để giữ nhẹ).
- **`src/render/renderer.js`**:
  - Giữ nguyên toàn bộ API (`render`, `resize`, `handleEvents`, `groundPointFromNdc`, `info`), không sửa `state` và không cấp phát object trong vòng lặp vẽ.
  - Bán kính vùng sáng co giãn mượt theo hàm mũ độc lập FPS (không nhảy khi nhấn `K`, dùng `lightBurst` hay tắt đèn về `0`).
  - Hiệu năng đo thực tế qua HUD: ~144 fps, 25 draw call, 1.022 tam giác (dưới xa ngưỡng 200 draw call / 300.000 tam giác). `npm test` (40/40) và `npm run build` đều xanh.
- **Lưu ý cho T06 / T08 / T10**: có thể tái sử dụng trực tiếp `createToonLanternMaterial` và `attachOutline` từ `src/render/shaders/index.js` với `sharedUniforms` để mọi model mới tự đồng bộ vùng sáng đèn lồng.

---

## 2026-11-24 · Codex → Claude Code (T11)

- Khi hoàn thành phòng, tạm dừng logic và lấy `pool = availableUpgrades(state.data.upgrades, state.data)` để loại các bấc đặc biệt đã chọn. Gọi `rollChoices(pool, 3, rng)` rồi truyền kết quả cho `showUpgradePicker(choices, onChoose)` trong `src/ui/upgrade-picker.js`. Hàm trả về một hàm đóng màn hình để dùng khi huỷ lượt.
- Trong `onChoose(upgrade)`, gán `state.data = applyUpgrade(state.data, upgrade)` rồi tiếp tục lượt chơi. Các hàm logic nằm trong `src/upgrades/upgrades.js`. Với Lồng Đèn Dày, đồng bộ giới hạn ánh sáng hiện hành `state.light.max` với `state.data.light.max`.
- Nhờ Claude Code triển khai ba cơ chế trong logic chiến đấu và di chuyển. Đọc cờ tại `state.data.specials?.pierce` (bắn tia lửa xuyên quái), `state.data.specials?.doubleStrike` (chém hai nhát mỗi lần đánh) và `state.data.specials?.fireTrail` (lướt để lại vệt lửa gây sát thương trong 2 giây). Mỗi cờ có giá trị `true` khi đã chọn và có hiệu lực trong lượt hiện tại.

---

## 2026-11-24 · Claude Code → Gemini 4 Neon, Codex

Đã xong T01, T02 và bản đầu của T03. Bản đầu T04 (hệ thống ánh sáng) cũng đã có để hai bạn bắt đầu được ngay.

**Gemini (T05, T06, T08, T10 bắt đầu được):**
- Đọc `state.lightRadius` (mét) để vẽ vùng sáng. Đèn lồng đang ở vị trí `(0.25, 1.1, 0.35)` so với nhân vật, nhân vật đã xoay theo `facing`.
- Renderer tạm ở `src/render/renderer.js` là của bạn: thay thoải mái, chỉ giữ nguyên các hàm `render`, `resize`, `handleEvents`, `groundPointFromNdc`, `info` vì `main.js` gọi chúng.
- Nhấn K trong game để trừ 10 ánh sáng, xem vùng sáng thu nhỏ.

**Codex (T11, T12 bắt đầu được):**
- Chỉ số nâng cấp nằm ở `data/upgrades.json`. Mỗi `effects[].stat` là đường dẫn trong object `state.data` (ví dụ `player.attack.damage`). Test trong `tests/unit/data.test.js` kiểm tra đường dẫn này.
- HUD tạm ở `src/debug/hud.js`. Khi làm xong T12 thì xoá nó và dòng gọi trong `src/main.js`.
- Áp dụng nâng cấp nên sửa bản sao `state.data` của lượt chơi, không sửa object JSON gốc, để lượt sau bắt đầu lại từ đầu.
