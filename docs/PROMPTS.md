# Prompt mẫu để giao việc

Dán prompt vào công cụ tương ứng sau khi mở thư mục dự án. Đổi mã việc cho từng lần.

## Gemini 4 Neon trong Google Antigravity: T05 shader đèn lồng

```
Đọc CONVENTIONS.md, docs/GDD.md và docs/HANDOFF.md trước.
Làm việc T05 trên nhánh t05-shader-den-long, chỉ sửa trong src/render.

Mục tiêu: thay hình vẽ tạm trong src/render/renderer.js bằng phong cách thật:
- Toon shading 3 bậc sáng, viền outline đen mảnh cho nhân vật và tường.
- Vùng sáng quanh đèn lồng có bán kính đúng bằng state.lightRadius (mét), mép mềm,
  ngoài vùng sáng gần như tối hẳn. Bán kính đổi thì vùng sáng co giãn mượt, không nhảy.
- Ánh đèn cam ấm, hơi lập loè như lửa.
- Giữ nguyên các hàm render, resize, handleEvents, groundPointFromNdc, info.
- Ngân sách: dưới 200 draw call, dưới 300.000 tam giác, chạy được 120 fps trên laptop tầm trung.

Không import gì từ src/render vào code logic. Không sửa state.
Xong thì ghi vào docs/HANDOFF.md và commit với thông điệp bắt đầu bằng "T05:".
```

## Codex: T11 nâng cấp bấc đèn

```
Đọc CONVENTIONS.md, docs/GDD.md và docs/HANDOFF.md trước.
Làm việc T11 trên nhánh t11-nang-cap, chỉ sửa trong src/upgrades, src/ui, tests/unit
và data/upgrades.json.

Mục tiêu:
- src/upgrades/upgrades.js: hàm rollChoices(upgrades, count, rng) chọn ngẫu nhiên không trùng,
  hàm applyUpgrade(runData, upgrade) áp các effects (op add/mul) lên bản sao dữ liệu của lượt chơi.
  rng truyền vào để test được kết quả cố định. Không import three, không đụng DOM.
- 3 nâng cấp có "special" (pierce, doubleStrike, fireTrail): chỉ ghi cờ vào runData,
  phần cơ chế để Claude Code làm sau. Ghi yêu cầu đó vào docs/HANDOFF.md.
- src/ui/upgrade-picker.js: màn hình chọn 1 trong 3 thẻ bằng HTML/CSS, có phím 1, 2, 3.
- Test cho rollChoices và applyUpgrade trong tests/unit/upgrades.test.js. npm test phải xanh.

Commit với thông điệp bắt đầu bằng "T11:".
```

## Codex: review code (T21)

```
Đọc CONVENTIONS.md. Review nhánh <tên nhánh> so với main.
Tìm: lỗi logic, chỗ vi phạm quy ước (logic import three, render sửa state, chỉ số viết cứng),
thiếu test, chỗ có thể gây tụt FPS. Liệt kê theo mức độ nghiêm trọng, đừng tự sửa.
```

## Gemini 4 Neon: T24 hoạt ảnh và hiệu ứng chuỗi Chém lửa

