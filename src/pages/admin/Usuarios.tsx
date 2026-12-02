import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { api } from '../../services/api'
import { useAuth } from '../../auth/AuthProvider'
import { useEquipes, usePerfis } from '../../hooks/dados'
import { CarregandoPagina, ErroCarregar, MenuAcoes, Sheet, Vazio, useConfirmar, useToast } from '../../components/ui'
import { IcCadeado, IcCopiar, IcEditar, IcEquipe, IcLink, IcMenu, IcSair, IcUsuarioMais, IcWhats } from '../../components/Icones'
import { iniciais } from '../../lib/formato'
import { relativo, rotuloDataHora } from '../../lib/datas'
import { mensagemErro } from '../../lib/supabase'
import type { Convite, Papel, Perfil } from '../../lib/tipos'

const esquema = z.object({
  nome: z.string().trim().min(2, 'Informe o nome completo.').max(120),
  email: z.string().trim().toLowerCase().email('E-mail inválido.'),
  papel: z.enum(['admin', 'vendedor']),
  equipe_id: z.string().uuid().nullable(),
})

type LinkGerado = { nome: string; url: string; expira: string; tipo: 'acesso' | 'redefinicao' }

const urlConvite = (token: string) => `${window.location.origin}${window.location.pathname}#/convite/${token}`

function status(p: Perfil, convites: Convite[]) {
  if (!p.ativo) return { rotulo: 'Desativado', classe: 'critico' }
  if (p.user_id) return { rotulo: 'Ativo', classe: 'ok' }
  const aberto = convites.find((c) => c.profile_id === p.id && !c.usado_em && !c.revogado_em && new Date(c.expira_em) > new Date())
  return aberto ? { rotulo: 'Convite pendente', classe: 'atencao' } : { rotulo: 'Sem convite válido', classe: '' }
}

