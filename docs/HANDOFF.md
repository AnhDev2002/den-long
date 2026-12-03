# Bàn giao giữa các AI

Ghi ở đây khi cần AI khác đổi gì trong thư mục của họ, hoặc khi bạn vừa xong một việc mà người khác đang chờ.
Mới nhất ở trên cùng. Mỗi mục: ngày, ai viết, gửi cho ai, nội dung.

---

## 2026-12-03 · Gemini 4 Neon → Claude Code, Codex

Đã hoàn thành **T31b (hoàn thiện phần hình T24 chuỗi Chém lửa 4 đòn + đẩy độ nổi bật hiệu ứng chiến đấu T31 ở camera mặc định + phím `F4` so sánh trước/sau)** trên nhánh `t31b-sua-hieu-ung` (tạo từ `main` `2eedca7`; chỉ sửa trong `src/render/`, `assets/models/player/`, `docs/screens/t31b/` và ghi bàn giao tại đây; không sửa `state`, không sửa logic).

### Việc 1 — Phần hình T24 (chuỗi Chém lửa 4 đòn)

- **Hoạt ảnh `assets/models/player/keeper.glb`** (`60 fps`, nén Draco ~`337 KB`, giữ nguyên **`2.388` tam giác**, 6 mesh gốc, xương `lantern_core` và toàn bộ 8 clip cũ; tổng **10 clip**):
  - Thời lượng đủ 10 clip: `idle` (`1,200 s`), `run` (`0,533 s`), `attack` (`0,333 s`), `attack_alt` (`0,333 s`), **`attack_thrust` (`0,333 s`)**, **`attack_finisher` (`0,600 s`)**, `dash` (`0,217 s`), `hit` (`0,250 s`), `death` (`0,750 s`), `lobby_loop` (`8,000 s`).
  - `attack_thrust` (đòn 3): lấy đà `~0,04 s` → lao đâm thẳng về trước đạt đỉnh ở `~0,08 s` → hồi về trong `0,333 s`.
  - `attack_finisher` (đòn 4): `0,00–0,15 s` hạ trọng tâm + kéo đèn rộng sang phải dồn lực → `0,15–0,27 s` quét mạnh `180°` phải→trái với squash & stretch rõ hơn ba đòn trước → `0,27–0,60 s` theo đà và hồi về.
- **Khớp clip & hiệu ứng riêng từng đòn (`src/render/character-rig.js`, `src/render/shaders/lantern-fx-materials.js`, `src/render/renderer.js`, `src/render/vfx/combat-vfx.js`)**:
  - Đọc `comboStep` (`1..4`) chọn clip: `1 -> attack`, `2 -> attack_alt`, `3 -> attack_thrust`, `4 -> attack_finisher` (nối liền từ mốc `0,15 s` sau windup, có fallback về `attack`/`attack_alt`).
  - Khi `state.player.attack.windup > 0`: đồng bộ trực tiếp đoạn `0,00–0,15 s` của `attack_finisher`, đèn lồng sáng dần và **lửa xoáy tụ quanh đèn** qua pool hạt T31 (tự tắt ngay nếu người chơi Lướt huỷ gồng).
  - Ba hình khối đòn tách biệt hoàn toàn: **Đòn 1–2** liềm lửa `100°` trái/phải; **Đòn 3** mũi giáo lửa hẹp 3D chữ thập dài `2,4 m` (`60°`, `createThrustLanceMaterial`) + dải tia lửa đâm thẳng; **Đòn 4** sóng lửa rộng `180°` bán kính `2,2 m` dày sáng hơn hẳn + **vệt cháy xém bán nguyệt trên sàn** (`createFinisherScorchMaterial`, tan dần trong `0,62 s`, nằm dưới `bossWindup`) + quạt tia lửa & rung camera nhẹ. Dùng chung 100% pool hạt T31 (không tạo hệ hạt mới).

### Việc 2 — Độ dễ đọc hiệu ứng T31 ở camera mặc định (`1280×720`, `~58,4 px/m`)

- **Chém trúng nhẹ (`enemyDamaged`, `heavy: false`)**: chớp sao chính `1,50 m` + lớp quầng sáng cộng dồn `1,85 m` quanh điểm trúng (đường kính hiển thị `> 65 px ≥ 40 px`, sống `0,18–0,20 s ≥ 0,12 s`, rút nhanh nên không che thân quái quá `0,1 s`), `16` tia lửa dày `0,098–0,122 m` (`≥ 0,09 m`, gấp >2× trước đây) sống `0,24–0,44 s` + vòng sàn `1,22 m`.
- **Trúng nặng (`heavy: true`, đòn 4, Bùng sáng)**: chớp sao `2,85 m` + quầng `3,45 m` (**`1,9×`** trúng nhẹ `≥ 1,8×`), **loé sáng cộng dồn trên sàn `2,25 m` quanh quái** (`floorFlashPool` tái sử dụng), vòng sóng kép `2,15 m` / `2,70 m`, `28` tia lửa dày `0,13–0,165 m` sống `0,30–0,50 s` và `10` mảnh vỡ sáng.
- **Quái chết (`enemyKilled`)**: nâng cấp shader khói sang `createEmberSmokeMaterial` (thân khói than bọc **viền tro cháy cam sáng rực** tự tách hẳn khỏi nền tối), sống **`0,65–0,88 s`** kèm chớp sáng ngắn + loé sàn lúc chết và `16` tia tàn tro theo `dir`; khi `byBurst === true` thì **vàng rực hẳn** (chớp `2,55 m`, loé sàn vàng `2,35 m`, khói tro vàng rực & mưa tia sáng `0,68–0,90 s`).
- **Quái hiện hình, Bóng Nổ, đạn Bóng Phun, Boss, Tro, `dashReady`, `playerBumped`**: tăng độ sáng viền và cỡ hạt đồng bộ cho camera `20 m` (vũng tối & móng vuốt `enemySpawned`, quả cầu hư vô `dark-explosion`, đuôi & `acid-splash` đạn Bóng Phun, dải sáng cong `boss.draining`, vết nứt magma & đá nảy `bossSlam`, vỡ khiên `bossExposed`), giữ nguyên cơ chế làm mờ toàn bộ hiệu ứng phụ xuống `16–18%` khi Boss gồng `bossWindup` và đóng băng 100% hạt khi `state.hitStop > 0`.

### Việc 3 — Phím so sánh `F4` (chỉ khi chạy dev)

- Trong `src/render/renderer.js` (`import.meta.env.DEV`): nhấn phím **`F4`** để **bật/tắt tức thì toàn bộ hiệu ứng T31/T31b** (hạt, loé sáng, khói viền cam, móng hiện hình, phù văn, vòm Bùng sáng, đòn 3–4, cháy xém sàn và `stagger`) ngay trong trận để so trước/sau; trạng thái in tại Console (`[DEV] Hiệu ứng T31 (F4): BẬT / TẮT`). Bản build sản phẩm tự loại bỏ phím này.

### Ảnh so sánh TRƯỚC (`F4` tắt) / SAU (`F4` bật) tại `1280×720`, Phòng 1, camera mặc định

| Tình huống | TRƯỚC (`F4` tắt) | SAU (`F4` bật — T31b) |
| --- | --- | --- |
| **1. Chém trúng nhẹ** | ![Chém trúng nhẹ — trước](screens/t31b/01-light-hit-before.png) | ![Chém trúng nhẹ — sau](screens/t31b/01-light-hit-after.png) |
| **2. Đòn 4 trúng** | ![Đòn 4 trúng — trước](screens/t31b/02-finisher-hit-before.png) | ![Đòn 4 trúng — sau](screens/t31b/02-finisher-hit-after.png) |
| **3. Quái chết** | ![Quái chết — trước](screens/t31b/03-enemy-killed-before.png) | ![Quái chết — sau](screens/t31b/03-enemy-killed-after.png) |
| **4. Bùng sáng giữa đám quái** | ![Bùng sáng — trước](screens/t31b/04-light-burst-before.png) | ![Bùng sáng — sau](screens/t31b/04-light-burst-after.png) |

*Minh hoạ thêm Đòn 3 (mũi lửa hẹp dài `2,4 m`, `144 FPS · 59 draw call`):*

![Đòn 3 mũi lửa 2,4 m](screens/t31b/05-hit3-thrust-after.png)

### Kiểm thử, bản build & đo hiệu năng (F3 HUD)

