# Quy ước làm việc chung

Ba AI cùng làm dự án này: **Claude Code**, **Gemini 4 Neon** (trong Google Antigravity) và **Codex** (GPT-6 Astra).
Mọi AI đọc file này trước khi viết code. Người điều phối dán file này vào đầu prompt nếu AI chưa tự đọc.

## 1. Công nghệ

- JavaScript (ES modules), không TypeScript. Ghi kiểu bằng JSDoc khi hàm được dùng ở thư mục khác.
- Three.js để vẽ, Vite để chạy và build.
- Test logic bằng `node --test` (có sẵn trong Node, không cần cài gì). Chạy: `npm test`.
- Không thêm thư viện mới khi chưa hỏi người điều phối.

## 2. Ai sửa thư mục nào

Chỉ sửa trong thư mục của mình. Cần đổi chỗ của người khác thì ghi yêu cầu vào `docs/HANDOFF.md`.

| Thư mục | Chủ | Ghi chú |
| --- | --- | --- |
| `src/core`, `src/player`, `src/systems`, `src/enemies`, `src/levels`, `src/assets`, `src/debug` | Claude Code | Logic lõi |
| `src/render`, `src/audio`, `assets/` | Gemini 4 Neon | Hình, shader, hiệu ứng, model, âm thanh |
| `src/upgrades`, `src/ui`, `src/meta`, `tests/e2e`, `tools/` | Codex | Nâng cấp, giao diện, lưu game, test tự động, công cụ cân bằng |
| `data/*.json` | Claude Code (Codex được sửa `upgrades.json`) | Chỉ số game |
| `tests/unit` | Ai viết code nào thì viết test cho code đó | |
| `CONVENTIONS.md`, `docs/` | Người điều phối duyệt mọi thay đổi | |

## 3. Kiến trúc: logic tách khỏi hình vẽ

```
bàn phím, chuột ──> input.read() ──> stepGame(state, input, dt) ──> state + events
                                                                      │
                                     renderer.render(state, alpha, presentation) <──┘ (chỉ đọc)
                                     renderer.handleEvents(events)
                                     ui, audio cũng chỉ đọc state và events
```

- **Logic không import `three` và không đụng DOM.** Mọi file trong thư mục của Claude Code và trong `src/upgrades`, `src/meta` phải chạy được trong Node để test.
- **Hình vẽ, UI và âm thanh không bao giờ sửa `state`.** Muốn game làm gì thì logic phải phát ra sự kiện, hoặc thêm một trường mới vào state (ghi vào mục 5).
- Logic chạy bước cố định 1/60 giây (`LOGIC_STEP`). Renderer nội suy bằng `alpha` nên vẫn mượt ở 120 fps.
- Mọi chỉ số (máu, tốc độ, sát thương...) để trong `data/*.json`, không viết cứng trong code.
- Chuyển cảnh do `src/core/presentation.js` điều phối (gọi từ `main.js`), không nằm trong `state`. Xem mục 5b.

## 4. Toạ độ và đơn vị

- 1 đơn vị = 1 mét. Thời gian tính bằng giây. Góc tính bằng radian (trong JSON thì độ, tên trường có chữ `Degrees`).
- Mặt đất là mặt phẳng x–z, trục y hướng lên. Vị trí logic chỉ có `{ x, z }`.
- `facing = 0` là hướng +z. `facing = Math.atan2(dx, dz)`. Trong Three.js dùng thẳng `object.rotation.y = facing`.
- Camera nhìn chéo 45 độ từ phía +x, +z (`CAMERA_OFFSET` trong `src/core/constants.js`).

## 5. Hợp đồng state (các trường được phép đọc)

Đổi tên hay xoá trường nào dưới đây là phá hợp đồng: phải báo trong `docs/HANDOFF.md` trước.

