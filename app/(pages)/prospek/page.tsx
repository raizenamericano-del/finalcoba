'use client'

import * as React from 'react'
import useSWR from 'swr'
import {
  Check,
  Download,
  Loader2,
  NotebookPen,
  Phone,
  Trash2,
  UserRound,
  MessageCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/fetcher'
import { useSessions } from '@/hooks/use-api'
import { cn, formatDateTime } from '@/lib/utils'

interface Lead {
  id: string
  jid: string
  name: string | null
  phone: string | null
  note: string
  status: 'new' | 'contacted' | 'done'
  chatId: string | null
  createdAt: string
}

const STATUS: Record<Lead['status'], { label: string; cls: string }> = {
  new: { label: 'Baru', cls: 'bg-sky-400/15 text-sky-300' },
  contacted: { label: 'Sudah dihubungi', cls: 'bg-amber-400/15 text-amber-300' },
  done: { label: 'Selesai', cls: 'bg-[#25D366]/15 text-[#4ade80]' },
}

function exportCsv(leads: Lead[], sessionName: string) {
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`
  const rows = [
    ['Tanggal', 'Nama', 'Telepon', 'Catatan', 'Status'].join(','),
    ...leads.map((lead) =>
      [
        new Date(lead.createdAt).toLocaleString('id-ID'),
        escape(lead.name ?? ''),
        lead.phone ?? '',
        escape(lead.note),
        STATUS[lead.status]?.label ?? lead.status,
      ].join(','),
    ),
  ]
  const blob = new Blob([`﻿${rows.join('\n')}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `prospek-${sessionName.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'sesi'}.csv`
  anchor.click()
  URL.revokeObjectURL(url)
}

export default function ProspekPage() {
  const { sessions, isLoading: sessionsLoading } = useSessions()
  const [sessionId, setSessionId] = React.useState<string | null>(null)
  const [filter, setFilter] = React.useState<'all' | Lead['status']>('all')

  React.useEffect(() => {
    if (!sessionId && sessions.length > 0) setSessionId(sessions[0].id)
  }, [sessions, sessionId])

  const { data, isLoading, mutate } = useSWR<{ leads: Lead[] }>(
    sessionId ? `/api/sessions/${sessionId}/leads` : null,
  )
  const leads = React.useMemo(() => {
    const all = data?.leads ?? []
    return filter === 'all' ? all : all.filter((lead) => lead.status === filter)
  }, [data, filter])

  const session = sessions.find((s) => s.id === sessionId)
  const counts = React.useMemo(() => {
    const all = data?.leads ?? []
    return {
      all: all.length,
      new: all.filter((l) => l.status === 'new').length,
      contacted: all.filter((l) => l.status === 'contacted').length,
      done: all.filter((l) => l.status === 'done').length,
    }
  }, [data])

  async function setStatus(lead: Lead, status: Lead['status']) {
    if (!sessionId) return
    try {
      await api.patch(`/api/sessions/${sessionId}/leads`, { id: lead.id, status })
      void mutate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal mengubah status')
    }
  }

  async function remove(lead: Lead) {
    if (!sessionId) return
    try {
      await api.delete(`/api/sessions/${sessionId}/leads?id=${encodeURIComponent(lead.id)}`)
      toast.success('Prospek dihapus')
      void mutate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal menghapus prospek')
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-28 pt-6 md:px-8 md:pb-12 md:pt-10">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#25D366]/25 bg-[#25D366]/10 px-3 py-1 text-[11px] text-[#4ade80]">
          <NotebookPen className="h-3 w-3" /> Prospek
        </div>
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
          Daftar <span className="gradient-text">Prospek &amp; Leads</span>
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Dicatat otomatis oleh AI Agent saat kamu perintahkan, misalnya{' '}
          <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[11px]">catat: Budi 081234567890 mau kaos L</code>.
          Ubah status, hapus, atau export ke CSV untuk follow-up.
        </p>
      </div>

      {/* Pilih sesi */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        {sessionsLoading && sessions.length === 0 && <Skeleton className="h-9 w-56" />}
        {sessions.map((s) => (
          <Button
            key={s.id}
            variant={sessionId === s.id ? 'subtle' : 'secondary'}
            size="sm"
            onClick={() => setSessionId(s.id)}
          >
            {s.name}
            {s.status === 'connected' ? ' · online' : ''}
          </Button>
        ))}
      </div>

      <Card className="mt-4 p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {(['all', 'new', 'contacted', 'done'] as const).map((key) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={cn(
                  'rounded-full border px-3 py-1 transition',
                  filter === key
                    ? 'border-[#25D366]/40 bg-[#25D366]/15 text-[#4ade80]'
                    : 'border-white/[0.08] text-muted-foreground hover:text-foreground',
                )}
              >
                {key === 'all' ? 'Semua' : STATUS[key as Lead['status']].label} ({counts[key]})
              </button>
            ))}
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => exportCsv(leads, session?.name ?? 'sesi')}
            disabled={leads.length === 0}
          >
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        </div>

        <div className="mt-4 space-y-2">
          {isLoading && leads.length === 0 && <Skeleton className="h-32 w-full" />}
          {!isLoading && leads.length === 0 && (
            <div className="rounded-xl border border-dashed border-white/[0.08] px-4 py-10 text-center text-sm text-muted-foreground">
              Belum ada prospek{filter !== 'all' ? ' dengan status ini' : ''}. Coba kirim perintah ke AI:{' '}
              <span className="text-foreground">“catat: …”</span>
            </div>
          )}
          {leads.map((lead) => (
            <div
              key={lead.id}
              className="flex flex-wrap items-start gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#25D366]/10 text-[#4ade80]">
                <UserRound className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn('rounded-full px-2 py-0.5 text-[10px]', STATUS[lead.status].cls)}>
                    {STATUS[lead.status].label}
                  </span>
                  {lead.phone && (
                    <a
                      href={`https://wa.me/${lead.phone}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-[#4ade80] hover:underline"
                    >
                      <Phone className="h-3 w-3" /> +{lead.phone}
                    </a>
                  )}
                  <span className="text-[10px] text-muted-foreground/70">{formatDateTime(lead.createdAt)}</span>
                  {lead.chatId && sessionId && (
                    <a
                      href={`/chat/${sessionId}?chat=${lead.chatId}`}
                      className="inline-flex items-center gap-1 text-[10px] text-sky-300 hover:underline"
                    >
                      <MessageCircle className="h-3 w-3" /> buka chat
                    </a>
                  )}
                </div>
                <p className="whitespace-pre-wrap text-[12px] leading-snug text-foreground/90">{lead.note}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <select
                  value={lead.status}
                  onChange={(event) => setStatus(lead, event.target.value as Lead['status'])}
                  className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-[11px] outline-none"
                  aria-label="Status prospek"
                >
                  <option value="new">Baru</option>
                  <option value="contacted">Sudah dihubungi</option>
                  <option value="done">Selesai</option>
                </select>
                <Button variant="ghost" size="icon" onClick={() => remove(lead)} aria-label="Hapus prospek">
                  <Trash2 className="h-4 w-4 text-red-300" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