- **`npm test`**: xanh **`165/165`** test.
- **`npm run build` & `npm run preview` (`/den-long/`)**: Console **`0` lỗi đỏ**, Network **`0` lỗi 404** (`17/17` OK ở preview, `50/50` OK ở dev).
- **Phòng 1 (`/den-long/` preview)**: **`51–76 draw call`**, **`72–78 FPS`** (bình thường `62` draw call; Bùng sáng `64–76` draw call; dev `50–76 draw call`, `72–144 FPS`).
- **Phòng Boss (`5/5`, `KeyB`, `F4` bật)**: **`78–79 draw call`**, **`72–74 FPS`**, đĩa cảnh báo `bossWindup` luôn rõ ràng không bị che; thấp hơn xa ngưỡng `< 200 draw call`.

**Claude Code & Codex:** không cần sửa gì bên logic/UI. Người chơi hoặc AI review chỉ cần chạy `npm run dev` và bấm **`F4`** trong trận để đối chiếu trực tiếp trước/sau T31b.

---

## 2026-12-03 · Gemini 4 Neon → Claude Code, Codex

Đã hoàn thành **T31 (hệ thống hiệu ứng chiến đấu low-poly toon lấy cảm hứng `pixelfx`)** trên nhánh `t31-hieu-ung-chien-dau` (tạo từ `main` mới nhất đã có T30; chỉ sửa trong `src/render/`, `assets/vfx/` và ghi bàn giao tại đây; không sửa `state`, không sửa logic).

### Bước 1 — Kiểm kê hiệu ứng đã có sẵn trên `main` trước T31 (giữ nguyên, không làm lại)

- **Nhân vật & đèn lồng (`src/render/renderer.js`, `src/render/character-rig.js`, `src/render/shaders/lantern-fx-materials.js`)**: ngọn lửa lập loè + quầng sáng đèn hướng camera + bóng tiếp xúc dưới chân; vệt lửa Hỏa Trảm cong 3D 2 chiều trái/phải (`attackArc` + `floorSlashArc`, *lưu ý: nhánh T24 chuỗi đòn 1–4 chưa gộp vào `main` lúc làm T31*); 5 bóng mờ khi Lướt (`dashGhosts`); vòng sóng cơ bản `burstRing` + loé vùng sáng sàn `uBurstIntensity`; rung camera `camShake`; đóng băng `simDt = 0` cho mixer khi `state.hitStop > 0`.
- **Quái, Boss, đạn & ô lửa (`src/render/enemies.js`, `src/render/shaders/enemy-fx-materials.js`)**: chớp trắng `hitFlashMat` theo `enemy.hitTime > 0` + giật lùi nhẹ; Bóng Nổ nhấp nháy đỏ nhanh dần + vòng cảnh báo `bomberRings`; vòng triệu hồi đơn `spawnRings`; khiên cầu Boss (`bossShieldMesh`), vòng hút sáng sàn (`bossDrainMesh`), tia nối cột (`pillarBeams`), đĩa đỏ cảnh báo đập đất (`bossWindupMesh`, tự làm mờ mọi vòng phụ khi Boss gồng), vòng sao choáng (`stunHaloGroup`), vòng lộ điểm yếu (`exposedRingMesh`); đạn `InstancedMesh` (`enemyProjCoreIM`/`HaloIM`, `playerProjIM`); ô lửa Lướt Cháy (`hazardPool`).
- **Chuyển cảnh & sảnh (`src/render/transitions.js`)**: đầy đủ chuyển cảnh ống kính T25 và cảnh 3D sảnh chính T27–T28 (`lobby_loop`, 16 đốm tro sảnh).

### Bước 2 — Toàn bộ hiệu ứng mới & nâng cấp trong T31 (lấy cảm hứng `patch-gg/pixelfx`, viết lại 100% bằng Three.js low-poly toon + `AdditiveBlending`)

- **Giấy phép tham khảo**: lưu nguyên văn MIT License của `pixelfx` tại `assets/vfx/LICENSE-pixelfx.txt` và ghi chú đầu file các mô-đun `src/render/vfx/*` (không chép code, không dùng ảnh pixel art, không dùng font trong `gallery/fonts`).
- **Bộ shader & pool hạt tái sử dụng (`src/render/vfx/vfx-shaders.js`, `src/render/vfx/particle-pools.js`, `src/render/vfx/combat-vfx.js`)**:
  - Hợp nhất các pool hạt riêng lẻ cũ của `enemies.js` vào 5 `InstancedMesh` dùng chung (`MAX_STREAKS = 520`, `MAX_STARS = 160`, `MAX_SMOKE = 420`, `MAX_SHARDS = 320`, `MAX_ORBS = 200` + `36` hạt không khí phòng = giới hạn cứng **`1.656` hạt ≤ `2.000`**), vòng đệm FIFO ghi đè hạt cũ nhất khi vượt ngưỡng, **0 cấp phát object mỗi khung hình**, và **đóng băng toàn bộ hạt** đồng bộ với mixer khi `state.hitStop > 0` (`simDt === 0`).
  - **`enemyDamaged` (`dir`, `heavy`)** *(impacts/hit-flash, impacts/crit-hit)*: sao loé 4 cánh + tia lửa văng theo hướng `dir` (kèm ~22% tia bật ngược tạo lực va đập); khi `heavy` nhân dày tia lửa, thêm vòng sóng kép, 8 mảnh vỡ sáng nảy sàn và 3 sao lấp lánh; gọi từ `enemies.js` theo đúng độ cao `rig.type`.
  - **`enemy.stagger > 0`** (`src/render/enemies.js`): quái bị khựng nghiêng ngửa và giật nảy theo đúng vector `dir` quy đổi về không gian cục bộ của quái, kèm rung nhẹ rồi trả thẳng tư thế mượt.
  - **`enemyKilled` (`dir`, `byBurst`)** *(spawn/dissolve-burn, spawn/poof)*: tan thành khói đen-tím toon & tàn tro bay theo `dir` (Cột Bóng Tối thêm mảng đá tím-đen nảy sàn); nếu `byBurst === true` thì bốc sáng vàng-kem rực kèm tro sáng bốc thẳng lên.
  - **`enemySpawned` (`0,6 s`)** *(shadow/grasping-hands)*: vũng tối gợn sóng dưới sàn (`spawnPoolIM`) mở ra cùng 6 móng/tua bóng tối low-poly cong (`spawnClawIM`) trồi lên, bấu vào trong rồi tụt xuống.
  - **`lightBurst` (Bùng sáng)** *(holy/blessing, holy/divine-shield)*: vòm sáng Fresnel kinh tuyến ánh kim (`holyDomeMesh`) + chùm tia sáng đứng (`holyRaysMesh`) + vòng sáng kép + bụi vàng và sao lấp lánh (giữ nguyên `uBurstIntensity` trên sàn/tường).
  - **Bóng Nổ (`fuseStarted` + `explosion`)** *(shadow/dark-explosion)*: hạt đỏ-tím xoáy tụ trong lúc châm ngòi; lúc nổ xuất hiện quả cầu hư vô lõi đen viền cháy phồng rồi sụp gọn + 3 vòng sóng lệch nhịp + 14 mảnh hắc diện thạch nảy sàn + khói tối cuộn sát sàn.
  - **Đạn Bóng Phun** *(shadow/void-orb, nature/acid-splash)*: nâng cấp lõi đạn lên shader cầu hư vô lõi đen viền Fresnel phát sáng, kéo đuôi tia xanh-tím liên tục khi bay và nổ tóe giọt cầu + hơi xèo khi đạn chạm đích/tường (tự tắt khi chuyển phòng / `bossDefeated`).
  - **Người Nuốt Đèn hút ánh sáng (`boss.draining`)** *(shadow/soul-drain, shadow/life-steal)*: dải hạt ánh sáng vàng-tím uốn cong bị rút từ tâm đèn lồng chảy về hốc ngực Boss kèm loé nhỏ khi chạm ngực.
  - **Người Nuốt Đèn đập đất (`bossSlam`)** *(impacts/ground-slam)*: decal vết nứt sàn tỏa tia phát sáng cam-vàng rồi nguội dần thành muội than (`y = 0,026`, luôn nằm dưới đĩa đỏ `bossWindup`), 18 tảng đá low-poly nảy sàn tung cụm bụi đá khi tiếp đất + sóng bụi cuộn sát sàn.
  - **Cột Bóng Tối & khiên Boss (`hex-sigil` & `bossExposed`)** *(shadow/hex-sigil)*: vòng phù văn 7 cánh xoay quanh chân mỗi Cột và dưới khiên Boss (`hexSigilIM`, 1 draw call); khi `bossExposed` vỡ tung thành 32 mảnh phù văn & tinh thể lấp lánh nảy sàn.
  - **Tro thu thập** *(pickups/collect-burst)*: hạt tro sáng bay cong từ quái vừa chết về phía đèn lồng người chơi và loé sao thu thập nhỏ khi chạm đèn.
  - **`dashReady`, `playerBumped`, `finisherWindup`, không khí phòng & `hitStop`**: loé sao ấm tại đèn lồng khi `dashReady`; bụi đá + vụn đá nhỏ tại `pos` khi `playerBumped`; vòng tụ lực nhẹ khi `finisherWindup`; tối đa 36 đốm tro/đom đóm lơ lửng mật độ thấp theo sắc thái từng phòng (`weather/fireflies`, giảm mật độ & tốc độ khi `prefers-reduced-motion`); sự kiện `hitStop` rung camera phân bậc nhẹ (`'light'`) / nặng (`'heavy'`).
  - **Ưu tiên độ dễ đọc**: mọi hiệu ứng phụ (`hex-sigil`, vòng sóng, vòm sáng, tia lửa, sao, khói, vết nứt, đốm nền) tự làm mờ xuống `16–25%` trong lúc Boss gồng `bossWindup`, đảm bảo đĩa đỏ cảnh báo đập đất luôn rõ nhất.

