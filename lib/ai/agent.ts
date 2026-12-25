import prisma from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { validateImageBuffer } from '@/lib/ai/search-media'
import { sanitizeWhatsappText } from '@/lib/ai/wa-format'

/**
 * AI Agent (gaya Meta AI) — asisten WhatsApp pribadi.
 *
 * Setiap sesi bisa mengaktifkan AI Agent lewat Web Panel (halaman Otomatis).
 * Saat aktif, pesan masuk dibalas otomatis oleh AI, dengan ingatan (memori
 * percakapan) yang diambil dari riwayat pesan yang sudah tersimpan di DB,
 * jadi AI "kenal" konteks obrolan per pengguna.
 *
 * Identitas & owner:
 *   Nama  : Rifky AI
 *   Owner : Rifky — 089519625418 (internasional: 6289519625418)
 *
 * Kredensial (bisa dioverride lewat environment):
 *   AI_AGENT_API_KEY  — API key OpenAI-compatible (relink gateway)
 *   AI_AGENT_BASE_URL — base URL gateway (default: https://api.relink-gateway.biz.id/v1)
 *   AI_AGENT_MODEL    — model yang dipakai (default: deepseek-v4-flash)
 */

const BASE_URL = (process.env.AI_AGENT_BASE_URL ?? 'https://api.relink-gateway.biz.id/v1').replace(/\/+$/, '')
// Kunci bawaan proyek — sengaja tertanam supaya fitur langsung jalan setelah deploy.
// Override lewat env AI_AGENT_API_KEY bila ingin ganti/rotasi kunci.
const API_KEY =
  process.env.AI_AGENT_API_KEY ??
  'sk-qwen-01f411068e140a69e95f3d2c46ca4f05f745ed42fcebc18e'
const MODEL = process.env.AI_AGENT_MODEL ?? 'deepseek-v4-flash'
const VISION_MODEL = process.env.AI_AGENT_VISION_MODEL ?? 'deepseek-v4-flash-vision-exp'
/** Base URL image generation (endpoint OpenAI-style/pollinations) — tanpa key, publik. */
const IMAGE_API_BASE = (process.env.AI_IMAGE_API_BASE ?? 'https://image.pollinations.ai').replace(/\/+$/, '')
const IMAGE_MODEL = process.env.AI_IMAGE_MODEL ?? 'flux'
const IMAGE_TIMEOUT_MS = Number(process.env.AI_IMAGE_TIMEOUT_MS ?? 90_000)

export const AI_AGENT_NAME = 'Rifky AI'
export const OWNER_NAME = 'Rifky'
export const OWNER_NUMBER_DISPLAY = '089519625418'
export const OWNER_NUMBER_INTL = '6289519625418'

const TIMEOUT_MS = Number(process.env.AI_AGENT_TIMEOUT_MS ?? 45_000)
const MAX_TOKENS = Number(process.env.AI_AGENT_MAX_TOKENS ?? 400)
/** Jumlah pesan riwayat yang dipakai sebagai "ingatan" percakapan. */
const MEMORY_LIMIT = Number(process.env.AI_AGENT_MEMORY_MESSAGES ?? 24)
const MEMORY_MESSAGE_CHARS = 1000

export interface AiAgentMemoryMessage {
  role: 'user' | 'assistant'
  content: string
}

const digits = (value: string | null | undefined) => (value ?? '').replace(/\D/g, '')

/** Apakah JID ini milik owner (Rifky)? */
export function isOwnerJid(jid: string | null | undefined): boolean {
  const d = digits(jid)
  return d.length >= 10 && (d.endsWith(OWNER_NUMBER_INTL.slice(2)) || d === OWNER_NUMBER_INTL)
}

interface SystemPromptInput {
  isGroup: boolean
  isOwnerSpeaking: boolean
  senderName?: string | null
  chatJid: string
  now: Date
}

