# Đèn Lồng Cuối Cùng: tài liệu thiết kế

Game hành động roguelite 3D, góc nhìn từ trên xuống chéo, chạy trên trình duyệt. Một lượt chơi dài 10–15 phút.

## Ý tưởng cốt lõi

Bạn là người giữ đèn cuối cùng, đi xuống một thành phố ngầm chìm trong bóng tối để thắp lại ngọn lửa gốc.

**Ánh sáng vừa là máu vừa là vũ khí.** Bị đánh thì vùng sáng quanh đèn thu nhỏ lại. Dùng chiêu bùng sáng cũng tốn ánh sáng. Hết sáng là thua. Người chơi luôn phải chọn: tiêu ánh sáng để đánh mạnh, hay giữ lại để sống.

## Tên gọi (bộ "Dễ đọc")

Tên hiển thị nằm cả ở `src/ui/text.js`, gồm tên thẻ nâng cấp và mô tả. Đổi tên chỉ cần sửa file đó. Riêng tên quái phải sửa thêm trường `name` trong `data/enemies.json` (có test kiểm tra hai chỗ khớp nhau). Code vẫn dùng mã tiếng Anh ở cột cuối.
Cột "Hán Việt (cũ)" giữ bộ tên trước đây để đổi lại khi cần.

| Nhóm | Tên trong game | Hán Việt (cũ) | Mã trong code |
| --- | --- | --- | --- |
| Chiêu | Chém lửa | Hỏa Trảm | `attack` |
| Chiêu | Bùng sáng | Quang Bộc | `burst` |
| Chiêu | Lướt | Ảnh Bộ | `dash` |
| Quái | Bóng Bò | Ảnh Trùng | `crawler` |
| Quái | Bóng Phun | Độc Ảnh | `spitter` |
| Quái | Bóng Nổ | Bạo Ảnh | `bomber` |
| Boss | Người Nuốt Đèn | Thôn Đăng Ma | `boss` |
| Vật | Cột Bóng Tối | Ám Trụ | `pillar` |
| Tài nguyên | Ánh sáng | Linh Quang | `light` |
| Tài nguyên | Tro | Hồn Tro | `ash` |
| Tài nguyên | Thẻ nâng cấp | Đăng Tâm | `upgrade` |
| Trạng thái | Được cột che chắn | Ám trụ hộ thể | `shielded` |
| Trạng thái | Lộ điểm yếu | Phá phòng | `exposed` |
| Trạng thái | Nổi giận | Cuồng hóa | `enraged` |
| Màn | Đèn đã tắt / Chiến thắng | Đăng diệt / Quang phục | `lost` / `won` |
| Thông báo | Quái sắp tới | Ảnh triều dâng | `waveIncoming` |
| Khu trại | Trại | Hộ Đăng Các | `camp` |
| Thẻ | Lửa mạnh, Chém xa, Chân nhẹ, Lướt nhanh, Lồng đèn dày | Liệt Hỏa, Trường Tâm, Khinh Thân, Tật Ảnh, Hậu Đăng | `lua-manh`, `bac-dai`, `chan-nhe`, `luot-nhanh`, `long-den-day` |
| Thẻ | Bùng sáng rộng, Hút sáng, Lửa xuyên, Chém đôi, Lướt cháy | Quảng Bộc, Hấp Quang, Xuyên Hỏa, Song Trảm, Hỏa Ảnh | `bung-sang-rong`, `hut-sang`, `ngon-lua-xuyen`, `den-kep`, `luot-chay` |
| Nâng cấp trại | Thêm ánh sáng, Tăng sát thương, Hồi sáng khi dọn phòng, Giảm hồi lướt, Thẻ khởi đầu | Quang Hải, Viêm Phong, Tụ Quang, Vô Ảnh, Khai Tâm | `quang-hai`, `viem-phong`, `tu-quang`, `vo-anh`, `khai-tam` |

## Vòng chơi

1. Vào lượt mới với 100 ánh sáng.
2. Qua 5 phòng. Mỗi phòng có 4–6 đợt quái nối tiếp nhau; phòng chỉ xong khi đã qua hết các đợt.
3. Sau mỗi phòng chọn 1 trong 3 nâng cấp "bấc đèn" ngẫu nhiên.
4. Phòng 5 là boss Người Nuốt Đèn.
5. Thua hay thắng đều về khu trại, dùng "tro sáng" (rơi từ quái) để mở khoá nâng cấp vĩnh viễn.