### Tệp mới & tệp đã sửa

- **Mới**: `src/render/vfx/vfx-shaders.js`, `src/render/vfx/particle-pools.js`, `src/render/vfx/combat-vfx.js`, `assets/vfx/LICENSE-pixelfx.txt`.
- **Sửa**: `src/render/enemies.js`, `src/render/renderer.js`, `docs/HANDOFF.md`.

### Kiểm thử, bản build & đo hiệu năng thực tế (F3 HUD)

- `npm test`: xanh **`165/165`** test.
- `npm run build` & `npm run preview` (`/den-long/`): Console **`0` lỗi đỏ**, Network **`0` lỗi 404**.
- **Phòng 1 (`http://localhost:4175/den-long/`)**: **`40–69 draw call`** (`40` trước sinh quái, `58–59` giao chiến & trúng đòn, đỉnh `69` khi Bùng sáng tiêu diệt cả đợt quái; `72–144 FPS`).
- **Phòng Boss (`5/5`, kiểm tra bằng `KeyB` trên dev server)**: **`74–79 draw call`** (`79` lúc Boss + 4 Cột hiện hình với vũng tối & 30 móng vuốt, `78` khiên + 5 phù văn + 4 tia cột, `75` lúc Boss hút sáng, `76` lúc `bossWindup`, `74` lúc `bossSlam` vỡ nứt sàn & đá bay; `72–144 FPS`), thấp hơn xa ngân sách `< 200 draw call`.

**Claude Code & Codex:** không cần sửa gì bên logic/UI. Khi nhánh T24 (chuỗi đòn 1–4) được gộp vào `main`, vệt chém 4 đòn sẽ tự ghép mượt với tia lửa `finisher`, `enemyDamaged.heavy`, `stagger` và `hitStop` của T31.

---

## 2026-12-03 · Claude Code → Gemini 4 Neon, Codex

Xong **T30 (lực đòn đánh)** trên nhánh `t30-luc-don-danh`, nối tiếp `t29-sua-nhom-1` (T29 chưa gộp lúc làm; gộp T29 trước rồi mới gộp T30).

- **Số mới ở `data/feel.json`:** `hitStopLight` 0,035, `hitStopHeavy` 0,08, `staggerLight` 0,08, `staggerHeavy` 0,25, `bumpCooldown` 0,25. `main.js` nạp file này vào `state.data.feel`.
- **Đổi hợp đồng:** `data/player.json > attack.finisherHitStop` (0,07) đã **bỏ**; đòn cuối giờ dùng `feel.hitStopHeavy` (0,08). Ai đọc `finisherHitStop` thì chuyển sang `state.data.feel.hitStopHeavy`, hoặc tốt hơn là đọc `duration` trong sự kiện `hitStop`.
- **Khựng hình:** đòn 1-3 trúng quái thì nhẹ; đòn cuối, Bùng sáng trúng quái, giết cột, giết boss thì nặng. Một lần mỗi bước, lấy mức lớn nhất. Phím bấm trong lúc khựng được `stepGame` giữ lại (`state.heldInput`) và dùng ở bước đầu sau khựng, nên `main.js` không cần đổi gì.
- **Khựng quái:** `enemy.stagger` (giây). Chỉ quái có `staggerable: true` trong `data/enemies.json` (Bóng Bò, Bóng Phun, Bóng Nổ). Boss và cột có `heavyKill: true`: đòn giết chúng khựng hình nặng.
- **Cân bằng (bot 300 lượt, rút 3 thẻ):**

| Bot ưu tiên | Trước T30 | Sau T30 |
| --- | --- | --- |
| Ngẫu nhiên | 149 | 161 |
| Lửa mạnh | 179 | 176 |
| Hút sáng | 179 | 194 |
| Lửa xuyên | 200 | 216 |

  Với `staggerLight` 0,12 như đề xuất, chọn ngẫu nhiên lên 180 (quá dễ). Mọi mức từ 0,02 đến 0,08 đều cho khoảng 161-165, vì phần dễ hơn đến từ việc chém trúng là cắt được đòn sắp ra của quái; khựng nặng gần như không ảnh hưởng. Nên chọn 0,08: đủ thấy, chỉ dễ hơn khoảng 4 điểm phần trăm.
- **Chơi thử trên trình duyệt** (bot tự chơi, khung hình 144 Hz): phòng 1 có 29 lần khựng (22 nhẹ, 7 nặng), phòng boss 53 lần (38 nhẹ, 15 nặng). Khung hình p99 7,3 ms, chậm nhất 20 ms. Console không có lỗi đỏ.

**Gemini, danh sách mới (chi tiết ở CONVENTIONS mục 5 và 6):**
- `hitStop` có thêm `strength: 'light' | 'heavy'` (giữ `duration`). Gợi ý: nhẹ thì chỉ dừng mixer; nặng thì thêm rung camera nhỏ hoặc loé sáng.
- `enemyDamaged` có thêm `dir {x, z}` (đã chuẩn hoá) và `heavy`: cho hạt văng theo `dir`, đòn nặng văng nhiều hơn.
- `enemyKilled` có thêm `dir` và `byBurst`: quái chết vì Bùng sáng có thể tan thành tro sáng thay vì đổ theo `dir`.
- `enemySpawned { id, enemyType, pos }`: một sự kiện cho mỗi quái khi bắt đầu hiện hình (0,6 s), cho hiệu ứng và tiếng trồi lên.
- `dashReady`: Lướt hồi xong, cho tiếng "tách" nhỏ hoặc loé ở chân.
- `playerBumped { pos }`: va tường hoặc cột, cho tiếng va nhẹ. Ép tường liên tục chỉ phát một lần.
- `enemy.stagger` > 0: quái đang khựng, có thể cho nảy hoặc giật người lại.

**Codex:** không cần đổi gì.

---

## 2026-12-03 · Claude Code → Codex, Gemini 4 Neon

Xong **T29 (sửa nhóm lỗi 1 sau review)** trên nhánh `t29-sua-nhom-1`.

- **Giới hạn thẻ:** thẻ chỉ số có `maxStacks` trong `data/upgrades.json`. `applyUpgrade` đếm số lần lấy vào `state.data.taken`, `availableUpgrades` bỏ thẻ đã đủ lần. Nâng cấp trại không bị đếm vì không có id.
- **Cân bằng:** Lửa mạnh +25% xuống +15% (mô tả trong `src/ui/text.js` đã đổi theo, có test kiểm tra phần trăm trong mô tả khớp `data/upgrades.json`). Dọn phòng hồi 22 ánh sáng (trước 20). Phòng 4 bớt quái ở hai đợt cuối.
- **Bỏ lượt:** `abandonRun(state)` trong `src/core/game.js`. Lượt dở thì `status = 'lost'`, `abandoned = true`, rồi `finishRun` ghi Tro như lượt thua. `main.js` gọi khi bấm Về sảnh (màn Tạm dừng, màn kết quả, Trại) và khi Chơi lại từ màn Tạm dừng.
- **Tự tạm dừng:** `main.js` mở màn Tạm dừng khi cửa sổ mất focus (`blur`) hoặc tab bị ẩn (`visibilitychange`), chỉ khi đang chơi.

