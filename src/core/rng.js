// Bộ sinh số ngẫu nhiên có hạt giống (mulberry32).
// Cùng seed thì cùng kết quả: test lặp lại được, và sau này có thể chia sẻ "seed" của một lượt chơi.

/**
 * @param {number} seed Số nguyên bất kỳ.
 * @returns {() => number} Hàm trả về số trong [0, 1).
 */
export function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Số thực ngẫu nhiên trong [min, max). */
export function randomRange(rng, min, max) {
  return min + (max - min) * rng();
}

/** Seed mới từ đồng hồ, dùng khi không chỉ định. */
export function randomSeed() {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}
