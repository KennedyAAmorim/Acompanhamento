import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../services/api'
import { usePerfis, useCategorias } from '../../hooks/dados'
import { ErroCarregar, Esqueleto, Sheet, Vazio } from '../../components/ui'
import { IcAuditoria } from '../../components/Icones'
import { hojeISO, rotuloDataHora, somarDias } from '../../lib/datas'
import { fmtBRL2 } from '../../lib/formato'
import type { LogAuditoria } from '../../lib/tipos'

const TABELAS: Record<string, string> = {
  registros: 'Registros', metas: 'Metas', profiles: 'Usuários', periodos: 'Períodos', categorias: 'Categorias', equipes: 'Equipes', convites: 'Convites',
}
const OPERACOES: Record<string, string> = {
  INSERT: 'Criou', UPDATE: 'Alterou', DELETE: 'Excluiu', CONVITE_ACEITO: 'Aceitou convite', SENHA_REDEFINIDA: 'Redefiniu senha', ENCERRAR_SESSOES: 'Encerrou sessões',
}
const CAMPOS: Record<string, string> = {
  valor: 'Valor', data: 'Data', descricao: 'Descrição', cliente: 'Cliente', categoria_id: 'Categoria', observacoes: 'Observações', tipo: 'Tipo', vendedor_id: 'Vendedor',
  deleted_at: 'Excluído em', nome: 'Nome', email: 'E-mail', papel: 'Perfil', ativo: 'Ativo', equipe_id: 'Equipe', mes: 'Mês', profile_id: 'Vendedor',
  fechado: 'Fechado', feriados: 'Feriados', trabalha_sabado: 'Trabalha sábado', user_id: 'Login', revogado_em: 'Revogado em', usado_em: 'Usado em',
}
const IGNORAR = new Set(['updated_at', 'created_at', 'updated_by', 'created_by', 'ultimo_acesso_em', 'id'])

function diferencas(l: LogAuditoria) {
  const a = l.antes ?? {}
  const d = l.depois ?? {}
  const chaves = [...new Set([...Object.keys(a), ...Object.keys(d)])].filter((k) => !IGNORAR.has(k))
  return chaves.filter((k) => JSON.stringify(a[k]) !== JSON.stringify(d[k])).map((k) => ({ campo: k, antes: a[k], depois: d[k] }))
}