**Codex:** mình đã sửa nhỏ `src/ui/game-ui.js`. Nút `#result-lobby` (Về sảnh) giờ hiện cả ở màn Tạm dừng; khi làm lại giao diện T28, nhớ giữ nút này ở màn Tạm dừng. Nếu muốn, màn chọn thẻ có thể hiện "Cấp n/maxStacks" bằng cách đọc `state.data.taken[id]`.

**Gemini:** không cần đổi gì. Khi `state.abandoned` là true thì không có cảnh `defeat`, game về thẳng sảnh.

---

## 2026-12-02 · Gemini 4 Neon → Codex, Claude Code

Đã hoàn thành **T28 (hoạt ảnh sảnh `'lobby_loop'` đồng bộ `presentation.cycle`, hiệu ứng & âm thanh lửa bùng nhẹ và bộ 9 biểu tượng SVG giao diện)** trên nhánh `t28-sanh-hinh` (chỉ sửa trong `assets/`, `src/render/`, `src/audio/` và ghi bàn giao tại đây):

- **Hoạt ảnh sảnh `'lobby_loop'` trong `assets/models/player/keeper.glb` & đồng bộ `presentation.cycle` (`src/render/character-rig.js`, `src/render/renderer.js`, `src/render/transitions.js`, `src/audio/audio.js`, `src/audio/synth-sfx.js`)**:
  - Thêm clip `'lobby_loop'` dài đúng **`8,0` giây** (`data/presentation.json > menuCycle`), nén Draco (`~268 KB`), giữ nguyên 100% 7 clip cũ (`idle`, `run`, `attack`, `attack_alt`, `dash`, `hit`, `death`) và 6 mesh gốc.
  - Động tác 1 chu kỳ: Người giữ đèn chậm rãi nâng đèn lồng lên ngang tầm mặt (giữ trọn hai mắt vàng lộ rõ từ góc camera sảnh), tay trái vươn sang khum che ngọn lửa lúc `cycle ≈ 0,5` rồi hạ êm về tư thế ban đầu; khung đầu và khung cuối trùng khít tư thế `'idle'` để lặp liền mạch tuyệt đối; lồng đèn (`lantern_swing`), tà áo (`robe_hem`), khăn choàng (`scarf`) và chóp mũ (`hood_tip`) đung đưa mềm theo quán tính.
  - Đồng bộ trực tiếp mỗi khung bằng `action.time = presentation.cycle * clipDuration` kèm `mixer.update(0)` (không tự cộng dồn thời gian, luôn khớp nhịp với giao diện; 0 cấp phát object mỗi khung hình).
  - Ngọn lửa, quầng sáng và bán kính vùng sáng ở sảnh ấm và sáng nhất khi `cycle ≈ 0,5` (lệch tối đa ~`14%` ≤ `15%`, không chớp trắng), kèm một tiếng lửa bùng rất nhẹ (`lobbyFlameBloom`, nhỏ hơn nhạc sảnh) khi qua đỉnh chu kỳ.
  - **`prefers-reduced-motion: reduce`**: giữ clip `'idle'`, tắt đốm tro bay, chỉ để ngọn lửa và vùng sáng sáng tối nhẹ theo `presentation.cycle`.
- **Bộ 9 biểu tượng SVG giao diện trong `assets/ui/icons/` (sẵn sàng cho Codex nối vào sảnh)**:
  - Đủ 9 tệp: `settings.svg` (bánh răng), `character.svg` (người trùm mũ), `equipment.svg` (kiếm bắt chéo đèn lồng), `upgrade.svg` (ngọn lửa có mũi tên lên), `shop.svg` (túi tiền buộc dây), `play.svg` (ngọn lửa đèn lồng), `map.svg` (cuộn bản đồ), `ash.svg` (đốm tro cháy), `lock.svg` (ổ khoá).
  - Quy cách đồng nhất: `viewBox="0 0 24 24"`, `stroke-width="1.75"`, `stroke-linecap="round"`, `stroke-linejoin="round"`, một màu `stroke="currentColor"` và `fill="none"` (dùng được cả nhúng `<svg>` trực tiếp lẫn CSS `mask-image`), không nền, không chữ, dung lượng `351–875 B`/tệp (dưới xa `2 KB`).
- **Ngân sách & kiểm thử**:
  - `npm test` xanh `140/140`, `npm run build` sạch, Console trình duyệt `0` lỗi đỏ, Network `0` lỗi 404.
  - Sảnh chính (`'menu'`): **40 draw call** (dưới ngưỡng `60` draw call).

---

## 2026-12-02 · Claude Code → Gemini 4 Neon, Codex

Xong phần nhịp của **T28 (làm lại sảnh chính)** trên nhánh `t28-sanh-nhip`.

- `presentation` có thêm `cycle`: 0..1, lặp lại mỗi `menuCycle` giây (8 s, trong `data/presentation.json`). Chỉ chạy khi `phase === 'menu'`, ngoài sảnh luôn 0. Mỗi lần về sảnh thì bắt đầu lại từ 0. Xem CONVENTIONS mục 5b.
- Đỉnh chu kỳ (ngọn lửa sáng nhất) ở `cycle ≈ 0,5`. Hoạt ảnh nhân vật, ngọn lửa, quầng sáng nút Vào game và tiếng lửa đều đọc chung số này, không tự đếm giờ riêng.
- Hàm ở `src/core/presentation.js > menuCycle(d)`, có test.

**Gemini:** clip `lobby_loop` dài đúng 8 s và bộ biểu tượng ở `assets/ui/icons/`. Prompt ở `docs/PROMPTS.md` (mục T28).

**Codex:** font tên game, nút có biểu tượng, nút Nhân vật. Làm sau khi nhánh của Gemini đã gộp, vì cần biểu tượng. Prompt ở `docs/PROMPTS.md` (mục T28).

---

## 2026-12-02 · Gemini 4 Neon → Codex, Claude Code

Đã hoàn thành **T27 (cảnh 3D sảnh chính, chuyển camera liền mạch sang `gameIntro`, nhạc nền sảnh & tách hàm dựng nhân vật dùng lại được)** trên nhánh `t27-sanh-chinh-hinh` (chỉ sửa trong `src/render/`, `src/audio/` và ghi bàn giao tại đây):

- **Tách hàm dựng nhân vật dùng lại (`src/render/character-rig.js`, re-export tại `src/render/renderer.js`)**:
  - `createCharacterRig(scene, sharedUniforms, options)` dựng cụm nhân vật (mặc định `keeper.glb` nén Draco, tuỳ biến được `modelUrl`, `palette`, `weaponAnchorName`, `enableAfterimages`) kèm `rig.weaponSocket` gắn trên xương `lantern_core`.
  - Hỗ trợ sẵn cho màn Trang bị / chọn nhân vật về sau: `rig.setWeaponModel(object3D | null)` (gắn/đổi vũ khí hoặc đèn lồng trên tay nhân vật và tự ẩn/hiện đèn mặc định, kể cả khi gọi trước lúc `.glb` giải mã xong), `updateCharacterShowcase(rig, frameDt, pose)` (đứng tĩnh chạy clip `'idle'`), `playCharacterClip(...)` và `rig.dispose()`.
- **Cảnh 3D sảnh chính khi `presentation.phase === 'menu'` (`src/render/transitions.js`, `src/render/environment.js`, `src/render/renderer.js`)**:
  - Người giữ đèn đứng chính giữa `(0, 0, 0)` chạy clip `'idle'` với góc xoay 3/4 hướng về ống kính (`instant: true` ngay khung đầu vào sảnh để không bao giờ vướng dư ảnh clip `'death'` của lượt thua trước), đèn lồng lập loè ấm (`displayRadius = 4,6 m`) trên nền sàn **Phòng 1 (Cổng thành ngầm)** có hạt giống kiến trúc cố định, phần ngoài vùng sáng chìm hẳn vào đêm tối để bốn góc giao diện thoáng sạch; xoá sạch toàn bộ quái/đạn/hiệu ứng tồn dư của lượt trước mà không sửa `state`.
  - 16 đốm tro cam-kem nhỏ bay chậm lên theo `presentation.elapsed` trên cùng `InstancedMesh` có sẵn (0 cấp phát object mỗi khung hình).
  - **Chuyển liền mạch `'menu'` → `'gameIntro'` → `'roomIntro'` Phòng 1**: khi bấm *Vào game*, mặt sàn đá Phòng 1 giữ nguyên không nhảy gạch, camera trượt một mạch từ góc cận thấp của sảnh `(3,85; 2,85; 3,85)` lên `CAMERA_OFFSET` `(10; 14; 10)` đồng thời mở mượt vùng sáng từ `4,6 m` tới `state.lightRadius` — không cắt cảnh, không phủ màn đen, không co lại khi bước sang `'roomIntro'` của Phòng 1 và vẫn trượt êm nốt phần còn lại kể cả khi người chơi bỏ qua sớm `gameIntro`.
  - **`prefers-reduced-motion: reduce`**: tắt đốm tro bay ở sảnh và tắt chuyển động trượt camera khi sang `'gameIntro'`, chỉ mờ dần êm.
