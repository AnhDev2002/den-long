# Nguồn gốc và Giấy phép Âm thanh (`assets/audio/`)

Toàn bộ file âm thanh hiệu ứng (`assets/audio/sfx/*.ogg`) và nhạc nền (`assets/audio/music/*.ogg`) trong dự án **Đèn Lồng Cuối Cùng** đều có giấy phép **CC0 1.0 Universal (Public Domain Dedication)** — https://creativecommons.org/publicdomain/zero/1.0/ (cho phép sử dụng tự do trong dự án mã nguồn mở công khai lẫn thương mại, không ràng buộc bản quyền).

Các file gốc đã được cắt bỏ khoảng lặng đầu mẫu, chuẩn hoá âm lượng và mã hoá sang định dạng `.ogg` (Ogg Vorbis `44.1 kHz`, **mono** cho hiệu ứng để định vị không gian 3D HRTF chính xác, **stereo** nối vòng `acrossfade` lặp liền mạch cho nhạc nền).

---

## 1. Danh mục gói nguồn CC0 gốc

| Mã nguồn | Tên gói / Tác phẩm | Tác giả | Trang gốc (đã xác minh CC0 1.0) | Giấy phép |
| --- | --- | --- | --- | --- |
| **SRC-1** | *RPG Sound Pack* | **artisticdude** (đăng tải lưu trữ bởi HaelDB) | https://opengameart.org/content/rpg-sound-pack | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| **SRC-2** | *75 CC0 breaking / falling / hit sfx* | **rubberduck** (đăng tải lưu trữ bởi frances) | https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| **SRC-3** | *Monster Sound Effects 2* | **ogrebane** (johndh) | https://opengameart.org/content/monster-sound-effects-2 | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| **SRC-4** | *Fire Crackling* | **AntumDeluge** / **Stoner Games** | https://opengameart.org/content/fire-crackling | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| **SRC-5** | *Explosion* | **TinyWorlds** / **number99** | https://opengameart.org/content/explosion-0 | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| **SRC-6** | *Cave Theme* | **Brandon Morris** (HaelDB) | https://opengameart.org/content/cave-theme | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| **SRC-7** | *Cinematic percussion loop* | **Marwan Antonios** (AntumDeluge) | https://opengameart.org/content/cinematic-percussion-loop | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| **SRC-8** | *War Theme* | **Spring** (`spring-spring`) | https://opengameart.org/content/war-theme | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

---

## 2. Bảng ánh xạ từng file trong `assets/audio/`

### 2.1. Nhạc nền Stereo (`assets/audio/music/`)

| File trong repo | Tác phẩm & file gốc | Tác giả | Link gốc | Giấy phép |
| --- | --- | --- | --- | --- |
| `music/normal_cavern.ogg` | Trích đoạn 64 giây nối vòng liền mạch từ `cave themeb4.ogg` (*Cave Theme*) | Brandon Morris | https://opengameart.org/content/cave-theme | CC0 1.0 |
| `music/boss_drums.ogg` | Phối vòng lặp 24 giây từ `Cinematic percussion loop 2.wav` + lớp nền trầm `war theme ver 2_0.ogg` | Marwan Antonios & Spring | https://opengameart.org/content/cinematic-percussion-loop · https://opengameart.org/content/war-theme | CC0 1.0 |

### 2.2. Hiệu ứng âm thanh Mono (`assets/audio/sfx/`)