## Điều khiển

| Phím | Hành động |
| --- | --- |
| WASD hoặc mũi tên | Di chuyển |
| Chuột | Ngắm hướng |
| Chuột trái (giữ) | Chuỗi Chém lửa 4 đòn, giữ chuột thì tự chạy hết chuỗi (xem mục Chuỗi Chém lửa) |
| Chuột phải | Bùng sáng: tốn 15 ánh sáng, đẩy lùi và gây sát thương quanh người |
| Shift | Lướt nhanh, có thời gian hồi |

## Chuỗi Chém lửa

Đòn đánh thường là chuỗi 4 đòn. Chỉ số trong `data/player.json > attack.combo`, nhân với `attack.damage` và `attack.range` gốc (nên thẻ và nâng cấp sát thương, tầm đánh áp cho mọi đòn).

| Đòn | Kiểu | Sát thương | Tầm / vòng cung | Hồi chiêu |
| --- | --- | --- | --- | --- |
| 1 | Chém phải sang trái | 8,5 | 1,8 m / 100° | 0,30 s |
| 2 | Chém trái sang phải | 8,5 | 1,8 m / 100° | 0,30 s |
| 3 | Đâm thẳng | 10,6 | 2,4 m / 60° | 0,35 s |
| 4 | Quét lửa (đòn cuối) | 23,4 | 2,2 m / 180° | 0,60 s, gồm 0,15 s gồng |

- Phải đánh đủ 3 đòn mới tới đòn cuối. Ngưng đánh quá 0,7 s thì chuỗi về đòn 1.
- Đòn cuối: gồng 0,15 s đứng yên rồi quét, đẩy lùi gấp 3, không tốn ánh sáng.
- Lướt giữ nguyên chuỗi. Lướt lúc đang gồng thì huỷ đòn cuối, chuỗi vẫn ở đòn 3. Bị trúng đòn không mất chuỗi.
- Chém đôi chỉ áp cho đòn 1–3. Lửa xuyên chỉ bắn ở đòn cuối (90% sát thương đòn cuối).
- Cân bằng: bot chơi 300 lượt chọn thẻ ngẫu nhiên thắng 156 lượt, bản trước chuỗi đòn thắng 161.

### Lực đòn (T30)

Mọi con số nằm trong `data/feel.json`. Ý tưởng nhịp lấy từ cách "diễn" đòn kiểu gồng, khựng khi chạm, hồi, và mục tiêu nảy lại.

- **Khựng hình** (cả màn đứng yên): đòn 1–3 trúng quái khựng nhẹ 0,035 s. Đòn cuối trúng quái, Bùng sáng trúng quái, đòn giết Cột Bóng Tối, đòn giết Người Nuốt Đèn khựng nặng 0,08 s. Nhiều quái trúng cùng lúc chỉ khựng một lần, lấy mức lớn nhất. Người chơi bị đánh thì không khựng. Chém đôi, tia Lửa xuyên và ô lửa Lướt Cháy không gây khựng.
- Phím bấm trong lúc khựng (chém, lướt, bùng sáng) được giữ lại và dùng ngay khi hết khựng. Thời gian khựng không tính vào 0,7 s ngắt chuỗi.
- **Khựng quái**: Bóng Bò, Bóng Phun, Bóng Nổ trúng đòn thì đứng yên, không đánh, không bắn, không châm ngòi trong 0,08 s (đòn nhẹ) hoặc 0,25 s (đòn nặng). Vẫn bị đẩy lùi; ngòi đã châm vẫn cháy. Người Nuốt Đèn và Cột Bóng Tối không bị khựng (`staggerable` trong `data/enemies.json`).
- Cân bằng (bot 300 lượt, rút 3 thẻ): chọn ngẫu nhiên thắng 161 (trước T30 là 149), ưu tiên Lửa mạnh 176 (179), Hút sáng 194 (179), Lửa xuyên 216 (200). Khựng quái 0,12 s như dự kiến ban đầu làm chọn ngẫu nhiên lên 180, quá dễ, nên hạ khựng nhẹ xuống 0,08 s. Khựng nặng gần như không đổi tỉ lệ thắng.

## Chuyển cảnh

Mọi chuyển cảnh dùng một ngôn ngữ: vùng sáng đèn lồng khép lại về sát đèn hoặc mở ra. Màu chỉ có đen, cam đèn lồng và kem, không chớp trắng. Các cảnh dừng logic bỏ qua được bằng phím hoặc chuột sau 0,5 s.

