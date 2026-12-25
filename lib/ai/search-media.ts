import { execFile } from 'node:child_process'
import fsSync from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import sharp from 'sharp'
import { logger } from '@/lib/logger'

/**
 * Pencarian gambar Pinterest + All Downloader.
 *
 * Dipakai AI Agent / perintah langsung (/pin, /dl). Semua jalur tanpa API key:
 *   - Pinterest: scraping halaman pencarian (i.pinimg.com) — tanpa akun.
 *   - All downloader: (1) link media langsung (fetch + cek content-type),
 *     (2) fallback yt-dlp (binary auto-unduh ke <data>/.bin/yt-dlp di Linux),
 *     (3) TikTok via tikwm.com bila yt-dlp gagal.
 *
 * Catatan kejujuran: Pinterest/TikTok bukan API resmi — bisa berubah kapan pun.
 * YouTube sejak 2026 membutuhkan JavaScript runtime (deno) untuk yt-dlp dan
 * sering memblokir IP datacenter, jadi hasilnya tidak dijamin.
 */

const MAX_DOWNLOAD_MB = Number(process.env.WA_DOWNLOAD_MAX_MB ?? 48)
const MAX_IMAGE_BYTES = 10 * 1024 * 1024 // 10 MB per gambar Pinterest
const FETCH_UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36'

const cleanFragment = (value: string) =>
  value.trim().replace(/^["'“”(\[]+|["'“”)\].,]+$/g, '').trim().slice(0, 120)

/**
 * Deteksi perintah pencarian gambar Pinterest.
 * Cocok: "/pin kucing", "carikan gambar kucing", "cariin foto kucing",
 *        "pinterest pemandangan", "cari pin kucing".
 */
export function parsePinIntent(text: string): string | null {
  const value = text.trim()
  let match = value.match(/^\/pin(?:terest)?\s+(.{1,120})$/i)
  if (match) return cleanFragment(match[1] ?? '') || null
  match = value.match(
    /^(?:tolong\s+)?(?:carikan|cariin|cari)\s+(?:aku\s+|saya\s+|tolong\s+)?(?:gambar|foto|pin|pinterest)\s*(?:tentang|bertema|dari|pic|images?)?\s*(.{2,120})$/i,
  )
  if (match) return cleanFragment(match[1] ?? '') || null
  match = value.match(/^(?:tolong\s+)?pin(?:terest)?\s+(.{2,120})$/i)
  if (match) return cleanFragment(match[1] ?? '') || null
  return null
}

/**
 * Deteksi perintah unduh video/audio dari URL.
 * Cocok: "/dl <url>", "download <url>", "unduh <url>", "download video <url>".
 */
export function parseDownloadIntent(text: string): string | null {
  const value = text.trim()
  const explicit = value.match(/^\/(?:dl|download|unduh)\s+(https?:\/\/\S+)/i)
  if (explicit) return explicit[1]!.replace(/[)\].,]+$/g, '')

  const urlMatch = value.match(/https?:\/\/[^\s]+/i)
  if (!urlMatch) return null
  if (/(download|unduh|dl\b|ambil|simpan|save)/i.test(value)) {
    return urlMatch[0].replace(/[)\].,]+$/g, '')
  }
  return null
}

/** URL media langsung? (ekstensi umum) — dicek sebelum content-type. */
export function isDirectMediaUrl(url: string): boolean {
  return /\.(mp4|mkv|webm|mov|avi|mp3|m4a|ogg|opus|aac|flac|wav|jpe?g|png|webp|gif|pdf|zip)(\?|#|$)/i.test(url)
}

export type MediaKind = 'video' | 'audio' | 'image' | 'document'

export function extToMediaKind(ext: string): MediaKind {
  const e = ext.toLowerCase().replace('.', '')
  if (['mp4', 'mkv', 'webm', 'mov', 'avi'].includes(e)) return 'video'
  if (['mp3', 'm4a', 'ogg', 'opus', 'aac', 'flac', 'wav'].includes(e)) return 'audio'
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(e)) return 'image'
  return 'document'
}