| Trường | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `state.status` | `'playing' \| 'choosing' \| 'lost' \| 'won'` | Trạng thái lượt chơi. `choosing`: đang chọn nâng cấp, logic dừng |
| `state.abandoned` | `true` hoặc không có | Người chơi bỏ lượt (Về sảnh hoặc Chơi lại từ màn Tạm dừng). Lúc đó `status` là `'lost'` nhưng không có sự kiện `lightOut` và không chạy cảnh `defeat` |
| `state.data.taken` | `{ [id thẻ]: số lần }` | Số lần đã lấy từng thẻ trong lượt. Thẻ đủ `maxStacks` (trong `data/upgrades.json`) không còn được rút |
| `state.time` | số (giây) | Thời gian đã chơi trong lượt |
| `state.arena` | `{minX, maxX, minZ, maxZ}` | Biên phòng hiện tại |
| `state.player.pos`, `state.player.prevPos` | `{x, z}` | Vị trí bước này và bước trước (để nội suy) |
| `state.player.facing` | số (radian) | Hướng nhìn |
| `state.player.moving` | boolean | Đang di chuyển |
| `state.player.dash.time` | số (giây) | > 0 nghĩa là đang lướt |
| `state.player.attack.time` | số (giây) | > 0 nghĩa là đang vung đòn |
| `state.player.attack.combo` | số | Chuỗi Chém lửa: 0 = chưa vào chuỗi, 1..n = đòn vừa vung (n = số đòn trong `data/player.json > attack.combo`) |
| `state.player.attack.windup` | số (giây) | > 0 nghĩa là đang gồng đòn cuối (nhân vật đứng yên). Về 0 mà không có `attack` theo sau là đòn cuối bị lướt huỷ |
| `state.hitStop` | số (giây) | > 0 nghĩa là đang khựng hình sau đòn trúng quái (xem sự kiện `hitStop`): logic đứng yên, renderer nên dừng mixer và hạt |
| `state.light.value`, `state.light.max` | số | Lượng ánh sáng (máu) |
| `state.lightRadius` | số (mét) | **Bán kính vùng sáng. Shader đèn lồng đọc trường này.** 0 nghĩa là đèn tắt |
| `state.player.invulnerable` | số (giây) | > 0 nghĩa là đang miễn sát thương sau khi bị đánh (nên cho nhấp nháy) |
| `state.player.dash.cooldown` | số (giây) | > 0 nghĩa là Lướt đang hồi. Về 0 thì có sự kiện `dashReady` |
| `state.player.contact` | boolean | Bước này người chơi đang ép vào tường hoặc cột |
| `state.room` | `{index, total, isBoss, wave, totalWaves, nextWaveIn}` | Phòng hiện tại, đếm từ 1. `wave`: số đợt quái đã sinh (0 trong khoảng nghỉ đầu phòng). `nextWaveIn` > 0: đang đếm ngược tới đợt kế, kể cả khoảng nghỉ `rooms.introDelay` trước đợt 1 |
| `state.enemies[]` | `{id, type, pos, prevPos, facing, hp, maxHp, radius, spawnTime, hitTime, fuse, stagger}` | Quái còn sống. `spawnTime` > 0: đang hiện hình (0,6 giây). `hitTime` > 0: vừa trúng đòn. `fuse` ≥ 0: Bóng Nổ đã châm ngòi. `stagger` > 0: đang khựng vì trúng đòn (đứng yên, không đánh; chỉ Bóng Bò, Bóng Phun, Bóng Nổ), nên cho nảy hoặc giật người lại |
| Boss (`type: 'boss'`) có thêm | `phase`, `shielded`, `exposedTime`, `windup`, `enraged`, `draining` | `phase`: `'shielded'` (còn cột, miễn sát thương) hoặc `'exposed'` (lộ điểm yếu, đứng choáng). `windup` > 0: đang gồng đập đất. `draining`: đang hút ánh sáng người chơi |
| Cột (`type: 'pillar'`) | `ownerId` | Cột Bóng Tối của boss có id này. Cột đứng yên, không bị đẩy |
| `state.projectiles[]` | `{id, owner, pos, prevPos, radius}` | Đạn. `owner` là `'enemy'` (đạn bóng) hoặc `'player'` (tia lửa của Ngọn Lửa Xuyên) |
| `state.hazards[]` | `{id, kind, pos, radius, time, duration}` | Ô lửa của Lướt Cháy. `time` giảm dần về 0 |
| `state.ash`, `state.kills` | số | Tro thu được và số quái đã giết trong lượt |
| `state.seed` | số | Hạt giống ngẫu nhiên của lượt |
| `state.data` | object | Dữ liệu đã nạp từ `data/*.json` |

## 5b. Chuyển cảnh: `presentation` (tham số thứ ba)

`main.js` gọi `renderer.render(state, alpha, presentation)` và `ui.update(state, presentation)`.
`presentation` là một object dùng lại mỗi khung hình (đừng giữ tham chiếu để so sánh): `{ phase, progress, elapsed, cycle }`.

