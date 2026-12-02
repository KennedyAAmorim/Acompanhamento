import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { useAuth } from '../../auth/AuthProvider'
import { useCategorias, usePerfis } from '../../hooks/dados'
import { useNovoRegistro } from './NovoRegistro'
import { ErroCarregar, Esqueleto, MenuAcoes, Vazio, useConfirmar, useToast } from '../../components/ui'
import { IcBusca, IcEditar, IcLixo, IcMais, IcMenu, IcNuvem, IcRegistros } from '../../components/Icones'
import { fmtBRL, fmtBRL2 } from '../../lib/formato'
import { fimDoMes, hojeISO, inicioDaSemana, mesAtual, rotuloData, rotuloDiaLongo, somarDias, relativo, type ISODate } from '../../lib/datas'
import { mensagemErro } from '../../lib/supabase'
import { itensPendentes, useSync } from '../../services/sincronizacao'
import type { Registro } from '../../lib/tipos'

export type Periodo = 'mes' | 'semana' | 'dia' | 'intervalo'

export function intervaloDe(tipo: Periodo, ref: ISODate, ini: ISODate, fim: ISODate): [ISODate, ISODate] {
  if (tipo === 'dia') return [ref, ref]
  if (tipo === 'semana') {
    const s = inicioDaSemana(ref)
    return [s, somarDias(s, 6)]
  }
  if (tipo === 'intervalo') return ini <= fim ? [ini, fim] : [fim, ini]
  const m = `${ref.slice(0, 7)}-01`
  return [m, fimDoMes(m)]
}

export function SeletorPeriodo({ tipo, setTipo, dataRef, setRef, ini, setIni, fim, setFim }: {
  tipo: Periodo; setTipo: (t: Periodo) => void; dataRef: ISODate; setRef: (d: ISODate) => void; ini: ISODate; setIni: (d: ISODate) => void; fim: ISODate; setFim: (d: ISODate) => void
}) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <div className="seg" role="group" aria-label="Período">
        {([['dia', 'Dia'], ['semana', 'Semana'], ['mes', 'Mês'], ['intervalo', 'Intervalo']] as const).map(([v, r]) => (
          <button key={v} type="button" aria-pressed={tipo === v} onClick={() => setTipo(v)}>{r}</button>
        ))}
      </div>
      {tipo === 'intervalo' ? (
        <>
          <input className="input" style={{ width: 'auto', minHeight: 40 }} type="date" value={ini} onChange={(e) => setIni(e.target.value)} aria-label="Data inicial" />
          <span className="dim small">até</span>
          <input className="input" style={{ width: 'auto', minHeight: 40 }} type="date" value={fim} onChange={(e) => setFim(e.target.value)} aria-label="Data final" />
        </>
      ) : tipo === 'mes' ? (
        <input className="input" style={{ width: 'auto', minHeight: 40 }} type="month" value={dataRef.slice(0, 7)} onChange={(e) => e.target.value && setRef(`${e.target.value}-01`)} aria-label="Mês" />
      ) : (
        <input className="input" style={{ width: 'auto', minHeight: 40 }} type="date" value={dataRef} onChange={(e) => e.target.value && setRef(e.target.value)} aria-label={tipo === 'dia' ? 'Dia' : 'Semana de'} />
      )}
    </div>
  )
}

