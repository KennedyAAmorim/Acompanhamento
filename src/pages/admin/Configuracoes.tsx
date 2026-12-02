import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { useCategorias, useEquipes } from '../../hooks/dados'
import { CarregandoPagina, ErroCarregar, useConfirmar, useToast } from '../../components/ui'
import { mensagemErro } from '../../lib/supabase'
import type { Categoria } from '../../lib/tipos'

export function Configuracoes() {
  const categorias = useCategorias()
  const equipes = useEquipes()
  const qc = useQueryClient()
  const toast = useToast()
  const { confirmar, elemento } = useConfirmar()
  const [novaCat, setNovaCat] = useState('')
  const [novaEquipe, setNovaEquipe] = useState('')

  if (categorias.isPending || equipes.isPending) return <CarregandoPagina />
  if (categorias.error || equipes.error) return <div className="page"><ErroCarregar erro={categorias.error ?? equipes.error} /></div>

  async function exec(f: () => Promise<unknown>, chave: string, msg: string) {
    try {
      await f()
      qc.invalidateQueries({ queryKey: [chave] })
      toast(msg)
    } catch (e) {
      toast(mensagemErro(e), 'erro')
    }
  }

  const salvarCat = (c: Partial<Categoria> & { nome: string }) => exec(() => api.salvarCategoria(c), 'categorias', 'Categoria salva.')

  return (
    <div className="page">
      {elemento}
      <div className="cab-pagina">
        <div>
          <span className="eyebrow">Administração</span>
          <h1>Configurações</h1>
          <p className="sub">Categorias (indicadores comerciais) e equipes usadas nos filtros, registros e metas.</p>
        </div>
      </div>
      <div className="grade g-2">
        <section className="card">
          <div className="card-cab"><div><h2>Categorias / unidades de negócio</h2><p className="sub">Desativar oculta dos novos registros, mantendo o histórico.</p></div></div>
          <div className="lista">
            {categorias.data!.map((c) => (
              <div key={c.id} className="item" style={{ cursor: 'default', gridTemplateColumns: '1fr auto' }}>
                <input className="input" defaultValue={c.nome} aria-label={`Nome da categoria ${c.nome}`} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== c.nome && salvarCat({ id: c.id, nome: e.target.value.trim() })} style={{ minHeight: 40, opacity: c.ativo ? 1 : 0.55 }} />
                <label className="check small"><input type="checkbox" checked={c.ativo} onChange={(e) => salvarCat({ id: c.id, nome: c.nome, ativo: e.target.checked })} />Ativa</label>
              </div>
            ))}
          </div>
          <form className="linha-campos" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); if (novaCat.trim()) { salvarCat({ nome: novaCat.trim(), ordem: (categorias.data!.at(-1)?.ordem ?? 0) + 1 }); setNovaCat('') } }}>
            <input className="input" placeholder="Nova categoria" value={novaCat} onChange={(e) => setNovaCat(e.target.value)} maxLength={60} />
            <button className="btn primario" disabled={!novaCat.trim()}>Adicionar</button>
          </form>
        </section>

        <section className="card">
          <div className="card-cab"><div><h2>Equipes</h2><p className="sub">Para filtrar o painel e os relatórios por equipe.</p></div></div>
          <div className="lista">
            {equipes.data!.map((e) => (
              <div key={e.id} className="item" style={{ cursor: 'default', gridTemplateColumns: '1fr auto' }}>
                <input className="input" defaultValue={e.nome} aria-label={`Nome da equipe ${e.nome}`} onBlur={(ev) => ev.target.value.trim() && ev.target.value.trim() !== e.nome && exec(() => api.salvarEquipe({ id: e.id, nome: ev.target.value.trim() }), 'equipes', 'Equipe salva.')} style={{ minHeight: 40 }} />
                <button className="btn perigo peq" onClick={async () => { if (await confirmar({ titulo: `Excluir a equipe ${e.nome}?`, texto: 'Os vendedores dela ficam sem equipe. Nenhum registro é apagado.', acao: 'Excluir', perigo: true })) exec(() => api.excluirEquipe(e.id), 'equipes', 'Equipe excluída.') }}>Excluir</button>
              </div>
            ))}
          </div>
          <form className="linha-campos" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); if (novaEquipe.trim()) { exec(() => api.salvarEquipe({ nome: novaEquipe.trim() }), 'equipes', 'Equipe criada.'); setNovaEquipe('') } }}>
            <input className="input" placeholder="Nova equipe" value={novaEquipe} onChange={(e) => setNovaEquipe(e.target.value)} maxLength={80} />
            <button className="btn primario" disabled={!novaEquipe.trim()}>Adicionar</button>
          </form>
        </section>
      </div>
    </div>
  )
}

