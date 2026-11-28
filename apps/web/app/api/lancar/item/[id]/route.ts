import { NextResponse } from 'next/server'
import { removerLancamento } from '@/lib/lancamento'
import { criarCliente } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

/** DELETE → desfaz o lançamento (soft delete) e devolve o resumo atualizado do mês. */
export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ erro: 'id inválido' }, { status: 400 })
  try {
    return NextResponse.json(await removerLancamento(await criarCliente(), id))
  } catch (e) {
    return NextResponse.json({ erro: e instanceof Error ? e.message : 'erro' }, { status: 400 })
  }
}