| File trong repo | Vai trò / Lớp âm | File gốc trong gói nguồn | Tác giả & Link gốc | Giấy phép |
| --- | --- | --- | --- | --- |
| `sfx/attack_swing_1.ogg` | Hỏa Trảm — lớp chạm vung vũ khí (biến thể 1) | `battle/swing.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/attack_swing_2.ogg` | Hỏa Trảm — lớp chạm vung vũ khí (biến thể 2) | `battle/swing2.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/attack_swing_3.ogg` | Hỏa Trảm — lớp chạm vung vũ khí (biến thể 3) | `battle/swing3.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/attack_swing_4.ogg` | Hỏa Trảm — lớp chạm vung vũ khí (biến thể 4) | `battle/sword-unsheathe2.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/fire_whoosh_1.ogg` | Hỏa Trảm / Đạn lửa — lớp thân lửa bùng (biến thể 1) | `battle/spell.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/fire_whoosh_2.ogg` | Hỏa Trảm / Lửa xém — lớp thân lửa (biến thể 2) | `fire-1_0.ogg` (0.15s–0.49s, **SRC-4**) | AntumDeluge / Stoner Games — https://opengameart.org/content/fire-crackling | CC0 1.0 |
| `sfx/fire_whoosh_3.ogg` | Hỏa Trảm / Lửa xém — lớp thân lửa (biến thể 3) | `fire-1_0.ogg` (1.10s–1.44s, **SRC-4**) | AntumDeluge / Stoner Games — https://opengameart.org/content/fire-crackling | CC0 1.0 |
| `sfx/fire_whoosh_4.ogg` | Hỏa Trảm / Lửa xém — lớp thân lửa (biến thể 4) | `fire-1_0.ogg` (2.15s–2.51s, **SRC-4**) | AntumDeluge / Stoner Games — https://opengameart.org/content/fire-crackling | CC0 1.0 |
| `sfx/dash_1.ogg` | Ảnh Bộ — lướt áo choàng & gió (biến thể 1) | `inventory/cloth.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/dash_2.ogg` | Ảnh Bộ — lướt áo choàng & gió (biến thể 2) | `inventory/cloth-heavy.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/dash_3.ogg` | Ảnh Bộ — lướt xé gió (biến thể 3) | `bfh1_falling_01.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/dash_4.ogg` | Ảnh Bộ — lướt xé gió (biến thể 4) | `bfh1_falling_03.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/hit_flesh_1.ogg` | Quái trúng đòn — lớp chạm xác thịt (biến thể 1) | `bfh1_hit_01.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/hit_flesh_2.ogg` | Quái trúng đòn — lớp chạm xác thịt (biến thể 2) | `bfh1_hit_04.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/hit_flesh_3.ogg` | Quái trúng đòn — lớp chạm xác thịt (biến thể 3) | `bfh1_hit_07.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/hit_flesh_4.ogg` | Quái trúng đòn — lớp chạm xác thịt (biến thể 4) | `bfh1_hit_11.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/enemy_die_1.ogg` | Quái bóng tối tan biến (biến thể 1) | `NPC/shade/shade1.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/enemy_die_2.ogg` | Quái bóng tối tan biến (biến thể 2) | `NPC/shade/shade4.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/enemy_die_3.ogg` | Quái bóng tối tan biến (biến thể 3) | `NPC/shade/shade8.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/enemy_die_4.ogg` | Quái bóng tối tan biến (biến thể 4) | `NPC/shade/shade12.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/rock_break_1.ogg` | Vỡ Ám Trụ / đá vỡ — lớp thân đá (biến thể 1) | `bfh1_rock_breaking_01.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/rock_break_2.ogg` | Vỡ Ám Trụ / đá vỡ — lớp thân đá (biến thể 2) | `bfh1_rock_breaking_02.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/rock_break_3.ogg` | Vỡ Ám Trụ / đá vỡ — lớp thân đá (biến thể 3) | `bfh1_rock_breaking_03.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/player_hit_1.ogg` | Người chơi trúng đòn — lớp chạm nặng (biến thể 1) | `bfh1_hit_02.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/player_hit_2.ogg` | Người chơi trúng đòn — lớp chạm nặng (biến thể 2) | `bfh1_hit_05.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/player_hit_3.ogg` | Người chơi trúng đòn — lớp chạm nặng (biến thể 3) | `bfh1_hit_09.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/player_hit_4.ogg` | Người chơi trúng đòn — lớp chạm nặng (biến thể 4) | `bfh1_hit_13.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/lantern_clatter_1.ogg` | Rung lồng kính đèn khi trúng đòn / tắt lửa | `bfh1_glass_hit_01.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/lantern_clatter_2.ogg` | Rung khung sắt đèn khi trúng đòn / hụt chiêu | `bfh1_metal_hit_02.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/burst_magic.ogg` | Quang Bộc — lớp thân bùng hào quang lửa | `battle/magic1.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/explosion_blast_1.ogg` | Bạo Ảnh nổ / Quang Bộc — lớp nổ chính | `explosion.wav` (**SRC-5**) | TinyWorlds / number99 — https://opengameart.org/content/explosion-0 | CC0 1.0 |
| `sfx/explosion_blast_2.ogg` | Bạo Ảnh nổ / Boss dậm — lớp mảnh vỡ văng | `bfh1_breaking_02.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/stone_impact_heavy.ogg` | Thôn Đăng Ma dậm đất — lớp chạm đá tảng | `bfh1_rock_hit_01.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/metal_chime.ogg` | Ngân chuông đồng Linh Quang / dọn phòng / thắng | `inventory/metal-ringing.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/shield_clang_1.ogg` | Đòn dội khiên Ám Trụ hộ thể (biến thể 1) | `bfh1_metal_hit_01.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/shield_clang_2.ogg` | Đòn dội khiên Ám Trụ hộ thể (biến thể 2) | `bfh1_metal_hit_04.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/crystal_shatter.ogg` | Phá phòng (`bossExposed`) — vỡ khiên tinh thể | `bfh1_glass_breaking_02.ogg` (**SRC-2**) | rubberduck — https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0 1.0 |
| `sfx/crawler_bite_1.ogg` | Ảnh Trùng cắn cận chiến (biến thể 1) | `NPC/beetle/bite-small.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/crawler_bite_2.ogg` | Ảnh Trùng cắn cận chiến (biến thể 2) | `NPC/beetle/bite-small2.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/spitter_shot.ogg` | Độc Ảnh / Boss bắn đạn bóng | `NPC/slime/slime2.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/fuse_hiss.ogg` | Bạo Ảnh châm ngòi — lớp rít bóng tối | `NPC/shade/shade6.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/boss_growl_windup.ogg` | Thôn Đăng Ma gồng đập đất (`bossWindup`) | `NPC/giant/giant2.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/boss_roar_enrage.ogg` | Thôn Đăng Ma Cuồng hóa (`bossEnraged`) | `monster-2.wav` (**SRC-3**) | ogrebane — https://opengameart.org/content/monster-sound-effects-2 | CC0 1.0 |
| `sfx/boss_death_roar.ogg` | Thôn Đăng Ma sụp đổ (`bossDefeated`) | `NPC/giant/giant3.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/stone_door.ogg` | Chuyển phòng / Ám Trụ mọc lại / Ảnh triều dâng | `world/door.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
| `sfx/ui_relic.ogg` | Chọn thẻ Đăng Tâm / hồi Linh Quang | `inventory/beads.wav` (**SRC-1**) | artisticdude — https://opengameart.org/content/rpg-sound-pack | CC0 1.0 |
