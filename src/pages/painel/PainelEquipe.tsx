import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { usePainel, useCategorias, useEquipes, usePerfis, type LinhaVendedor } from '../../hooks/dados'
import { SeletorMes, useMes } from '../../components/Layout'
import { Anel, BadgeSituacao, Barra, CarregandoPagina, ErroCarregar, Kpi, Vazio, corSituacao } from '../../components/ui'
import { GraficoAcumulado, GraficoAtingimento, GraficoComparativo, GraficoDiario, GraficoMensal } from '../../components/Graficos'
import { IcAlerta, IcEquipe, IcSeta } from '../../components/Icones'
import { fmtBRL, fmtCompacto, fmtPct, fmtVar, iniciais } from '../../lib/formato'
import { hojeISO, relativo, rotuloDia, rotuloMes } from '../../lib/datas'
import { situacao } from '../../lib/metricas'

export function FiltrosPainel({ equipe, setEquipe, vendedor, setVendedor, categoria, setCategoria, semVendedor }: {
  equipe: string; setEquipe: (v: string) => void
  vendedor?: string; setVendedor?: (v: string) => void
  categoria: string; setCategoria: (v: string) => void
  semVendedor?: boolean
}) {
  const equipes = useEquipes()
  const perfis = usePerfis()
  const categorias = useCategorias()
  const vendedores = (perfis.data ?? []).filter((p) => p.papel === 'vendedor' && (!equipe || p.equipe_id === equipe))
  return (
    <div className="filtros" role="group" aria-label="Filtros">
      <SeletorMes />
      {(equipes.data?.length ?? 0) > 1 && (
        <label className={`chip${equipe ? ' on' : ''}`}>
          <select value={equipe} onChange={(e) => setEquipe(e.target.value)} aria-label="Equipe">
            <option value="">Todas as equipes</option>
            {equipes.data!.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
          </select>
        </label>
      )}
      {!semVendedor && setVendedor && (
        <label className={`chip${vendedor ? ' on' : ''}`}>
          <select value={vendedor} onChange={(e) => setVendedor(e.target.value)} aria-label="Vendedor">
            <option value="">Todos os vendedores</option>
            {vendedores.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
      )}
      <label className={`chip${categoria ? ' on' : ''}`}>
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoria">
          <option value="">Todas as categorias</option>
          {(categorias.data ?? []).filter((c) => c.ativo).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </label>
    </div>
  )
}

export function PainelEquipe() {
  const { mes } = useMes()
  const nav = useNavigate()
  const [equipe, setEquipe] = useState('')
  const [vendedor, setVendedor] = useState('')
  const [categoria, setCategoria] = useState('')
  const filtros = useMemo(() => ({ mes, equipeId: equipe || undefined, vendedorId: vendedor || undefined, categoriaId: categoria || undefined }), [mes, equipe, vendedor, categoria])
  const { painel: p, carregando, erro } = usePainel(filtros)

  if (carregando) return <CarregandoPagina />
  if (erro || !p) return <div className="page"><ErroCarregar erro={erro} tentar={() => location.reload()} /></div>

  const e = p.equipe.ind
  const sit = situacao(e)
  const ativos = p.vendedores.filter((v) => v.perfil.ativo && v.perfil.papel === 'vendedor')
  const comMeta = p.vendedores.filter((v) => v.ind.meta > 0)
  const bateram = comMeta.filter((v) => v.ind.realizado >= v.ind.meta)
  const abaixo = comMeta.filter((v) => v.ind.realizado < v.ind.meta)
  const ordenados = [...p.vendedores].sort((a, b) => (b.ind.atingimento ?? -1) - (a.ind.atingimento ?? -1))
  const semRegistro = p.dias.restantes > 0 ? ativos.filter((v) => !v.ultimaAtualizacao || Date.now() - new Date(v.ultimaAtualizacao).getTime() > 2 * 86400_000) : []
  const emRisco = p.vendedores.filter((v) => { const s = situacao(v.ind); return s === 'critica' })

  return (
    <div className="page">
      <div className="cab-pagina">
        <div>
          <span className="eyebrow">Visão da equipe · {rotuloMes(p.mes)}</span>
          <h1>Onde estamos e onde vamos fechar</h1>
          <p className="sub">
            {p.dias.restantes > 0 ? `${p.dias.restantes} de ${p.dias.total} dias úteis restantes` : 'Período encerrado'}
            {p.ultimaAtualizacao && ` · último registro ${relativo(p.ultimaAtualizacao)}`}
            {p.fechado && ' · período fechado para edição'}
          </p>
        </div>
      </div>

      <FiltrosPainel equipe={equipe} setEquipe={setEquipe} vendedor={vendedor} setVendedor={setVendedor} categoria={categoria} setCategoria={setCategoria} />

      {p.vendedores.length === 0 ? (
        <div className="card">
          <Vazio icone={<IcEquipe />} titulo="Nenhum vendedor neste filtro" texto="Cadastre vendedores em Usuários e defina as metas do mês." acao={<Link className="btn primario" to="/usuarios">Cadastrar vendedor</Link>} />
        </div>
      ) : (
        <>
          <section className="card hero" aria-label="Resumo do mês">
            <Anel valor={e.atingimento} cor={corSituacao(sit)} />
            <div style={{ display: 'grid', gap: 14 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <BadgeSituacao s={sit} />
                {e.meta > 0 && <span className="small dim">Ideal corrido: {fmtPct(p.dias.idealCorrido)} · Projeção: <b className="num">{fmtPct(e.projecaoPct)}</b></span>}
              </div>
              <div className="numeros">
                <div><div className="rot">Faturamento realizado</div><div className="val num">{fmtBRL(e.realizado)}</div><div className="det">meta {fmtBRL(e.meta)}{p.equipe.metaExplicita ? ' (equipe)' : ''}</div></div>
                <div><div className="rot">Gap para a meta</div><div className="val num">{fmtBRL(e.gap)}</div><div className="det">{e.excedente > 0 ? `+${fmtBRL(e.excedente)} acima` : 'quanto falta'}</div></div>
                <div><div className="rot">Projeção de fechamento</div><div className="val num">{e.projecao == null ? '—' : fmtBRL(e.projecao)}</div><div className="det">{e.projecao == null ? 'sem base ainda (1º dia útil)' : 'no ritmo atual'}</div></div>
                <div><div className="rot">Necessário por dia útil</div><div className="val num">{e.necessarioPorDia == null ? '—' : fmtBRL(e.necessarioPorDia)}</div><div className="det">{e.mediaDiaria != null ? `média atual ${fmtBRL(e.mediaDiaria)}/dia` : 'até o fim do mês'}</div></div>
              </div>
            </div>
          </section>

          <div className="grade g-kpis">
            <Kpi rotulo="Meta total" valor={fmtCompacto(e.meta)} detalhe={p.equipe.metaExplicita ? 'meta da equipe' : 'soma das individuais'} />
            <Kpi rotulo="Vendedores ativos" valor={ativos.length} detalhe={`${comMeta.length} com meta definida`} />
            <Kpi rotulo="Atingiram a meta" valor={<span className="pos">{bateram.length}</span>} detalhe={comMeta.length ? fmtPct(bateram.length / comMeta.length) + ' da equipe' : '—'} />
            <Kpi rotulo="Abaixo da meta" valor={<span className={abaixo.length ? 'neg' : ''}>{abaixo.length}</span>} detalhe={`${emRisco.length} abaixo do ritmo`} />
            <Kpi rotulo="Vs. mês anterior" valor={<span className={(p.equipe.evolucao ?? 0) >= 0 ? 'pos' : 'neg'}>{fmtVar(p.equipe.evolucao)}</span>} detalhe={`mesmo ponto: ${fmtCompacto(p.equipe.anteriorMTD)}`} titulo="Compara até o mesmo número de dias úteis do mês anterior" />
            <Kpi rotulo="Desvio do ritmo" valor={<span className={e.desvioRitmo >= 0 ? 'pos' : 'neg'}>{e.desvioRitmo >= 0 ? '+' : ''}{fmtCompacto(e.desvioRitmo)}</span>} detalhe={`ideal até ontem: ${fmtCompacto(e.metaAcumuladaIdeal)}`} />
          </div>

          {(semRegistro.length > 0 || emRisco.length > 0) && p.dias.restantes > 0 && (
            <section className="card" aria-label="Pontos de atenção">
              <div className="card-cab"><div><h2>Pontos de atenção</h2><p className="sub">Gerados a partir dos dados lançados</p></div></div>
              <div className="lista">
                {emRisco.slice(0, 4).map((v) => (
                  <button key={'r' + v.perfil.id} className="item" onClick={() => nav(`/performance/${v.perfil.id}`)}>
                    <span className="avatar" style={{ background: 'var(--red-soft)', color: 'var(--red)' }}><IcAlerta style={{ width: 18 }} /></span>
                    <span style={{ minWidth: 0 }}><span className="t">{v.perfil.nome} abaixo do ritmo</span><span className="s">Projeção {fmtPct(v.ind.projecaoPct)} · precisa de {fmtBRL(v.ind.necessarioPorDia)}/dia</span></span>
                    <IcSeta style={{ width: 18 }} className="faint" />
                  </button>
                ))}
                {semRegistro.slice(0, 4).map((v) => (
                  <button key={'s' + v.perfil.id} className="item" onClick={() => nav(`/performance/${v.perfil.id}`)}>
                    <span className="avatar" style={{ background: 'var(--amber-soft)', color: 'var(--amber)' }}>{iniciais(v.perfil.nome)}</span>
                    <span style={{ minWidth: 0 }}><span className="t">{v.perfil.nome} sem lançar há mais de 2 dias</span><span className="s">Último registro: {relativo(v.ultimaAtualizacao)}</span></span>
                    <IcSeta style={{ width: 18 }} className="faint" />
                  </button>
                ))}
              </div>
            </section>
          )}

          <div className="grade g-2">
            <section className="card">
              <div className="card-cab"><div><h2>Evolução acumulada e projeção</h2><p className="sub">Realizado x ritmo ideal da meta</p></div></div>
              <GraficoAcumulado pontos={p.equipe.acumulada} />
            </section>
            <section className="card">
              <div className="card-cab"><div><h2>Faturamento diário</h2><p className="sub">Dias úteis do mês</p></div></div>
              <GraficoDiario pontos={p.equipe.acumulada} metaDiaria={e.metaDiaria} />
            </section>
          </div>

          <section className="card" aria-label="Performance por vendedor">
            <div className="card-cab">
              <div><h2>Performance individual</h2><p className="sub">Toque em um vendedor para ver o detalhe</p></div>
              <Link to="/ranking" className="btn peq">Ranking</Link>
            </div>
            <TabelaVendedores linhas={ordenados} idealCorrido={p.dias.idealCorrido} />
          </section>

          <div className="grade g-2">
            <section className="card">
              <div className="card-cab"><div><h2>Atingimento por vendedor</h2><p className="sub">Atual e projeção de fechamento</p></div></div>
              <GraficoAtingimento linhas={ordenados.filter((v) => v.ind.meta > 0).map((v) => ({ nome: v.perfil.nome, atingimento: v.ind.atingimento, projecaoPct: v.ind.projecaoPct }))} />
            </section>
            <section className="card">
              <div className="card-cab"><div><h2>Comparativo entre vendedores</h2><p className="sub">Realizado x meta (R$)</p></div></div>
              <GraficoComparativo linhas={ordenados.map((v) => ({ nome: v.perfil.nome, meta: v.ind.meta, realizado: v.ind.realizado }))} />
            </section>
          </div>

          <div className="grade g-2">
            <section className="card">
              <div className="card-cab"><div><h2>Evolução mensal</h2><p className="sub">Últimos 6 meses</p></div></div>
              <GraficoMensal meses={p.mensal} />
            </section>
            <section className="card">
              <div className="card-cab"><div><h2>Metas semanais</h2><p className="sub">Meta do mês distribuída pelos dias úteis</p></div></div>
              <TabelaSemanas semanas={p.equipe.semanas} />
            </section>
          </div>

          {p.porCategoria.some((c) => c.realizado !== 0 || c.meta > 0) && !categoria && (
            <section className="card">
              <div className="card-cab"><div><h2>Por categoria</h2><p className="sub">Realizado no mês{p.porCategoria.some((c) => c.meta > 0) ? ' e metas por categoria' : ''}</p></div></div>
              <div className="lista">
                {p.porCategoria.map((c) => (
                  <div key={c.categoria?.id ?? 'sem'} style={{ display: 'grid', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span className="bold">{c.categoria?.nome ?? 'Sem categoria'}</span>
                      <span className="num">{fmtBRL(c.realizado)}{c.meta > 0 && <span className="dim small"> / {fmtBRL(c.meta)} · {fmtPct(c.realizado / c.meta)}</span>}</span>
                    </div>
                    {c.meta > 0 && <Barra valor={c.realizado / c.meta} ideal={p.dias.idealCorrido} />}
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

export function TabelaVendedores({ linhas, idealCorrido }: { linhas: LinhaVendedor[]; idealCorrido: number }) {
  const nav = useNavigate()
  if (!linhas.length) return <Vazio titulo="Sem vendedores" />
  return (
    <>
      <div className="lista so-mobile">
        {linhas.map((v) => {
          const s = situacao(v.ind)
          return (
            <button key={v.perfil.id} className="item" onClick={() => nav(`/performance/${v.perfil.id}`)} style={{ gridTemplateColumns: 'auto 1fr auto' }}>
              <span className="avatar">{iniciais(v.perfil.nome)}</span>
              <span style={{ minWidth: 0, display: 'grid', gap: 6 }}>
                <span className="t">{v.perfil.nome}</span>
                <Barra valor={v.ind.atingimento} ideal={idealCorrido} cor={corSituacao(s)} />
                <span className="s">{fmtBRL(v.ind.realizado)} de {fmtBRL(v.ind.meta)} · gap {fmtBRL(v.ind.gap)}</span>
              </span>
              <span className="v">
                {fmtPct(v.ind.atingimento)}
                <span className="s" style={{ display: 'block', fontWeight: 500 }}>proj. {fmtPct(v.ind.projecaoPct)}</span>
              </span>
            </button>
          )
        })}
      </div>
      <div className="tabela-wrap so-desktop">
        <table className="tabela">
          <thead>
            <tr>
              <th>Vendedor</th><th className="r">Meta</th><th className="r">Realizado</th><th style={{ width: 160 }}>Atingimento</th><th className="r">Gap</th><th className="r">Projeção</th><th className="r">Vs. mês ant.</th><th>Situação</th><th>Última atualização</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((v) => {
              const s = situacao(v.ind)
              return (
                <tr key={v.perfil.id} className="clicavel" onClick={() => nav(`/performance/${v.perfil.id}`)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && nav(`/performance/${v.perfil.id}`)}>
                  <td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="avatar">{iniciais(v.perfil.nome)}</span><span className="bold" style={{ whiteSpace: 'nowrap' }}>{v.perfil.nome}</span>{!v.perfil.ativo && <span className="badge">inativo</span>}</div></td>
                  <td className="r">{fmtBRL(v.ind.meta)}</td>
                  <td className="r bold">{fmtBRL(v.ind.realizado)}</td>
                  <td><div style={{ display: 'grid', gap: 4 }}><span className="num small bold">{fmtPct(v.ind.atingimento)}</span><Barra valor={v.ind.atingimento} ideal={idealCorrido} cor={corSituacao(s)} /></div></td>
                  <td className="r">{fmtBRL(v.ind.gap)}</td>
                  <td className="r">{v.ind.projecao == null ? '—' : <>{fmtBRL(v.ind.projecao)}<div className="xs dim">{fmtPct(v.ind.projecaoPct)}</div></>}</td>
                  <td className={`r ${(v.evolucao ?? 0) >= 0 ? 'pos' : 'neg'}`}>{fmtVar(v.evolucao)}</td>
                  <td><BadgeSituacao s={s} /></td>
                  <td className="small dim">{relativo(v.ultimaAtualizacao)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

export function TabelaSemanas({ semanas }: { semanas: { semana: number; inicio: string; primeiro: string; fim: string; diasUteis: number; meta: number; realizado: number; atingimento: number | null }[] }) {
  return (
    <div className="tabela-wrap">
      <table className="tabela">
        <thead><tr><th>Semana</th><th className="r">Dias úteis</th><th className="r">Meta</th><th className="r">Realizado</th><th className="r">%</th></tr></thead>
        <tbody>
          {semanas.map((s) => (
            <tr key={s.inicio}>
              <td><b>S{s.semana}</b> <span className="dim small">{rotuloDia(s.primeiro)}–{rotuloDia(s.fim)}</span></td>
              <td className="r">{s.diasUteis}</td>
              <td className="r">{fmtBRL(s.meta)}</td>
              <td className="r bold">{fmtBRL(s.realizado)}</td>
              <td className={`r ${s.atingimento == null ? '' : s.atingimento >= 1 ? 'pos' : ''}`}>{s.primeiro > hojeISO() ? '—' : fmtPct(s.atingimento)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