```
Đọc CONVENTIONS.md, docs/GDD.md và docs/HANDOFF.md trước.
Làm việc T24 trên nhánh t24-chuoi-don-hoat-anh, chỉ sửa trong assets/, src/render/, src/audio/
và ghi bàn giao vào docs/HANDOFF.md.

Bối cảnh: Chém lửa đổi từ chém đều tay thành chuỗi 4 đòn (logic do Claude Code làm ở nhánh
t24-chuoi-don). Giữ chuột trái thì tự chạy 1-2-3-4, ngưng đánh quá 0,7 giây thì quay về đòn 1.
Logic đã có trên main (nhánh t24-chuoi-don đã gộp).

Hợp đồng logic (chỉ đọc, không sửa state):
- state.player.attack.combo: 0 = chưa vào chuỗi, 1..4 = đòn vừa vung.
- Sự kiện 'attack' có thêm comboStep (1..4) và finisher (true ở đòn 4).
- Sự kiện mới 'finisherWindup' { pos, facing, duration } phát ra lúc bắt đầu gồng đòn 4
  (duration = 0,15 s, nhân vật đứng yên). 'attack' với finisher: true tới sau đó.
  Nếu người chơi lướt trong lúc gồng thì đòn 4 bị huỷ: không có 'attack' theo sau.
- state.player.attack.windup > 0: đang gồng đòn 4. Về 0 mà không có 'attack' theo sau là bị lướt huỷ:
  tắt hiệu ứng gồng.
- Sự kiện mới 'hitStop' { duration } (khoảng 0,07 s) khi đòn 4 trúng ít nhất một quái;
  state.hitStop > 0 trong lúc đó. Logic đứng yên, renderer dừng mixer và hạt cùng lúc cho khớp.

1. Hoạt ảnh trong assets/models/player/keeper.glb (60 fps, giữ nguyên xương lantern_core):
   - Giữ 'attack' (đòn 1, phải -> trái) và 'attack_alt' (đòn 2, trái -> phải).
   - Thêm 'attack_thrust' (đòn 3): lấy đà ngắn khoảng 0,04 s, đâm đèn lồng thẳng về trước
     (tầm 2,4 m, vòng cung 60°), trúng ở khoảng 0,08 s, hồi về gói trong 0,33 s.
   - Thêm 'attack_finisher' (đòn 4): 0,00-0,15 s gồng (hạ trọng tâm, kéo đèn lồng ra sau,
     lửa dồn lại), 0,15-0,27 s quét lửa 180° phải -> trái, 0,27-0,60 s theo đà và hồi về.
     Có squash & stretch rõ hơn ba đòn trước.
2. Hiệu ứng trong src/render (không cấp phát object mỗi khung hình, dùng pool như hiện tại):
   - Đòn 1-2: vệt lửa liềm hiện có.
   - Đòn 3: mũi lửa hẹp dài 2,4 m, vòng cung 60°.
   - Đòn 4: lúc gồng, đèn lồng sáng dần và có lửa xoáy quanh đèn; lúc quét, sóng lửa 180°
     bán kính 2,2 m to và sáng hơn hẳn, vệt cháy xém trên sàn tan trong khoảng 0,6 s,
     tia lửa văng, rung camera nhẹ (dùng hệ rung sẵn có), dừng hình theo 'hitStop'.
   - Đọc comboStep để chọn clip: 1 'attack', 2 'attack_alt', 3 'attack_thrust',
     4 'attack_finisher'; thiếu clip nào thì dùng lại 'attack' hoặc 'attack_alt'.
3. Âm thanh trong src/audio: cao độ tiếng chém tăng dần qua đòn 1-3; đòn 3 có tiếng xé gió;
   'finisherWindup' có tiếng lửa gom lại; đòn 4 có tiếng quét lửa trầm kèm tiếng nổ nhỏ khi trúng.
4. Ngân sách: dưới 200 draw call, dưới 300.000 tam giác. npm test phải xanh,
   Console sạch lỗi đỏ.

Xong thì ghi vào docs/HANDOFF.md (số tam giác, thời lượng từng clip, draw call phòng 1 và phòng boss)
và commit với thông điệp bắt đầu bằng "T24:".
```

## Codex: T24 chấm chuỗi trên HUD

```
Đọc CONVENTIONS.md và docs/HANDOFF.md trước.
Làm việc T24 trên nhánh t24-chuoi-don-hud, chỉ sửa trong src/ui và tests/unit.

Thêm 4 chấm chuỗi Chém lửa cạnh thanh Ánh sáng: đọc state.player.attack.combo (0..4),
chấm thứ n sáng khi combo >= n; chấm thứ 4 có màu khác và nhấp nháy nhẹ khi combo === 3
(đòn cuối sẵn sàng). combo về 0 thì tắt hết. Chữ hiển thị (nếu có) đặt trong src/ui/text.js.
Không sửa state. Lướt lúc đang gồng đòn cuối thì combo về 3: chấm 4 tắt. npm test phải xanh. Commit với thông điệp bắt đầu bằng "T24:".
```

## Gemini 4 Neon: T25 hình và âm thanh chuyển cảnh

