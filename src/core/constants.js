// Hằng số dùng chung. Đơn vị: mét, giây, radian.

/** Bước logic cố định (giây). Logic chạy 60 lần/giây, hình vẽ nội suy nên vẫn mượt ở 120 fps. */
export const LOGIC_STEP = 1 / 60;

/**
 * Vị trí camera so với điểm nó nhìn (nhân vật).
 * x = z nên camera nhìn chéo 45 độ. Hàm screenToWorldMove trong input.js dựa vào điều này.
 */
export const CAMERA_OFFSET = Object.freeze({ x: 10, y: 14, z: 10 });

/** Số rất nhỏ để so sánh số thực. */
export const EPSILON = 1e-9;
