import { z } from 'zod'
import { fail, handle, ok } from '@/lib/api'
import prisma from '@/lib/prisma'
import { normalizePhoneNumber } from '@/lib/utils'
import { sessionManager } from '@/lib/baileys/session-manager'

export const dynamic = 'force-dynamic'
const MAX_NUMBERS = 500

/**
 * GET    /api/sessions/:id/broadcast          — riwayat campaign (terbaru 50)
 * POST   /api/sessions/:id/broadcast          — buat campaign baru
 * DELETE /api/sessions/:id/broadcast          — batalkan campaign (hanya pending)
 */
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  return handle(async () => {
    const session = await sessionManager.getSession(params.id)
    if (!session) return fail('Sesi tidak ditemukan', 404)

    const campaigns = await prisma.broadcastCampaign.findMany({
      where: { sessionId: params.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    })
    return ok({ campaigns })
  })
}

const createSchema = z.object({
  message: z.string().trim().min(3).max(2000),
  numbers: z.string().min(5).max(8000),
  scheduledAt: z.string().optional(),
})

export async function POST(request: Request, { params }: { params: { id: string } }) {
  return handle(async () => {
    const session = await sessionManager.getSession(params.id)
    if (!session) return fail('Sesi tidak ditemukan', 404)

    const body = createSchema.safeParse(await request.json().catch(() => null))
    if (!body.success) {
      return fail(body.error.issues[0]?.message ?? 'Data broadcast tidak valid', 422)
    }

    const rawNumbers = body.data.numbers
      .split(/[^0-9+]+/)
      .map((value) => normalizePhoneNumber(value))
      .filter((value) => /^\d{8,16}$/.test(value))
    const numbers = [...new Set(rawNumbers)].slice(0, MAX_NUMBERS)
    if (numbers.length === 0) {
      return fail('Tidak ada nomor valid (contoh: 6281234567890)', 422)
    }

    let scheduledAt = new Date()
    if (body.data.scheduledAt) {
      const parsed = new Date(body.data.scheduledAt)
      if (Number.isNaN(parsed.getTime())) return fail('Format tanggal/waktu tidak valid', 422)
      scheduledAt = parsed
    }

    const campaign = await prisma.broadcastCampaign.create({
      data: {
        sessionId: params.id,
        message: body.data.message.trim(),
        numbers: numbers.join(','),
        scheduledAt,
        totalCount: numbers.length,
      },
    })
    return ok({ campaign })
  })
}

const deleteSchema = z.object({ id: z.string().min(1) })

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  return handle(async () => {
    const session = await sessionManager.getSession(params.id)
    if (!session) return fail('Sesi tidak ditemukan', 404)

    const parsed = deleteSchema.safeParse({
      id: new URL(request.url).searchParams.get('id') ?? undefined,
    })
    if (!parsed.success) return fail('Parameter id wajib diisi', 422)

    const result = await prisma.broadcastCampaign.updateMany({
      where: { id: parsed.data.id, sessionId: params.id, status: 'pending' },
      data: { status: 'cancelled' },
    })
    if (result.count === 0) return fail('Hanya campaign pending yang bisa dibatalkan', 409)
    return ok({ cancelled: true })
  })
}