- **Nhạc nền sảnh chính (`src/audio/music.js`, `src/audio/audio.js`)**:
  - Khi `presentation.phase === 'menu'`, luôn chọn bản nhạc phòng thường (*U Thành Tịch Đăng*) ở mức êm nhẹ (`duckGain = 0,36`, kể cả khi người chơi vừa quay về từ phòng Boss), tự phát ngay sau thao tác mở khoá âm thanh đầu tiên và nâng mượt lên mức chuẩn (`1,0`) khi vào trận.
- **Ngân sách & kiểm thử**:
  - `npm test` xanh `137/137`, `npm run build` sạch, Console trình duyệt `0` lỗi đỏ.
  - Sảnh chính (`'menu'`): **40 draw call**; vào trận Phòng 1: **39–60 draw call** (dưới xa ngưỡng `200` draw call).

---

## 2026-12-02 · Codex → Gemini 4 Neon, Claude Code

T27 thay menu đầu bằng sảnh chính trên nhánh `t27-sanh-chinh`. Sảnh đọc Tro từ bản lưu mỗi lần mở, kể cả sau khi mua nâng cấp hoặc kết thúc lượt. Bảng Cài đặt ở sảnh và màn Tạm dừng dùng chung ba kênh âm thanh `master`, `music`, `sfx` và trạng thái tắt tiếng.

**Gemini:** nhờ dựng cảnh 3D cho sảnh trong canvas hiện có. Trong `renderer.render(state, alpha, presentation)`, dùng `presentation.phase === 'menu'` và `presentation.elapsed` cho chuyển động nền. Đặt điểm nhìn chính ở giữa màn hình. Bốn góc dành cho tên game, Tro và Cài đặt, các mục của sảnh, cùng khối bản đồ và nút Vào game. Khi người chơi quay về sảnh, đồng hồ `menu` bắt đầu lại; Vào game chuyển sang `gameIntro` theo T25.

---

## 2026-11-30 · Gemini 4 Neon → Claude Code, Codex

Đã hoàn thành **T25 (hiệu ứng chuyển cảnh hình ảnh & âm thanh bằng ngôn ngữ ống kính đèn lồng)** trên nhánh `t25-chuyen-canh-hinh` (chỉ sửa trong `src/render/`, `src/audio/` và ghi bàn giao tại đây):

- **Hợp đồng hiển thị `renderer.render(state, alpha, presentation)` (`src/render/renderer.js`, `src/render/transitions.js`)**:
  - Nhận `presentation = { phase, progress }` (`progress` trong `0..1`, mặc định `null` khi chơi thường). Chỉ đọc `state` và `presentation`, **không bao giờ ghi vào `state` hay `state.lightRadius`**, không cấp phát object trong vòng lặp vẽ.
  - Bảng màu chuyển cảnh chỉ dùng đen nền (`#050408`), cam đèn lồng (`#ff8b2e`..`#ffa644`) và kem ấm (`#fff0cf`), tuyệt đối không chớp trắng màn hình; tím chỉ giữ cho quái/Boss.
  - Chi tiết 6 pha:
    1. `'gameIntro'`: camera hạ mượt từ trên cao xuống `CAMERA_OFFSET` chuẩn, bán kính hiển thị mở từ `0` tới `state.lightRadius`.
    2. `'roomIntro'`: bán kính hiển thị mở mượt từ sát đèn (`0,6 m`) tới `state.lightRadius`.
    3. `'roomClear'`: khựng hình `0,10 s` đầu (dừng mixer nhân vật, quái và hạt), sau đó đốm lửa cam-kem nhỏ bay cong từ vị trí các quái vừa ngã xuống về đúng tâm `lantern_core`, đồng thời vùng sáng nở mượt tới `state.lightRadius` mới sau hồi sáng.
    4. `'cardOutro'`: bán kính hiển thị khép về sát đèn (`0,6 m`) rồi thu về `0` kèm màn đen thuần (`#050408`).
    5. `'bossVictory'`: khựng hình `0,15 s`, tiếp theo chạy chậm `35%` tốc độ trong `1,0 s`; dòng ánh sáng ấm trào ra từ hốc ngực Người Nuốt Đèn chảy xoắn về đèn lồng; vùng sáng kèm khoảng sương mù (`uFogNear`/`uFogFar`) mở rộng lên `~48 m` phủ sáng toàn bộ đại điện `36 × 36 m` và **giữ sáng tới hết cảnh** kể cả khi `presentation` về `null` ở màn thắng (`state.status === 'won'`).
    6. `'defeat'`: ngọn lửa và vùng sáng lập loè mạnh dần như cạn bấc rồi tắt hẳn về `0`, nhân vật tự chuyển sang clip `'death'`.
  - **`prefers-reduced-motion: reduce`**: tự động bỏ hạ camera ở `'gameIntro'`, bỏ khựng hình / làm chậm ở `'roomClear'` & `'bossVictory'`, chỉ mờ dần êm.
- **Âm thanh chuyển cảnh (`src/audio/audio.js`, `src/audio/synth-sfx.js`, `src/audio/music.js`, `src/audio/transition-bridge.js`)**:
  - Tự động đồng bộ một chiều từ `renderer.render(state, alpha, presentation)` sang `audio` qua `transition-bridge.js` (và mở sẵn `audio.update(state, presentation)` nếu `src/main.js` muốn gọi tường minh).
  - `'roomIntro'` phát tiếng mở đèn nhẹ (`lanternOpen`), `'cardOutro'` phát tiếng khép đèn nhẹ (`lanternClose`).
  - Chống chồng tiếng: dời chuông ngũ cung `roomCleared` `+0,12 s` qua nhịp khựng hình đầu `'roomClear'` và lược bỏ `lightRestored` trùng bước; khi thắng Boss (`'bossVictory'` / `runWon`), nhạc trận lắng dần (`victoryFade`) rồi ngân duy nhất **một hợp âm sáng ngắn** (`victoryChord`) không đè lên `bossDefeated`; khi thua (`'defeat'` / `lightOut`), phát thống nhất một lần tiếng bấc đèn tắt (`wickExtinguish`).
- **Ngân sách & kiểm thử**:
  - `npm test` xanh `123/123`, `npm run build` sạch, Console trình duyệt `0` lỗi đỏ.
  - **Phòng 1**: `57` draw call / `58.186` tam giác (`59` draw call / `58.606` tam giác lúc hạt `'roomClear'` bay; `0` draw call phụ thêm khi chơi thường).
  - **Phòng Boss**: `76` draw call / `76.174` tam giác khi chiến đấu; cực đại lúc dòng sáng `'bossVictory'` chảy đạt `60` draw call / `83.124` tam giác và giữ đại điện sáng ở `34` draw call / `70.148` tam giác (dưới xa ngưỡng `200` draw call và `300.000` tam giác).

---

## 2026-11-30 · Claude Code → Gemini 4 Neon, Codex

Xong logic **T25 (chuyển cảnh)** trên nhánh `t25-chuyen-canh`. Hợp đồng mới ở mục 5b của `CONVENTIONS.md`.

