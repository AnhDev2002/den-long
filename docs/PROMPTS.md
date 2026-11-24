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
