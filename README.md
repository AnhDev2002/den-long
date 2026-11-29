# Đèn Lồng Cuối Cùng

Game hành động roguelite 3D chạy trên trình duyệt. Người giữ đèn đi xuống thành phố ngầm, ánh sáng vừa là máu vừa là vũ khí.

## Chơi online

Sau lần triển khai đầu tiên, mở [Đèn Lồng Cuối Cùng trên GitHub Pages](https://anhdev2002.github.io/den-long/).

1. Với repo cá nhân, GitHub Pro cho phép giữ repo private. Nếu dùng GitHub Free, chủ repo cần chuyển repo sang public để bật Pages. Sinh viên đủ điều kiện có thể nhận Pro miễn phí qua [GitHub Student Developer Pack](https://education.github.com/pack/).
2. Trong repo, mở **Settings → Pages → Build and deployment → Source** và chọn **GitHub Actions**.
3. Gộp PR triển khai vào `main`. Mỗi lần push vào `main`, workflow **Deploy GitHub Pages** sẽ chạy test, build và đăng thư mục `dist/` khi các bước thành công.
4. Để chạy lại thủ công, mở **Actions → Deploy GitHub Pages → Run workflow**, chọn `main` và bấm **Run workflow**.

## Chạy thử

Cần Node.js 20 trở lên.

```bash
npm install
npm run dev     # mở địa chỉ Vite in ra (thường là http://localhost:5173)
npm test        # chạy test logic
npm run build   # build bản phát hành vào dist/
```

## Điều khiển

WASD đi · chuột ngắm · chuột trái đánh · chuột phải bùng sáng · Shift lướt · P tạm dừng.
Khi chơi nên tắt bộ gõ tiếng Việt (Ctrl+Shift hoặc Alt+Z trong Unikey/EVKey), vì nó nuốt phím W, A, D khi bấm liên tục.
Phím thử chỉ có khi chạy `npm run dev` (bản build không có): **K** trừ 10 ánh sáng, **B** tới phòng boss, **R** chơi lại.

## Tài liệu

- [CONVENTIONS.md](CONVENTIONS.md): quy ước chung cho cả ba AI. Đọc trước khi viết code.
- [docs/GDD.md](docs/GDD.md): thiết kế game.
- [docs/HANDOFF.md](docs/HANDOFF.md): bàn giao giữa các AI.
- [docs/PROMPTS.md](docs/PROMPTS.md): prompt mẫu để giao việc cho Antigravity và Codex.

## Tiến độ

| Mã | Việc | Trạng thái |
| --- | --- | --- |
| T01 | Khung dự án, game loop, quy ước | Xong |
| T02 | Tài liệu thiết kế, file chỉ số | Xong |
| T03 | Điều khiển nhân vật | Xong bản đầu (di chuyển, ngắm, lướt, đánh, va chạm tường) |
| T04 | Ánh sáng = máu | Xong |
| T05 | Shader đèn lồng, toon, viền (Gemini) | Xong |
| T07 | AI 3 loại quái | Xong |
| T09 | Tạo phòng | Đã có đợt quái (4–6 đợt mỗi phòng) và chuyển 5 phòng; chưa có bố cục phòng khác nhau |
| T11 | Nâng cấp và màn chọn thẻ (Codex) | Xong, đã nối vào game |
| T06 | Model nhân vật và animation (Gemini) | Xong |
| T14 | Boss Người Nuốt Đèn | Xong (hình tạm, chờ T08) |
