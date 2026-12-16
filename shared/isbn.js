// ISBN helpers shared by the server lookup and the editor.
export const cleanIsbn = s => String(s || '').replace(/[^0-9Xx]/g, '').toUpperCase();
export function isbn13(n) {
  if (n.length === 13) return n;
  const core = '978' + n.slice(0, 9);
  const sum = [...core].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
  return core + ((10 - (sum % 10)) % 10);
}
export function validIsbn(n) {
  if (/^\d{13}$/.test(n)) return [...n].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  if (/^\d{9}[\dX]$/.test(n)) return [...n].reduce((s, d, i) => s + (d === 'X' ? 10 : Number(d)) * (10 - i), 0) % 11 === 0;
  return false;
}