export function Auditoria() {
  const perfis = usePerfis()
  const categorias = useCategorias()
  const [tabela, setTabela] = useState('')
  const [ator, setAtor] = useState('')
  const [dias, setDias] = useState(7)
  const [aberto, setAberto] = useState<LogAuditoria | null>(null)
  const de = `${somarDias(hojeISO(), -dias)}T00:00:00-03:00`
  const ate = `${somarDias(hojeISO(), 1)}T00:00:00-03:00`
  const q = useQuery({ queryKey: ['auditoria', tabela, ator, dias], queryFn: () => api.auditoria({ de, ate, tabela: tabela || undefined, ator: ator || undefined }) })
  const nomes = useMemo(() => new Map([...(perfis.data ?? []).map((p) => [p.id, p.nome] as const), ...(categorias.data ?? []).map((c) => [c.id, c.nome] as const)]), [perfis.data, categorias.data])

  const fmt = (campo: string, v: unknown) => {
    if (v == null || v === '') return '—'
    if (campo === 'valor') return fmtBRL2(Number(v))
    if (typeof v === 'string' && nomes.has(v)) return nomes.get(v)!
    if (typeof v === 'boolean') return v ? 'Sim' : 'Não'
    if (Array.isArray(v)) return v.join(', ') || '—'
    return String(v)
  }
  const resumo = (l: LogAuditoria) => {
    const obj = l.depois ?? l.antes ?? {}
    if (l.tabela === 'registros') return `${obj.descricao ?? ''} · ${fmtBRL2(Number(obj.valor ?? 0))} · ${nomes.get(String(obj.vendedor_id)) ?? ''}`
    if (l.tabela === 'metas') return `${nomes.get(String(obj.profile_id)) ?? 'Equipe'} · ${obj.mes} · ${fmtBRL2(Number(obj.valor ?? 0))}`
    if (l.tabela === 'profiles') return String(obj.nome ?? nomes.get(l.registro_id ?? '') ?? '')
    return String(obj.nome ?? obj.mes ?? '')
  }

  return (
    <div className="page">
      <div className="cab-pagina">
        <div>
          <span className="eyebrow">Administração</span>
          <h1>Histórico de alterações</h1>
          <p className="sub">Quem alterou o quê e quando. Registrado automaticamente pelo banco de dados.</p>
        </div>
      </div>
      <div className="filtros">
        <label className="chip on">
          <select value={dias} onChange={(e) => setDias(Number(e.target.value))} aria-label="Período">
            <option value={1}>Últimas 24 h</option><option value={7}>Últimos 7 dias</option><option value={30}>Últimos 30 dias</option><option value={90}>Últimos 90 dias</option>
          </select>
        </label>
        <label className={`chip${tabela ? ' on' : ''}`}>
          <select value={tabela} onChange={(e) => setTabela(e.target.value)} aria-label="Tipo de informação">
            <option value="">Todas as informações</option>
            {Object.entries(TABELAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className={`chip${ator ? ' on' : ''}`}>
          <select value={ator} onChange={(e) => setAtor(e.target.value)} aria-label="Usuário responsável">
            <option value="">Todos os usuários</option>
            {(perfis.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
      </div>
      <section className="card">
        {q.error ? <ErroCarregar erro={q.error} /> : q.isPending ? (
          <div className="lista">{Array.from({ length: 5 }, (_, i) => <Esqueleto key={i} altura={54} raio={16} />)}</div>
        ) : !q.data?.length ? (
          <Vazio icone={<IcAuditoria />} titulo="Nenhuma alteração no período" />
        ) : (
          <div className="lista">
            {q.data.map((l) => (
              <button key={l.id} className="item" onClick={() => setAberto(l)}>
                <span className="badge info">{TABELAS[l.tabela] ?? l.tabela}</span>
                <span style={{ minWidth: 0 }}>
                  <span className="t" style={{ display: 'block' }}>{l.ator_nome ?? 'Sistema'} · {OPERACOES[l.operacao] ?? l.operacao}{l.operacao === 'UPDATE' && l.depois?.deleted_at && !l.antes?.deleted_at ? ' (exclusão)' : ''}</span>
                  <span className="s" style={{ display: 'block' }}>{resumo(l)}</span>
                </span>
                <span className="xs dim" style={{ whiteSpace: 'nowrap' }}>{rotuloDataHora(l.ocorrido_em)}</span>
              </button>
            ))}
          </div>
        )}
        {q.data?.length === 300 && <p className="xs dim" style={{ marginTop: 10 }}>Mostrando as 300 alterações mais recentes. Use os filtros para refinar.</p>}
      </section>

      <Sheet aberto={!!aberto} aoFechar={() => setAberto(null)} titulo="Detalhe da alteração">
        {aberto && (
          <div className="form">
            <div className="small">
              <b>{aberto.ator_nome ?? 'Sistema'}</b> · {OPERACOES[aberto.operacao] ?? aberto.operacao} · {TABELAS[aberto.tabela] ?? aberto.tabela}
              <div className="dim">{rotuloDataHora(aberto.ocorrido_em)}</div>
            </div>
            <table className="tabela">
              <thead><tr><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead>
              <tbody>
                {(aberto.operacao === 'UPDATE' ? diferencas(aberto) : Object.keys(aberto.depois ?? aberto.antes ?? {}).filter((k) => !IGNORAR.has(k)).map((k) => ({ campo: k, antes: aberto.antes?.[k], depois: aberto.depois?.[k] }))).map((d) => (
                  <tr key={d.campo}><td className="bold">{CAMPOS[d.campo] ?? d.campo}</td><td className="dim">{fmt(d.campo, d.antes)}</td><td>{fmt(d.campo, d.depois)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Sheet>
    </div>
  )
}
