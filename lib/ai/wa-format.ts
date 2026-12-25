/**
 * Bersihkan teks dari markdown ala web supaya valid & rapi sebagai format WhatsApp.
 *
 * WhatsApp hanya mengenal: *tebal*, _miring_, ~coret~, ```monospace```.
 * Model Bahasa cenderung mengeluarkan markdown (##, **, __, ---, - bullets) —
 * dibersihkan di sini supaya pesan keluar tidak "penuh tanda bintang mentah".
 *
 * Fungsi ini idempoten: menerapkannya dua kali hasilnya sama.
 */
export function sanitizeWhatsappText(input: string): string {
  let text = input.replace(/\r\n/g, '\n')

  // 1. Karakter asterisk semu yang sering dipakai model (fullwidth ＊, ⁎, ﹡)
  text = text.replace(/[\uFF0A\u204E\uFE61]/g, '*')
  // 2. Link markdown: [teks](https://…) -> teks (url)
  text = text.replace(/\[([^\]\n]{1,120})\]\((https?:\/\/[^\s)]+)\)/g, '$1 ($2)')
  // 3. **d**an** lagi, lalu ***d*** (tebal+miring markdown) -> *d*
  text = text.replace(/\*\*([^*\n]+)\*\*/g, '*$1*')
  text = text.replace(/\*{3,}\s*([^*\n]+?)\s*\*{3,}/g, '*$1*')
  // 4. __d__ -> _d_ ; ___d___ -> _d_
  text = text.replace(/__([^_\n]+)__/g, '_$1_')
  text = text.replace(/_{3,}\s*([^_\n]+?)\s*_{3,}/g, '_$1_')
  // 5. Kode fence html/markdown: ```blok``` dipertahankan tapi tanpa tag bahasa
  text = text.replace(/```[a-zA-Z0-9]*\n?/g, '```\n')
  // 6. Heading markdown (# …######) -> tebal biasa
  text = text.replace(/^#{1,6}\s*(.+)$/gm, '*$1*')
  // 7. Garis horizontal yang berdiri sendiri -> dihapus
  text = text.replace(/^\s*([-*_~=])\1{2,}\s*$/gm, '')
  // 8. Bullet markdown "- item" -> "• item"
  text = text.replace(/^\s*-\s+/gm, '• ')
  // 9. Spasi/kolom berlebih di awal baris, dan 3+ newline -> 2
  text = text.replace(/\n{3,}/g, '\n\n')
  text = text.replace(/^[ \t]+$/gm, '')
  return text.trim()
}