export function kindToMime(kind: MediaKind, ext: string): string {
  const e = ext.toLowerCase().replace('.', '')
  if (kind === 'video') return e === 'webm' ? 'video/webm' : e === 'mkv' ? 'video/x-matroska' : 'video/mp4'
  if (kind === 'audio') return e === 'm4a' ? 'audio/mp4' : e === 'mp3' ? 'audio/mpeg' : e === 'ogg' || e === 'opus' ? 'audio/ogg' : 'audio/mpeg'
  if (kind === 'image') return e === 'png' ? 'image/png' : e === 'webp' ? 'image/webp' : e === 'gif' ? 'image/gif' : 'image/jpeg'
  return 'application/octet-stream'
}

/** Tebak format gambar dari magic bytes. */
export function sniffImageType(buffer: Buffer): 'jpg' | 'png' | 'gif' | 'webp' | null {
  if (buffer.length < 12) return null
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg'
  if (buffer.readUInt32BE(0) === 0x89504e47) return 'png'
  const head6 = buffer.toString('ascii', 0, 6)
  if (head6 === 'GIF87a' || head6 === 'GIF89a') return 'gif'
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp'
  return null
}

export const MIN_IMAGE_BYTES = 10 * 1024
export const MIN_IMAGE_DIMENSION = 150

/**
 * Validasi hasil unduhan gambar (anti "gambar polos/placeholder/error page"):
 *  (1) ukuran minimal, (2) magic bytes gambar valid, (3) dimensi minimal,
 *  (4) bukan gambar nyaris-polos (stdev semua kanal RGB < 10).
 */
export async function validateImageBuffer(
  buffer: Buffer,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (buffer.length < MIN_IMAGE_BYTES) return { ok: false, reason: `berkas terlalu kecil (${buffer.length} B)` }
  if (!sniffImageType(buffer)) return { ok: false, reason: 'bukan file gambar (mungkin halaman error/HTML)' }
  try {
    const image = sharp(buffer, { failOn: 'none' })
    const meta = await image.metadata()
    const width = meta.width ?? 0
    const height = meta.height ?? 0
    if (width < MIN_IMAGE_DIMENSION || height < MIN_IMAGE_DIMENSION) {
      return { ok: false, reason: `dimensi terlalu kecil (${width}x${height})` }
    }
    const stats = await sharp(buffer, { failOn: 'none' }).stats()
    const rgb = stats.channels.slice(0, 3)
    const flat = rgb.length > 0 && rgb.every((channel) => channel.stdev < 10)
    if (flat) return { ok: false, reason: 'gambar nyaris polos (placeholder/rusak)' }
    return { ok: true }
  } catch {
    return { ok: false, reason: 'gambar tidak bisa didekode (korup)' }
  }
}

/** Cari gambar di Pinterest (tanpa login). Mengembalikan URL i.pinimg.com kualitas tertinggi + fallback. */
export async function searchPinterestImages(
  query: string,
  limit = 6,
): Promise<{ url: string; fallbacks: string[] }[]> {
  const url = `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(query)}`
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': FETCH_UA, 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8' },
      signal: AbortSignal.timeout(30_000),
      redirect: 'follow',
    })
    if (!response.ok) {
      logger.warn({ status: response.status, query }, 'Pinterest: pencarian ditolak')
      return []
    }
    const html = await response.text()
    const matches = html.match(
      /https:\/\/i\.pinimg\.com\/(?:236x|474x|564x|736x|originals)\/[A-Fa-f0-9]+\/[A-Fa-f0-9/]+\.(?:jpe?g|png|webp)/gi,
    )
    if (!matches?.length) return []
    const upgraded = matches.map((raw) => ({
      url: raw.replace(/i\.pinimg\.com\/(?:236x|474x|564x)\//i, 'i.pinimg.com/736x/'),
      fallbacks: [raw], // kualitas asli dipakai bila versi 736x ditolak CDN
    }))
    const seen = new Set<string>()
    return upgraded
      .filter((item) => (seen.has(item.url) ? false : (seen.add(item.url), true)))
      .slice(0, limit)
  } catch (error) {
    logger.warn({ error, query }, 'Pinterest: pencarian gagal')
    return []
  }
}

