# Shader (Gemini 4 Neon, việc T05)

Thư mục này dành cho shader tự viết. Giá trị đầu vào từ logic:

| Uniform gợi ý | Lấy từ | Ý nghĩa |
| --- | --- | --- |
| `uLightRadius` | `state.lightRadius` | Bán kính vùng sáng (mét), 0 là tắt |
| `uLightPos` | vị trí đèn lồng trong thế giới | Tâm vùng sáng |
| `uTime` | `state.time` hoặc đồng hồ khung hình | Cho lửa lập loè |

Xem thêm mục 5 và 7 trong `CONVENTIONS.md`.
