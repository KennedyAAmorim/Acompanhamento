import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider'
import { iniciarSincronizacao, limparErroSync, useSync } from '../services/sincronizacao'
import { mesAtual, relativo, rotuloMes, somarMeses, type Mes } from '../lib/datas'
import { iniciais } from '../lib/formato'
import { aplicarTema, temaEscuroAtivo } from '../lib/plataforma'
import { useToast } from './ui'
import {
  IcAuditoria, IcConfig, IcEquipe, IcLua, IcMais, IcMenu, IcMeta, IcPainel, IcPerfil, IcRanking, IcRegistros, IcRelatorio, IcSair, IcSol, IcUsuarioMais,
} from './Icones'
import { NovoRegistroGlobal, useNovoRegistro } from '../pages/registros/NovoRegistro'

/* ------------------------------------------------------------------ mês selecionado (global) */
const MesCtx = createContext<{ mes: Mes; setMes: (m: Mes) => void }>({ mes: mesAtual(), setMes: () => {} })
export const useMes = () => useContext(MesCtx)

export function SeletorMes({ compacto }: { compacto?: boolean }) {
  const { mes, setMes } = useMes()
  const opcoes = Array.from({ length: 18 }, (_, i) => somarMeses(mesAtual(), -i))
  return (
    <label className="chip on" title="Período de apuração">
      <span className="sr-only">Mês</span>
      <select value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mês de apuração">
        {opcoes.map((m) => (
          <option key={m} value={m}>
            {compacto ? rotuloMes(m).replace(' de ', '/') : rotuloMes(m)}
          </option>
        ))}
      </select>
    </label>
  )
}

/* ------------------------------------------------------------------ navegação */
interface ItemNav { to: string; rotulo: string; curto?: string; icone: ReactNode; grupo?: string }

const NAV_ADMIN: ItemNav[] = [
  { to: '/', rotulo: 'Painel da equipe', curto: 'Painel', icone: <IcPainel />, grupo: 'Gestão' },
  { to: '/performance', rotulo: 'Performance individual', curto: 'Equipe', icone: <IcEquipe />, grupo: 'Gestão' },
  { to: '/ranking', rotulo: 'Ranking', icone: <IcRanking />, grupo: 'Gestão' },
  { to: '/registros', rotulo: 'Registros', icone: <IcRegistros />, grupo: 'Operação' },
  { to: '/metas', rotulo: 'Metas e períodos', curto: 'Metas', icone: <IcMeta />, grupo: 'Operação' },
  { to: '/relatorios', rotulo: 'Relatórios', icone: <IcRelatorio />, grupo: 'Operação' },
  { to: '/usuarios', rotulo: 'Usuários e acessos', curto: 'Usuários', icone: <IcUsuarioMais />, grupo: 'Administração' },
  { to: '/auditoria', rotulo: 'Histórico de alterações', curto: 'Auditoria', icone: <IcAuditoria />, grupo: 'Administração' },
  { to: '/configuracoes', rotulo: 'Configurações', icone: <IcConfig />, grupo: 'Administração' },
]
const TAB_ADMIN = ['/', '/performance', '+', '/registros', '/metas']

const NAV_VENDEDOR: ItemNav[] = [
  { to: '/', rotulo: 'Meu painel', curto: 'Início', icone: <IcPainel /> },
  { to: '/registros', rotulo: 'Meus registros', curto: 'Registros', icone: <IcRegistros /> },
  { to: '/metas', rotulo: 'Minhas metas', curto: 'Metas', icone: <IcMeta /> },
  { to: '/relatorios', rotulo: 'Meus relatórios', curto: 'Relatórios', icone: <IcRelatorio /> },
  { to: '/perfil', rotulo: 'Meu perfil', curto: 'Perfil', icone: <IcPerfil /> },
]
const TAB_VENDEDOR = ['/', '/registros', '+', '/metas', '/perfil']

function IndicadorSync() {
  const s = useSync()
  const toast = useToast()
  useEffect(() => {
    if (s.ultimoErro) {
      toast(s.ultimoErro, 'erro')
      limparErroSync()
    }
  }, [s.ultimoErro, toast])
  let classe = 'ok'
  let texto = 'Ao vivo'
  let titulo = 'Conectado: atualizações chegam em tempo real'
  if (!s.online) {
    classe = 'offline'
    texto = s.pendentes ? `Offline · ${s.pendentes} na fila` : 'Offline'
    titulo = 'Sem internet. Registros novos ficam guardados e são enviados ao reconectar.'
  } else if (s.enviando || s.pendentes) {
    classe = 'alerta'
    texto = s.enviando ? 'Enviando…' : `${s.pendentes} pendente(s)`
    titulo = 'Enviando registros feitos sem conexão'
  } else if (s.tempoReal === 'conectando') {
    classe = 'alerta'
    texto = 'Conectando…'
  } else if (s.tempoReal !== 'conectado') {
    classe = 'alerta'
    texto = 'Sincronizando'
    titulo = 'Tempo real indisponível: os dados são atualizados ao voltar para o app'
  }
  if (classe === 'ok' && s.ultimoEvento) titulo += ` · última atualização ${relativo(s.ultimoEvento)}`
  return (
    <span className={`sync ${classe}`} title={titulo} role="status" aria-live="polite">
      <span className="ponto" />
      <span>{texto}</span>
    </span>
  )
}