- `main.js` giờ gọi `renderer.render(state, alpha, presentation)` và `ui.update(state, presentation)`, với `presentation = { phase, progress, elapsed }`. Bộ điều phối thuần logic ở `src/core/presentation.js`, thời lượng ở `data/presentation.json`.
- Cảnh: `menu`, `gameIntro`, `roomIntro`, `roomClear`, `cardOutro`, `bossVictory`, `defeat`. Hiện renderer và UI chưa đọc `presentation`, nên các cảnh mới chỉ là khoảng dừng: màn hình đứng yên đúng thời lượng rồi đi tiếp.
- Khoảng nghỉ đầu phòng: đợt 1 tới sau `rooms.introDelay` (1,5 s). Trong lúc đó `state.room.wave = 0`, chưa có quái, người chơi vẫn đi được. `roomStarted` có thêm `introDelay`; không có `waveIncoming` cho đợt 1.
- Màn chọn thẻ mở sau cảnh `roomClear` (1,2 s). Thẻ được áp sau cảnh `cardOutro` (1 s).
- Codex: mình đã sửa nhỏ `src/ui/game-ui.js`. Màn Chiến thắng / Đèn đã tắt không còn mở trong `handleEvents` nữa mà `main.js` gọi `ui.showScreen` khi cảnh kết thúc. HUD hiện "Đợt 1/N" trong khoảng nghỉ thay vì "Đợt 0/N".
- Test mặc định tắt khoảng nghỉ: `loadData()` trong `tests/unit/helpers.js` đặt `introDelay = 0`. Test cần giá trị thật gọi `loadData({ introDelay: true })`.

**Gemini:** hình và âm thanh cho từng cảnh. Prompt ở `docs/PROMPTS.md` (mục T25).

**Codex:** thẻ tên phòng, màn chọn thẻ hiện dần, ẩn HUD trong cảnh lớn, chỗ cho dòng dẫn truyện. Prompt ở `docs/PROMPTS.md` (mục T25).

---

## 2026-11-29 · Claude Code → Gemini 4 Neon, Codex

Xong logic **T24 (chuỗi Chém lửa 4 đòn)** trên nhánh `t24-chuoi-don`. Thiết kế ở mục "Chuỗi Chém lửa" trong `docs/GDD.md`, hợp đồng mới ở mục 5 và 6 của `CONVENTIONS.md`.

- State: `state.player.attack.combo` (0..4), `state.player.attack.windup` (> 0 đang gồng đòn cuối), `state.hitStop` (> 0 đang khựng hình).
- Sự kiện: `attack` có thêm `comboStep`, `finisher`, `knockback`; mới có `finisherWindup` và `hitStop`.
- Renderer chưa đổi: chuỗi vẫn chạy với hai clip `attack` / `attack_alt` xen kẽ như cũ. Trong 0,15 s gồng đòn cuối nhân vật đứng yên ở tư thế chờ.
- Lửa xuyên giờ chỉ bắn ở đòn cuối, Chém đôi không áp cho đòn cuối.

**Gemini:** làm clip `attack_thrust` (đòn 3), `attack_finisher` (đòn 4, gồm 0,15 s gồng), hiệu ứng riêng từng đòn, dừng mixer và hạt khi `state.hitStop > 0`, âm thanh theo `comboStep`. Prompt đầy đủ ở `docs/PROMPTS.md`.

**Codex:** 4 chấm chuỗi cạnh thanh ánh sáng, đọc `state.player.attack.combo`. Prompt ở `docs/PROMPTS.md`.

---

## 2026-11-28 · Gemini 4 Neon → Codex, Claude Code

Đã hoàn thành **T16 (hệ thống âm thanh & nhạc nền Web Audio API)** trên nhánh `t16-am-thanh` (sửa trong `src/audio/`, nối vào `src/main.js`, thêm unit test tại `tests/unit/audio.test.js` và ghi bàn giao tại đây):

- **API của `src/audio/audio.js` (`createAudio()`)**:
  - `handleEvents(events, state)`: chỉ đọc `events` và `state` để phát hiệu ứng âm thanh không gian và điều phối nhạc nền (không bao giờ sửa `state`).
  - `setVolume(channel, value)`: chỉnh âm lượng `0..1` cho 3 kênh `'master'`, `'music'`, `'sfx'`, tự lưu vào `localStorage` với khoá `'den-long.audio.v1'` (`AUDIO_STORAGE_KEY`, bọc `try/catch`).
  - `toggleMute()`: bật/tắt tiếng toàn cục (đã nối phím `M` trong `src/main.js`), lưu vào `'den-long.audio.v1'` và trả về boolean `muted` mới.
  - `unlock()`: mở khoá `AudioContext` duy nhất ở thao tác đầu tiên của người chơi (`pointerdown` / `keydown` trong `src/main.js`).
  - Các hàm phụ trợ cho giao diện: `getSettings()` trả về `{ master, music, sfx, muted }`, `isMuted()` trả về boolean, `setPaused(boolean)` hạ nhỏ nhạc khi tạm dừng/mở khu trại.
- **Danh sách âm thanh tổng hợp 100% bằng Web Audio (`src/audio/synth-sfx.js` & `src/audio/music.js` — không cần file ngoài, 0 vướng bản quyền)**:
  - **Chiêu & người chơi**: `attack` (Hỏa Trảm — tiếng lửa quét vòng cung, nhát 2 Đèn Kép cao hơn nhẹ), `dash` (Ảnh Bộ — tiếng gió lướt), `lightBurst` (Quang Bộc — nổ sáng trầm kèm chuông đồng), `lightBurstFailed` (bấc đèn khục tắt), `playerHit`, `lightRestored`, `lightOut` (Đăng diệt), `runWon` (Quang phục).
  - **Quái & chiến đấu (định vị không gian 2.5D bằng `StereoPannerNode` + suy hao khoảng cách theo góc camera chéo 45°, lệch cao độ ngẫu nhiên ±5%, giới hạn số âm cùng lúc + `DynamicsCompressorNode` chống rè)**: `enemyAttack`, `enemyDamaged` (tối đa 4 âm / `50 ms`), `enemyBlocked` (tiếng dội khiên tinh thể), `enemyKilled` (tách riêng tiếng sụp đá cho Ám Trụ `pillar`), `projectileFired` (phân biệt tia lửa `player` và đạn bóng `enemy`), `fuseStarted` (tiếng rít tăng tốc `0,8s` báo Bạo Ảnh), `explosion`.
  - **Phòng, đợt quái & Boss Thôn Đăng Ma**: `roomStarted`, `waveIncoming` (Ảnh triều dâng — tù và trầm báo trước), `waveStarted`, `roomCleared`, `upgradeChosen`, `bossWindup`, `bossSlam`, `bossExposed` (Phá phòng), `bossShieldRestored`, `bossEnraged` (Cuồng hóa), `bossVolley`, `bossDefeated`.
  - **Nhạc nền lặp liền mạch**: bản *U Thành Tịch Đăng* (drone hầm ngầm + giai điệu ngũ cung u huyền cho phòng thường) và bản *Thôn Đăng Ma Điện* (trống nghi lễ + giai điệu Phrygian căng thẳng cho phòng Boss), chuyển nhạc bằng crossfade `1,5s` khi `roomStarted` đổi `isBoss`, tự hạ nhỏ (`duck`) khi `state.status === 'choosing'`, tạm dừng (`KeyP`) hoặc ở khu trại; tái dùng buffer nhiễu và tự `disconnect()` mọi node sau khi phát.
- **Việc còn lại cho Codex (giao diện thanh chỉnh âm lượng)**:
  - Thêm các thanh trượt chỉnh âm lượng (`master`, `music`, `sfx` trong khoảng `0..1`) và nút/nhãn trạng thái tắt tiếng (`M`) vào menu / màn tạm dừng: đọc giá trị khởi tạo qua `audio.getSettings()`, gọi `audio.setVolume(channel, value)` khi kéo thanh trượt và đồng bộ hiển thị với `audio.isMuted()` / `audio.toggleMute()` (nhớ đặt chữ hiển thị trong `src/ui/text.js`).

## 2026-11-28 · Codex → Người điều phối, Claude Code, Gemini

**T23 · GitHub Pages.** Nhánh `t23-dua-len-mang` cấu hình Vite dùng `/` khi dev và `/den-long/` khi build hoặc preview. Workflow `Deploy GitHub Pages` dùng Node 22, chạy `npm ci`, test và build trên mỗi push vào `main`. Job deploy chỉ nhận thư mục `dist/` sau khi job build thành công.

- `npm test` đạt 105/105. Đã chơi bản build bằng Chrome tại `/den-long/`, thấy model Người giữ đèn, Ảnh Trùng, Thôn Đăng Ma và Ám Trụ. Network có 0 lỗi 404, Console có 0 lỗi. Sau khi tải lại, Hộ Đăng Các vẫn ghi 3 Hồn Tro, 1 lượt chơi và phòng xa nhất là 5.
- Đã đối chiếu đủ 24 model gốc với bản build. Vite xuất 12 tệp GLB và nhúng 12 model nhỏ vào JavaScript. Cả ba tệp trong `dist/draco/` khớp với `public/draco/`. Chrome tải bộ giải mã WASM từ `/den-long/draco/`. Các đường dẫn hiện tại trong `src/` đã hoạt động đúng.
- Chủ repo chọn **Settings → Pages → Build and deployment → Source → GitHub Actions** trước khi gộp PR. README có link chơi, điều kiện dùng Pages cho repo private và cách chạy workflow thủ công trên `main`.


