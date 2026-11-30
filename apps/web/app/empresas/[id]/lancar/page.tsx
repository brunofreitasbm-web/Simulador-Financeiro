import Link from 'next/link'
import { notFound } from 'next/navigation'
import { LancarMes } from '@/components/lancar/LancarMes'
import { competenciaValida, lancamentosDoMes } from '@/lib/lancamento'
import { competenciaAtual, rotuloCompetencia } from '@/lib/realizadoCatalogo'
import { obterEmpresa } from '@/lib/db/repo'
import { criarCliente } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

const deslocar = (c: string, delta: number) => {
  const idx = Number(c.slice(0, 4)) * 12 + Number(c.slice(5, 7)) - 1 + delta
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`
}

/**
 * Lançamento de despesas pelo gestor (Bruno e Isabela). Usa o mesmo componente, as mesmas rotas e as mesmas RPCs
 * da plataforma do operador (/lancar): o que é lançado aqui aparece lá e vice-versa, e ambos alimentam o Realizado.
 */
export default async function LancarGestor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mes?: string }> }) {
  const { id } = await params
  const { mes: mesParam } = await searchParams
  const sb = await criarCliente()
  const empresa = await obterEmpresa(sb, id)
  if (!empresa) notFound()
  const atual = competenciaAtual(0)
  const mes = competenciaValida(mesParam) && mesParam <= atual ? mesParam : competenciaAtual(-1)
  const dados = await lancamentosDoMes(sb, id, mes)
  const anterior = deslocar(mes, -1)
  const proximo = deslocar(mes, 1)
  const botao = 'grid h-10 w-10 place-items-center rounded-lg border border-line bg-card hover:bg-paper'
  const seta = (d: string) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden><path d={d} /></svg>

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="border-b border-line pb-4">
        <h1 className="text-xl font-bold text-ink">Lançar despesas</h1>
        <p className="mt-1 text-xs text-ink-soft">
          {empresa.nomeFantasia || empresa.razaoSocial}{empresa.descricaoOperacao ? ` · ${empresa.descricaoOperacao}` : ''}.
          Mesma plataforma do operador: o que você lança aqui aparece na tela dele e alimenta o Realizado.
        </p>
      </div>

      <nav aria-label="Mês dos lançamentos" className="flex items-center justify-between gap-3">
        <Link href={`/empresas/${id}/lancar?mes=${anterior}`} className={botao} aria-label={`Mês anterior, ${rotuloCompetencia(anterior)}`}>{seta('M15 6l-6 6 6 6')}</Link>
        <div className="text-center">
          <div className="text-lg font-semibold">{rotuloCompetencia(mes)}</div>
          <div className="text-xs text-ink-soft">{mes === competenciaAtual(-1) ? 'mês anterior' : mes === atual ? 'mês atual' : ' '}</div>
        </div>
        {proximo <= atual
          ? <Link href={`/empresas/${id}/lancar?mes=${proximo}`} className={botao} aria-label={`Próximo mês, ${rotuloCompetencia(proximo)}`}>{seta('M9 6l6 6-6 6')}</Link>
          : <span className={`${botao} opacity-40`} aria-hidden>{seta('M9 6l6 6-6 6')}</span>}
      </nav>

      <LancarMes key={`${id}-${mes}`} empresaId={id} competencia={mes} rotuloMes={rotuloCompetencia(mes)} inicial={dados} />
    </div>
  )
}