```
Đọc CONVENTIONS.md (mục 5b), docs/GDD.md và docs/HANDOFF.md trước.
Làm việc T25 trên nhánh t25-chuyen-canh-hinh, chỉ sửa trong src/render/, src/audio/, assets/
và ghi bàn giao vào docs/HANDOFF.md.

Bối cảnh: thêm chuyển cảnh mượt, đồng nhất, không loè loẹt. Mọi chuyển cảnh dùng một ngôn ngữ
duy nhất: vùng sáng đèn lồng khép lại về sát đèn hoặc mở ra (như ống kính).
Màu chỉ có đen, cam đèn lồng, kem; tím chỉ cho quái và boss. Không chớp trắng màn hình.

Hợp đồng (chỉ đọc, không sửa state): renderer.render(state, alpha, presentation),
presentation = { phase, progress, elapsed } (object dùng lại mỗi khung hình), progress 0..1:
- 'menu': chưa vào lượt (sảnh T27 sẽ dùng). progress luôn 0, dùng elapsed nếu cần chuyển động lặp.
- 'gameIntro': camera hạ từ trên cao xuống góc chơi chuẩn, vùng sáng mở từ 0 tới state.lightRadius.
  Logic đứng yên trong cảnh này.
- 'roomIntro': vùng sáng mở từ sát đèn (khoảng 0,6 m) tới state.lightRadius. Logic VẪN chạy
  (người chơi đi được, quái chưa ra cho tới hết rooms.introDelay).
- 'roomClear': khựng hình khoảng 0,1 s ở đầu (dừng mixer và hạt), rồi tro của quái vừa chết bay
  thành đốm lửa cam nhỏ về đèn lồng; vùng sáng nở dần tới bán kính mới sau khi hồi sáng.
- 'cardOutro': vùng sáng khép về sát đèn rồi tối hẳn.
- 'bossVictory': khựng hình 0,15 s, rồi chậm lại (mixer chạy khoảng 35% tốc độ) trong khoảng 1 s;
  dòng ánh sáng ấm trào ra từ hốc ngực Người Nuốt Đèn, chảy về đèn lồng; sau đó vùng sáng lan ra
  soi sáng toàn bộ đại điện (vượt maxRadius, phủ hết phòng) và giữ sáng tới hết cảnh.
  Lưu ý: boss đã bị xoá khỏi state.enemies ở bước có bossDefeated, hãy giữ lại vị trí và mô hình
  của nó trong renderer khi nhận bossDefeated.
- 'defeat': lửa đèn lập loè mạnh dần rồi tắt, vùng sáng co về 0, nhân vật chạy clip 'death'.
- null: chơi bình thường.
Mọi giá trị bán kính lúc chuyển cảnh chỉ là bán kính HIỂN THỊ, tính trong renderer,
không ghi vào state.lightRadius. Không cấp phát object mỗi khung hình.
Âm thanh: tiếng khép/mở đèn nhẹ cho roomIntro và cardOutro; bossVictory có nhạc lắng dần rồi
một hợp âm sáng ngắn; defeat có tiếng bấc đèn tắt. Không chồng tiếng với sfx sẵn có của
roomCleared và runWon (dời hoặc thay nếu trùng). Audio chỉ nhận events; nếu cần biết cảnh
thì thêm tham số presentation vào audio.handleEvents và ghi vào HANDOFF để Claude Code nối trong main.js.
Máy bật prefers-reduced-motion: bỏ camera hạ xuống và chậm lại, chỉ mờ dần.

Ngân sách: dưới 200 draw call, dưới 300.000 tam giác. npm test phải xanh, Console sạch lỗi đỏ.
Ghi vào docs/HANDOFF.md và commit với thông điệp bắt đầu bằng "T25:".
```

## Codex: T25 chữ và giao diện chuyển cảnh