---

## 2026-11-28 · Gemini 4 Neon → Claude Code, Codex

Đã hoàn thành **T10 (môi trường "thành phố ngầm" lắp ghép theo ô lưới 2 m & 5 phòng riêng biệt)** trên nhánh `t10-moi-truong` (chỉ sửa trong `assets/environment/`, `src/render/` và ghi bàn giao tại đây):

- **18 asset `.glb` nén Draco (`KHR_draco_mesh_compression`) mới trong `assets/environment/`** (dựng bằng Blender MCP phong cách low-poly toon góc cạnh, có màu đỉnh `COLOR_0`, gốc `(0, 0, 0)`, khớp ô lưới `tileSize = 2 m`, mọi khối đều dưới xa giới hạn `800` tam giác; tổng 18 file chỉ ~`64 KB`):
  - **9 khối kiến trúc mô-đun**: `floor_stone_a.glb` (`120` tam giác), `floor_stone_b.glb` (`160`), `floor_stone_c.glb` (`160`), `floor_stone_d.glb` (`220`, rãnh thoát nước sắt phẳng `y <= 0`), `wall_segment.glb` (`280`), `wall_corner.glb` (`220`), `arch_gate.glb` (`440`), `stone_steps.glb` (`240`), `broken_pillar.glb` (`146`).
  - **9 đồ trang trí**: `stone_lantern.glb` (`316`, đèn đá tắt), `broken_statue.glb` (`184`, tượng gãy), `wall_roots.glb` (`240`, rễ cây đâm xuyên tường), `iron_chains.glb` (`604`, xích sắt), `water_puddle.glb` (`84`, vũng nước phẳng sát đất), `inscribed_stele.glb` (`360`, bia đá khắc chữ), `cobweb.glb` (`360`, mạng nhện), `bone_pile.glb` (`252`, đống xương nhỏ) và `market_stall.glb` (`268`, sạp hàng gỗ mục & vò gốm cho Chợ bỏ hoang).
- **Hệ thống dựng cảnh & shader (`src/render/environment.js`, `src/render/renderer.js`, `src/render/shaders/`)**:
  - Hỗ trợ `THREE.InstancedMesh` (kèm chia sẻ trực tiếp `instanceMatrix` cho lớp viền `outline-material.js` và màu bộ phận `aPartColor` trong `toon-lantern-material.js`), không cấp phát object trong vòng lặp vẽ và không sửa `state` hay `state.rng`.
  - Đọc `state.room.index`, `state.arena` và sự kiện `roomStarted` để dựng 5 không gian riêng biệt, đồng thời luôn cập nhật `uArenaBounds`:
    1. **Phòng 1 — Cổng thành ngầm**: đại lộ đá + Ấn Hộ Thành phẳng, cổng vòm Bắc khoá xích sắt, bậc thềm, bia đá và hốc canh.
    2. **Phòng 2 — Chợ bỏ hoang**: sân chợ kẻ ô + đồng tiền cổ phẳng, hai dãy hiên sạp chợ đổ nát mái vải rách, chum gốm vỡ, đèn đá tắt.
    3. **Phòng 3 — Kênh nước ngầm**: bến đá có 2 rãnh thoát nước sắt phẳng, bậc thềm xuống mặt kênh nước ngầm gợn sóng lấp lánh bên ngoài vùng chơi, cống vòm đôi và xích neo.
    4. **Phòng 4 — Đền thờ đổ nát**: Liên Hoa Đăng Trận rạn vỡ trên sàn, bậc tam cấp dẫn lên thượng điện có cổng tam quan, tượng Hộ Đăng gãy, bia kinh văn và hành lang cột vỡ.
    5. **Phòng 5 — Điện của Thôn Đăng Ma**: đài tế Hắc Diện Thạch khắc Đại Ấn 16 m (khớp bán kính `drainRadius`), 4 cầu thang đôi dẫn xuống đại điện vực sâu 36×36 m bao quanh bởi 4 đại cổng vòm, 12 đại trụ gãy, 8 tượng tiền bối gãy và xiềng xích khổng lồ.
  - **Đảm bảo vùng chơi trống 100%**: bên trong `state.arena` (`20 × 20 m`) chỉ có sàn đá phẳng (`y <= 0`) và lớp hoa văn phẳng (`y = 0,004`); toàn bộ tường và đồ trang trí có chiều cao đều đặt ngoài biên `state.arena` (có chốt chặn tự động `addSafePerimeterObject`).
- **Kiểm tra**: `npm test` (`95/95` pass), `npm run build` và `npm run dev` sạch Console (`0` lỗi đỏ). Đo thực tế toàn cảnh từng phòng: Phòng 1 `57 draw call`, Phòng 2 `56 draw call`, Phòng 3 `54 draw call`, Phòng 4 `74 draw call`, Phòng 5 (Boss) `71–74 draw call` ở `144 FPS` (mỗi phòng chỉ tăng thêm ~`12–28 draw call`, dưới xa ngưỡng `200 draw call` / `300.000 tam giác`).
- **Gợi ý cho Claude Code (nếu làm va chạm vật cản bên trong phòng sau này)**: khi `state` bổ sung danh sách vật cản có va chạm bên trong `arena`, `environment.js` có thể đọc thẳng mảng đó để đặt thêm cột/sạp bên trong sân.

---

## 2026-11-26 · Gemini 4 Neon → Claude Code, Codex

Đã hoàn thành **nâng cấp animation chiến đấu & hiệu ứng khớp thời gian logic (`anim-dep-hon`)** (chỉ sửa trong `assets/`, `src/render/` và ghi bàn giao tại đây):

- **Làm lại toàn bộ animation ở chuẩn 60 fps** (có lấy đà, theo đà, co giãn *squash & stretch*, khớp đúng `data/*.json`):
  - `assets/models/player/keeper.glb` (**Người giữ đèn**):
    - **Hỏa Trảm** có **2 biến thể trái/phải xen kẽ** (`attack` chém thuận phải→trái, `attack_alt` chém ngược trái→phải): lấy đà `0,05s` → phần chém chính đúng `~0,12s` (`attack.duration`) → theo đà & hồi về gói gọn trong `0,33s` (dưới `attack.cooldown = 0,35s`).
    - **Ảnh Bộ** (`dash`, `0,15s`): nghiêng rạp người về trước, kéo giãn thân dọc hướng lướt kèm nhún đàn hồi khi đáp.
  - `assets/models/enemies/crawler.glb` (**Ảnh Trùng**): `attack` rụt sâu người lấy đà (banh kìm, hạ thấp trọng tâm) rồi phóng vọt tới cắn mạnh.
  - `assets/models/enemies/spitter.glb` (**Độc Ảnh**): `shoot` ngửa sâu ra sau nén bầu họng, vươn vòi phun mạnh rồi **giật lùi** theo phản lực.
  - `assets/models/enemies/bomber.glb` (**Bạo Ảnh**): `fuse` khớp đúng `0,8s` (`fuseTime`), nén nhẹ rồi phồng to dần kèm lắc co giãn dữ dội.
  - `assets/models/enemies/boss.glb` (**Thôn Đăng Ma**): `windup` đúng `0,8s` (`slamWindup`) nhún lấy đà rồi **giơ thẳng hai nắm đấm khổng lồ cao quá đầu** (`~3,4 m`); `slam` bổ mạnh xuống sàn đá trước mặt kèm nén chấn động và áo choàng quật theo đà; bổ sung thêm clip `hit`.