export interface DownloadedBuffer {
  buffer: Buffer
  mime: string
  fileName: string
}

/** Unduh buffer dari URL dengan batas ukuran + opsi pembatasan content-type. */
export async function downloadBuffer(
  url: string,
  options: { maxBytes?: number; mustBeMimePrefix?: string } = {},
): Promise<DownloadedBuffer | null> {
  const maxBytes = options.maxBytes ?? MAX_DOWNLOAD_MB * 1024 * 1024
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': FETCH_UA, Referer: 'https://www.pinterest.com/' },
      signal: AbortSignal.timeout(60_000),
      redirect: 'follow',
    })
    if (!response.ok) return null
    const mime = response.headers.get('content-type')?.split(';')[0]?.trim() ?? 'application/octet-stream'
    if (options.mustBeMimePrefix && !mime.startsWith(options.mustBeMimePrefix)) return null
    const length = Number(response.headers.get('content-length') ?? 0)
    if (length > 0 && length > maxBytes) return null
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length > maxBytes || buffer.length === 0) return null
    let fileName = 'media'
    try {
      fileName = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() ?? 'media')
    } catch {
      fileName = 'media'
    }
    fileName = fileName.split('?')[0]?.slice(0, 80) || 'media'
    return { buffer, mime, fileName }
  } catch {
    return null
  }
}

/* ------------------------------- yt-dlp -------------------------------- */

const DATA_DIR = process.env.WA_DATA_DIR || path.join(process.cwd(), 'data')
const BIN_DIR = path.join(DATA_DIR, '.bin')
const YT_DLP_PATH = path.join(BIN_DIR, 'yt-dlp')
const YT_DLP_DOWNLOAD_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp'

function runCmd(bin: string, args: string[], timeoutMs: number): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) reject(Object.assign(error, { stdout, stderr }))
      else resolve({ stdout: String(stdout), stderr: String(stderr) })
    })
  })
}

/**
 * Pastikan yt-dlp tersedia: (1) PATH sistem, (2) cache <data>/.bin/yt-dlp,
 * (3) unduh binary statis dari GitHub (Linux x64 saja). null bila gagal.
 */
