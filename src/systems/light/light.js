// Hệ thống ánh sáng = máu.
// light.value là "máu". Bán kính vùng sáng (state.lightRadius) suy ra từ value.
// Shader của Gemini (T05) chỉ đọc state.lightRadius, không cần biết cách tính.

/** @param {object} cfg Nội dung data/light.json */
export function createLight(cfg) {
  return { value: cfg.start, max: cfg.max };
}

/**
 * Bán kính vùng sáng (mét). Đầy sáng = maxRadius, gần hết = minRadius, hết sáng = 0.
 * @param {{value: number, max: number}} light
 * @param {object} cfg Nội dung data/light.json
 */
export function lightRadius(light, cfg) {
  if (light.value <= 0) return 0;
  const t = Math.min(1, light.value / light.max);
  return cfg.minRadius + (cfg.maxRadius - cfg.minRadius) * t;
}

/** Trừ ánh sáng khi bị đánh. Trả về true nếu hết sáng. */
export function damageLight(light, amount) {
  light.value = Math.max(0, light.value - amount);
  return light.value <= 0;
}

/**
 * Tiêu ánh sáng cho chiêu. Không cho tiêu đến mức tự tắt đèn.
 * @returns {boolean} true nếu đủ sáng và đã trừ.
 */
export function spendLight(light, cost) {
  if (light.value <= cost) return false;
  light.value -= cost;
  return true;
}

/** Hồi ánh sáng, không vượt quá max. */
export function restoreLight(light, amount) {
  light.value = Math.min(light.max, light.value + amount);
}

export function isLightOut(light) {
  return light.value <= 0;
}
