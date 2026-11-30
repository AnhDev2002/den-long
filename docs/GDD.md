# Đèn Lồng Cuối Cùng: tài liệu thiết kế

Game hành động roguelite 3D, góc nhìn từ trên xuống chéo, chạy trên trình duyệt. Một lượt chơi dài 10–15 phút.

## Ý tưởng cốt lõi

Bạn là người giữ đèn cuối cùng, đi xuống một thành phố ngầm chìm trong bóng tối để thắp lại ngọn lửa gốc.

**Ánh sáng vừa là máu vừa là vũ khí.** Bị đánh thì vùng sáng quanh đèn thu nhỏ lại. Dùng chiêu bùng sáng cũng tốn ánh sáng. Hết sáng là thua. Người chơi luôn phải chọn: tiêu ánh sáng để đánh mạnh, hay giữ lại để sống.

## Tên gọi (bộ "Huyền bí Hán Việt")

Tên hiển thị nằm ở `src/ui/text.js`. Code vẫn dùng mã tiếng Anh ở cột cuối.

| Nhóm | Tên trong game | Nghĩa | Mã trong code |
| --- | --- | --- | --- |
| Chiêu | Hỏa Trảm | Chém thường | `attack` |
| Chiêu | Quang Bộc | Bùng sáng | `burst` |
| Chiêu | Ảnh Bộ | Lướt | `dash` |
| Quái | Ảnh Trùng | Cận chiến | `crawler` |
| Quái | Độc Ảnh | Bắn từ xa | `spitter` |
| Quái | Bạo Ảnh | Tự nổ | `bomber` |
| Boss | Thôn Đăng Ma | Boss phòng cuối | `boss` |
| Vật | Ám Trụ | Cột che chắn boss | `pillar` |
| Tài nguyên | Linh Quang | Ánh sáng, cũng là máu | `light` |
| Tài nguyên | Hồn Tro | Tiền rơi từ quái | `ash` |
| Tài nguyên | Đăng Tâm | Thẻ nâng cấp sau mỗi phòng | `upgrade` |
| Trạng thái | Ám trụ hộ thể | Boss còn cột che chắn | `shielded` |
| Trạng thái | Phá phòng | Boss lộ điểm yếu | `exposed` |
| Trạng thái | Cuồng hóa | Boss dưới nửa máu | `enraged` |
| Màn | Đăng diệt / Quang phục | Thua / thắng | `lost` / `won` |
| Thông báo | Ảnh triều dâng | Sắp có đợt quái mới | `waveIncoming` |

Tài liệu này dùng tên mô tả (Bóng Bò, bùng sáng...) ở các phần dưới cho dễ hiểu.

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
- Đòn cuối: gồng 0,15 s đứng yên rồi quét, đẩy lùi gấp 3, không tốn ánh sáng. Trúng quái thì khựng hình 0,07 s.
- Lướt giữ nguyên chuỗi. Lướt lúc đang gồng thì huỷ đòn cuối, chuỗi vẫn ở đòn 3. Bị trúng đòn không mất chuỗi.
- Chém đôi chỉ áp cho đòn 1–3. Lửa xuyên chỉ bắn ở đòn cuối (90% sát thương đòn cuối).
- Cân bằng: bot chơi 300 lượt chọn thẻ ngẫu nhiên thắng 156 lượt, bản trước chuỗi đòn thắng 161.

## Quái

| Quái | Kiểu | Điểm đặc biệt |
| --- | --- | --- |
| Bóng Bò | Cận chiến | Đông, lao thẳng vào người chơi |
| Bóng Phun | Tầm xa | Giữ khoảng cách khoảng 6 m, bắn đạn bóng |
| Bóng Nổ | Tự sát | Lao tới, nổ sau 0,8 giây, trừ nhiều ánh sáng |
| Người Nuốt Đèn (boss) | Boss | Đứng gần bị hút ánh sáng; được 4 Cột Bóng Tối che chắn, phá hết cột thì lộ điểm yếu 7 giây; đập đất có báo trước; dưới nửa máu bắn vòng đạn |

## Nâng cấp

10 nâng cấp bản đầu nằm trong `data/upgrades.json`. 7 cái chỉ đổi chỉ số (sát thương, tầm đánh, tốc độ...), 3 cái có cơ chế riêng: Ngọn Lửa Xuyên, Đèn Kép, Lướt Cháy.

## Hình ảnh và âm thanh

- Low-poly, toon shading có viền.
- Cảnh rất tối. Đèn lồng màu cam ấm là nguồn sáng chính và là thứ quan trọng nhất trên màn hình.
- Quái màu tím đen, mắt xanh ngọc phát sáng, dễ nhận ra ngay ở mép vùng sáng.
- Âm thanh không gian: nghe được quái đến từ hướng nào trước khi thấy nó.

## Phạm vi bản đầu

1 nhân vật, 3 loại quái, 1 boss, 5 phòng, 10 nâng cấp. Chỉ số ban đầu nằm trong `data/`, sẽ chỉnh sau khi Codex chạy mô phỏng cân bằng (T20).
