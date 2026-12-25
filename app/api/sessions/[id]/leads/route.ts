import { z } from 'zod'
import { fail, handle, ok } from '@/lib/api'
import prisma from '@/lib/prisma'
import { sessionManager } from '@/lib/baileys/session-manager'

export const dynamic = 'force-dynamic'

/**
 * GET    /api/sessions/:id/leads     — daftar prospek (terbaru dulu)
 * PATCH  /api/sessions/:id/leads     — ubah status prospek { id, status }
 * DELETE /api/sessions/:id/leads     — hapus prospek { id }
 */
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  return handle(async () => {
    const session = await sessionManager.getSession(params.id)
    if (!session) return fail('Sesi tidak ditemukan', 404)

    const leads = await prisma.lead.findMany({
      where: { sessionId: params.id },
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
    return ok({ leads })
  })
}

const patchSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['new', 'contacted', 'done']),
})

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  return handle(async () => {
    const session = await sessionManager.getSession(params.id)
    if (!session) return fail('Sesi tidak ditemukan', 404)

    const body = patchSchema.safeParse(await request.json().catch(() => null))
    if (!body.success) return fail('Data prospek tidak valid', 422)

    await prisma.lead.updateMany({
      where: { id: body.data.id, sessionId: params.id },
      data: { status: body.data.status },
    })
    return ok({ updated: true })
  })
}

const deleteQuerySchema = z.string().min(1)

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  return handle(async () => {
    const session = await sessionManager.getSession(params.id)
    if (!session) return fail('Sesi tidak ditemukan', 404)

    // id dikirim sebagai query string: DELETE /api/sessions/:id/leads?id=<leadId>
    const queryId = new URL(request.url).searchParams.get('id')
    const parsed = deleteQuerySchema.safeParse(queryId)
    if (!parsed.success) return fail('Parameter id prospek tidak valid', 422)

    await prisma.lead.deleteMany({ where: { id: parsed.data, sessionId: params.id } })
    return ok({ deleted: true })
  })
}
