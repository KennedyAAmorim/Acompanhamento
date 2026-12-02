/**
 * Relatórios com dados reais do banco (respeitando a RLS) e exportação Excel/PDF.
 * As bibliotecas de exportação são carregadas só quando o usuário exporta.
 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../services/api'
import { useAuth } from '../../auth/AuthProvider'
import { calendarioDe, useCategorias, useEquipes, useMetas, usePerfis, usePeriodos } from '../../hooks/dados'
import { ErroCarregar, Esqueleto, Kpi, useToast } from '../../components/ui'
import { IcDownload } from '../../components/Icones'
import { SeletorPeriodo, intervaloDe, type Periodo } from '../registros/Registros'
import { fmtBRL, fmtPct } from '../../lib/formato'
import { hojeISO, mesAtual, mesDe, rotuloData, rotuloDataHora, type ISODate } from '../../lib/datas'
import { calcularIndicadores, diasUteisDoMes, progressoDias } from '../../lib/metricas'

type Visao = 'vendedor' | 'dia' | 'categoria' | 'detalhado'

interface Tabela { titulo: string; colunas: { titulo: string; num?: 'brl' | 'pct' | 'int' }[]; linhas: (string | number | null)[][] }

export function Relatorios() {
  const { isAdmin, perfil } = useAuth()
  const toast = useToast()
  const perfis = usePerfis()
  const categorias = useCategorias()
  const equipes = useEquipes()
  const [tipo, setTipo] = useState<Periodo>('mes')
  const [dataRef, setRef] = useState<ISODate>(hojeISO())
  const [ini, setIni] = useState<ISODate>(mesAtual())
  const [fim, setFim] = useState<ISODate>(hojeISO())
  const [vendedor, setVendedor] = useState('')
  const [equipe, setEquipe] = useState('')
  const [categoria, setCategoria] = useState('')
  const [visao, setVisao] = useState<Visao>('vendedor')
  const [exportando, setExportando] = useState<string | null>(null)
  const [de, ate] = intervaloDe(tipo, dataRef, ini, fim)
  const mesRef = mesDe(de)
  const metas = useMetas(mesRef, mesRef)
  const periodos = usePeriodos(mesRef, mesRef)

  const registros = useQuery({
    queryKey: ['registros', 'relatorio', de, ate, vendedor, categoria],
    queryFn: () => api.registros({ de, ate, vendedorId: vendedor || undefined, categoriaId: categoria || undefined }),
  })

  const nomes = useMemo(() => new Map((perfis.data ?? (perfil ? [perfil] : [])).map((p) => [p.id, p])), [perfis.data, perfil])
  const cats = useMemo(() => new Map((categorias.data ?? []).map((c) => [c.id, c.nome])), [categorias.data])

  const dados = useMemo(() => {
    let l = registros.data ?? []
    if (equipe) l = l.filter((r) => nomes.get(r.vendedor_id)?.equipe_id === equipe)
    return l
  }, [registros.data, equipe, nomes])

  const liquido = (v: number, t: string) => (t === 'devolucao' ? -v : v)
  const total = dados.reduce((t, r) => t + liquido(r.valor, r.tipo), 0)

  const tabela = useMemo<Tabela>(() => {
    if (visao === 'detalhado') {
      return {
        titulo: 'Registros detalhados',
        colunas: [{ titulo: 'Data' }, { titulo: 'Vendedor' }, { titulo: 'Tipo' }, { titulo: 'Descrição' }, { titulo: 'Cliente' }, { titulo: 'Categoria' }, { titulo: 'Valor', num: 'brl' }, { titulo: 'Criado em' }, { titulo: 'Atualizado em' }],
        linhas: dados.map((r) => [rotuloData(r.data), nomes.get(r.vendedor_id)?.nome ?? '', r.tipo === 'venda' ? 'Venda' : 'Devolução', r.descricao, r.cliente ?? '', cats.get(r.categoria_id ?? '') ?? '', liquido(r.valor, r.tipo), rotuloDataHora(r.created_at), rotuloDataHora(r.updated_at)]),
      }
    }
    if (visao === 'dia') {
      const m = new Map<string, { v: number; n: number }>()
      for (const r of dados) {
        const x = m.get(r.data) ?? { v: 0, n: 0 }
        x.v += liquido(r.valor, r.tipo)
        x.n++
        m.set(r.data, x)
      }
      return {
        titulo: 'Faturamento por dia',
        colunas: [{ titulo: 'Data' }, { titulo: 'Registros', num: 'int' }, { titulo: 'Faturamento líquido', num: 'brl' }],
        linhas: [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, x]) => [rotuloData(d), x.n, x.v]),
      }
    }
    if (visao === 'categoria') {
      const m = new Map<string, number>()
      for (const r of dados) m.set(r.categoria_id ?? '', (m.get(r.categoria_id ?? '') ?? 0) + liquido(r.valor, r.tipo))
      return {
        titulo: 'Faturamento por categoria',
        colunas: [{ titulo: 'Categoria' }, { titulo: 'Faturamento líquido', num: 'brl' }, { titulo: 'Participação', num: 'pct' }],
        linhas: [...m.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => [cats.get(c) ?? 'Sem categoria', v, total ? v / total : null]),
      }
    }
    // por vendedor (com metas quando o período é um mês inteiro)
    const mesInteiro = tipo === 'mes'
    const cal = calendarioDe(mesRef, periodos.data)
    const prog = progressoDias(diasUteisDoMes(mesRef, cal), hojeISO())
    const m = new Map<string, { v: number; dev: number; n: number }>()
    for (const r of dados) {
      const x = m.get(r.vendedor_id) ?? { v: 0, dev: 0, n: 0 }
      if (r.tipo === 'venda') x.v += r.valor
      else x.dev += r.valor
      x.n++
      m.set(r.vendedor_id, x)
    }
    if (mesInteiro) for (const mt of metas.data ?? []) if (mt.profile_id && !mt.categoria_id && !m.has(mt.profile_id) && (!vendedor || mt.profile_id === vendedor) && (!equipe || nomes.get(mt.profile_id)?.equipe_id === equipe)) m.set(mt.profile_id, { v: 0, dev: 0, n: 0 })
    const linhas = [...m.entries()].map(([id, x]) => {
      const meta = mesInteiro ? (metas.data ?? []).filter((mt) => mt.profile_id === id && (categoria ? mt.categoria_id === categoria : !mt.categoria_id)).reduce((t, mt) => t + mt.valor, 0) : 0
      const ind = calcularIndicadores(meta, x.v - x.dev, prog)
      return [nomes.get(id)?.nome ?? '—', x.n, x.v, x.dev, x.v - x.dev, ...(mesInteiro ? [meta || null, ind.atingimento, meta ? ind.gap : null, ind.projecao] : [])] as (string | number | null)[]
    }).sort((a, b) => Number(b[4]) - Number(a[4]))
    return {
      titulo: 'Resultado por vendedor',
      colunas: [{ titulo: 'Vendedor' }, { titulo: 'Registros', num: 'int' }, { titulo: 'Vendas', num: 'brl' }, { titulo: 'Devoluções', num: 'brl' }, { titulo: 'Líquido', num: 'brl' },
        ...(mesInteiro ? [{ titulo: 'Meta', num: 'brl' as const }, { titulo: 'Atingimento', num: 'pct' as const }, { titulo: 'Gap', num: 'brl' as const }, { titulo: 'Projeção', num: 'brl' as const }] : [])],
      linhas,
    }
  }, [visao, dados, nomes, cats, total, tipo, mesRef, periodos.data, metas.data, vendedor, equipe, categoria])

  const fmtCel = (v: string | number | null, num?: 'brl' | 'pct' | 'int') => (v == null ? '—' : num === 'brl' ? fmtBRL(Number(v)) : num === 'pct' ? fmtPct(Number(v)) : String(v))
  const filtrosTxt = [
    `Período: ${rotuloData(de)}${de !== ate ? ` a ${rotuloData(ate)}` : ''}`,
    vendedor && `Vendedor: ${nomes.get(vendedor)?.nome}`,
    equipe && `Equipe: ${equipes.data?.find((e) => e.id === equipe)?.nome}`,
    categoria && `Categoria: ${cats.get(categoria)}`,
  ].filter(Boolean).join(' · ')
  const nomeArquivo = `relatorio-${visao}-${de}_${ate}`

  async function exportarExcel() {
    setExportando('xlsx')
    try {
      const { default: writeXlsxFile } = await import('write-excel-file/browser')
      const cab = tabela.colunas.map((c) => ({ value: c.titulo, fontWeight: 'bold' as const, backgroundColor: '#E8F0EB' }))
      const corpo = tabela.linhas.map((l) =>
        l.map((v, i) => {
          const n = tabela.colunas[i].num
          if (v == null) return null
          if (n === 'brl') return { type: Number, value: Number(v), format: '"R$" #,##0.00' }
          if (n === 'pct') return { type: Number, value: Number(v), format: '0.0%' }
          if (n === 'int') return { type: Number, value: Number(v) }
          return { type: String, value: String(v) }
        }),
      )
      await writeXlsxFile([[{ value: tabela.titulo, fontWeight: 'bold' as const }], [{ value: filtrosTxt }], [], cab, ...corpo] as never, {
        columns: tabela.colunas.map((c) => ({ width: c.num ? 16 : 26 })),
      }).toFile(`${nomeArquivo}.xlsx`)
    } catch (e) {
      toast(`Falha ao exportar Excel: ${(e as Error).message}`, 'erro')
    } finally {
      setExportando(null)
    }
  }

  async function exportarPdf() {
    setExportando('pdf')
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
      const doc = new jsPDF({ orientation: tabela.colunas.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' })
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(14)
      doc.text(`Mesa KA · ${tabela.titulo}`, 40, 44)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)
      doc.setTextColor(90)
      doc.text(`${filtrosTxt} · Total líquido: ${fmtBRL(total)} · Gerado em ${rotuloDataHora(new Date().toISOString())}`, 40, 60)
      autoTable(doc, {
        startY: 74,
        head: [tabela.colunas.map((c) => c.titulo)],
        body: tabela.linhas.map((l) => l.map((v, i) => fmtCel(v, tabela.colunas[i].num))),
        styles: { fontSize: 8, cellPadding: 4 },
        headStyles: { fillColor: [31, 107, 78] },
        columnStyles: Object.fromEntries(tabela.colunas.map((c, i) => [i, { halign: c.num ? 'right' : 'left' }])),
        alternateRowStyles: { fillColor: [246, 248, 246] },
      })
      doc.save(`${nomeArquivo}.pdf`)
    } catch (e) {
      toast(`Falha ao exportar PDF: ${(e as Error).message}`, 'erro')
    } finally {
      setExportando(null)
    }
  }

  const vendas = dados.filter((r) => r.tipo === 'venda').reduce((t, r) => t + r.valor, 0)
  return (
    <div className="page">
      <div className="cab-pagina">
        <div>
          <span className="eyebrow">Relatórios</span>
          <h1>{tabela.titulo}</h1>
          <p className="sub">{filtrosTxt}</p>
        </div>
        <div className="direita">
          <button className="btn" onClick={exportarExcel} disabled={!!exportando || !tabela.linhas.length}>{exportando === 'xlsx' ? <span className="spinner" /> : <IcDownload />}Excel</button>
          <button className="btn" onClick={exportarPdf} disabled={!!exportando || !tabela.linhas.length}>{exportando === 'pdf' ? <span className="spinner" /> : <IcDownload />}PDF</button>
        </div>
      </div>

      <div className="card" style={{ display: 'grid', gap: 10, padding: 14 }}>
        <SeletorPeriodo tipo={tipo} setTipo={setTipo} dataRef={dataRef} setRef={setRef} ini={ini} setIni={setIni} fim={fim} setFim={setFim} />
        <div className="filtros">
          <div className="seg" role="group" aria-label="Visão">
            {([['vendedor', 'Por vendedor'], ['dia', 'Por dia'], ['categoria', 'Por categoria'], ['detalhado', 'Detalhado']] as const).map(([v, r]) => (
              <button key={v} aria-pressed={visao === v} onClick={() => setVisao(v)}>{r}</button>
            ))}
          </div>
          {isAdmin && (equipes.data?.length ?? 0) > 1 && (
            <label className={`chip${equipe ? ' on' : ''}`}>
              <select value={equipe} onChange={(e) => setEquipe(e.target.value)} aria-label="Equipe">
                <option value="">Todas as equipes</option>
                {equipes.data!.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
              </select>
            </label>
          )}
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
        </div>
      </div>

      <div className="grade g-kpis">
        <Kpi rotulo="Faturamento líquido" valor={fmtBRL(total)} />
        <Kpi rotulo="Vendas" valor={fmtBRL(vendas)} />
        <Kpi rotulo="Devoluções" valor={fmtBRL(vendas - total)} />
        <Kpi rotulo="Registros" valor={dados.length} />
      </div>

      <section className="card">
        {registros.error ? <ErroCarregar erro={registros.error} /> : registros.isPending ? <Esqueleto altura={220} /> : !tabela.linhas.length ? (
          <p className="dim">Sem dados para os filtros selecionados.</p>
        ) : (
          <div className="tabela-wrap">
            <table className="tabela">
              <thead><tr>{tabela.colunas.map((c) => <th key={c.titulo} className={c.num ? 'r' : ''}>{c.titulo}</th>)}</tr></thead>
              <tbody>
                {tabela.linhas.map((l, i) => (
                  <tr key={i}>{l.map((v, j) => <td key={j} className={tabela.colunas[j].num ? 'r' : ''}>{fmtCel(v, tabela.colunas[j].num)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