export function Registros() {
  const { isAdmin, perfil } = useAuth()
  const [params] = useSearchParams()
  const perfis = usePerfis()
  const categorias = useCategorias()
  const novo = useNovoRegistro()
  const sync = useSync()
  const [tipo, setTipo] = useState<Periodo>('mes')
  const [dataRef, setRef] = useState<ISODate>(hojeISO())
  const [ini, setIni] = useState<ISODate>(mesAtual())
  const [fim, setFim] = useState<ISODate>(hojeISO())
  const [vendedor, setVendedor] = useState(params.get('vendedor') ?? '')
  const [categoria, setCategoria] = useState('')
  const [buscaTxt, setBuscaTxt] = useState('')
  const [busca, setBusca] = useState('')
  const [de, ate] = intervaloDe(tipo, dataRef, ini, fim)

  const q = useQuery({
    queryKey: ['registros', 'lista', de, ate, vendedor, categoria, busca],
    queryFn: () => api.registros({ de, ate, vendedorId: vendedor || undefined, categoriaId: categoria || undefined, busca: busca || undefined }),
  })
  const pendentes = useMemo(() => (sync.pendentes ? itensPendentes() : []), [sync.pendentes])
  const totais = useMemo(() => {
    const l = q.data ?? []
    const vendas = l.filter((r) => r.tipo === 'venda').reduce((t, r) => t + r.valor, 0)
    const dev = l.filter((r) => r.tipo === 'devolucao').reduce((t, r) => t + r.valor, 0)
    return { vendas, dev, liquido: vendas - dev, qtd: l.length }
  }, [q.data])

  return (
    <div className="page">
      <div className="cab-pagina">
        <div>
          <span className="eyebrow">{isAdmin ? 'Todos os vendedores' : perfil?.nome}</span>
          <h1>{isAdmin ? 'Registros da equipe' : 'Meus registros'}</h1>
          <p className="sub">{rotuloData(de)}{de !== ate && ` a ${rotuloData(ate)}`} · {totais.qtd} registro(s) · líquido <b className="num">{fmtBRL(totais.liquido)}</b>{totais.dev > 0 && ` (devoluções ${fmtBRL(totais.dev)})`}</p>
        </div>
        <div className="direita so-desktop">
          <button className="btn primario" onClick={() => novo.abrir(null, vendedor || undefined)}><IcMais />Novo registro</button>
        </div>
      </div>

      <div className="card" style={{ display: 'grid', gap: 10, padding: 14 }}>
        <SeletorPeriodo tipo={tipo} setTipo={setTipo} dataRef={dataRef} setRef={setRef} ini={ini} setIni={setIni} fim={fim} setFim={setFim} />
        <div className="filtros">
          {isAdmin && (
            <label className={`chip${vendedor ? ' on' : ''}`}>
              <select value={vendedor} onChange={(e) => setVendedor(e.target.value)} aria-label="Vendedor">
                <option value="">Todos os vendedores</option>
                {(perfis.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </label>
          )}
          <label className={`chip${categoria ? ' on' : ''}`}>
            <select value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoria">
              <option value="">Todas as categorias</option>
              {(categorias.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          <form onSubmit={(e) => { e.preventDefault(); setBusca(buscaTxt.trim()) }} className="chip" style={{ paddingRight: 6 }}>
            <IcBusca />
            <input value={buscaTxt} onChange={(e) => { setBuscaTxt(e.target.value); if (!e.target.value) setBusca('') }} placeholder="Buscar descrição ou cliente" aria-label="Buscar" enterKeyHint="search" style={{ border: 0, background: 'transparent', outline: 'none', width: 180, fontSize: '0.875rem' }} />
          </form>
        </div>
      </div>

      {pendentes.length > 0 && (
        <div className="aviso info small"><IcNuvem /><span>{pendentes.length} registro(s) aguardando conexão para envio: {pendentes.map((p) => `${p.descricao} (${fmtBRL(p.valor)})`).join(', ')}.</span></div>
      )}

      <section className="card">
        {q.error ? <ErroCarregar erro={q.error} tentar={() => q.refetch()} /> : <ListaRegistros registros={q.data ?? []} carregando={q.isPending} mostrarVendedor={isAdmin} />}
      </section>

      <button className="fab so-mobile" onClick={() => novo.abrir(null, vendedor || undefined)}><IcMais />Novo</button>
    </div>
  )
}

export function ListaRegistros({ registros, carregando, mostrarVendedor }: { registros: Registro[]; carregando: boolean; mostrarVendedor: boolean }) {
  const { perfil, isAdmin } = useAuth()
  const perfis = usePerfis()
  const categorias = useCategorias()
  const novo = useNovoRegistro()
  const toast = useToast()
  const qc = useQueryClient()
  const { confirmar, elemento } = useConfirmar()
  const nomes = useMemo(() => new Map((perfis.data ?? []).map((p) => [p.id, p.nome])), [perfis.data])
  const cats = useMemo(() => new Map((categorias.data ?? []).map((c) => [c.id, c.nome])), [categorias.data])
  const podeEditar = (r: Registro) => isAdmin || (r.created_by === perfil?.id && r.vendedor_id === perfil?.id)

  async function excluir(r: Registro) {
    const ok = await confirmar({ titulo: 'Excluir registro?', texto: `${r.descricao} · ${fmtBRL2(r.valor)} em ${rotuloData(r.data)}. A exclusão fica registrada no histórico.`, acao: 'Excluir', perigo: true })
    if (!ok) return
    try {
      await api.excluirRegistro(r.id)
      qc.invalidateQueries({ queryKey: ['registros'] })
      qc.invalidateQueries({ queryKey: ['vendas'] })
      toast('Registro excluído.')
    } catch (e) {
      toast(mensagemErro(e), 'erro')
    }
  }

  if (carregando)
    return <div className="lista">{Array.from({ length: 4 }, (_, i) => <Esqueleto key={i} altura={58} raio={16} />)}</div>
  if (!registros.length) return <Vazio icone={<IcRegistros />} titulo="Nenhum registro no período" texto="Use o botão “Novo registro” para lançar." />

  // agrupa por dia no mobile
  const porDia = new Map<string, Registro[]>()
  for (const r of registros) porDia.set(r.data, [...(porDia.get(r.data) ?? []), r])

  const sinal = (r: Registro) => (r.tipo === 'devolucao' ? -r.valor : r.valor)
  return (
    <>
      {elemento}
      <div className="so-mobile" style={{ display: 'grid', gap: 14 }}>
        {[...porDia.entries()].map(([dia, rs]) => (
          <div key={dia} style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }} className="small">
              <b>{rotuloDiaLongo(dia)}</b>
              <span className="num dim">{fmtBRL(rs.reduce((t, r) => t + sinal(r), 0))}</span>
            </div>
            {rs.map((r) => (
              <button key={r.id} className="item" onClick={() => novo.abrir(r)}>
                <span className="avatar" style={r.tipo === 'devolucao' ? { background: 'var(--red-soft)', color: 'var(--red)' } : undefined}>{r.tipo === 'devolucao' ? 'DV' : (cats.get(r.categoria_id ?? '') ?? 'R').slice(0, 2).toUpperCase()}</span>
                <span style={{ minWidth: 0 }}>
                  <span className="t" style={{ display: 'block' }}>{r.descricao}</span>
                  <span className="s" style={{ display: 'block' }}>
                    {[mostrarVendedor ? nomes.get(r.vendedor_id) : null, r.cliente, cats.get(r.categoria_id ?? '')].filter(Boolean).join(' · ') || 'Sem detalhes'}
                    {!podeEditar(r) && ' · somente leitura'}
                  </span>
                </span>
                <span className={`v ${r.tipo === 'devolucao' ? 'neg' : ''}`}>{fmtBRL2(sinal(r))}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="tabela-wrap so-desktop">
        <table className="tabela">
          <thead>
            <tr>
              <th>Data</th>{mostrarVendedor && <th>Vendedor</th>}<th>Descrição</th><th>Cliente</th><th>Categoria</th><th className="r">Valor</th><th>Atualizado</th><th style={{ width: 44 }}><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {registros.map((r) => (
              <tr key={r.id}>
                <td className="num">{rotuloData(r.data)}</td>
                {mostrarVendedor && <td>{nomes.get(r.vendedor_id) ?? '—'}</td>}
                <td>
                  <span className="bold">{r.descricao}</span>
                  {r.tipo === 'devolucao' && <span className="badge critico" style={{ marginLeft: 6 }}>Devolução</span>}
                  {r.observacoes && <div className="xs dim" style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.observacoes}</div>}
                </td>
                <td>{r.cliente ?? <span className="faint">—</span>}</td>
                <td>{cats.get(r.categoria_id ?? '') ?? <span className="faint">—</span>}</td>
                <td className={`r bold ${r.tipo === 'devolucao' ? 'neg' : ''}`}>{fmtBRL2(sinal(r))}</td>
                <td className="small dim" title={`Criado por ${nomes.get(r.created_by ?? '') ?? (r.created_by === perfil?.id ? 'você' : '—')}`}>{relativo(r.updated_at)}</td>
                <td>
                  <MenuAcoes gatilho={<IcMenu />}>
                    {(fechar) => (
                      <>
                        <button onClick={() => { fechar(); novo.abrir(r) }}><IcEditar />{podeEditar(r) ? 'Editar' : 'Ver detalhes'}</button>
                        {podeEditar(r) && <button onClick={() => { fechar(); excluir(r) }}><IcLixo />Excluir</button>}
                      </>
                    )}
                  </MenuAcoes>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
