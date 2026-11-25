// HUD TẠM để thử game: thanh ánh sáng, FPS, số draw call.
// Codex thay bằng giao diện thật ở T12 (src/ui). Khi đó xoá file này và dòng gọi trong main.js.

export function createDebugHud(el) {
  let frames = 0;
  let fps = 0;
  let last = performance.now();

  return {
    /** Gọi mỗi khung hình. */
    update(state, renderInfo) {
      frames++;
      const now = performance.now();
      if (now - last >= 500) {
        fps = Math.round((frames * 1000) / (now - last));
        frames = 0;
        last = now;
        draw(state, renderInfo);
      } else if (state.status !== 'playing') {
        draw(state, renderInfo);
      }
    },
  };

  function draw(state, info) {
    const pct = Math.round((state.light.value / state.light.max) * 100);
    el.innerHTML = `
      <div>Phòng ${state.room ? state.room.index : '-'}/${state.data.rooms.roomsPerRun} · còn ${state.enemies.length} quái · tro ${state.ash}</div>
      <div>Ánh sáng ${Math.round(state.light.value)}/${state.light.max}</div>
      ${bossLine(state)}
      <div class="bar"><div style="width:${pct}%"></div></div>
      <div class="muted">${fps} fps · ${info.drawCalls} draw call · ${info.triangles} tam giác · bán kính ${state.lightRadius.toFixed(1)} m</div>
      <div class="muted">WASD đi · chuột trái đánh · chuột phải bùng sáng · Space lướt · K trừ sáng · B tới phòng boss · R chơi lại</div>
      ${state.status === 'lost' ? '<div class="lost">Đèn đã tắt. Nhấn R để chơi lại.</div>' : ''}
      ${state.status === 'won' ? `<div class="lost">Ngọn lửa gốc đã được thắp lại! Thu được ${state.ash} tro. Nhấn R để chơi lại.</div>` : ''}
    `;
  }
}

function bossLine(state) {
  const boss = state.enemies.find((e) => e.type === 'boss');
  if (!boss) return '';
  const pct = Math.max(0, Math.round((boss.hp / boss.maxHp) * 100));
  const phase = boss.phase === 'exposed'
    ? `LỘ ĐIỂM YẾU (${Math.ceil(boss.exposedTime)} giây)`
    : 'được cột che chắn: phá hết cột';
  return `<div style="color:#c9a8ff">${boss.enraged ? 'Người Nuốt Đèn nổi giận' : 'Người Nuốt Đèn'}: ${pct}% · ${phase}</div>`;
}