| `phase` | Khi nào | Logic | Thời lượng (`data/presentation.json`) |
| --- | --- | --- | --- |
| `'menu'` | Màn hình đầu (sảnh T27), chưa vào lượt | không chạy | không giới hạn, `progress` luôn 0, dùng `cycle` (hoặc `elapsed`) |
| `'gameIntro'` | Bấm Bắt đầu / Chơi lại | đứng yên | `gameIntro` (lượt đầu), `gameIntroRepeat` (lượt sau) |
| `'roomIntro'` | Sự kiện `roomStarted` | **vẫn chạy**: người chơi đi lại trong khoảng nghỉ `rooms.introDelay`, quái chưa ra | `roomIntro` |
| `'roomClear'` | Sự kiện `roomCleared` | đứng yên (`status = 'choosing'`) | `roomClear`, xong thì mở màn chọn thẻ |
| `'cardOutro'` | Vừa chọn thẻ | đứng yên | `cardOutro`, xong thì áp thẻ và sang phòng kế |
| `'bossVictory'` | Sự kiện `runWon` | đứng yên (`status = 'won'`) | `bossVictory`, xong thì hiện màn Chiến thắng |
| `'defeat'` | Sự kiện `lightOut` | đứng yên (`status = 'lost'`) | `defeat`, xong thì hiện màn Đèn đã tắt |
| `null` | Chơi bình thường | chạy | |

- `progress` đi từ 0 tới 1 theo thời lượng cảnh; `elapsed` là số giây từ đầu cảnh.
- `cycle` (T28) đi từ 0 tới 1 rồi lặp lại mỗi `menuCycle` giây (`data/presentation.json`, hiện 8 s), chỉ khi `phase === 'menu'`; ngoài sảnh luôn 0. Mọi chuyển động lặp ở sảnh (hoạt ảnh nhân vật, ngọn lửa, quầng sáng nút Vào game, tiếng lửa) đọc chung số này để khớp nhịp, không tự đếm giờ riêng. Đỉnh chu kỳ (lửa sáng nhất) ở `cycle ≈ 0,5`. Mỗi lần về sảnh, `cycle` bắt đầu lại từ 0.
- Cảnh "đứng yên" bỏ qua được bằng phím hoặc chuột sau `skipAfter` giây. `roomIntro` không bỏ qua (không chặn gì).
- Bán kính vùng sáng lúc chuyển cảnh chỉ là bán kính hiển thị, tính trong renderer: không ghi vào `state`.

## 6. Sự kiện (`stepGame` trả về mảng)

| `type` | Trường kèm theo | Khi nào |
| --- | --- | --- |
| `dash` | `pos`, `dir` | Bắt đầu lướt |
| `dashReady` | | Lướt vừa hồi xong (một lần mỗi lần hồi) |
| `playerBumped` | `pos` | Người chơi vừa va vào tường hoặc cột. Ép tường liên tục chỉ phát một lần; tối đa một lần mỗi `feel.bumpCooldown` giây |
| `attack` | `origin`, `facing`, `range`, `arcDegrees`, `damage`, `knockback`, `comboStep`, `finisher` | Vung một đòn. `comboStep`: đòn thứ mấy của chuỗi (1..n). `finisher: true` ở đòn cuối |
| `finisherWindup` | `pos`, `facing`, `duration` | Bắt đầu gồng đòn cuối; `attack` với `finisher: true` tới sau `duration` giây, trừ khi người chơi lướt huỷ |
| `hitStop` | `duration`, `strength` | Logic đứng yên `duration` giây. `strength: 'light'`: đòn 1..n-1 của chuỗi trúng quái. `strength: 'heavy'`: đòn cuối hoặc Bùng sáng trúng quái, hoặc giết Cột Bóng Tối hay Người Nuốt Đèn. Tối đa một sự kiện mỗi bước (lấy mức lớn nhất). Người chơi bị đánh thì không có |
| `lightBurst` | `pos`, `radius`, `damage` | Dùng chiêu bùng sáng thành công |
| `lightBurstFailed` | | Không đủ sáng để bùng |
| `lightOut` | | Hết sáng, thua |
| `playerHit` | `damage`, `source`, `pos` | Người chơi mất ánh sáng. `source`: loại quái, `'projectile'` hoặc `'explosion'` |
| `enemyAttack` | `id`, `pos`, `facing` | Quái cận chiến vung đòn |
| `enemyDamaged` | `id`, `pos`, `damage`, `dir`, `heavy` | Quái trúng đòn. `dir {x, z}`: hướng đòn, vector đơn vị từ người đánh (hoặc tâm Bùng sáng, ô lửa, hướng bay của tia lửa) tới quái. `heavy`: đòn cuối hoặc Bùng sáng |
| `enemyKilled` | `id`, `enemyType`, `pos`, `dir`, `byBurst` | Quái chết (không tính Bóng Nổ tự nổ). `dir`: hướng của đòn kết liễu (đã chuẩn hoá). `byBurst`: chết vì Bùng sáng |
| `enemySpawned` | `id`, `enemyType`, `pos` | Một quái bắt đầu hiện hình (mỗi quái một sự kiện, cả boss, cột và Bóng Bò boss gọi ra) |
| `projectileFired` | `owner`, `pos` | Có đạn mới |
| `fuseStarted` | `id`, `pos` | Bóng Nổ châm ngòi |
| `explosion` | `id`, `pos`, `radius` | Bóng Nổ nổ |
| `roomStarted` | `index`, `isBoss`, `enemyCount`, `totalWaves`, `introDelay` | Bắt đầu phòng mới. Đợt 1 (`enemyCount` quái) tới sau `introDelay` giây, không có `waveIncoming` cho đợt 1 |
| `waveIncoming` | `room`, `wave`, `totalWaves`, `delay` | Đợt kế sẽ tới sau `delay` giây (nên báo trước cho người chơi) |
| `waveStarted` | `room`, `wave`, `totalWaves`, `enemyCount` | Một đợt quái vừa sinh (đợt 1 sinh khi hết khoảng nghỉ đầu phòng) |
| `roomCleared` | `index` | Dọn xong phòng. `main.js` chạy cảnh `roomClear` rồi mới mở màn chọn nâng cấp |
| `upgradeChosen` | `id` | Đã chọn nâng cấp |
| `runWon` | `ash` | Dọn xong phòng cuối |
| `lightRestored` | `amount` | Hồi ánh sáng khi dọn xong phòng |
| `enemyBlocked` | `id`, `pos` | Đòn trúng boss đang được che chắn, không gây sát thương |
| `bossWindup` | `id`, `pos`, `radius`, `duration` | Boss bắt đầu gồng đập đất: cần cảnh báo thật rõ để người chơi lướt né |
| `bossSlam` | `id`, `pos`, `radius` | Boss đập đất |
| `bossExposed` | `id`, `pos`, `duration` | Phá hết cột, boss lộ điểm yếu |
| `bossShieldRestored` | `id`, `pos` | Cột mọc lại, boss gọi thêm Bóng Bò |
| `bossEnraged` | `id`, `pos` | Boss xuống dưới nửa máu, bắt đầu bắn vòng đạn |
| `bossVolley` | `id`, `pos`, `count` | Boss bắn một vòng đạn |
| `bossDefeated` | | Boss chết, mọi thứ trong phòng tan biến |

