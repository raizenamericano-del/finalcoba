/**
 * AI Agent — aksi nyata (agentic) untuk OWNER.
 *
 * Tiga aksi:
 *   1. Kirim WA ke nomor lain   — "kirim wa ke 0812… bilang …" (butuh konfirmasi)
 *   2. Reminder terjadwal        — "ingatkan saya 30 menit lagi …"
 *   3. Catat prospek (lead)      — "catat: Budi mau kaos L"
 *
 * Semua parser sengaja DETERMINISTIK (tanpa LLM) supaya predictable;
 * yang tidak cocok dibiarkan jatuh ke balas AI biasa.
 */

const NUMBER = '\\+?\\d[\\d\\s().-]{7,}\\d'

const stripLeadingAi = (text: string) => text.trim().replace(/^ai[\s,:]+/i, '').trim()

const collapseSpaces = (value: string) => value.replace(/\s+/g, ' ').trim()

export interface SendIntent {
  kind: 'send'
  /** digit internasional dinormalisasi, mis. 6281234567890 */
  to: string
  message: string
}

export interface ReminderIntent {
  kind: 'remind'
  runAt: Date
  text: string
}

export interface LeadIntent {
  kind: 'lead'
  note: string
}

export type AgenticIntent = SendIntent | ReminderIntent | LeadIntent

export interface SendInput {
  to: string
  message: string
}

/** "kirim wa ke 0812… bilang …" / "kirim pesan ke +62 … isi …" */
export function parseSendIntent(rawText: string, normalize: (n: string) => string): SendInput | null {
  const text = stripLeadingAi(rawText)
  const match = text.match(
    new RegExp(
      `^(?:tolong\\s+)?(?:kirim(?:kan)?|send)\\s+(?:wa|whatsapp|pesan|chat|sms)\\s*(?:ke|kepada|to)?\\s*(${NUMBER})\\s*(?:bilang|katakan|isi(?:nya)?|pesannya|bahwa|message|msg|:|-)?\\s*(.+)$`,
      'is',
    ),
  )
  if (!match) return null
  const candidate = collapseSpaces(match[1] ?? '')
  const message = collapseSpaces(match[2] ?? '').replace(/^["'“]+|["'”]+$/g, '').trim()
  const to = normalize(candidate)
  if (!/^\d{8,16}$/.test(to)) return null
  if (message.length < 1) return null
  return { to, message }
}

const TZ = 'Asia/Jakarta'

const jakartaParts = (date: Date) => {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]))
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  }
}

/** Konstruksi Date dari komponen waktu Asia/Jakarta. */
const fromJakarta = (y: number, m: number, d: number, hh: number, mm: number): Date => {
  // Jakarta = UTC+7 tanpa DST.
  return new Date(Date.UTC(y, m - 1, d, hh - 7, mm, 0, 0))
}

/**
 * "ingatkan saya 30 menit lagi minum obat"
 * "ingatin saya jam 15.30 bayar listrik" · "besok jam 09:00 jemput paket"
 */
export function parseReminderIntent(
  rawText: string,
  now: Date = new Date(),
): { runAt: Date; text: string } | null {
  const text = stripLeadingAi(rawText)

  // Relatif: N (detik|menit|jam|hari) lagi/depan
  let match = text.match(
    /^(?:tolong\s+)?(?:ingatkan|ingatin|remind|reminder)\s*(?:saya|aku|me)?\s*(\d+)\s*(detik|menit|jam|hari)\s*(?:lagi|depan|ke\s*depan)?\s*(?:untuk|buat|agar|supaya|tentang|:|-)?\s*(.+)$/i,
  )
  if (match) {
    const amount = Number(match[1])
    const unit = (match[2] ?? 'menit').toLowerCase()
    const body = collapseSpaces(match[3] ?? '')
    const ms =
      unit === 'detik' ? amount * 1000
      : unit === 'menit' ? amount * 60_000
      : unit === 'jam' ? amount * 3_600_000
      : amount * 86_400_000
    if (body && ms > 0) return { runAt: new Date(now.getTime() + ms), text: body }
  }

  // Absolut: [besok] jam/pukul HH[.:]MM
  match = text.match(
    /^(?:tolong\s+)?(?:ingatkan|ingatin|remind|reminder)\s*(?:saya|aku|me)?\s*(besok\s+)?(?:hari ini\s+)?(?:jam|pukul|pk)\s*(\d{1,2})[.:](\d{2})(?:\s*wib)?\s*(?:untuk|buat|agar|supaya|tentang|:|-)?\s*(.+)$/i,
  )
  if (match) {
    const tomorrow = Boolean(match[1])
    const hour = Number(match[2])
    const minute = Number(match[3])
    const body = collapseSpaces(match[4] ?? '')
    if (hour <= 23 && minute <= 59 && body) {
      const j = jakartaParts(now)
      let runAt = fromJakarta(j.year, j.month, j.day, hour, minute)
      if (tomorrow) {
        const tomorrowDate = new Date(Date.UTC(j.year, j.month - 1, j.day + 1, 0, 0, 0, 0))
        const tj = { year: tomorrowDate.getUTCFullYear(), month: tomorrowDate.getUTCMonth() + 1, day: tomorrowDate.getUTCDate() }
        runAt = fromJakarta(tj.year, tj.month, tj.day, hour, minute)
      } else if (runAt.getTime() <= now.getTime()) {
        // Jam sudah lewat -> besok.
        const tomorrowDate = new Date(Date.UTC(j.year, j.month - 1, j.day + 1, 0, 0, 0, 0))
        const tj = { year: tomorrowDate.getUTCFullYear(), month: tomorrowDate.getUTCMonth() + 1, day: tomorrowDate.getUTCDate() }
        runAt = fromJakarta(tj.year, tj.month, tj.day, hour, minute)
      }
      return { runAt, text: body }
    }
  }

  return null
}

/** "catat: Budi mau kaos L" / "catet budi 0888… mau jaket" */
export function parseLeadIntent(rawText: string): { note: string } | null {
  const text = stripLeadingAi(rawText)
  const match = text.match(/^(?:tolong\s+)?(?:catat(?:kan)?|catet(?:in)?|tulis)\s*(?::|-|–|—)?\s*(.{3,500})$/i)
  if (!match) return null
  const note = collapseSpaces(match[1] ?? '')
  return note ? { note } : null
}

const YES = /^(?:ya|iya|yes|yoi|ok|oke|boleh|lanjut|kirim|gas|g)\.?$/i
const NO = /^(?:tidak|no|batal|cancel|jangan|stop|jangan dulu)\.?$/i

/** Respons konfirmasi sederhana — dipakai untuk aksi kirim WA. */
export function parseConfirmation(rawText: string): 'yes' | 'no' | null {
  const text = rawText.trim()
  if (YES.test(text)) return 'yes'
  if (NO.test(text)) return 'no'
  return null
}
