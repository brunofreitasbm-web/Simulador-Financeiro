import type { RealizadoMensal } from '@sf/engine'
import { ROTULO_CATEGORIA, rotuloCompetencia } from '@/lib/realizadoCatalogo'
import { brl } from '@/lib/lancamento'
import { Card } from '../ui'

/** Quebra por categoria dos custos lançados pelo operador (energia vs internet etc.), uma coluna por mês. */
export function DetalheLancamentos({ meses }: { meses: RealizadoMensal[] }) {
  const comLanc = meses.filter((m) => m.lancamentos)
  if (comLanc.length === 0) return null
  // categoria -> mês -> soma (uma categoria pertence a uma só coluna do realizado)
  const mapa = new Map<string, Map<string, number>>()
  for (const m of comLanc) {
    for (const col of Object.values(m.lancamentos!)) {
      for (const [cat, v] of Object.entries(col.categorias)) {
        if (!mapa.has(cat)) mapa.set(cat, new Map())
        mapa.get(cat)!.set(m.competencia, v)
      }
    }
  }
  const ordem = Object.keys(ROTULO_CATEGORIA)
  const cats = [...mapa.keys()].sort((a, b) => ordem.indexOf(a) - ordem.indexOf(b))
  return (
    <Card className="p-0">
      <div className="border-b border-line px-4 py-2.5">
        <h2 className="text-sm font-semibold">Custos lançados pelo operador, por categoria</h2>
        <p className="text-xs text-ink-soft">Estes valores já compõem as linhas acima (como &quot;manual&quot;). Aqui você vê de onde vem cada total.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="tabela num w-full text-sm">
          <thead>
            <tr>
              <th className="text-left font-medium">Categoria</th>
              {comLanc.map((m) => <th key={m.competencia} className="text-right font-medium">{rotuloCompetencia(m.competencia)}</th>)}
            </tr>
          </thead>
          <tbody>
            {cats.map((c) => (
              <tr key={c}>
                <td>{ROTULO_CATEGORIA[c] ?? c}</td>
                {comLanc.map((m) => { const v = mapa.get(c)?.get(m.competencia); return <td key={m.competencia} className="text-right">{v === undefined ? '—' : brl(v)}</td> })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
