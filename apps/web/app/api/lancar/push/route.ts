import { NextResponse } from 'next/server'
import { z } from 'zod'
import { criarCliente } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

const Body = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
})

/** POST: registra a inscrição de push deste aparelho (PushSubscription.toJSON()). */
export async function POST(req: Request) {
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ erro: 'inscrição inválida' }, { status: 400 })
  const sb = await criarCliente()
  const { error } = await sb.from('sim_push_inscricao').upsert(
    { endpoint: p.data.endpoint, p256dh: p.data.keys.p256dh, auth: p.data.keys.auth, user_agent: req.headers.get('user-agent')?.slice(0, 300) ?? null },
    { onConflict: 'endpoint' },
  )
  if (error) return NextResponse.json({ erro: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}

/** DELETE ?endpoint=… → remove a inscrição deste aparelho. */
export async function DELETE(req: Request) {
  const endpoint = new URL(req.url).searchParams.get('endpoint')
  if (!endpoint) return NextResponse.json({ erro: 'endpoint ausente' }, { status: 400 })
  const sb = await criarCliente()
  const { error } = await sb.from('sim_push_inscricao').delete().eq('endpoint', endpoint)
  if (error) return NextResponse.json({ erro: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}
