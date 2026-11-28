import Link from 'next/link'
import { redirect } from 'next/navigation'
import { AtivarLembretes } from '@/components/lancar/AtivarLembretes'
import { formatarCnpj, listarEmpresasLancamento } from '@/lib/lancamento'
import { competenciaAtual, rotuloCompetencia } from '@/lib/realizadoCatalogo'
import { criarCliente } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

/** Passo 1: escolher a operação. Com uma só operação atribuída, abre direto nela. */
export default async function Lancar() {
  const empresas = await listarEmpresasLancamento(await criarCliente())
  if (empresas.length === 1) redirect(`/lancar/${empresas[0].id}`)
  const mesAnterior = rotuloCompetencia(competenciaAtual(-1))

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Onde você vai lançar?</h1>
        <p className="mt-1 text-sm text-ink-soft">Escolha a operação. Os custos de {mesAnterior} já podem ser lançados.</p>
      </div>
      {empresas.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-soft">
          Nenhuma operação liberada para o seu acesso. Peça ao gestor para atribuir.
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
          {empresas.map((e) => (
            <li key={e.id}>
              <Link href={`/lancar/${e.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-paper">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{e.nome}</span>
                  {e.descricaoOperacao && <span className="block text-sm text-ink">{e.descricaoOperacao}</span>}
                  <span className="num block text-xs text-ink-soft">{e.cnpj ? formatarCnpj(e.cnpj) : 'sem CNPJ'}</span>
                </span>
                {e.pendente && <span className="shrink-0 rounded-full bg-warn-soft px-2.5 py-1 text-xs font-medium text-ink">pendente</span>}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 shrink-0 text-ink-soft" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <AtivarLembretes />
    </div>
  )
}
