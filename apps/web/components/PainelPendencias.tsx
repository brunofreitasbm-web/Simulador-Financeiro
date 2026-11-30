import Link from 'next/link'
import { brl } from '@/lib/lancamento'
import { rotuloCompetencia } from '@/lib/realizadoCatalogo'
import { Badge, Card } from './ui'

export interface LinhaPendencia {
  id: string; nome: string; descricao: string | null; temOperador: boolean
  nCategorias: number; nLancadas: number; total: number; fechado: boolean
}

/** Quem já lançou os custos do mês anterior, por operação. Nem toda operação usa todas as categorias, então mostra X de Y em vez de "completo". */
export function PainelPendencias({ mes, linhas }: { mes: string; linhas: LinhaPendencia[] }) {
  if (linhas.length === 0) return null
  const semNada = linhas.filter((l) => l.nLancadas === 0 && !l.fechado).length
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">Lançamento de despesas · {rotuloCompetencia(mes)}</h2>
        <span className="text-xs text-ink-soft">{semNada === 0 ? 'Todas as operações têm lançamento' : `${semNada} operação(ões) sem nenhum lançamento`}</span>
      </div>
      <ul className="mt-3 divide-y divide-line">
        {linhas.map((l) => (
          <li key={l.id}>
            <Link href={`/empresas/${l.id}/lancar?mes=${mes}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 hover:bg-paper">
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{l.nome}{l.descricao ? <span className="font-normal text-ink-soft"> · {l.descricao}</span> : null}</span>
              <span className="num text-xs text-ink-soft">{l.nLancadas} de {l.nCategorias} categorias</span>
              <span className="num w-28 text-right text-sm">{l.nLancadas ? brl(l.total) : '—'}</span>
              <span className="flex w-44 justify-end gap-1.5">
                {!l.temOperador && <Badge tone="neutral">sem operador</Badge>}
                {l.fechado ? <Badge tone="ok">mês fechado</Badge> : l.nLancadas === 0 ? <Badge tone="warn">pendente</Badge> : <Badge tone="info">em andamento</Badge>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}
