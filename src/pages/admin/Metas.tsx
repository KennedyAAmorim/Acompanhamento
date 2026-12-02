import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { useAuth } from '../../auth/AuthProvider'
import { calendarioDe, useCategorias, useMetas, usePainel, usePerfis, usePeriodos } from '../../hooks/dados'
import { SeletorMes, useMes } from '../../components/Layout'
import { CarregandoPagina, ErroCarregar, Kpi, useConfirmar, useToast } from '../../components/ui'
import { TabelaSemanas } from '../painel/PainelEquipe'
import { IcCadeado, IcCalendario } from '../../components/Icones'
import { fmtBRL, fmtBRL2, fmtCompacto, fmtPct, parseValor } from '../../lib/formato'
import { diaDaSemana, diasDoMes, hojeISO, rotuloDia, rotuloMes, somarMeses } from '../../lib/datas'
import { diasUteisDoMes, progressoDias } from '../../lib/metricas'
import { mensagemErro } from '../../lib/supabase'

export function Metas() {
  const { isAdmin } = useAuth()
  return isAdmin ? <MetasAdmin /> : <MinhasMetas />
}

/* ------------------------------------------------------------------ vendedor: somente leitura */
function MinhasMetas() {
  const { mes } = useMes()
  const { painel: p, carregando, erro } = usePainel(useMemo(() => ({ mes }), [mes]))
  if (carregando) return <CarregandoPagina />
  if (erro || !p) return <div className="page"><ErroCarregar erro={erro} /></div>
  const v = p.vendedores[0]
  const i = v?.ind
  return (
    <div className="page">
      <div className="cab-pagina">
        <div>
          <span className="eyebrow">{rotuloMes(p.mes)}</span>
          <h1>Minhas metas</h1>
          <p className="sub"><IcCadeado style={{ width: 13, verticalAlign: -2 }} /> Definidas pelo supervisor — somente leitura</p>
        </div>
      </div>
      <div className="filtros"><SeletorMes /></div>
      {!i || i.meta === 0 ? (
        <div className="aviso">Sua meta deste mês ainda não foi definida.</div>
      ) : (
        <>
          <div className="grade g-kpis">
            <Kpi destaque rotulo="Meta mensal" valor={fmtCompacto(i.meta)} detalhe={fmtBRL(i.meta)} />
            <Kpi rotulo="Meta diária" valor={fmtCompacto(i.metaDiaria)} detalhe={`${p.dias.total} dias úteis`} />
            <Kpi rotulo="Necessário por dia" valor={fmtCompacto(i.necessarioPorDia)} detalhe={`${p.dias.restantes} dias restantes`} />
            <Kpi rotulo="Atingimento" valor={fmtPct(i.atingimento)} detalhe={`projeção ${fmtPct(i.projecaoPct)}`} />
          </div>
          <section className="card">
            <div className="card-cab"><div><h2>Metas semanais</h2><p className="sub">Meta proporcional aos dias úteis de cada semana</p></div></div>
            <TabelaSemanas semanas={p.equipe.semanas} />
          </section>
        </>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ admin: definir metas e período */
function MetasAdmin() {
  const { mes } = useMes()
  const qc = useQueryClient()
  const toast = useToast()
  const { confirmar, elemento } = useConfirmar()
  const perfis = usePerfis()
  const categorias = useCategorias()
  const metas = useMetas(somarMeses(mes, -1), mes)
  const periodos = usePeriodos(mes, mes)
  const [porCategoria, setPorCategoria] = useState(false)
  const [valores, setValores] = useState<Record<string, string>>({})
  const [salvando, setSalvando] = useState(false)

  const vendedores = useMemo(() => (perfis.data ?? []).filter((p) => p.papel === 'vendedor' && (p.ativo || (metas.data ?? []).some((m) => m.mes === mes && m.profile_id === p.id))), [perfis.data, metas.data, mes])
  const cats = (categorias.data ?? []).filter((c) => c.ativo)
  const chave = (p: string | null, c: string | null) => `${p ?? 'equipe'}|${c ?? 'total'}`

  // carrega valores atuais no formulário
  useEffect(() => {
    if (!metas.data) return
    const v: Record<string, string> = {}
    for (const m of metas.data.filter((x) => x.mes === mes)) v[chave(m.profile_id, m.categoria_id)] = String(m.valor).replace('.', ',')
    setValores(v)
    setPorCategoria(metas.data.some((m) => m.mes === mes && m.categoria_id))
  }, [metas.data, mes])

  if (perfis.isPending || categorias.isPending || metas.isPending || periodos.isPending) return <CarregandoPagina />
  const erro = perfis.error ?? categorias.error ?? metas.error ?? periodos.error
  if (erro) return <div className="page"><ErroCarregar erro={erro} /></div>

  const val = (k: string) => parseValor(valores[k] ?? '')
  const somaIndividual = vendedores.reduce((t, p) => t + (val(chave(p.id, null)) ?? 0), 0)
  const metaEquipe = val(chave(null, null))

  function copiarMesAnterior() {
    const ant = somarMeses(mes, -1)
    const v: Record<string, string> = { ...valores }
    let n = 0
    for (const m of (metas.data ?? []).filter((x) => x.mes === ant)) {
      v[chave(m.profile_id, m.categoria_id)] = String(m.valor).replace('.', ',')
      n++
    }
    setValores(v)
    toast(n ? `${n} meta(s) copiadas de ${rotuloMes(ant)}. Revise e salve.` : 'O mês anterior não tem metas.', n ? 'info' : 'erro')
  }

  async function salvar() {
    const itens: { profile_id: string | null; categoria_id: string | null; valor: number | null }[] = []
    const invalidos: string[] = []
    const push = (p: string | null, c: string | null) => {
      const txt = valores[chave(p, c)] ?? ''
      const n = parseValor(txt)
      if (txt.trim() && (n == null || n < 0)) invalidos.push(txt)
      itens.push({ profile_id: p, categoria_id: c, valor: txt.trim() ? n : null })
    }
    push(null, null)
    for (const p of vendedores) {
      push(p.id, null)
      if (porCategoria) for (const c of cats) push(p.id, c.id)
    }
    if (invalidos.length) return toast(`Valor inválido: ${invalidos[0]}`, 'erro')
    const ok = await confirmar({ titulo: `Salvar metas de ${rotuloMes(mes)}?`, texto: 'Os vendedores verão as novas metas imediatamente. A alteração fica registrada no histórico.', acao: 'Salvar metas' })
    if (!ok) return
    setSalvando(true)
    try {
      const r = await api.salvarMetas(mes, itens, metas.data ?? [])
      qc.invalidateQueries({ queryKey: ['metas'] })
      toast(r.alteradas + r.removidas ? `Metas salvas (${r.alteradas} alterada(s), ${r.removidas} removida(s)).` : 'Nenhuma alteração.')
    } catch (e) {
      toast(mensagemErro(e), 'erro')
    } finally {
      setSalvando(false)
    }
  }

  const campo = (k: string, rotulo: string) => (
    <input
      className="input num"
      inputMode="decimal"
      placeholder="—"
      aria-label={rotulo}
      value={valores[k] ?? ''}
      onChange={(e) => setValores((v) => ({ ...v, [k]: e.target.value.replace(/[^\d.,]/g, '') }))}
      style={{ textAlign: 'right', minHeight: 42 }}
    />
  )

  return (
    <div className="page">
      {elemento}
      <div className="cab-pagina">
        <div>
          <span className="eyebrow">Gestão de metas</span>
          <h1>Metas e período de {rotuloMes(mes)}</h1>
          <p className="sub">Somente o administrador altera metas. Os cálculos usam os dias úteis configurados abaixo.</p>
        </div>
        <div className="direita">
          <button className="btn" onClick={copiarMesAnterior}>Copiar do mês anterior</button>
          <button className="btn primario" onClick={salvar} disabled={salvando}>{salvando && <span className="spinner" />}Salvar metas</button>
        </div>
      </div>
      <div className="filtros"><SeletorMes /></div>

      <div className="grade g-kpis">
        <Kpi rotulo="Soma das metas individuais" valor={fmtCompacto(somaIndividual)} detalhe={fmtBRL2(somaIndividual)} />
        <Kpi rotulo="Meta da equipe" valor={metaEquipe == null ? 'Automática' : fmtCompacto(metaEquipe)} detalhe={metaEquipe == null ? 'usa a soma das individuais' : metaEquipe !== somaIndividual ? `difere da soma em ${fmtBRL(metaEquipe - somaIndividual)}` : 'igual à soma'} />
        <Kpi rotulo="Vendedores" valor={vendedores.length} detalhe={`${vendedores.filter((p) => val(chave(p.id, null)) != null).length} com meta`} />
      </div>

      <section className="card">
        <div className="card-cab">
          <div><h2>Metas mensais</h2><p className="sub">Valores em R$. Deixe em branco para remover.</p></div>
          <label className="check small"><input type="checkbox" checked={porCategoria} onChange={(e) => setPorCategoria(e.target.checked)} />Metas por categoria</label>
        </div>
        <div className="form">
          <label className="campo" style={{ maxWidth: 320 }}>
            <span>Meta total da equipe <span className="faint">(opcional)</span></span>
            {campo(chave(null, null), 'Meta total da equipe')}
            <span className="ajuda">Se vazia, o painel usa a soma das metas individuais.</span>
          </label>
          <div className="tabela-wrap">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Vendedor</th>
                  <th className="r" style={{ minWidth: 140 }}>Meta mensal</th>
                  {porCategoria && cats.map((c) => <th key={c.id} className="r" style={{ minWidth: 130 }}>{c.nome}</th>)}
                </tr>
              </thead>
              <tbody>
                {vendedores.map((p) => (
                  <tr key={p.id}>
                    <td className="bold" style={{ whiteSpace: 'nowrap' }}>{p.nome}{!p.ativo && <span className="badge" style={{ marginLeft: 6 }}>inativo</span>}</td>
                    <td>{campo(chave(p.id, null), `Meta de ${p.nome}`)}</td>
                    {porCategoria && cats.map((c) => <td key={c.id}>{campo(chave(p.id, c.id), `Meta de ${p.nome} em ${c.nome}`)}</td>)}
                  </tr>
                ))}
                {!vendedores.length && <tr><td colSpan={2} className="dim">Nenhum vendedor ativo. Cadastre em Usuários.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <ConfigPeriodo key={mes} />
    </div>
  )
}

/* ------------------------------------------------------------------ calendário do período */
function ConfigPeriodo() {
  const { mes } = useMes()
  const qc = useQueryClient()
  const toast = useToast()
  const { confirmar, elemento } = useConfirmar()
  const periodos = usePeriodos(mes, mes)
  const cfgAtual = calendarioDe(mes, periodos.data)
  const [sabado, setSabado] = useState(cfgAtual.trabalhaSabado)
  const [feriados, setFeriados] = useState<string[]>(cfgAtual.feriados)
  const [fechado, setFechado] = useState(cfgAtual.fechado)
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    const c = calendarioDe(mes, periodos.data)
    setSabado(c.trabalhaSabado)
    setFeriados(c.feriados)
    setFechado(c.fechado)
  }, [periodos.data, mes])

  const uteis = diasUteisDoMes(mes, { trabalhaSabado: sabado, feriados })
  const prog = progressoDias(uteis, hojeISO())
  const candidatos = diasDoMes(mes).filter((d) => diaDaSemana(d) !== 0 && (sabado || diaDaSemana(d) !== 6))

  async function salvar() {
    if (fechado && !cfgAtual.fechado) {
      const ok = await confirmar({ titulo: 'Fechar o período?', texto: 'Os vendedores não poderão mais criar ou editar registros deste mês. Você (admin) continua podendo ajustar.', acao: 'Fechar período' })
      if (!ok) return
    }
    setSalvando(true)
    try {
      await api.salvarPeriodo({ mes, trabalha_sabado: sabado, feriados: [...feriados].sort(), fechado })
      qc.invalidateQueries({ queryKey: ['periodos'] })
      toast('Período salvo.')
    } catch (e) {
      toast(mensagemErro(e), 'erro')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <section className="card">
      {elemento}
      <div className="card-cab">
        <div><h2><IcCalendario style={{ width: 18, verticalAlign: -3 }} /> Dias úteis e período de apuração</h2><p className="sub">{uteis.length} dias úteis · {prog.decorridos} decorridos · {prog.restantes} restantes</p></div>
        <button className="btn primario peq" onClick={salvar} disabled={salvando}>{salvando && <span className="spinner" />}Salvar período</button>
      </div>
      <div className="form">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <label className="check"><input type="checkbox" checked={sabado} onChange={(e) => setSabado(e.target.checked)} />Sábado conta como dia útil</label>
          <label className="check" style={{ marginLeft: 12 }}><input type="checkbox" checked={fechado} onChange={(e) => setFechado(e.target.checked)} />Período fechado (bloqueia edição pelos vendedores)</label>
        </div>
        <div className="campo">
          <span>Feriados / dias sem expediente — toque para marcar</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))', gap: 6 }}>
            {candidatos.map((d) => {
              const on = feriados.includes(d)
              return (
                <button key={d} type="button" className={`chip${on ? ' on' : ''}`} style={{ justifyContent: 'center', padding: 0, textDecoration: on ? 'line-through' : undefined }} aria-pressed={on} onClick={() => setFeriados((f) => (on ? f.filter((x) => x !== d) : [...f, d]))}>
                  {rotuloDia(d)}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