export function Usuarios() {
  const { perfil: eu } = useAuth()
  const perfis = usePerfis()
  const equipes = useEquipes()
  const convites = useQuery({ queryKey: ['perfis', 'convites'], queryFn: api.convites })
  const qc = useQueryClient()
  const toast = useToast()
  const { confirmar, elemento } = useConfirmar()
  const [editando, setEditando] = useState<Perfil | 'novo' | null>(null)
  const [link, setLink] = useState<LinkGerado | null>(null)
  const [filtro, setFiltro] = useState<'ativos' | 'todos'>('ativos')

  const nomesEquipe = useMemo(() => new Map((equipes.data ?? []).map((e) => [e.id, e.nome])), [equipes.data])
  const lista = (perfis.data ?? []).filter((p) => filtro === 'todos' || p.ativo)

  const recarregar = () => {
    qc.invalidateQueries({ queryKey: ['perfis'] })
  }

  async function gerar(p: Perfil, tipo: 'acesso' | 'redefinicao') {
    try {
      const r = await api.gerarConvite(p.id, tipo, tipo === 'acesso' ? 72 : 24)
      setLink({ nome: p.nome, url: urlConvite(r.token), expira: r.expira_em, tipo })
      recarregar()
    } catch (e) {
      toast(mensagemErro(e), 'erro')
    }
  }

  async function alternarAtivo(p: Perfil) {
    const desativar = p.ativo
    const ok = await confirmar({
      titulo: desativar ? `Desativar ${p.nome}?` : `Reativar ${p.nome}?`,
      texto: desativar
        ? 'O acesso é bloqueado imediatamente e as sessões abertas são encerradas. Os registros e o histórico são preservados.'
        : 'O usuário volta a acessar com a mesma senha (se já tinha acesso).',
      acao: desativar ? 'Desativar' : 'Reativar',
      perigo: desativar,
    })
    if (!ok) return
    try {
      await api.atualizarPerfil(p.id, { ativo: !p.ativo })
      if (desativar) await api.revogarConvites(p.id)
      recarregar()
      toast(desativar ? 'Usuário desativado.' : 'Usuário reativado.')
    } catch (e) {
      toast(mensagemErro(e), 'erro')
    }
  }

  async function encerrar(p: Perfil) {
    const ok = await confirmar({ titulo: `Encerrar sessões de ${p.nome}?`, texto: 'Todos os dispositivos conectados precisarão entrar novamente.', acao: 'Encerrar sessões', perigo: true })
    if (!ok) return
    try {
      await api.encerrarSessoes(p.id)
      toast('Sessões encerradas.')
    } catch (e) {
      toast(mensagemErro(e), 'erro')
    }
  }

  if (perfis.isPending) return <CarregandoPagina />
  if (perfis.error) return <div className="page"><ErroCarregar erro={perfis.error} /></div>

  return (
    <div className="page">
      {elemento}
      <div className="cab-pagina">
        <div>
          <span className="eyebrow">Administração</span>
          <h1>Usuários e acessos</h1>
          <p className="sub">Cadastre vendedores, envie convites e controle quem acessa o app.</p>
        </div>
        <div className="direita">
          <div className="seg">
            <button aria-pressed={filtro === 'ativos'} onClick={() => setFiltro('ativos')}>Ativos</button>
            <button aria-pressed={filtro === 'todos'} onClick={() => setFiltro('todos')}>Todos</button>
          </div>
          <button className="btn primario" onClick={() => setEditando('novo')}><IcUsuarioMais />Novo usuário</button>
        </div>
      </div>

      <section className="card">
        {!lista.length ? (
          <Vazio icone={<IcEquipe />} titulo="Nenhum usuário" acao={<button className="btn primario" onClick={() => setEditando('novo')}>Cadastrar vendedor</button>} />
        ) : (
          <div className="lista">
            {lista.map((p) => {
              const s = status(p, convites.data ?? [])
              const souEu = p.id === eu?.id
              return (
                <div key={p.id} className="item" style={{ cursor: 'default' }}>
                  <span className="avatar">{iniciais(p.nome)}</span>
                  <span style={{ minWidth: 0, display: 'grid', gap: 2 }}>
                    <span className="t">{p.nome} {souEu && <span className="faint small">(você)</span>}</span>
                    <span className="s">{p.email ?? 'sem e-mail'} · {p.papel === 'admin' ? 'Administrador' : 'Vendedor'}{p.equipe_id ? ` · ${nomesEquipe.get(p.equipe_id) ?? ''}` : ''}</span>
                    <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span className={`badge ${s.classe}`}><span className="ponto" />{s.rotulo}</span>
                      {p.user_id && <span className="xs faint">último acesso {relativo(p.ultimo_acesso_em)}</span>}
                    </span>
                  </span>
                  <MenuAcoes gatilho={<IcMenu />} rotulo={`Ações para ${p.nome}`}>
                    {(fechar) => (
                      <>
                        <button onClick={() => { fechar(); setEditando(p) }}><IcEditar />Editar dados</button>
                        {p.ativo && !p.user_id && <button onClick={() => { fechar(); gerar(p, 'acesso') }}><IcLink />Gerar link de convite</button>}
                        {p.ativo && p.user_id && <button onClick={() => { fechar(); gerar(p, 'redefinicao') }}><IcCadeado />Redefinir acesso (nova senha)</button>}
                        {p.user_id && !souEu && <button onClick={() => { fechar(); encerrar(p) }}><IcSair />Encerrar sessões</button>}
                        {!souEu && (
                          <>
                            <hr />
                            <button onClick={() => { fechar(); alternarAtivo(p) }} style={{ color: p.ativo ? 'var(--red)' : undefined }}>{p.ativo ? 'Desativar usuário' : 'Reativar usuário'}</button>
                          </>
                        )}
                      </>
                    )}
                  </MenuAcoes>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {editando && (
        <FormUsuario
          perfil={editando === 'novo' ? null : editando}
          aoFechar={() => setEditando(null)}
          aoCriar={(p) => { setEditando(null); gerar(p, 'acesso') }}
        />
      )}
      {link && <LinkConvite link={link} aoFechar={() => setLink(null)} />}
    </div>
  )
}

function FormUsuario({ perfil, aoFechar, aoCriar }: { perfil: Perfil | null; aoFechar: () => void; aoCriar: (p: Perfil) => void }) {
  const equipes = useEquipes()
  const qc = useQueryClient()
  const toast = useToast()
  const [nome, setNome] = useState(perfil?.nome ?? '')
  const [email, setEmail] = useState(perfil?.email ?? '')
  const [papel, setPapel] = useState<Papel>(perfil?.papel ?? 'vendedor')
  const [equipe, setEquipe] = useState<string>(perfil?.equipe_id ?? equipes.data?.[0]?.id ?? '')
  const [erros, setErros] = useState<Record<string, string>>({})
  const [salvando, setSalvando] = useState(false)
  const emailTravado = !!perfil?.user_id

  async function salvar() {
    const r = esquema.safeParse({ nome, email, papel, equipe_id: equipe || null })
    if (!r.success) {
      const e: Record<string, string> = {}
      for (const i of r.error.issues) e[String(i.path[0])] ??= i.message
      return setErros(e)
    }
    setErros({})
    setSalvando(true)
    try {
      if (perfil) {
        const dados = emailTravado ? { nome: r.data.nome, papel: r.data.papel, equipe_id: r.data.equipe_id } : r.data
        await api.atualizarPerfil(perfil.id, dados)
        toast('Dados atualizados.')
        qc.invalidateQueries({ queryKey: ['perfis'] })
        aoFechar()
      } else {
        const novo = await api.criarPerfil(r.data)
        qc.invalidateQueries({ queryKey: ['perfis'] })
        aoCriar(novo)
      }
    } catch (e) {
      toast(mensagemErro(e), 'erro')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Sheet
      aberto
      aoFechar={aoFechar}
      titulo={perfil ? 'Editar usuário' : 'Novo usuário'}
      rodape={
        <>
          <button className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn primario" onClick={salvar} disabled={salvando}>{salvando && <span className="spinner" />}{perfil ? 'Salvar' : 'Cadastrar e gerar convite'}</button>
        </>
      }
    >
      <form className="form" onSubmit={(e) => { e.preventDefault(); salvar() }} noValidate>
        <label className="campo">
          <span>Nome completo</span>
          <input className="input" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" aria-invalid={!!erros.nome} />
          {erros.nome && <span className="erro">{erros.nome}</span>}
        </label>
        <label className="campo">
          <span>E-mail de acesso</span>
          <input className="input" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" disabled={emailTravado} aria-invalid={!!erros.email} />
          {emailTravado && <span className="ajuda">O e-mail não pode ser alterado depois que o acesso foi criado.</span>}
          {erros.email && <span className="erro">{erros.email}</span>}
        </label>
        <div className="linha-campos">
          <label className="campo">
            <span>Perfil</span>
            <select className="select" value={papel} onChange={(e) => setPapel(e.target.value as Papel)}>
              <option value="vendedor">Vendedor</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
          <label className="campo">
            <span>Equipe</span>
            <select className="select" value={equipe} onChange={(e) => setEquipe(e.target.value)}>
              <option value="">Sem equipe</option>
              {(equipes.data ?? []).map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </select>
          </label>
        </div>
        {papel === 'admin' && <div className="aviso small">Administradores veem e alteram os dados de toda a equipe.</div>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}

function LinkConvite({ link, aoFechar }: { link: LinkGerado; aoFechar: () => void }) {
  const toast = useToast()
  const acesso = link.tipo === 'acesso'
  const msg = acesso
    ? `Olá, ${link.nome.split(' ')[0]}! Este é o seu convite para o app de acompanhamento de vendas da equipe. Abra o link e crie sua senha (válido até ${rotuloDataHora(link.expira)}):\n${link.url}`
    : `Olá, ${link.nome.split(' ')[0]}! Use este link para criar uma nova senha no app da equipe (válido até ${rotuloDataHora(link.expira)}):\n${link.url}`
  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto)
      toast('Copiado.')
    } catch {
      toast('Não foi possível copiar. Selecione o link manualmente.', 'erro')
    }
  }
  async function compartilhar() {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Convite', text: msg })
      } catch { /* cancelado */ }
    } else window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener')
  }
  return (
    <Sheet aberto aoFechar={aoFechar} titulo={acesso ? 'Link de convite gerado' : 'Link de redefinição gerado'}>
      <div className="form">
        <div className="aviso info small">
          <IcCadeado />
          <span>Link individual de <b>{link.nome}</b>, uso único, válido até <b>{rotuloDataHora(link.expira)}</b>. Por segurança ele é exibido só agora — gerar outro invalida este.</span>
        </div>
        <textarea className="textarea" readOnly value={link.url} rows={3} onFocus={(e) => e.target.select()} style={{ fontSize: '0.8rem', fontFamily: 'ui-monospace, monospace' }} />
        <div className="linha-campos">
          <button className="btn" onClick={() => copiar(link.url)}><IcCopiar />Copiar link</button>
          <button className="btn" onClick={() => copiar(msg)}><IcCopiar />Copiar mensagem</button>
          <button className="btn primario" onClick={compartilhar}><IcWhats />Enviar</button>
        </div>
      </div>
    </Sheet>
  )
}
