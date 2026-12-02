import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { usePainel, usePerfis, useCategorias } from '../../hooks/dados'
import { SeletorMes, useMes } from '../../components/Layout'
import { Anel, BadgeSituacao, CarregandoPagina, ErroCarregar, Kpi, Vazio, corSituacao } from '../../components/ui'
import { GraficoAcumulado, GraficoDiario, GraficoMensal } from '../../components/Graficos'
import { IcMais, IcRegistros, IcVoltar } from '../../components/Icones'
import { useAuth } from '../../auth/AuthProvider'
import { useNovoRegistro } from '../registros/NovoRegistro'
import { ListaRegistros } from '../registros/Registros'
import { TabelaSemanas, TabelaVendedores, FiltrosPainel } from './PainelEquipe'
import { api } from '../../services/api'
import { fmtBRL, fmtCompacto, fmtPct, fmtVar, iniciais } from '../../lib/formato'
import { fimDoMes, relativo, rotuloMes, rotuloMesCurto } from '../../lib/datas'
import { situacao } from '../../lib/metricas'

/** Dashboard de uma pessoa. Usado pelo vendedor (o próprio) e pelo admin (/performance/:id). */
export function PainelIndividual({ vendedorId }: { vendedorId: string }) {
  const { mes } = useMes()
  const { isAdmin, perfil } = useAuth()
  const nav = useNavigate()
  const novo = useNovoRegistro()
  const [categoria, setCategoria] = useState('')
  const filtros = useMemo(() => ({ mes, vendedorId, categoriaId: categoria || undefined }), [mes, vendedorId, categoria])
  const { painel: p, carregando, erro } = usePainel(filtros)
  const ultimos = useQuery({
    queryKey: ['registros', 'ultimos', vendedorId, mes],
    queryFn: () => api.registros({ de: mes, ate: fimDoMes(mes), vendedorId, limite: 8 }),
  })
  const categorias = useCategorias()

  if (carregando) return <CarregandoPagina />
  if (erro || !p) return <div className="page"><ErroCarregar erro={erro} /></div>
  const v = p.vendedores[0]
  if (!v) return <div className="page"><Vazio titulo="Vendedor não encontrado" acao={<Link className="btn" to="/performance">Voltar</Link>} /></div>
  const i = v.ind
  const sit = situacao(i)
  const proprio = v.perfil.id === perfil?.id

  return (
    <div className="page">
      <div className="cab-pagina">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {isAdmin && (
            <button className="btn icone peq" onClick={() => nav(-1)} aria-label="Voltar"><IcVoltar /></button>
          )}
          <span className="avatar g">{iniciais(v.perfil.nome)}</span>
          <div>
            <span className="eyebrow">{proprio ? 'Meu desempenho' : 'Performance individual'} · {rotuloMes(p.mes)}</span>
            <h1>{proprio ? `Olá, ${v.perfil.nome.split(' ')[0]}` : v.perfil.nome}</h1>
            <p className="sub">
              {p.dias.restantes > 0 ? `${p.dias.restantes} dias úteis restantes` : 'Período encerrado'} · última atualização {relativo(v.ultimaAtualizacao)}
            </p>
          </div>
        </div>
      </div>

      <div className="filtros">
        <SeletorMes />
        <label className={`chip${categoria ? ' on' : ''}`}>
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoria">
            <option value="">Todas as categorias</option>
            {(categorias.data ?? []).filter((c) => c.ativo).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
      </div>

      {p.fechado && <div className="aviso info small">Este período está fechado: os lançamentos não podem mais ser alterados pelo vendedor.</div>}
      {i.meta === 0 && <div className="aviso small">{proprio ? 'Sua meta deste mês ainda não foi definida pelo supervisor.' : 'Meta não definida para este mês.'}{isAdmin && <> <Link to="/metas">Definir metas</Link></>}</div>}

      <section className="card hero" aria-label="Resumo">
        <Anel valor={i.atingimento} cor={corSituacao(sit)} />
        <div style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <BadgeSituacao s={sit} />
            {i.meta > 0 && <span className="small dim">Ideal corrido {fmtPct(p.dias.idealCorrido)}</span>}
          </div>
          <div className="numeros">
            <div><div className="rot">Realizado</div><div className="val num">{fmtBRL(i.realizado)}</div><div className="det">meta {fmtBRL(i.meta)}</div></div>
            <div><div className="rot">Gap para a meta</div><div className="val num">{fmtBRL(i.gap)}</div><div className="det">{i.excedente > 0 ? `+${fmtBRL(i.excedente)} acima` : 'quanto falta'}</div></div>
            <div><div className="rot">Projeção</div><div className="val num">{i.projecao == null ? '—' : fmtBRL(i.projecao)}</div><div className="det">{i.projecaoPct == null ? 'sem base ainda' : `${fmtPct(i.projecaoPct)} da meta`}</div></div>
            <div><div className="rot">Necessário por dia</div><div className="val num">{i.necessarioPorDia == null ? '—' : fmtBRL(i.necessarioPorDia)}</div><div className="det">{p.dias.restantes} dias úteis restantes</div></div>
          </div>
        </div>
      </section>

      <div className="grade g-kpis">
        <Kpi rotulo="Média diária" valor={fmtCompacto(i.mediaDiaria)} detalhe={i.metaDiaria ? `meta diária ${fmtCompacto(i.metaDiaria)}` : '—'} />
        <Kpi rotulo="Vs. mês anterior" valor={<span className={(v.evolucao ?? 0) >= 0 ? 'pos' : 'neg'}>{fmtVar(v.evolucao)}</span>} detalhe={`mesmo ponto: ${fmtCompacto(v.anteriorMTD)}`} />
        <Kpi rotulo="Desvio do ritmo" valor={<span className={i.desvioRitmo >= 0 ? 'pos' : 'neg'}>{i.desvioRitmo >= 0 ? '+' : ''}{fmtCompacto(i.desvioRitmo)}</span>} detalhe="vs. ideal até ontem" />
        <Kpi rotulo="Registros no mês" valor={v.qtdRegistros} detalhe={`atualizado ${relativo(v.ultimaAtualizacao)}`} />
      </div>

      <div className="grade g-2">
        <section className="card">
          <div className="card-cab"><div><h2>Evolução acumulada</h2><p className="sub">Realizado, ritmo ideal e projeção</p></div></div>
          <GraficoAcumulado pontos={p.equipe.acumulada} />
        </section>
        <section className="card">
          <div className="card-cab"><div><h2>Evolução diária</h2><p className="sub">Faturado por dia útil</p></div></div>
          <GraficoDiario pontos={p.equipe.acumulada} metaDiaria={i.metaDiaria} />
        </section>
      </div>

      <div className="grade g-2">
        <section className="card">
          <div className="card-cab"><div><h2>Histórico mensal</h2><p className="sub">Comparativo com os meses anteriores</p></div></div>
          <GraficoMensal meses={p.mensal} />
          <div className="tabela-wrap" style={{ marginTop: 12 }}>
            <table className="tabela">
              <thead><tr><th>Mês</th><th className="r">Meta</th><th className="r">Realizado</th><th className="r">%</th></tr></thead>
              <tbody>
                {[...p.mensal].reverse().map((m) => (
                  <tr key={m.mes}><td>{rotuloMesCurto(m.mes)}</td><td className="r">{fmtBRL(m.meta)}</td><td className="r bold">{fmtBRL(m.realizado)}</td><td className="r">{m.meta ? fmtPct(m.realizado / m.meta) : '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card">
          <div className="card-cab"><div><h2>Evolução semanal</h2><p className="sub">Meta semanal proporcional aos dias úteis</p></div></div>
          <TabelaSemanas semanas={p.equipe.semanas} />
        </section>
      </div>

      <section className="card">
        <div className="card-cab">
          <div><h2>Últimos registros</h2><p className="sub">{proprio ? 'Suas informações lançadas neste mês' : 'Lançamentos deste vendedor no mês'}</p></div>
          <Link className="btn peq" to={isAdmin ? `/registros?vendedor=${v.perfil.id}` : '/registros'}><IcRegistros />Ver todos</Link>
        </div>
        {ultimos.error ? <ErroCarregar erro={ultimos.error} /> : <ListaRegistros registros={ultimos.data ?? []} carregando={ultimos.isPending} mostrarVendedor={false} />}
      </section>

      <button className="fab" onClick={() => novo.abrir(null, isAdmin ? v.perfil.id : undefined)}>
        <IcMais /> Novo registro
      </button>
    </div>
  )
}

export function MeuPainel() {
  const { perfil } = useAuth()
  return perfil ? <PainelIndividual vendedorId={perfil.id} /> : null
}

export function PerformanceDetalhe() {
  const { id = '' } = useParams()
  return <PainelIndividual key={id} vendedorId={id} />
}

/** Lista de vendedores com indicadores (admin). */
export function PerformanceLista() {
  const { mes } = useMes()
  const [equipe, setEquipe] = useState('')
  const [categoria, setCategoria] = useState('')
  const filtros = useMemo(() => ({ mes, equipeId: equipe || undefined, categoriaId: categoria || undefined }), [mes, equipe, categoria])
  const { painel: p, carregando, erro } = usePainel(filtros)
  usePerfis()
  if (carregando) return <CarregandoPagina />
  if (erro || !p) return <div className="page"><ErroCarregar erro={erro} /></div>
  const linhas = [...p.vendedores].sort((a, b) => a.perfil.nome.localeCompare(b.perfil.nome))
  return (
    <div className="page">
      <div className="cab-pagina">
        <div>
          <span className="eyebrow">{rotuloMes(p.mes)}</span>
          <h1>Performance individual</h1>
          <p className="sub">Meta, realizado, gap, projeção e última atualização de cada vendedor</p>
        </div>
      </div>
      <FiltrosPainel equipe={equipe} setEquipe={setEquipe} categoria={categoria} setCategoria={setCategoria} semVendedor />
      <section className="card">
        <TabelaVendedores linhas={linhas} idealCorrido={p.dias.idealCorrido} />
      </section>
    </div>
  )
}