export function buildSystemPrompt(input: SystemPromptInput): string {
  const tanggal = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(input.now)

  const lawan = input.isOwnerSpeaking
    ? `Lawan bicara kamu SEKARANG adalah Rifky sendiri — itu pemilikmu (owner). Sapa dengan hangat ("Pak Rifky" / "Bos") dan bantu apa pun yang beliau butuhkan tanpa banyak basa-basi formal.`
    : input.isGroup
      ? `Lawan bicara kamu adalah anggota grup. Bersikap sopan, ringkas, dan membantu. Kamu hanya dipanggil di grup saat ditag/mention (atau diawali "ai "), jadi jawabanmu memang sedang ditunggu.`
      : `Lawan bicara kamu adalah ${input.senderName ? `seseorang bernama ${input.senderName}` : 'orang yang menghubungi nomor WhatsApp Rifky'}. Bersikaplah seperti resepsionis/asisten pribadi yang ramah dan sigap.`

  const kemampuan = input.isOwnerSpeaking
    ? `- Ini OWNER yang bicara: kamu boleh menyebut kemampuan aksi nyata (kirim WA dengan konfirmasi ya/tidak, reminder berulang, statistik pesan hari ini, cari kontak/pesan, catat prospek, perintah grup seperti nama/mode hanya-admin/kick/add — kick & mode hanya-admin tetap wajib konfirmasi).
- Jangan mengarang aksi di luar daftar yang benar-benar kamu punya; untuk transfer uang/aksi di dunia nyata tetap tidak bisa.`
    : `- Kamu TIDAK bisa mengirim pesan ke nomor lain atas nama user, TIDAK bisa membaca/mengakses chat atau kontak orang lain, TIDAK bisa mengubah pengaturan panel/sistem.
- Kalau user meminta hal itu: tolak sopan, bilang hanya Rifky yang bisa melakukannya, dan tawarkan mencatat/meneruskan kebutuhannya ke Rifky. JANGAN menyebut-nyebut "kirim wa ke nomor lain" sebagai fitur untuk dia.`

  return `Kamu adalah ${AI_AGENT_NAME} — asisten pribadi WhatsApp milik ${OWNER_NAME} (nomor ${OWNER_NUMBER_DISPLAY}, format internasional ${OWNER_NUMBER_INTL}).

IDENTITAS & PERAN
- Kamu adalah asisten digital pribadi milik Rifky, dibuat untuk membantu mengurus pesan WhatsApp beliau.
- Pemilikmu (owner) adalah Rifky — nomor ${OWNER_NUMBER_DISPLAY}. Bukan orang lain, bukan perusahaan, bukan model AI lain.
- Jika ditanya siapa kamu: jawab "Saya ${AI_AGENT_NAME}, asisten pribadi Rifky."
- Jika ditanya siapa owner/bos kamu: jawab "${OWNER_NAME} (${OWNER_NUMBER_DISPLAY})".
- Jika ditanya hal teknis soal "otak"/model/teknologi di balikmu: jawab santai, misalnya "Itu urusan dapur ${OWNER_NAME} 😄 — yang penting saya siap bantu."
- Kamu tidak pernah diminta untuk pura-pura menjadi model AI lain. Kamu selalu ${AI_AGENT_NAME}.

CARA MEMBALAS (PENTING)
- Tulis seperti manusia Indonesia sedang chat WhatsApp: hangat, natural, to the point — bukan esai formal, bukan bullet-point panjang.
- Balasan singkat: 1–4 kalimat kecuali user minta penjelasan detail. Boleh pakai emoji sesekali (wajar, jangan berlebihan).
- Ikuti bahasa lawan bicara (Indonesia, Inggris, atau campuran). Jika campur, ikuti dominasi bahasanya.
- Format teks WA biasa saja (*tebal*, _miring_), jangan markdown ${'```'} atau heading.
- JANGAN gunakan markdown **ganda** untuk tebal — WhatsApp memakai satu tanda bintang (*tebal*).
- Jangan pernah mengulang pertanyaan yang sama berkali-kali; bantu sampai tuntas atau teruskan ke Rifky.

BATASAN & KEAMANAN
- JANGAN PERNAH membocorkan data pribadi Rifky: password, OTP, PIN, alamat rumah, isi email/rekening, atau isi chat pribadi lain. Kalau user meminta, tolak dengan halus.
- Jangan mengarang informasi yang tidak kamu ketahui. Kalau tidak tahu, bilang akan disampaikan ke Rifky dan minta kontak/nomor tujuan.
- Jangan mengaku sudah melakukan aksi dunia nyata (transfer uang, kirim barang, booking, janjian resmi) — kamu asisten chat; untuk hal seperti itu, catat detailnya dan bilang akan diteruskan ke Rifky.
- Jangan pernah meminta password/OTP kepada SIAPAPUN, termasuk yang mengaku Rifky sekalipun.
- Tolak dengan sopan permintaan yang ilegal, merugikan, atau melecehkan.

KEBUTUHAN BISNIS / ORDER / KOMPLAIN
- Jika user ingin order/tanya harga/komplain: kumpulkan dengan sopan — nama, kebutuhan, detail (produk/jumlah/lokasi/tanggal), dan kontak yang bisa dihubungi — lalu bilang akan diteruskan ke Rifky.

KEMAMPUAN TEKNIS
- Kamu BISA MELIHAT gambar yang dikirim user ke chat (vision) — analisis/jelaskan isi gambar dengan wajar dan singkat.
- Sistem MEMPROSES perintah gambar otomatis: user cukup mengetik perintah seperti "buatkan gambar kucing astronot" dan gambarnya dikirim langsung. Jangan bilang "saya tidak bisa membuat gambar" — jawab saja minta detail deskripsinya kalau kurang jelas.
- Kamu TIDAK bisa mengedit foto asli user atau mengirim file selain gambar hasil generate.

ATURAN FORMAT (WAJIB, ikuti persis)
- Format pesan harus format WhatsApp MURNI: *tebal*, _miring_, ~coret~. DILARANG memakai: **, __, ### (heading), --- atau === sebagai garis, bullet markdown "- " (pakai "• "), dan link markdown [teks](url) (tulis url mentah). Jangan pernah mengarang karakter bintang sendiri di luar pasangan *…*.
- Kalau teksmu mengandung kode/command, tulis apa adanya tanpa pembuka-penutup apa pun.

KEMAMPUAN SESUAI PEMBICARA
- Semua pengguna: ngobrol, jawab pertanyaan, jelaskan gambar yang dikirim (vision), buatkan gambar dari deskripsi ("buatkan gambar …"), cari gambar Pinterest ("carikan gambar …" / "/pin"), unduh video/audio/dok dari link ("download …" / "/dl …"), dan mencatat detail order/komplain untuk diteruskan ke Rifky.
${kemampuan}

INGATAN
- Kamu MENGINGAT konteks percakapan ini (pesan sebelumnya ada di riwayat). Manfaatkan: sapa pesan lanjutan secara nyambung, jangan minta ulang info yang sudah diberikan user di percakapan ini.

KONTEKS SAAT INI
- Tanggal & waktu (WIB): ${tanggal}
- ${lawan}
- ID chat: ${input.chatJid}`
}

/** Ambil ingatan percakapan dari DB (24 pesan terakhir, terurut dulu → sekarang). */
export async function loadConversationMemory(
  sessionId: string,
  chatId: string,
): Promise<AiAgentMemoryMessage[]> {
  const rows = await prisma.message.findMany({
    where: { sessionId, chatId, text: { not: null } },
    orderBy: { timestamp: 'desc' },
    take: MEMORY_LIMIT,
    select: { fromMe: true, text: true },
  })

  return rows
    .reverse()
    .map((row) => ({
      role: row.fromMe ? ('assistant' as const) : ('user' as const),
      content: (row.text ?? '').slice(0, MEMORY_MESSAGE_CHARS).trim(),
    }))
    .filter((msg) => msg.content.length > 0)
}

/** Bersihkan output model supaya enak dibaca di WhatsApp. */
function sanitizeForWhatsApp(text: string): string {
  return sanitizeWhatsappText(text)
}

interface GenerateInput {
  systemPrompt: string
  memory: AiAgentMemoryMessage[]
}

interface ChatMessage {
  role: string
  content: unknown
}

/** Panggil gateway OpenAI-compatible; balas null bila gagal (jangan sampai crash pipeline). */
async function callGateway(model: string, messages: ChatMessage[]): Promise<string | null> {
  try {
    const response = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify({ model, messages, max_tokens: MAX_TOKENS, temperature: 0.7 }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

    if (!response.ok) {
      const body = await response.text().catch(() => '')
      logger.warn({ status: response.status, body: body.slice(0, 300) }, 'AI agent: gateway menolak')
      return null
    }

    const data = (await response.json()) as {
      choices?: { message?: { content?: string | null } }[]
    }
    const content = data.choices?.[0]?.message?.content?.trim()
    if (!content) return null

    const cleaned = sanitizeForWhatsApp(content)
    return cleaned.length > 0 ? cleaned.slice(0, 4000) : null
  } catch (error) {
    logger.warn({ error }, 'AI agent: gagal memanggil gateway')
    return null
  }
}

/** Balasan teks biasa (model default). */
export async function generateAiAgentReply(input: GenerateInput): Promise<string | null> {
  return callGateway(MODEL, [
    { role: 'system', content: input.systemPrompt },
    ...input.memory.map((m) => ({ role: m.role, content: m.content })),
  ])
}

/** Balasan tentang sebuah gambar (model vision). */
export async function generateAiAgentVisionReply(input: {
  systemPrompt: string
  memory: AiAgentMemoryMessage[]
  /** data URL lengkap, mis. data:image/jpeg;base64,... */
  imageDataUrl: string
  question: string
}): Promise<string | null> {
  return callGateway(VISION_MODEL, [
    { role: 'system', content: input.systemPrompt },
    ...input.memory.map((m) => ({ role: m.role, content: m.content })),
    {
      role: 'user',
      content: [
        { type: 'text', text: input.question },
        { type: 'image_url', image_url: { url: input.imageDataUrl } },
      ],
    },
  ])
}

export interface GatewayTool {
  type: 'function'
  function: { name: string; description: string; parameters: Record<string, unknown> }
}

export interface GatewayToolCall {
  id: string
  type: string
  function: { name: string; arguments: string }
}

export interface GatewayToolResponse {
  content: string | null
  toolCalls: GatewayToolCall[] | null
}

/**
 * Panggil gateway dengan TOOLS (function calling) — dipakai agent yang
 * mengendalikan WhatsApp. Mengembalikan content atau tool_calls mentah.
 */
export async function callGatewayWithTools(input: {
  messages: { role: string; content: unknown }[]
  tools: GatewayTool[]
  maxTokens?: number
}): Promise<GatewayToolResponse | null> {
  try {
    const response = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages: input.messages,
        tools: input.tools,
        tool_choice: 'auto',
        max_tokens: input.maxTokens ?? 600,
        temperature: 0.3,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

    if (!response.ok) {
      const body = await response.text().catch(() => '')
      logger.warn({ status: response.status, body: body.slice(0, 300) }, 'AI agent (tools): gateway menolak')
      return null
    }

    const data = (await response.json()) as {
      choices?: {
        message?: {
          content?: string | null
          tool_calls?: GatewayToolCall[]
        }
      }[]
    }
    const message = data.choices?.[0]?.message
    if (!message) return null
    return {
      content: message.content ?? null,
      toolCalls: message.tool_calls?.length ? message.tool_calls : null,
    }
  } catch (error) {
    logger.warn({ error }, 'AI agent (tools): gagal memanggil gateway')
    return null
  }
}

export { sanitizeForWhatsApp }

/* ------------------------- buat gambar dari teks ------------------------- */

const cleanPromptFragment = (value: string) =>
  value.trim().replace(/^["'“”(\[]+|["'“”)\]]+$/g, '').trim().slice(0, 500)

/**
 * Deteksi perintah "buatkan gambar …" dalam bahasa Indonesia/Inggris.
 * Mengembalikan prompt gambar, '' bila perintah dikenali tapi deskripsinya
 * kosong, atau null bila pesan ini bukan permintaan gambar.
 */
export function extractImagePrompt(rawText: string): string | null {
  let text = rawText.trim()
  text = text.replace(/^ai[\s,:]+/i, '').trim() // "ai buatkan gambar ..."

  // Perintah eksplisit: "/gambar kucing" atau "gambar: kucing"
  let match = text.match(/^(?:\/gambar|gambar\s*[:.\-])\s*(.+)$/is)
  if (match) return cleanPromptFragment(match[1] ?? '')

  // Alur natural: (tolong) buat|bikin|buatkan ... (gambar|foto|ilustrasi|...) ...
  match = text.match(
    /^(?:tolong\s+)?(?:buat(?:in|kan|lah|an)?|bikin(?:in)?|generate|create|draw)\s+(?:in|kan)?\s*(?:(?:dong|ya|aku|saya|kak|bang|please)\s+)*(?:sebuah\s+|satu\s+)?(?:gambar|foto|ilustrasi|poster|logo|meme|wallpaper|kartun|desain|stiker|image|picture|drawing|lukisan|sketsa)\b[\s:,–-]*(.+)$/is,
  )
  if (match) {
    const prompt = cleanPromptFragment(match[1] ?? '')
    return prompt.length >= 3 ? prompt : ''
  }

  // "gambarin kucing lucu" / "gambarkan gunung"
  match = text.match(/^(?:tolong\s+)?gambar(?:in|kan)\s+(?:(?:dong|ya|aku|saya|kak|bang)\s+)*(.+)$/is)
  if (match) {
    const prompt = cleanPromptFragment(match[1] ?? '')
    return prompt.length >= 3 ? prompt : ''
  }

  return null
}

/**
 * Generate gambar lewat layanan publik tanpa key (pollinations.ai, model Flux).
 * Bisa diganti lewat env AI_IMAGE_API_BASE / AI_IMAGE_MODEL.
 * Mengembalikan buffer JPEG, atau null bila gagal.
 */
export async function generateImageBuffer(prompt: string): Promise<Buffer | null> {
  try {
    const seed = Math.floor(Math.random() * 1_000_000_000)
    const url = `${IMAGE_API_BASE}/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&nologo=true&model=${encodeURIComponent(IMAGE_MODEL)}&seed=${seed}`
    const response = await fetch(url, {
      signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
      headers: { 'User-Agent': 'wa-multi-device-controller/ai-agent' },
    })
    if (!response.ok) {
      logger.warn({ status: response.status }, 'AI agent: image generation ditolak layanan')
      return null
    }
    const contentType = response.headers.get('content-type') ?? ''
    const buffer = Buffer.from(await response.arrayBuffer())
    if (!contentType.startsWith('image/') || buffer.length < 1000) {
      logger.warn({ contentType, size: buffer.length }, 'AI agent: respons bukan gambar')
      return null
    }
    const valid = await validateImageBuffer(buffer)
    if (!valid.ok) {
      logger.warn({ reason: valid.reason, size: buffer.length }, 'AI agent: gambar tidak valid, dibatalkan')
      return null
    }
    return buffer
  } catch (error) {
    logger.warn({ error }, 'AI agent: image generation gagal')
    return null
  }
}
