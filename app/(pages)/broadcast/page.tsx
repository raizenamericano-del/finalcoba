'use client'

import * as React from 'react'
import useSWR from 'swr'
import {
  CheckCircle2,
  Clock,
  Loader2,
  Megaphone,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/fetcher'
import { useSessions } from '@/hooks/use-api'
import { cn, formatDateTime } from '@/lib/utils'

interface BroadcastCampaign {
  id: string
  message: string
  numbers: string
  scheduledAt: string
  status: 'pending' | 'sending' | 'done' | 'failed' | 'cancelled'
  totalCount: number
  sentCount: number
  failCount: number
  nextIndex: number
  error: string | null
  createdAt: string
  finishedAt: string | null
}

const STATUS: Record<BroadcastCampaign['status'], { label: string; cls: string; icon: typeof Clock }> = {
  pending: { label: 'Menunggu', cls: 'bg-sky-400/15 text-sky-300', icon: Clock },
  sending: { label: 'Berjalan', cls: 'bg-amber-400/15 text-amber-300', icon: Send },
  done: { label: 'Selesai', cls: 'bg-[#25D366]/15 text-[#4ade80]', icon: CheckCircle2 },
  failed: { label: 'Gagal', cls: 'bg-red-400/15 text-red-300', icon: XCircle },
  cancelled: { label: 'Dibatalkan', cls: 'bg-white/10 text-muted-foreground', icon: XCircle },
}

export default function BroadcastPage() {
  const { sessions, isLoading: sessionsLoading } = useSessions()
  const [sessionId, setSessionId] = React.useState<string | null>(null)
  const [message, setMessage] = React.useState('')
  const [numbers, setNumbers] = React.useState('')
  const [scheduledAt, setScheduledAt] = React.useState('')
  const [submitting, setSubmitting] = React.useState(false)
  const [cancelling, setCancelling] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!sessionId && sessions.length > 0) setSessionId(sessions[0].id)
  }, [sessions, sessionId])

  const { data, isLoading, mutate } = useSWR<{ campaigns: BroadcastCampaign[] }>(
    sessionId ? `/api/sessions/${sessionId}/broadcast` : null,
    { refreshInterval: 5000 },
  )
  const campaigns = data?.campaigns ?? []

  const parsedCount = React.useMemo(() => {
    const raw = numbers.split(/[^0-9+]+/).filter((v) => v.replace(/\D/g, '').length >= 8)
    return new Set(raw.map((v) => v.replace(/\D/g, '').replace(/^0/, '62'))).size
  }, [numbers])

  const submit = async () => {
    const text = message.trim()
    if (!sessionId) return toast.error('Pilih sesi dulu')
    if (text.length < 3) return toast.error('Pesan minimal 3 karakter')
    if (parsedCount === 0) return toast.error('Masukkan minimal 1 nomor valid')
    setSubmitting(true)
    try {
      await api.post(`/api/sessions/${sessionId}/broadcast`, {
        message: text,
        numbers,
        scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
      })
      toast.success('Campaign terjadwal dibuat')
      setMessage('')
      setNumbers('')
      setScheduledAt('')
      void mutate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal membuat campaign')
    } finally {
      setSubmitting(false)
    }
  }

  const cancelCampaign = async (id: string) => {
    if (!sessionId) return
    setCancelling(id)
    try {
      await api.delete(`/api/sessions/${sessionId}/broadcast?id=${encodeURIComponent(id)}`)
      toast.success('Campaign dibatalkan')
      void mutate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal membatalkan')
    } finally {
      setCancelling(null)
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400/20 to-orange-500/20 text-amber-300">
            <Megaphone className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight">Siaran Terjadwal</h1>
            <p className="text-[11px] text-muted-foreground">
              Kirim pesan ke banyak nomor dengan jeda acak — lebih aman dari blokir
            </p>
          </div>
        </div>
        <select
          value={sessionId ?? ''}
          onChange={(event) => setSessionId(event.target.value)}
          className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-[11px] outline-none"
        >
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {/* Peringatan anti-ban */}
      <div className="flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-3 text-[11px] leading-relaxed text-amber-200/90">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <b>Batas aman:</b> WhatsApp menandai spam bila banyak nomor asing dikirimi pesan identik
          dalam waktu singkat. Sistem mengirim maks <b>8 pesan per 30 detik</b> dengan jeda acak,
          tetapi risiko blokir tetap ada — <b>sebaiknya kirim hanya ke nomor yang sudah mengenalmu</b>.
          Maksimal 500 nomor per campaign.
        </span>
      </div>

      {/* Form buat campaign */}
      <Card className="space-y-3 p-4">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Send className="h-4 w-4 text-[#25D366]" /> Buat Campaign Baru
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-medium text-muted-foreground">
            Pesan broadcast
          </label>
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={2000}
            placeholder="Contoh: Halo! Promo spesial akhir bulan…"
            className="min-h-[84px] w-full rounded-lg border border-white/[0.08] bg-white/[0.03] p-2.5 text-xs outline-none placeholder:text-muted-foreground/60 focus:border-[#25D366]/40"
          />
          <div className="mt-0.5 text-right text-[10px] text-muted-foreground">{message.length}/2000</div>
        </div>
        <div>
          <label className="mb-1 block text-[10px] font-medium text-muted-foreground">
            Daftar nomor <Users className="inline h-3 w-3" /> (pisahkan dengan koma/enter/spasi —{' '}
            <b>terdeteksi {parsedCount} nomor</b>)
          </label>
          <textarea
            value={numbers}
            onChange={(event) => setNumbers(event.target.value)}
            placeholder={'6281234567890\n6289876543210, 081111222333'}
            className="min-h-[96px] w-full rounded-lg border border-white/[0.08] bg-white/[0.03] p-2.5 font-mono text-[11px] outline-none placeholder:text-muted-foreground/60 focus:border-[#25D366]/40"
          />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-[10px] font-medium text-muted-foreground">
              Jadwal kirim (kosongkan = langsung)
            </label>
            <Input
              type="datetime-local"
              value={scheduledAt}
              onChange={(event) => setScheduledAt(event.target.value)}
              className="w-56"
            />
          </div>
          <Button
            onClick={() => void submit()}
            disabled={submitting || sessionsLoading}
            className="bg-[#25D366] text-[#04150f] hover:bg-[#20bd5a]"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Buat Campaign
          </Button>
        </div>
      </Card>

      {/* Riwayat campaign */}
      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Clock className="h-4 w-4 text-sky-300" /> Riwayat Campaign
          </div>
          <span className="text-[10px] text-muted-foreground">refresh otomatis tiap 5 dtk</span>
        </div>
        {isLoading || sessionsLoading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16 w-full rounded-lg" />
            ))}
          </div>
        ) : campaigns.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            Belum ada campaign. Buat yang pertama di atas ☝️
          </p>
        ) : (
          <ul className="space-y-2">
            {campaigns.map((campaign) => {
              const meta = STATUS[campaign.status]
              const Icon = meta.icon
              const progress =
                campaign.totalCount > 0
                  ? Math.round(((campaign.sentCount + campaign.failCount) / campaign.totalCount) * 100)
                  : 0
              return (
                <li
                  key={campaign.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3"
                >
                  <span className={cn('flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-medium', meta.cls)}>
                    <Icon className="h-3 w-3" /> {meta.label}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[11px] leading-snug">{campaign.message}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {campaign.totalCount} nomor · terkirim {campaign.sentCount}
                      {campaign.failCount > 0 ? ` · gagal ${campaign.failCount}` : ''} ·{' '}
                      {campaign.status === 'pending'
                        ? `jadwal ${formatDateTime(campaign.scheduledAt)}`
                        : formatDateTime(campaign.createdAt)}
                    </p>
                    {(campaign.status === 'sending' || campaign.status === 'done') && (
                      <div className="mt-1.5 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#25D366] to-emerald-400 transition-all"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    )}
                  </div>
                  {campaign.status === 'pending' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-300 hover:text-red-200"
                      disabled={cancelling === campaign.id}
                      onClick={() => void cancelCampaign(campaign.id)}
                    >
                      {cancelling === campaign.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}