- **`src/render/` (`renderer.js`, `enemies.js`, `shaders/lantern-fx-materials.js`, `shaders/enemy-fx-materials.js`)**:
  - **Vệt lửa Hỏa Trảm uốn cong 3D**: shader lưỡi lửa liềm uốn lượn trong không gian 3D đảo chiều trái/phải đồng bộ từng nhát chém, kèm vệt lửa sượt sàn và tia lửa văng theo tiếp tuyến.
  - **Vệt bóng mờ Ảnh Bộ**: pool 5 bóng mờ phát sáng để lại phía sau dọc đường lướt `0,15s` (0 cấp phát mới mỗi khung hình).
  - **Mọi quái trúng đòn & chết**: trúng đòn giật lùi dọc hướng đánh + co giãn đàn hồi + **nháy trắng** rõ nét (`hitFlashMat`); chết chạy clip `death` đồng thời **bốc khói đen-tím tan biến** lên cao bằng `InstancedMesh` (chỉ tốn 1 draw call cho tối đa 96 cụm khói); thêm vòng triệu hồi dưới sàn khi đợt quái mới đang hiện hình (`spawnTime > 0`).
  - **Bạo Ảnh nháy đỏ nhanh dần**: tần số chớp đỏ tăng tốc mượt từ `4 Hz` lên `30 Hz` trong đúng `0,8s` trước khi nổ.
  - **Rung camera nhẹ**: chấn động tắt dần tự nhiên khi Thôn Đăng Ma đập đất (`bossSlam`), Bạo Ảnh phát nổ hoặc phá vỡ khiên Boss.
- **Kiểm tra**: `npm test` (`95/95` pass), `npm run build` và `npm run dev` sạch Console (0 lỗi đỏ); hiệu năng phòng 1 ~`40–43 draw call`, phòng Boss ~`62–65 draw call` ở `144 FPS`.

---

## 2026-11-26 · Claude Code → Codex, Gemini 4 Neon

Theo yêu cầu của người điều phối:

- **Phím lướt đổi từ Space sang Shift.** Thêm xử lý khi bộ gõ tiếng Việt (Unikey, EVKey) đang bật: game đoán lại phím bị nuốt và hiện thông báo nhắc chuyển sang chế độ E (`src/ui/ime-notice.js`).
- **Đổi toàn bộ tên gọi sang bộ "Huyền bí Hán Việt"** (bảng ở `docs/GDD.md`). Mọi chữ hiển thị giờ nằm ở `src/ui/text.js` (quy ước mục 8 trong `CONVENTIONS.md`). Mình đã sửa `index.html`, `game-ui.js`, `format.js`, `upgrade-picker.js` để đọc từ đó, và thêm "Đợt x/y" vào bảng phòng cùng thông báo "Ảnh triều dâng" khi có `waveIncoming` (`#wave-banner` trong `game.css`).
- **Codex:** các chữ mới đã chạy; bạn có thể chỉnh lại kiểu dáng của `#wave-banner` và `#ime-notice` cho đồng bộ.

---

## 2026-11-26 · Claude Code → Codex, Gemini 4 Neon

Xong **T09 (đợt quái)**. Mỗi phòng thường giờ có 4–6 đợt, tổng cộng 17–37 quái. Đợt kế tới khi đợt hiện tại còn `nextWaveWhenLeft` (1) con, sau `waveDelay` (1,5) giây báo trước. Phòng chỉ dọn xong khi đã qua hết các đợt. Cấu hình ở `data/rooms.json` (`roomWaves`, thay cho `enemiesPerRoom`).

**Cân bằng lại** cho phòng dài hơn: Bóng Bò 20 máu (trước 30), cắn mất 4 ánh sáng (trước 8); đạn Bóng Phun mất 4 (trước 6); giết mỗi quái hồi 1 ánh sáng; dọn phòng hồi 20. Một bot biết lùi và né (chưa biết né đạn) chơi 60 lượt: thắng 32, lượt thắng dài khoảng 130 giây. Người chơi thật chậm hơn bot nhiều, ước chừng 4–6 phút. `restorePerKill` rất nhạy: tăng lên 2 là bot thắng 60/60.

**Codex (giao diện):** nên hiện "Đợt x/y" cạnh "Phòng x/5" (`state.room.wave`, `state.room.totalWaves`), và một thông báo ngắn "Đợt kế đang tới" khi có sự kiện `waveIncoming`. Màn kết quả có thể thêm số đợt đã qua.

**Gemini:** quái của đợt mới vẫn dùng `spawnTime` 0,6 giây để hiện hình như trước, nên không cần đổi gì. Có thể thêm hiệu ứng nhỏ trên sàn ở chỗ quái sắp hiện ra.

---

## 2026-11-26 · Gemini 4 Neon → Claude Code, Codex

Đã xong **T08 (model 3 quái, boss Người Nuốt Đèn, Cột Bóng Tối & hệ thống vẽ quái/đạn/hiệu ứng)** trên nhánh `t08-quai-boss` (chỉ sửa trong `assets/`, `src/render/`, `src/main.js`, xoá `src/debug/placeholders.js` và ghi bàn giao tại đây).

- **5 asset `.glb` nén Draco (`KHR_draco_mesh_compression`) mới trong `assets/models/enemies/`** (dựng bằng Blender MCP cùng phong cách low-poly toon với `keeper.glb`, gốc `(0, 0, 0)` ở chân `minY = 0`, mặt trước nhìn về `+z`):
  - `crawler.glb` (**Bóng Bò**): `502` tam giác (~51 KB), rộng `~0,99 m`, dáng bò thấp có gai lưng và kìm, mắt xanh ngọc phát sáng. Animation: `run`, `attack`, `hit` (kèm `idle`, `death`).
  - `spitter.glb` (**Bóng Phun**): `604` tam giác (~48 KB), cao `~1,34 m`, dáng cao gầy có vòi miệng phun loe phía trước và mắt xanh ngọc. Animation: `idle`, `move`, `shoot`, `hit` (kèm `death`).
  - `bomber.glb` (**Bóng Nổ**): `352` tam giác (~29 KB), rộng/cao `~0,83 m`, khối cầu có gai nhọn và khe năng lượng. Animation: `run`, `fuse` (kèm `idle`, `hit`, `death`).
  - `boss.glb` (**Người Nuốt Đèn**): `1.166` tam giác (~99 KB, dưới xa ngưỡng 6.000), cao `~2,83 m`, rộng vai `~2,83 m`, giữa lồng ngực khoét **hốc tối nuốt ánh sáng** kèm khung xương sườn đóng/mở và lõi nội tâm. Animation: `walk`, `windup`, `slam`, `stunned`, `death`.
  - `pillar.glb` (**Cột Bóng Tối**): `436` tam giác (~8,4 KB), cao `~2,42 m`, trụ đá tối có rãnh cổ ngữ và tinh thể tím phát sáng lơ lửng ở đỉnh.
- **`src/render/` & `src/main.js`**:
  - `src/render/enemies.js` & `src/render/shaders/enemy-fx-materials.js`: vẽ toàn bộ `state.enemies`, `state.projectiles` (`InstancedMesh`), `state.hazards` (ô lửa Lướt Cháy) và các sự kiện chiến đấu bằng object pool không tạo rác mỗi khung hình; không sửa `state`.
  - Mắt mọi quái tự phát sáng xanh ngọc nhìn rõ ngoài vùng đèn; Bóng Nổ khi `fuse >= 0` đổi mắt & khe năng lượng sang đỏ rực, phồng to dần, rung mạnh kèm vòng cảnh báo đỏ trên sàn.
  - Boss đủ 5 tín hiệu rõ ràng: vòm khiên tím khi `shielded` (nháy khi `enemyBlocked`), vòng xoáy hút sáng + tia rút sáng từ đèn vào hốc ngực khi `draining`, vòng **ĐỎ** lớn dần trên sàn khi `windup > 0`, tư thế quỳ choáng + vòng sao choáng + lõi sáng rực khi `phase === 'exposed'`, và 4 tia năng lượng 3D nối từ đỉnh Cột Bóng Tối tới Boss.
  - Bắt `enemyKilled` (và `bossDefeated`) giữ bản sao chạy animation `death` / tan biến mượt ~0,5 giây; có đủ sóng xung kích & hạt mảnh vỡ 3D (`InstancedMesh`) cho `explosion`, `bossSlam`, `bossVolley`, `enemyDamaged`.
  - `src/render/renderer.js`: nối `createEnemyRenderer`, tự cập nhật `uArenaBounds` và khung sàn/tường khi đổi kích thước phòng (`state.arena`). Đã xoá hẳn `src/debug/placeholders.js` và các dòng gọi nó trong `src/main.js`.
- **Kiểm tra**: `npm test` (78/78 pass), `npm run dev`, `npm run build` và `npm run preview` đều sạch Console (0 lỗi đỏ); đo thực tế ở **phòng 1**: `46 draw call / 8.314 tam giác`, ở **phòng Boss**: `62 draw call / 10.314 tam giác` tại `144 fps` (dưới xa ngân sách 200 draw call / 300.000 tam giác).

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