```
Đọc CONVENTIONS.md (mục 5b) và docs/HANDOFF.md trước.
Làm việc T25 trên nhánh t25-chuyen-canh-ui, chỉ sửa trong src/ui/, src/meta/, index.html
và tests/unit.

Bối cảnh: thêm chuyển cảnh mượt, đồng nhất, không loè loẹt. Chữ tiêu đề dùng font có chân
như tên game ở menu; chữ chỉ hiện dần và mờ dần, không trượt hay phóng to.
Thời lượng: 0,2 s chi tiết nhỏ, 0,6 s bảng giao diện. Chuyển động nhanh đầu chậm cuối, không nảy.

Hợp đồng: ui.update(state, presentation), presentation = { phase, progress, elapsed } (xem CONVENTIONS.md mục 5b).
1. Thẻ tên phòng khi phase === 'roomIntro': "Phòng N · <tên phòng>" giữa màn hình, hiện rồi mờ.
   Thêm tên 5 phòng vào src/ui/text.js: Cổng thành ngầm, Chợ bỏ hoang, Kênh nước ngầm,
   Đền thờ đổ nát, Điện của Người Nuốt Đèn.
   Logic đã không phát waveIncoming cho đợt 1, nên không cần chặn băng "Quái sắp tới".
2. Dòng dẫn truyện khi phase === 'gameIntro': đọc TEXT.intro.lines (mảng chuỗi, để trống).
   Trống thì không hiện gì. Chỉ hiện ở lượt đầu: thêm cờ introSeen vào dữ liệu lưu trong
   src/meta/meta.js (readSave phải chấp nhận save cũ thiếu cờ này) và có test.
3. Màn chọn thẻ: nền mờ dần trong 0,6 s, 3 thẻ hiện lần lượt cách nhau 60 ms; khi chọn,
   thẻ được chọn sáng lên, hai thẻ kia mờ đi trong 0,3 s trước khi màn đóng.
   (main.js đã đợi cảnh roomClear xong mới mở màn chọn thẻ.)
4. Màn kết quả "Chiến thắng" và "Đèn đã tắt": main.js gọi ui.showScreen khi cảnh bossVictory / defeat
   xong. Chỉ cần cho màn này mờ dần vào, không tự hẹn giờ.
5. HUD ẩn trong 'gameIntro', 'bossVictory', 'defeat'; hiện lại mờ dần.
6. prefers-reduced-motion: chỉ mờ dần, không có thẻ hiện lần lượt.
Không sửa state. npm test phải xanh. Commit với thông điệp bắt đầu bằng "T25:".
```

## Gemini 4 Neon: T28 hoạt ảnh sảnh và bộ biểu tượng

```
Đọc CONVENTIONS.md (mục 5b), docs/GDD.md và docs/HANDOFF.md trước.
Làm việc T28 trên nhánh t28-sanh-hinh, chỉ sửa trong src/render/, src/audio/, assets/
và ghi bàn giao vào docs/HANDOFF.md.

Bối cảnh: sảnh chính (presentation.phase === 'menu') cần một hoạt ảnh lặp nhẹ nhàng của nhân vật
cơ bản Người giữ đèn, và một bộ biểu tượng cho các nút giao diện. Phong cách chung của game:
đêm tối, đèn lồng cam ấm, kem, vàng đồng; không loè loẹt, không chớp trắng.

Việc 1: hoạt ảnh sảnh
- Thêm clip 'lobby_loop' vào assets/models/player/keeper.glb, làm cùng cách các clip cũ.
  Giữ nguyên các clip đang có (idle, run, attack, attack_alt, dash, hit, death).
- Động tác (một chu kỳ): nhân vật chậm rãi nâng đèn lồng lên ngang mặt, tay kia khum lại che
  ngọn lửa, ngọn lửa bùng sáng nhẹ, rồi hạ đèn về tư thế ban đầu. Áo choàng và đèn đung đưa theo
  quán tính. Chậm, mềm, không giật; khung đầu và khung cuối trùng nhau để lặp liền mạch.
- Độ dài clip đúng bằng data/presentation.json > menuCycle (8 giây).
- Đồng bộ theo presentation.cycle (0..1): đặt thời gian clip = cycle × độ dài clip mỗi khung,
  không tự cộng dồn thời gian, để luôn khớp nhịp với giao diện.
- Ngọn lửa và vùng sáng ở sảnh sáng nhất khi cycle ≈ 0,5 (lúc che lửa), lệch tối đa khoảng 15%.
- Âm thanh (tuỳ chọn): một tiếng lửa bùng rất nhẹ khi cycle ≈ 0,5, nhỏ hơn nhạc sảnh.
- prefers-reduced-motion: giữ clip 'idle', chỉ để ngọn lửa sáng tối nhẹ theo cycle.
- Không cấp phát object mỗi khung hình. Sảnh dưới 60 draw call.

Việc 2: bộ biểu tượng SVG cho giao diện, đặt ở assets/ui/icons/
- Tên file: settings.svg, character.svg, equipment.svg, upgrade.svg, shop.svg, play.svg,
  map.svg, ash.svg, lock.svg.
- Hình gợi ý: settings là bánh răng; character là bóng người trùm mũ; equipment là kiếm bắt
  chéo với đèn lồng; upgrade là ngọn lửa có mũi tên lên; shop là túi tiền buộc dây;
  play là ngọn lửa đèn lồng; map là cuộn bản đồ; ash là đốm tro cháy; lock là ổ khoá.
- Kiểu: khung 24×24, nét 1,75, đầu nét tròn, một màu dùng currentColor (để CSS tô màu),
  không nền, không chữ. Cả bộ cùng độ dày nét và cùng mức chi tiết. Mỗi file dưới 2 KB.

npm test phải xanh, Console sạch lỗi đỏ. Ghi vào docs/HANDOFF.md và commit với thông điệp
bắt đầu bằng "T28:".
```