function BotaoTema() {
  const [escuro, setEscuro] = useState(temaEscuroAtivo)
  useEffect(() => {
    const f = () => setEscuro(temaEscuroAtivo())
    window.addEventListener('tema-alterado', f)
    return () => window.removeEventListener('tema-alterado', f)
  }, [])
  return (
    <button className="btn fantasma icone peq" onClick={() => aplicarTema(escuro ? 'claro' : 'escuro')} aria-label={escuro ? 'Usar tema claro' : 'Usar tema escuro'} title={escuro ? 'Tema claro' : 'Tema escuro'}>
      {escuro ? <IcSol /> : <IcLua />}
    </button>
  )
}

export function Layout() {
  const { perfil, isAdmin, sair } = useAuth()
  const qc = useQueryClient()
  const loc = useLocation()
  const nav = useNavigate()
  const [mes, setMesEstado] = useState<Mes>(() => sessionStorage.getItem('mka-perf-mes') ?? mesAtual())
  const [maisAberto, setMaisAberto] = useState(false)
  const novo = useNovoRegistro()
  const setMes = (m: Mes) => {
    sessionStorage.setItem('mka-perf-mes', m)
    setMesEstado(m)
  }

  useEffect(() => iniciarSincronizacao(qc), [qc])
  useEffect(() => {
    window.scrollTo({ top: 0 })
    setMaisAberto(false)
  }, [loc.pathname])

  const itens = isAdmin ? NAV_ADMIN : NAV_VENDEDOR
  const tabs = isAdmin ? TAB_ADMIN : TAB_VENDEDOR
  const atual = itens.find((i) => (i.to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(i.to)))
  const grupos = [...new Set(itens.map((i) => i.grupo ?? ''))]

  return (
    <MesCtx.Provider value={{ mes, setMes }}>
      <div className="shell">
        <aside className="sidebar" aria-label="Navegação principal">
          <div className="cab">
            <div className="logo">KA</div>
            <div>
              <b>Mesa KA</b>
              <span>Performance comercial</span>
            </div>
          </div>
          <nav>
            {grupos.map((g) => (
              <div key={g}>
                {g && <div className="nav-grupo">{g}</div>}
                {itens.filter((i) => (i.grupo ?? '') === g).map((i) => (
                  <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => `nav-item${isActive ? ' ativo' : ''}`}>
                    {i.icone}
                    {i.rotulo}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="rodape">
            <NavLink to="/perfil" className={({ isActive }) => `nav-item${isActive ? ' ativo' : ''}`}>
              <span className="avatar" style={{ width: 28, height: 28, borderRadius: 9, fontSize: '0.65rem' }}>{iniciais(perfil?.nome ?? '')}</span>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{perfil?.nome}</span>
            </NavLink>
            <button className="nav-item" style={{ border: 0, background: 'transparent', cursor: 'pointer', width: '100%' }} onClick={() => sair()}>
              <IcSair /> Sair
            </button>
          </div>
        </aside>

        <header className="topbar glass">
          <div className="marca">
            <div className="logo">KA</div>
            <div className="titulo">
              <b>{atual?.rotulo ?? 'Mesa KA'}</b>
              <span>{isAdmin ? 'Supervisor' : perfil?.nome}</span>
            </div>
          </div>
          <div className="acoes">
            <IndicadorSync />
            <BotaoTema />
            {isAdmin && (
              <div style={{ position: 'relative' }} className="so-mobile">
                <button className="btn fantasma icone peq" aria-label="Mais opções" aria-expanded={maisAberto} onClick={() => setMaisAberto((v) => !v)}>
                  <IcMenu />
                </button>
                {maisAberto && (
                  <div className="menu glass" role="menu">
                    {NAV_ADMIN.filter((i) => !TAB_ADMIN.includes(i.to)).map((i) => (
                      <button key={i.to} onClick={() => nav(i.to)}>{i.icone}{i.rotulo}</button>
                    ))}
                    <button onClick={() => nav('/perfil')}><IcPerfil />Meu perfil</button>
                    <hr />
                    <button onClick={() => sair()}><IcSair />Sair</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="main" id="conteudo">
          <Outlet />
        </main>

        <nav className="tabbar glass" aria-label="Navegação rápida">
          {tabs.map((t) => {
            if (t === '+')
              return (
                <button key="+" className="tab" onClick={() => novo.abrir()} aria-label="Novo registro">
                  <span className="tab-mais" style={{ display: 'grid', placeItems: 'center' }}><IcMais /></span>
                </button>
              )
            const i = itens.find((x) => x.to === t)!
            return (
              <NavLink key={t} to={t} end={t === '/'} className={({ isActive }) => `tab${isActive ? ' ativo' : ''}`}>
                {i.icone}
                <span>{i.curto ?? i.rotulo}</span>
              </NavLink>
            )
          })}
        </nav>
        <NovoRegistroGlobal />
      </div>
    </MesCtx.Provider>
  )
}
