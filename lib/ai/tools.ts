import type { GatewayTool } from './agent'

/**
 * Toolbelt "Super Rifky AI" — tools yang boleh dipanggil AI Agent.
 * CATATAN KEAMANAN: tools ini HANYA diberikan ke pesan dari nomor owner
 * (isOwnerJid) di session-manager. Non-owner selalu dapat chat biasa
 * tanpa tools. Aksi kirim/hapus tetap memakai konfirmasi ya/tidak.
 */
export const OWNER_TOOLS: GatewayTool[] = [
  {
    type: 'function',
    function: {
      name: 'send_wa',
      description:
        'Kirim pesan WhatsApp dari nomor yang dipairing ke nomor lain. Selalu dikonfirmasi dulu ke owner sebelum benar-benar terkirim.',
      parameters: {
        type: 'object',
        properties: {
          target: { type: 'string', description: 'Nomor tujuan, format internasional (mis. 6281234567890) atau lokal (08…)' },
          message: { type: 'string', description: 'Isi pesan yang dikirim' },
        },
        required: ['target', 'message'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_contacts',
      description: 'Cari kontak tersimpan berdasarkan nama atau nomor (untuk tahu nomor seseorang, mis. "nomor Budi").',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Nama/kata kunci kontak, mis. "budi"' },
          limit: { type: 'number', description: 'Maksimal hasil (default 5)' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_messages',
      description: 'Cari pesan yang tersimpan di database berdasarkan kata kunci (mis. "cari chat soal invoice").',
      parameters: {
        type: 'object',
        properties: {
          keyword: { type: 'string', description: 'Kata kunci pesan' },
          limit: { type: 'number', description: 'Maksimal hasil (default 5)' },
        },
        required: ['keyword'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'chat_stats',
      description: 'Statistik singkat WhatsApp hari ini: pesan masuk, keluar, dan total belum dibaca.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_reminder',
      description:
        'Buat pengingat yang dikirim otomatis ke chat ini. minutes = dari sekarang; repeat_minutes opsional untuk reminder berulang.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Isi pengingat' },
          minutes: { type: 'number', description: 'Menit dari sekarang' },
          repeat_minutes: { type: 'number', description: 'Ulangi tiap N menit (opsional)' },
        },
        required: ['text', 'minutes'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_lead',
      description: 'Catat prospek/lead baru ke daftar Prospek di panel.',
      parameters: {
        type: 'object',
        properties: {
          note: { type: 'string', description: 'Catatan prospek, mis. "Budi mau kaos L ukuran XL"' },
          phone: { type: 'string', description: 'Nomor HP prospek bila disebut (opsional)' },
        },
        required: ['note'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_image',
      description: 'Buat gambar dari deskripsi teks (dikirim langsung ke chat).',
      parameters: {
        type: 'object',
        properties: { prompt: { type: 'string', description: 'Deskripsi gambar, boleh bahasa Indonesia/Inggris' } },
        required: ['prompt'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_pin',
      description: 'Cari gambar Pinterest berdasarkan kata kunci dan kirim beberapa gambarnya.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'Kata kunci pencarian, mis. "kucing astronot"' } },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'download_url',
      description: 'Unduh media (video/audio/dokumen) dari tautan lalu kirim ke chat.',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string', description: 'URL media (mp4, mp3, link TikTok, dll)' } },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_group_name',
      description: 'Ubah nama grup saat ini (bot harus admin). Hanya untuk grup.',
      parameters: {
        type: 'object',
        properties: { name: { type: 'string', description: 'Nama grup baru' } },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_group_announce',
      description: 'Aktif/nonaktifkan mode hanya-admin (announcement) di grup saat ini. Hanya untuk grup. Sistem akan meminta konfirmasi owner dulu (ya/tidak) sebelum mengubah.',
      parameters: {
        type: 'object',
        properties: { enabled: { type: 'boolean', description: 'true = hanya admin boleh kirim pesan; false = semua anggota' } },
        required: ['enabled'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'kick_member',
      description: 'Keluarkan anggota dari grup saat ini (bot harus admin). target = nomor atau nama kontak. Sistem akan meminta konfirmasi owner dulu (ya/tidak) sebelum mengeluarkan.',
      parameters: {
        type: 'object',
        properties: { target: { type: 'string', description: 'Nomor (08…/628…) atau nama kontak' } },
        required: ['target'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_member',
      description: 'Tambahkan anggota ke grup saat ini (bot harus admin & nomor terdaftar di WA).',
      parameters: {
        type: 'object',
        properties: { target: { type: 'string', description: 'Nomor (08…/628…) atau nama kontak' } },
        required: ['target'],
      },
    },
  },
]
