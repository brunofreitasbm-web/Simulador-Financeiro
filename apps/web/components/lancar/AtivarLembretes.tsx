'use client'
import { useEffect, useState } from 'react'

type Estado = 'carregando' | 'indisponivel' | 'instalar-ios' | 'pronto' | 'ativo' | 'negado'

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY

function chaveParaBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** Ativa o lembrete mensal por push neste aparelho. No iPhone só funciona com o app na Tela de Início. */
export function AtivarLembretes() {
  const [estado, setEstado] = useState<Estado>('carregando')
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
      const instalado = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
      if (!VAPID || !('serviceWorker' in navigator)) return setEstado('indisponivel')
      if (ios && !instalado) return setEstado('instalar-ios')
      if (!('PushManager' in window) || !('Notification' in window)) return setEstado('indisponivel')
      if (Notification.permission === 'denied') return setEstado('negado')
      try {
        const reg = await navigator.serviceWorker.register('/sw.js')
        const sub = await reg.pushManager.getSubscription()
        setEstado(sub && Notification.permission === 'granted' ? 'ativo' : 'pronto')
      } catch { setEstado('indisponivel') }
    })()
  }, [])

  async function ativar() {
    setErro(null)
    try {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') return setEstado('negado')
      const reg = await navigator.serviceWorker.ready
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(VAPID!) }))
      const res = await fetch('/api/lancar/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sub.toJSON()) })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).erro ?? `Falha (${res.status})`)
      setEstado('ativo')
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível ativar os lembretes.') }
  }

  async function desativar() {
    setErro(null)
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) {
        await fetch(`/api/lancar/push?endpoint=${encodeURIComponent(sub.endpoint)}`, { method: 'DELETE' })
        await sub.unsubscribe()
      }
      setEstado('pronto')
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível desativar.') }
  }

  if (estado === 'carregando' || estado === 'indisponivel') return null
  return (
    <div className="rounded-xl border border-line bg-card px-4 py-3 text-sm">
      {estado === 'instalar-ios' && (
        <p>Para receber o lembrete mensal no iPhone, toque em <b>Compartilhar</b>, depois em <b>Adicionar à Tela de Início</b>, e abra o app por lá.</p>
      )}
      {estado === 'negado' && <p>As notificações estão bloqueadas neste aparelho. Libere nas configurações do navegador para receber o lembrete mensal.</p>}
      {estado === 'pronto' && (
        <div className="flex items-center justify-between gap-3">
          <p>Receba um aviso quando for hora de lançar os custos do mês.</p>
          <button type="button" onClick={() => void ativar()} className="min-h-11 shrink-0 rounded-lg bg-brand px-4 font-semibold text-white hover:bg-brand-dark">Ativar lembretes</button>
        </div>
      )}
      {estado === 'ativo' && (
        <div className="flex items-center justify-between gap-3">
          <p>Lembretes ativos neste aparelho. Você será avisado nos dias 8, 12 e 15 se faltar lançamento.</p>
          <button type="button" onClick={() => void desativar()} className="min-h-11 shrink-0 rounded-lg border border-line px-3 text-ink-soft hover:bg-paper">Desativar</button>
        </div>
      )}
      {erro && <p role="alert" className="mt-2 text-bad">{erro}</p>}
    </div>
  )
}