## Codex: T28 font tên game, nút có biểu tượng, nút Nhân vật

Làm sau khi nhánh `t28-sanh-hinh` của Gemini đã gộp (cần các file trong `assets/ui/icons/`).

```
Đọc CONVENTIONS.md (mục 5b) và docs/HANDOFF.md trước.
Làm việc T28 trên nhánh t28-sanh-giao-dien, chỉ sửa trong src/ui/, index.html và tests/unit.

Bối cảnh: sảnh chính hiện đơn điệu: nút chỉ có chữ, tên game dùng font hệ thống.
Cần làm lại cho giống phong cách game: đêm tối, đèn lồng cam ấm, kem, vàng đồng;
sang, gọn, không loè loẹt. Chuyển động chỉ mờ dần và sáng dần, không nảy, không phóng to.

1. Font tên game "Đèn Lồng Cuối Cùng":
   - Chọn một font có chân (serif) mang chất cổ, giấy dó hoặc khắc gỗ, bản quyền SIL OFL,
     hỗ trợ đủ dấu tiếng Việt. Kiểm tra từng chữ: Đ, è, ồ, ố, ù, ũ, ự, ể.
   - Tự lưu file woff2 trong src/ui/fonts/ kèm file giấy phép OFL.txt. Không tải từ CDN.
   - Tên game màu kem pha vàng đồng, quầng sáng cam rất nhẹ phía sau.
   - Dùng cùng font cho tiêu đề các màn (Chiến thắng, Đèn đã tắt, Trại, Cài đặt) cho đồng bộ.
2. Thiết kế lại nút, dùng biểu tượng trong assets/ui/icons/ (Gemini đã làm):
   - Góc trái dưới là 4 ô vuông xếp 2×2, mỗi ô có biểu tượng ở trên và chữ nhỏ ở dưới:
     Nhân vật, Trang bị, Nâng cấp, Cửa hàng.
   - Khung ô như tấm đồng cũ: viền vàng đồng mảnh, nền tối hơi trong, góc vát nhẹ.
     Rê chuột thì viền và biểu tượng sáng cam dần trong 0,2 s.
   - Nút khoá (Nhân vật, Trang bị, Cửa hàng): biểu tượng mờ, có lock.svg nhỏ ở góc,
     bấm thì hiện "Sắp có" rõ ràng ngay dưới ô. Nâng cấp mở Trại như hiện nay.
   - Nút Vào game ở góc phải dưới vẫn là nút to nhất: biểu tượng play.svg bên trái chữ,
     nền cam ấm chuyển sắc, quầng sáng nhẹ nhịp theo presentation.cycle khi phase là 'menu'
     (sáng nhất khi cycle ≈ 0,5).
   - Ô chọn bản đồ gắn liền phía trên nút Vào game, có map.svg và hai mũi tên.
   - Góc phải trên: Tro hiện kèm ash.svg; nút Cài đặt dùng settings.svg thay ký tự ⚙.
3. Thêm nút "Nhân vật" (khoá, Sắp có) để sau này mở màn chọn nhân vật.
   Mọi chữ mới đặt trong src/ui/text.js (TEXT.lobby.character...).
4. Giữ điều hướng bằng bàn phím và nhãn aria cho mọi nút có biểu tượng.
   Màn hẹp (dưới 700 px) vẫn đủ chỗ, không chồng lên nhân vật ở giữa.
5. prefers-reduced-motion: không có quầng sáng nhịp, chỉ đổi màu khi rê chuột.

Không sửa state. Cập nhật tests/unit/lobby.test.js cho nút Nhân vật và nút khoá.
npm test phải xanh. Commit với thông điệp bắt đầu bằng "T28:".
```
