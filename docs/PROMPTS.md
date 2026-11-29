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
