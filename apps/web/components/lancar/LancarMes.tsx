'use client'
import { useMemo, useRef, useState } from 'react'
import { ROTULO_CATEGORIA, ROTULO_FONTE } from '@/lib/realizadoCatalogo'
import { brl, type CategoriaMes, type MesLancamento } from '@/lib/lancamento'

/** Aceita "1.240,50", "1240,50" e "1240.50"; ponto seguido de 3 dígitos é milhar. Devolve null se inválido ou ≤ 0. */
export function parseValor(s: string): number | null {
  let t = s.trim().replace(/\s|R\$/g, '')
  if (!t) return null
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  const n = Number(t)
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null
}

const Svg = ({ d, className = 'h-5 w-5' }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    <path d={d} />
  </svg>
)
const ICONE = { baixo: 'M6 9l6 6 6-6', cima: 'M18 15l-6-6-6 6', ok: 'M5 13l4 4L19 7', lixo: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3', alerta: 'M12 9v4m0 4h.01M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z' }

const dataCurta = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

interface Props { empresaId: string; competencia: string; rotuloMes: string; inicial: MesLancamento }

/** Lista de categorias do mês. Tocar numa linha abre o formulário ali mesmo (sem modal); salvar atualiza o resumo. */
export function LancarMes({ empresaId, competencia, rotuloMes, inicial }: Props) {
  const [mes, setMes] = useState(inicial)
  const [aberta, setAberta] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ tom: 'ok' | 'erro'; texto: string } | null>(null)
  const [removendo, setRemovendo] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [valor, setValor] = useState('')
  const [dataRef, setDataRef] = useState('')
  const [obs, setObs] = useState('')
  const [recorrente, setRecorrente] = useState(false)
  const campoValor = useRef<HTMLInputElement>(null)

  const grupos = useMemo(() => {
    const m = new Map<string, CategoriaMes[]>()
    for (const c of mes.categorias) m.set(c.grupo, [...(m.get(c.grupo) ?? []), c])
    return [...m.entries()]
  }, [mes.categorias])
  const rotulo = (slug: string) => mes.categorias.find((c) => c.slug === slug)?.rotulo ?? ROTULO_CATEGORIA[slug] ?? slug
  const editaveis = mes.categorias.filter((c) => !c.somenteLeitura)
  const total = editaveis.reduce((s, c) => s + c.total, 0)
  const nPendentes = editaveis.filter((c) => c.n === 0).length
  const num = parseValor(valor)
  const dezembro = competencia.endsWith('-12')

  function abrir(slug: string) {
    setAviso(null); setRemovendo(null)
    if (aberta === slug) return setAberta(null)
    setAberta(slug); setValor(''); setDataRef(''); setObs(''); setRecorrente(false)
    setTimeout(() => campoValor.current?.focus(), 50)
  }

  async function chamar(url: string, init: RequestInit): Promise<MesLancamento> {
    const res = await fetch(url, { ...init, headers: { 'content-type': 'application/json' } })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(j.erro ?? `Falha (${res.status})`)
    return j as MesLancamento
  }

  async function salvar(c: CategoriaMes) {
    if (num === null) return
    setSalvando(true); setAviso(null)
    try {
      const novo = await chamar(`/api/lancar/${empresaId}`, {
        method: 'POST',
        body: JSON.stringify({ competencia, categoria: c.slug, valor: num, dataRef: dataRef || null, obs: obs.trim() || null, recorrente: recorrente && !dezembro }),
      })
      setMes(novo); setAberta(null)
      const r = novo.recorrencia
      const pulados = r ? r.puladosExistentes + r.puladosFechados : 0
      setAviso({ tom: 'ok', texto: r
        ? `${c.rotulo}: ${brl(num)} lançado em ${rotuloMes} e em mais ${r.criados} ${r.criados === 1 ? 'mês' : 'meses'} até dezembro${pulados ? ` (${pulados} ${pulados === 1 ? 'mês pulado' : 'meses pulados'}: já tinha lançamento ou estava fechado)` : ''}.`
        : `${c.rotulo}: ${brl(num)} lançado em ${rotuloMes}.` })
    } catch (e) {
      setAviso({ tom: 'erro', texto: e instanceof Error ? e.message : 'Não foi possível salvar. Tente de novo.' })
    } finally { setSalvando(false) }
  }

  async function remover(id: string) {
    setSalvando(true); setAviso(null)
    try {
      setMes(await chamar(`/api/lancar/item/${id}`, { method: 'DELETE' }))
      setAviso({ tom: 'ok', texto: 'Lançamento removido.' })
    } catch (e) {
      setAviso({ tom: 'erro', texto: e instanceof Error ? e.message : 'Não foi possível remover.' })
    } finally { setSalvando(false); setRemovendo(null) }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-baseline justify-between gap-3 rounded-lg bg-brand-soft px-4 py-3">
        <div>
          <div className="text-sm text-ink-soft">Total lançado em {rotuloMes}</div>
          <div className="num text-2xl font-semibold text-brand-dark">{brl(total)}</div>
        </div>
        <div className="text-right text-sm text-ink-soft">{nPendentes === 0 ? 'Tudo lançado' : `${nPendentes} sem lançamento`}</div>
      </div>

      <div aria-live="polite" className="min-h-0">
        {aviso && (
          <p role={aviso.tom === 'erro' ? 'alert' : 'status'}
             className={`flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm ${aviso.tom === 'erro' ? 'border-bad/40 bg-bad-soft text-ink' : 'border-ok/40 bg-ok-soft text-ink'}`}>
            <Svg d={aviso.tom === 'erro' ? ICONE.alerta : ICONE.ok} className={`mt-0.5 h-4 w-4 shrink-0 ${aviso.tom === 'erro' ? 'text-bad' : 'text-ok'}`} />
            {aviso.texto}
          </p>
        )}
        {mes.fechado && (
          <p role="status" className="flex items-start gap-2 rounded-md border border-warn/40 bg-warn-soft px-3 py-2.5 text-sm text-ink">
            <Svg d={ICONE.alerta} className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
            Este mês foi fechado pelo gestor. Para lançar ou corrigir, peça para reabrir.
          </p>
        )}
      </div>

      {grupos.map(([grupo, cats]) => (
        <section key={grupo} aria-label={grupo}>
          <h2 className="mb-1.5 px-1 text-sm font-semibold text-ink-soft">{grupo}</h2>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
            {cats.map((c) => {
              if (c.somenteLeitura) return (
                <li key={c.slug} className="flex min-h-14 items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{c.rotulo}</span>
                    <span className="block text-sm text-ink-soft">
                      {c.n > 0 ? `Lançado à mão neste mês (no lugar do RH${c.sistema ? `: ${brl(c.sistema.valor)}` : ''})` : 'Vem do sistema de RH'}
                    </span>
                  </span>
                  {c.n > 0 ? <span className="num font-semibold">{brl(c.total)}</span>
                    : c.sistema ? <span className="num font-semibold">{brl(c.sistema.valor)}</span>
                    : <span className="text-sm text-ink-soft">sem dados do RH</span>}
                </li>
              )
              const ativa = aberta === c.slug
              return (
                <li key={c.slug}>
                  <button
                    type="button" onClick={() => abrir(c.slug)} disabled={mes.fechado}
                    aria-expanded={ativa} aria-controls={`form-${c.slug}`}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-paper disabled:opacity-60"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{c.rotulo}</span>
                      <span className="block text-sm text-ink-soft">{c.n === 0 ? 'Nada lançado' : `${c.n} lançamento${c.n > 1 ? 's' : ''}`}</span>
                    </span>
                    {c.n > 0 ? <span className="num font-semibold">{brl(c.total)}</span> : <span className="rounded-full bg-warn-soft px-2.5 py-1 text-xs font-medium text-ink">pendente</span>}
                    <Svg d={ativa ? ICONE.cima : ICONE.baixo} className="h-5 w-5 shrink-0 text-ink-soft" />
                  </button>

                  {ativa && (
                    <form
                      id={`form-${c.slug}`} className="space-y-3 border-t border-line bg-paper px-4 py-4"
                      onSubmit={(e) => { e.preventDefault(); void salvar(c) }}
                    >
                      {c.sistema && (
                        <p className="flex items-start gap-2 rounded-md border border-warn/40 bg-warn-soft px-3 py-2 text-sm text-ink">
                          <Svg d={ICONE.alerta} className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
                          <span>
                            O sistema trouxe <b className="num">{brl(c.sistema.valor)}</b> ({ROTULO_FONTE[c.sistema.fonte] ?? c.sistema.fonte}) para este grupo de custos.
                            Seus lançamentos passam a valer no lugar desse valor.
                          </span>
                        </p>
                      )}
                      <div className="space-y-1.5">
                        <label htmlFor={`v-${c.slug}`} className="text-sm font-medium">Valor da conta</label>
                        <div className="flex min-h-12 items-center rounded-lg border border-line bg-white focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/30">
                          <span className="pl-3 text-ink-soft">R$</span>
                          <input
                            id={`v-${c.slug}`} ref={campoValor} inputMode="decimal" autoComplete="off" placeholder="0,00"
                            value={valor} onChange={(e) => setValor(e.target.value)}
                            className="num min-w-0 flex-1 bg-transparent px-2 py-2 text-right text-xl focus-visible:outline-none"
                          />
                        </div>
                        <p className="num min-h-5 text-right text-sm text-ink-soft" aria-live="polite">
                          {valor.trim() === '' ? '' : num === null ? 'Valor inválido' : `= ${brl(num)}`}
                        </p>
                      </div>
                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <label htmlFor={`d-${c.slug}`} className="text-sm font-medium">Data da conta <span className="font-normal text-ink-soft">(opcional)</span></label>
                          <input id={`d-${c.slug}`} type="date" value={dataRef} onChange={(e) => setDataRef(e.target.value)}
                                 className="min-h-12 w-full rounded-lg border border-line bg-white px-3 focus-visible:outline-none focus:border-brand focus:ring-2 focus:ring-brand/30" />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor={`o-${c.slug}`} className="text-sm font-medium">Observação <span className="font-normal text-ink-soft">(opcional)</span></label>
                          <input id={`o-${c.slug}`} value={obs} maxLength={300} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: fatura de outubro"
                                 className="min-h-12 w-full rounded-lg border border-line bg-white px-3 focus-visible:outline-none focus:border-brand focus:ring-2 focus:ring-brand/30" />
                        </div>
                      </div>
                      {!dezembro && (
                        <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-line bg-white px-3">
                          <input type="checkbox" checked={recorrente} onChange={(e) => setRecorrente(e.target.checked)} className="h-5 w-5 accent-brand" />
                          <span className="text-sm">
                            <span className="font-medium">Despesa recorrente</span>
                            <span className="block text-ink-soft">Repete este valor até dezembro (meses que já têm lançamento são pulados)</span>
                          </span>
                        </label>
                      )}
                      <button
                        type="submit" disabled={num === null || salvando}
                        className="min-h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {salvando ? 'Salvando…' : `Lançar em ${c.rotulo.toLowerCase()}`}
                      </button>
                    </form>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}

      <section aria-label="Lançamentos do mês">
        <h2 className="mb-1.5 px-1 text-sm font-semibold text-ink-soft">Lançamentos de {rotuloMes}</h2>
        {mes.itens.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-soft">
            Nada lançado ainda. Toque numa categoria acima para começar.
          </p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
            {mes.itens.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{rotulo(i.categoria)}</div>
                  <div className="truncate text-sm text-ink-soft">
                    {[i.data_ref ? `conta de ${dataCurta(i.data_ref)}` : null, i.obs].filter(Boolean).join(' · ') || 'sem observação'}
                  </div>
                </div>
                <span className="num font-semibold">{brl(i.valor)}</span>
                {!mes.fechado && (removendo === i.id ? (
                  <button type="button" onClick={() => void remover(i.id)} disabled={salvando}
                          className="min-h-11 rounded-md bg-bad px-3 text-sm font-semibold text-white">Remover</button>
                ) : (
                  <button type="button" onClick={() => setRemovendo(i.id)} aria-label={`Remover lançamento de ${rotulo(i.categoria)}`}
                          className="grid min-h-11 min-w-11 place-items-center rounded-md text-ink-soft hover:bg-paper hover:text-bad">
                    <Svg d={ICONE.lixo} />
                  </button>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