| Cảnh | Thời lượng | Logic |
| --- | --- | --- |
| Intro vào game | 3 s (lượt sau 1,5 s) | đứng yên |
| Vào phòng (thẻ tên phòng) | 1,5 s, cũng là khoảng nghỉ trước đợt quái đầu | vẫn chạy, chưa có quái |
| Dọn xong phòng tới khi hiện thẻ | 1,2 s | đứng yên |
| Chọn thẻ xong tới phòng mới | 1 s | đứng yên |
| Hạ boss tới màn Chiến thắng | 3,5 s, cả đại điện bừng sáng | đứng yên |
| Thua tới màn Đèn đã tắt | 1,5 s, đèn lập loè rồi tắt | đứng yên |

Số liệu ở `data/presentation.json` và `rooms.introDelay`. Dòng dẫn truyện intro để trống, viết sau.

## Quái

| Quái | Kiểu | Điểm đặc biệt |
| --- | --- | --- |
| Bóng Bò | Cận chiến | Đông, lao thẳng vào người chơi |
| Bóng Phun | Tầm xa | Giữ khoảng cách khoảng 6 m, bắn đạn bóng |
| Bóng Nổ | Tự sát | Lao tới, nổ sau 0,8 giây, trừ nhiều ánh sáng |
| Người Nuốt Đèn (boss) | Boss | Đứng gần bị hút ánh sáng; được 4 Cột Bóng Tối che chắn, phá hết cột thì lộ điểm yếu 7 giây; đập đất có báo trước; dưới nửa máu bắn vòng đạn |

## Nâng cấp

10 nâng cấp bản đầu nằm trong `data/upgrades.json`. 7 cái chỉ đổi chỉ số (sát thương, tầm đánh, tốc độ...), 3 cái có cơ chế riêng: Ngọn Lửa Xuyên, Đèn Kép, Lướt Cháy.

- Mỗi thẻ chỉ số có `maxStacks`: số lần tối đa lấy được trong một lượt (Lửa mạnh, Lướt nhanh, Bùng sáng rộng, Hút sáng: 2; Chém xa, Chân nhẹ, Lồng đèn dày: 3). Thẻ cơ chế riêng chỉ lấy 1 lần. Đủ lần thì thẻ không còn được rút.
- Lửa mạnh +15% (trước là +25%). Đòn thường 8,5 sát thương, quái thường 20 máu: +25% đủ hạ quái trong 2 đòn thay vì 3 chỉ với một thẻ, nên thẻ này áp đảo. +15% phải lấy 2 thẻ (hoặc thêm Tăng sát thương ở trại) mới tới mốc đó.
- Dọn xong phòng hồi 22 ánh sáng (trước là 20) để bù phần khó tăng sau khi giảm Lửa mạnh.
- Phòng 4: hai đợt cuối giảm từ 9 và 14 quái xuống 8 và 10, để độ khó tăng đều từ phòng 3 lên boss.
- Bot 300 lượt (rút 3 thẻ như game thật, xem T29 trong `docs/HANDOFF.md`): chọn ngẫu nhiên thắng 149, luôn ưu tiên Lửa mạnh 179, Hút sáng 179, Lửa xuyên 200.

## Bỏ lượt và tự tạm dừng

- Màn Tạm dừng có nút Về sảnh. Về sảnh hoặc Chơi lại giữa lượt thì lượt đó tính là thua: vẫn cộng Tro đã nhặt và tính một lượt chơi.
- Rời cửa sổ hoặc chuyển tab lúc đang chơi thì game tự tạm dừng.

## Hình ảnh và âm thanh

- Low-poly, toon shading có viền.
- Cảnh rất tối. Đèn lồng màu cam ấm là nguồn sáng chính và là thứ quan trọng nhất trên màn hình.
- Quái màu tím đen, mắt xanh ngọc phát sáng, dễ nhận ra ngay ở mép vùng sáng.
- Âm thanh không gian: nghe được quái đến từ hướng nào trước khi thấy nó.

## Phạm vi bản đầu

1 nhân vật, 3 loại quái, 1 boss, 5 phòng, 10 nâng cấp. Chỉ số ban đầu nằm trong `data/`, sẽ chỉnh sau khi Codex chạy mô phỏng cân bằng (T20).
