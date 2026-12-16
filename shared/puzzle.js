// Word search, made locally. The same words and seed always give the same
// grid, so the page measures and prints identically every time.
function rng(seedText) {
  let h = 1779033703 ^ String(seedText).length;
  for (const ch of String(seedText)) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
export const puzzleWords = text => [...new Set(String(text || '').split(/[\n,;|]+/).map(w => w.toUpperCase().replace(/[^A-Z]/g, '')).filter(w => w.length >= 3 && w.length <= 14))].slice(0, 16);
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];   // across, down, and the two diagonals: all read left to right
const FILL = 'AAABCDDEEEEFGHHIIKLLMNNOOOPRRRSSSTTTUVWY';
export function wordSearch(text, seed = '') {
  const words = puzzleWords(text).sort((a, b) => b.length - a.length);
  if (!words.length) return { size: 0, grid: [], placed: [], skipped: [] };
  const letters = words.reduce((n, w) => n + w.length, 0);
  const size = Math.min(15, Math.max(10, words[0].length + 1, Math.ceil(Math.sqrt(letters * 1.7))));
  const rand = rng(seed + '|' + words.join());
  const grid = Array.from({ length: size }, () => Array(size).fill(''));
  const placed = [], skipped = [];
  for (const w of words) {
    let best = null;
    for (let t = 0; t < 300; t++) {
      const [dx, dy] = DIRS[Math.floor(rand() * DIRS.length)];
      const x = Math.floor(rand() * size), y = Math.floor(rand() * size);
      const ex = x + dx * (w.length - 1), ey = y + dy * (w.length - 1);
      if (ex < 0 || ex >= size || ey < 0 || ey >= size) continue;
      let cross = 0, ok = true;
      for (let i = 0; i < w.length && ok; i++) { const c = grid[y + dy * i][x + dx * i]; if (c && c !== w[i]) ok = false; else if (c) cross++; }
      if (!ok) continue;
      if (!best || cross > best.cross) best = { x, y, dx, dy, cross };
      if (cross > 0 || t > 40) break;
    }
    if (!best) { skipped.push(w); continue; }
    const cells = [];
    for (let i = 0; i < w.length; i++) { const cx = best.x + best.dx * i, cy = best.y + best.dy * i; grid[cy][cx] = w[i]; cells.push(cy * size + cx); }
    placed.push({ word: w, cells });
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!grid[y][x]) grid[y][x] = FILL[Math.floor(rand() * FILL.length)];
  return { size, grid, placed, skipped };
}
