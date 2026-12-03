// Hàm tính toán chiến đấu dùng chung cho người chơi, quái và boss.

/** Hướng (vector đơn vị) từ góc facing. facing = 0 là hướng +z. */
export function facingVector(facing) {
  return { x: Math.sin(facing), z: Math.cos(facing) };
}

/** Góc facing từ một vector. */
export function facingFromVector(v) {
  return Math.atan2(v.x, v.z);
}

/** Hiệu hai góc, đưa về khoảng [-PI, PI]. */
export function angleDifference(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Mục tiêu có nằm trong vùng chém hình quạt không.
 * @param {{x: number, z: number}} origin Tâm của người chém.
 * @param {number} facing Hướng chém.
 * @param {{x: number, z: number}} target Tâm mục tiêu.
 * @param {number} range Tầm chém (mét).
 * @param {number} arcDegrees Độ mở của quạt (độ).
 * @param {number} [targetRadius] Bán kính mục tiêu, cho phép chém trúng mép.
 */
export function isInAttackArc(origin, facing, target, range, arcDegrees, targetRadius = 0) {
  const dx = target.x - origin.x;
  const dz = target.z - origin.z;
  const dist = Math.hypot(dx, dz);
  if (dist > range + targetRadius) return false;
  if (dist < 1e-6) return true;
  const halfArc = ((arcDegrees * Math.PI) / 180) / 2;
  return Math.abs(angleDifference(Math.atan2(dx, dz), facing)) <= halfArc;
}

/**
 * Vector đơn vị từ from tới to. Hai điểm trùng nhau thì trả về hướng +z.
 * @param {{x: number, z: number}} from
 * @param {{x: number, z: number}} to
 */
export function unitVector(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return { x: 0, z: 1 };
  return { x: dx / d, z: dz / d };
}

/** Hai hình tròn có chạm nhau không. */
export function circlesOverlap(a, ra, b, rb) {
  return Math.hypot(a.x - b.x, a.z - b.z) <= ra + rb;
}