Sự kiện `attack` có thêm `followUp: true` khi là nhát thứ hai của Chém đôi (chỉ có ở các đòn thường, không có ở đòn cuối).

Thêm sự kiện mới thì thêm dòng vào bảng này cùng lúc với code.

## 7. Asset 3D (cho Gemini)

- Định dạng glTF 2.0 (`.glb`), nén hình học bằng Draco, texture KTX2 cỡ 1K–2K.
- 1 đơn vị = 1 mét. Gốc toạ độ ở giữa bàn chân. Mặt trước nhìn về +z.
- Nhân vật cao khoảng 1,5 m. Khối môi trường theo ô lưới `tileSize` trong `data/rooms.json` (2 m).
- Tên animation: `idle`, `run`, `attack`, `dash`, `hit`, `death`.
- Ngân sách mỗi khung hình: dưới 200 draw call, dưới 300.000 tam giác. HUD tạm hiện cả hai con số này.

## 8. Tên hiển thị

Mọi chữ người chơi nhìn thấy (tên game, chiêu, quái, trạng thái, nhãn giao diện) nằm ở `src/ui/text.js`. Không viết cứng tên tiếng Việt trong code khác. Trong `index.html` dùng `data-text="nhóm.khoá"`. Trường `name` trong `data/enemies.json` phải khớp `TEXT.enemies` (có test kiểm tra).

## 9. Code

- Tên biến, hàm, file bằng tiếng Anh (`camelCase` cho biến và hàm, `kebab-case` cho tên file). Chú thích bằng tiếng Việt.
- Mỗi hàm logic mới có ít nhất một test trong `tests/unit`. `npm test` phải xanh trước khi gộp nhánh.
- Không tạo object mới trong vòng lặp vẽ nếu dùng lại được (tránh giật do dọn rác).

## 10. Git

- Nhánh `main` luôn chạy được. Mỗi việc một nhánh, đặt tên theo mã việc: `t05-shader-den-long`, `t11-nang-cap`.
- Commit nhỏ, thông điệp ghi mã việc đầu tiên: `T05: thêm shader vùng sáng`.
- Trước khi gộp vào `main`: chạy `npm test`, rồi nhờ AI khác review (việc T21).
