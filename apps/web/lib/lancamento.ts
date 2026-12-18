import type { Cliente } from './supabase/server'

/** Lançamento de custos pelo operador: wrappers das RPCs sim_* (o RLS e o papel operador são aplicados no banco). */
type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

export interface CategoriaMes {
  slug: string; rotulo: string; grupo: string; coluna: string
  /** Valor vem de outro sistema (ex.: Pessoal ← RH): a tela só mostra, não aceita lançamento. */
  somenteLeitura: boolean
  total: number; n: number
  /** Valor que o sistema (sync) trouxe para a mesma coluna e que o lançamento passa a substituir. */
  sistema: { valor: number; fonte: string } | null
}
export interface ItemLancamento { id: string; categoria: string; valor: number; data_ref: string | null; obs: string | null; created_at: string }
export interface Recorrencia { criados: number; puladosExistentes: number; puladosFechados: number }
export interface MesLancamento { fechado: boolean; categorias: CategoriaMes[]; itens: ItemLancamento[]; recorrencia?: Recorrencia }
export interface EmpresaLancamento { id: string; nome: string; cnpj: string | null; descricaoOperacao: string | null; pendente: boolean; temOperador: boolean }

function ok(r: { data: unknown; error: { message: string } | null }): any { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (r.error) throw new Error(r.error.message)
  return r.data
}

const num = (v: unknown) => Number(v ?? 0)
function mapMes(j: Row): MesLancamento {
  return {
    fechado: !!j.fechado,
    recorrencia: j.recorrencia ?? undefined,
    categorias: (j.categorias as Row[]).map((c) => ({
      slug: c.slug, rotulo: c.rotulo, grupo: c.grupo, coluna: c.coluna, somenteLeitura: !!c.somente_leitura, total: num(c.total), n: num(c.n),
      sistema: c.sistema ? { valor: num(c.sistema.valor), fonte: String(c.sistema.fonte) } : null,
    })),
    itens: (j.itens as Row[]).map((i) => ({ id: i.id, categoria: i.categoria, valor: num(i.valor), data_ref: i.data_ref, obs: i.obs, created_at: i.created_at })),
  }
}

export async function listarEmpresasLancamento(sb: Cliente): Promise<EmpresaLancamento[]> {
  const rows = ok(await sb.rpc('sim_empresas_lancamento')) as Row[]
  return rows.map((r) => ({ id: r.id, nome: r.nome, cnpj: r.cnpj, descricaoOperacao: r.descricao_operacao, pendente: !!r.pendente, temOperador: !!r.tem_operador }))
}

export async function lancamentosDoMes(sb: Cliente, empresaId: string, competencia: string): Promise<MesLancamento> {
  return mapMes(ok(await sb.rpc('sim_lancamentos_mes', { p_empresa_id: empresaId, p_competencia: `${competencia}-01` })))
}

export async function lancar(
  sb: Cliente, empresaId: string, competencia: string,
  i: { categoria: string; valor: number; dataRef?: string | null; obs?: string | null; recorrente?: boolean },
): Promise<MesLancamento> {
  return mapMes(ok(await sb.rpc(i.recorrente ? 'sim_lancar_recorrente' : 'sim_lancar', {
    p_empresa_id: empresaId, p_competencia: `${competencia}-01`, p_categoria: i.categoria, p_valor: i.valor,
    p_data_ref: i.dataRef || null, p_obs: i.obs || null,
  })))
}

export async function removerLancamento(sb: Cliente, id: string): Promise<MesLancamento> {
  return mapMes(ok(await sb.rpc('sim_remover_lancamento', { p_id: id })))
}

export function formatarCnpj(c: string | null | undefined): string {
  const d = (c ?? '').replace(/\D/g, '')
  return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : c ?? ''
}

export const brl = (n: number, casas = 2) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: casas, maximumFractionDigits: casas })

export const competenciaValida = (c: string | null | undefined): c is string => /^\d{4}-(0[1-9]|1[0-2])$/.test(c ?? '')
