import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AtivarLembretes } from '@/components/lancar/AtivarLembretes'
import { LancarMes } from '@/components/lancar/LancarMes'
import { competenciaValida, formatarCnpj, lancamentosDoMes, listarEmpresasLancamento } from '@/lib/lancamento'
import { competenciaAtual, rotuloCompetencia } from '@/lib/realizadoCatalogo'
import { criarCliente } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

const deslocar = (c: string, delta: number) => {
  const idx = Number(c.slice(0, 4)) * 12 + Number(c.slice(5, 7)) - 1 + delta
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`
}

/** Passos 2 e 3: mês (padrão = mês anterior) e categorias da operação. */
export default async function LancarEmpresa({ params, searchParams }: { params: Promise<{ empresaId: string }>; searchParams: Promise<{ mes?: string }> }) {
  const { empresaId } = await params
  const { mes: mesParam } = await searchParams
  const atual = competenciaAtual(0)
  const mes = competenciaValida(mesParam) && mesParam <= atual ? mesParam : competenciaAtual(-1)
  const sb = await criarCliente()
  const empresas = await listarEmpresasLancamento(sb)
  const empresa = empresas.find((e) => e.id === empresaId)
  if (!empresa) notFound()
  const dados = await lancamentosDoMes(sb, empresaId, mes)
  const anterior = deslocar(mes, -1)
  const proximo = deslocar(mes, 1)
  const botao = 'grid min-h-11 min-w-11 place-items-center rounded-lg border border-line bg-card hover:bg-paper'
  const seta = (d: string) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden><path d={d} /></svg>

  return (
    <div className="space-y-5">
      <div>
        {empresas.length > 1 && <Link href="/lancar" className="inline-flex min-h-11 items-center text-sm text-brand-dark hover:underline">Trocar de operação</Link>}
        <h1 className="text-2xl font-semibold">{empresa.nome}</h1>
        {empresa.descricaoOperacao && <p className="text-ink">{empresa.descricaoOperacao}</p>}
        <p className="num text-sm text-ink-soft">{empresa.cnpj ? `CNPJ ${formatarCnpj(empresa.cnpj)}` : 'sem CNPJ'}</p>
      </div>

      <nav aria-label="Mês dos lançamentos" className="flex items-center justify-between gap-3">
        <Link href={`/lancar/${empresaId}?mes=${anterior}`} className={botao} aria-label={`Mês anterior, ${rotuloCompetencia(anterior)}`}>{seta('M15 6l-6 6 6 6')}</Link>
        <div className="text-center">
          <div className="text-lg font-semibold">{rotuloCompetencia(mes)}</div>
          <div className="text-xs text-ink-soft">{mes === competenciaAtual(-1) ? 'mês anterior' : mes === atual ? 'mês atual' : ' '}</div>
        </div>
        {proximo <= atual
          ? <Link href={`/lancar/${empresaId}?mes=${proximo}`} className={botao} aria-label={`Próximo mês, ${rotuloCompetencia(proximo)}`}>{seta('M9 6l6 6-6 6')}</Link>
          : <span className={`${botao} opacity-40`} aria-hidden>{seta('M9 6l6 6-6 6')}</span>}
      </nav>

      <LancarMes key={`${empresaId}-${mes}`} empresaId={empresaId} competencia={mes} rotuloMes={rotuloCompetencia(mes)} inicial={dados} />
      <AtivarLembretes />
    </div>
  )
}