export async function ensureYtDlp(): Promise<string | null> {
  // 1) sistem
  try {
    await runCmd('yt-dlp', ['--version'], 10_000)
    return 'yt-dlp'
  } catch {
    /* tidak ada di PATH */
  }
  if (process.platform !== 'linux' || process.arch !== 'x64') return null
  // 2) cache
  try {
    await fs.access(YT_DLP_PATH, fs.constants.X_OK)
    await runCmd(YT_DLP_PATH, ['--version'], 10_000)
    return YT_DLP_PATH
  } catch {
    /* belum di-cache */
  }
  // 3) unduh binary statis (~3 MB)
  try {
    await fs.mkdir(BIN_DIR, { recursive: true })
    const response = await fetch(YT_DLP_DOWNLOAD_URL, {
      headers: { 'User-Agent': FETCH_UA },
      signal: AbortSignal.timeout(120_000),
      redirect: 'follow',
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length < 1_000_000) throw new Error('binary terlalu kecil')
    await fs.writeFile(YT_DLP_PATH, buffer, { mode: 0o755 })
    await runCmd(YT_DLP_PATH, ['--version'], 10_000)
    logger.info({ size: buffer.length }, 'yt-dlp berhasil di-install')
    return YT_DLP_PATH
  } catch (error) {
    logger.warn({ error }, 'yt-dlp: gagal mengunduh binary')
    return null
  }
}

export interface YtDlpResult {
  filePath: string
  title: string
  ext: string
}

/**
 * Cookies opsional (format Netscape cookies.txt — hasil export ekstensi
 * "Get cookies.txt LOCALLY" dll.). Ditaruh di <WA_DATA_DIR>/.cookies/:
 *   instagram.txt — untuk instagram.com (IG hampir selalu butuh login)
 *   youtube.txt   — untuk youtube.com/youtu.be (mengurangi blok anti-bot)
 * File bersifat rahasia (sesi login kamu) — jangan dibagikan/commit ke git.
 */
const COOKIES_DIR = path.join(DATA_DIR, '.cookies')

function cookieArgsFor(url: string): string[] {
  const file = /instagram\.com/i.test(url)
    ? 'instagram.txt'
    : /youtube\.com|youtu\.be/i.test(url)
      ? 'youtube.txt'
      : null
  if (!file) return []
  const fullPath = path.join(COOKIES_DIR, file)
  return fsSync.existsSync(fullPath) ? ['--cookies', fullPath] : []
}

/** True jika file cookies untuk host URL tersedia (instagram.txt / youtube.txt). */
export function hasCookiesFor(url: string): boolean {
  const file = /instagram\.com/i.test(url)
    ? 'instagram.txt'
    : /youtube\.com|youtu\.be/i.test(url)
      ? 'youtube.txt'
      : null
  if (!file) return false
  return fsSync.existsSync(path.join(COOKIES_DIR, file))
}

/** Unduh pakai yt-dlp ke direktori sementara. Pemanggil bertanggung jawab menghapus. */
export async function downloadWithYtDlp(
  url: string,
  options: { maxMB?: number; timeoutMs?: number } = {},
): Promise<YtDlpResult | null> {
  const binary = await ensureYtDlp()
  if (!binary) return null

  const maxMB = options.maxMB ?? MAX_DOWNLOAD_MB
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wa-dl-'))
  try {
    await runCmd(
      binary,
      [
        '--no-playlist',
        '--no-warnings',
        '--max-filesize',
        `${maxMB}M`,
        ...cookieArgsFor(url),
        '-f',
        'b[ext=mp4]/b',
        '--no-mtime',
        '-o',
        path.join(tmpDir, '%(id)s.%(ext)s'),
        url,
      ],
      options.timeoutMs ?? 240_000,
    )
    const files = await fs.readdir(tmpDir)
    const file = files.find((name) => !name.endsWith('.part') && !name.endsWith('.ytdl'))
    if (!file) return null
    const filePath = path.join(tmpDir, file)
    const stat = await fs.stat(filePath)
    if (stat.size === 0 || stat.size > maxMB * 1024 * 1024) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined)
      return null
    }
    return { filePath, title: file.replace(/\.[^.]+$/, ''), ext: path.extname(file).toLowerCase() }
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr ?? ''
    logger.warn({ url, stderr: String(stderr).slice(0, 300) }, 'yt-dlp: gagal mengunduh')
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined)
    return null
  }
}

/** TikTok via tikwm.com (no key). Dipakai sebagai fallback bila yt-dlp gagal. */
export async function downloadTikTok(
  url: string,
): Promise<{ videoUrl: string; title: string | null } | null> {
  try {
    const response = await fetch(`https://www.tikwm.com/api/?hd=1&url=${encodeURIComponent(url)}`, {
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) return null
    const data = (await response.json()) as {
      code?: number
      data?: { play?: string; hdplay?: string; title?: string }
    }
    const videoUrl = data.data?.hdplay || data.data?.play
    if (data.code !== 0 || !videoUrl) return null
    return { videoUrl, title: data.data?.title ?? null }
  } catch {
    return null
  }
}

export { MAX_DOWNLOAD_MB, MAX_IMAGE_BYTES }
