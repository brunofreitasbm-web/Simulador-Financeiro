import { NextResponse } from 'next/server'
import { z } from 'zod'
import { competenciaValida, lancamentosDoMes, lancar } from '@/lib/lancamento'
import { criarCliente } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ empresaId: string }> }

const Body = z.object({
  competencia: z.string().refine(competenciaValida, 'competência inválida (AAAA-MM)'),
  categoria: z.string().min(1).max(40),
  valor: z.number().positive().max(100_000_000),
  dataRef: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
  obs: z.string().max(300).nullish(),
  recorrente: z.boolean().optional(),
})

/** GET ?mes=AAAA-MM → resumo do mês (categorias, lançamentos, aviso do que o sistema já trouxe). */
export async function GET(req: Request, { params }: Ctx) {
  const { empresaId } = await params
  const mes = new URL(req.url).searchParams.get('mes')
  if (!competenciaValida(mes)) return NextResponse.json({ erro: 'mes inválido (AAAA-MM)' }, { status: 400 })
  try {
    return NextResponse.json(await lancamentosDoMes(await criarCliente(), empresaId, mes))
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : 'erro' }, { status: 400 })
  }
}

/** POST {competencia, categoria, valor, dataRef?, obs?, recorrente?} → resumo atualizado do mês. */
export async function POST(req: Request, { params }: Ctx) {
  const { empresaId } = await params
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ erro: p.error.issues.map((i) => i.message).join('; ') }, { status: 400 })
  try {
    return NextResponse.json(await lancar(await criarCliente(), empresaId, p.data.competencia, p.data))
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : 'erro' }, { status: 400 })
  }
}
