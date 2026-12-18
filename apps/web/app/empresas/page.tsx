import { ListaEmpresas, type EmpresaLinha } from '@/components/ListaEmpresas'
import { criarCliente } from '@/lib/supabase/server'
import { contarMesesRealizado, listarEmpresas, listarFontes, listarRealizado, listarSincronizacoes } from '@/lib/db/repo'
import { lancamentosDoMes, listarEmpresasLancamento } from '@/lib/lancamento'
import { PainelPendencias } from '@/components/PainelPendencias'
import { competenciaAtual } from '@/lib/realizadoCatalogo'
import { ultimosResumos } from '@/lib/realizadoResumo'

export const dynamic = 'force-dynamic'

/** Início: cada empresa com o estado da alimentação e um clique até o Realizado. */
export default async function EmpresasPage() {
  const sb = await criarCliente()
  const [base, lancamento] = await Promise.all([listarEmpresas(sb), listarEmpresasLancamento(sb)])
  const pendentes = new Map(lancamento.filter((l) => l.pendente && l.temOperador).map((l) => [l.id, l]))
  // lembrete escala ao gestor a partir do dia 15 (America/Belem)
  const atrasado = new Date(Date.now() - 3 * 3600 * 1000).getUTCDate() >= 15
  const empresas: EmpresaLinha[] = await Promise.all(base.map(async (e) => {
    const [nMeses, fontes, sinc, meses] = await Promise.all([contarMesesRealizado(sb, e.id), listarFontes(sb, e.id), listarSincronizacoes(sb, e.id, 1), listarRealizado(sb, e.id, { ate: competenciaAtual(), meses: 3 })])
    return { ...e, nMeses, resumo: ultimosResumos(meses).atual, fontes: [...new Set(fontes.filter((f) => f.ativo).map((f) => f.tipo))], lancamentoPendente: pendentes.has(e.id) ? { mes: competenciaAtual(-1), atrasado } : null, ultima: sinc[0] ? { status: sinc[0].status, em: sinc[0].iniciadoEm } : null }
  }))
  const mes = competenciaAtual(-1)
  const painel = await Promise.all(lancamento.map(async (l) => {
    const d = await lancamentosDoMes(sb, l.id, mes)
    return { id: l.id, nome: l.nome, descricao: l.descricaoOperacao, temOperador: l.temOperador, nCategorias: d.categorias.filter((c) => !c.somenteLeitura).length, nLancadas: d.categorias.filter((c) => !c.somenteLeitura && c.n > 0).length, total: d.categorias.filter((c) => !c.somenteLeitura).reduce((t, c) => t + c.total, 0), fechado: d.fechado }
  }))
  return (
    <div className="space-y-5">
      <PainelPendencias mes={mes} linhas={painel} />
      <ListaEmpresas empresas={empresas} />
    </div>
  )
}
