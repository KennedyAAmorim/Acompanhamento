import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePainel } from '../../hooks/dados'
import { useMes } from '../../components/Layout'
import { CarregandoPagina, ErroCarregar, Vazio } from '../../components/ui'
import { FiltrosPainel } from '../painel/PainelEquipe'
import { IcRanking } from '../../components/Icones'
import { fmtBRL, fmtPct, fmtVar, iniciais } from '../../lib/formato'
import { rotuloMes } from '../../lib/datas'
import { type CriterioRanking, type LinhaRanking, ROTULO_CRITERIO, ordenarRanking } from '../../lib/metricas'

const CRITERIOS: CriterioRanking[] = ['faturamento', 'atingimento', 'evolucao', 'desempenho', 'gap']

function valorCriterio(l: LinhaRanking, c: CriterioRanking) {
  switch (c) {
    case 'faturamento': return fmtBRL(l.realizado)
    case 'atingimento': return fmtPct(l.atingimento)
    case 'evolucao': return fmtVar(l.evolucao)
    case 'gap': return fmtBRL(l.gap)
    case 'desempenho': return fmtPct(l.projecaoPct ?? l.atingimento)
  }
}

export function Ranking() {
  const { mes } = useMes()
  const nav = useNavigate()
  const [criterio, setCriterio] = useState<CriterioRanking>('atingimento')
  const [equipe, setEquipe] = useState('')
  const [categoria, setCategoria] = useState('')
  const [destaque, setDestaque] = useState('')
  const filtros = useMemo(() => ({ mes, equipeId: equipe || undefined, categoriaId: categoria || undefined }), [mes, equipe, categoria])
  const { painel: p, carregando, erro } = usePainel(filtros)

  const linhas = useMemo<LinhaRanking[]>(
    () =>
      (p?.vendedores ?? []).map((v) => ({
        id: v.perfil.id, nome: v.perfil.nome, meta: v.ind.meta, realizado: v.ind.realizado, atingimento: v.ind.atingimento, gap: v.ind.gap, projecaoPct: v.ind.projecaoPct, evolucao: v.evolucao,
      })),
    [p],
  )
  const ordem = useMemo(() => ordenarRanking(linhas, criterio), [linhas, criterio])

  if (carregando) return <CarregandoPagina />
  if (erro || !p) return <div className="page"><ErroCarregar erro={erro} /></div>
  const podio = ordem.slice(0, 3)

  return (
    <div className="page">
      <div className="cab-pagina">
        <div>
          <span className="eyebrow">{rotuloMes(p.mes)}</span>
          <h1>Ranking de vendedores</h1>
          <p className="sub">{ROTULO_CRITERIO[criterio]}{criterio === 'evolucao' && ' — vs. mesmo ponto do mês anterior'}{criterio === 'gap' && ' — quem mais precisa de apoio'}</p>
        </div>
      </div>
      <FiltrosPainel equipe={equipe} setEquipe={setEquipe} vendedor={destaque} setVendedor={setDestaque} categoria={categoria} setCategoria={setCategoria} />
      <div className="seg" role="group" aria-label="Critério do ranking">
        {CRITERIOS.map((c) => (
          <button key={c} aria-pressed={criterio === c} onClick={() => setCriterio(c)}>{ROTULO_CRITERIO[c].replace('Maior ', '').replace('Melhor ', '').replace(/^./, (x) => x.toUpperCase())}</button>
        ))}
      </div>

      {!ordem.length ? (
        <div className="card"><Vazio icone={<IcRanking />} titulo="Sem vendedores no filtro" /></div>
      ) : (
        <>
          <div className="grade g-3">
            {podio.map((l, i) => (
              <button key={l.id} className="card item" style={{ gridTemplateColumns: 'auto 1fr auto', padding: 16, borderRadius: 'var(--radius-l)' }} onClick={() => nav(`/performance/${l.id}`)}>
                <span className={`pos-rank p${i + 1}`}>{i + 1}º</span>
                <span style={{ minWidth: 0 }}>
                  <span className="t" style={{ display: 'block' }}>{l.nome}</span>
                  <span className="s" style={{ display: 'block' }}>{fmtBRL(l.realizado)} · {fmtPct(l.atingimento)} da meta</span>
                </span>
                <span className="v" style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem' }}>{valorCriterio(l, criterio)}</span>
              </button>
            ))}
          </div>
          <section className="card">
            <div className="lista">
              {ordem.map((l, i) => (
                <button key={l.id} className="item" onClick={() => nav(`/performance/${l.id}`)} style={l.id === destaque ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' } : undefined}>
                  <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <span className={`pos-rank${i < 3 ? ` p${i + 1}` : ''}`}>{i + 1}</span>
                    <span className="avatar">{iniciais(l.nome)}</span>
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <span className="t" style={{ display: 'block' }}>{l.nome}</span>
                    <span className="s" style={{ display: 'block' }}>
                      Realizado {fmtBRL(l.realizado)} · Ating. {fmtPct(l.atingimento)} · Gap {fmtBRL(l.gap)} · Evol. {fmtVar(l.evolucao)}
                    </span>
                  </span>
                  <span className="v">{valorCriterio(l, criterio)}</span>
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
