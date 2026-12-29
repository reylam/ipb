/**
 * Mengganti kode internal (mis. "M01", "ING-04") dengan nama menu/bahan agar teks yang
 * dibaca pemilik atau pembeli tidak memuat kode database. Pola "Nama (KODE)" disederhanakan
 * menjadi "Nama". Hanya kode yang terdaftar di peta nama yang disentuh, sehingga kata biasa aman.
 */
export function humanizeCodes(text: string, namesByCode: Record<string, string>): string {
  if (!text) return text;
  const codes = Object.keys(namesByCode).filter(Boolean);
  if (codes.length === 0) return text;
  const alternation = codes
    .sort((a, b) => b.length - a.length)
    .map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const parenthetical = new RegExp(`\\s*\\((?:${alternation})\\)`, 'g');
  const bare = new RegExp(`(?<![\\w-])(${alternation})(?![\\w-])`, 'g');
  return text
    .replace(parenthetical, '')
    .replace(bare, (code) => namesByCode[code] ?? code)
    .replace(/\s{2,}/g, ' ')
    .trim();
}
