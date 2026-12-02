import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { useConfirmar } from '../components/ui'
import { IcCadeado, IcLua, IcRelatorio, IcSair, IcSol } from '../components/Icones'
import { aplicarSemVidro, aplicarTema, detectarPlataforma, instalado, semVidroSalvo, temaSalvo, type Tema } from '../lib/plataforma'
import { iniciais } from '../lib/formato'

/* ------------------------------------------------------------------ perfil (todos) */
export function Perfil() {
  const { perfil, isAdmin, sair } = useAuth()
  const { confirmar, elemento } = useConfirmar()
  const [tema, setTema] = useState<Tema>(temaSalvo())
  const [semVidro, setSemVidro] = useState(semVidroSalvo())
  const plataforma = detectarPlataforma()
  if (!perfil) return null
  return (
    <div className="page" style={{ maxWidth: 720 }}>
      {elemento}
      <div className="cab-pagina">
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span className="avatar g">{iniciais(perfil.nome)}</span>
          <div>
            <h1>{perfil.nome}</h1>
            <p className="sub">{perfil.email} · {isAdmin ? 'Administrador' : 'Vendedor'}</p>
          </div>
        </div>
      </div>

      <section className="card form">
        <h2>Aparência</h2>
        <div className="seg" role="group" aria-label="Tema">
          {([['sistema', 'Automático'], ['claro', 'Claro'], ['escuro', 'Escuro']] as const).map(([t, r]) => (
            <button key={t} aria-pressed={tema === t} onClick={() => { aplicarTema(t); setTema(t) }}>
              {t === 'claro' ? <IcSol style={{ width: 14, verticalAlign: -2 }} /> : t === 'escuro' ? <IcLua style={{ width: 14, verticalAlign: -2 }} /> : null} {r}
            </button>
          ))}
        </div>
        <label className="check"><input type="checkbox" checked={semVidro} onChange={(e) => { aplicarSemVidro(e.target.checked); setSemVidro(e.target.checked) }} />Reduzir transparência (superfícies sólidas)</label>
        <p className="xs dim">O app também respeita as preferências do sistema: modo escuro, tamanho de fonte, alto contraste e redução de movimento.</p>
      </section>

      {!instalado() && (
        <section className="card form">
          <h2>Instalar o app</h2>
          {plataforma === 'ios' ? (
            <p className="small dim">No Safari, toque em <b>Compartilhar</b> e depois em <b>Adicionar à Tela de Início</b>. O app abre em tela cheia, como um aplicativo.</p>
          ) : plataforma === 'android' ? (
            <p className="small dim">No Chrome, toque no menu <b>⋮</b> e depois em <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>).</p>
          ) : (
            <p className="small dim">No Chrome ou Edge, clique no ícone de instalar na barra de endereço. No Safari (macOS), use <b>Arquivo › Adicionar ao Dock</b>.</p>
          )}
        </section>
      )}

      <section className="card form">
        <h2>Conta e segurança</h2>
        <Link className="btn" to="/relatorios"><IcRelatorio />{isAdmin ? 'Relatórios' : 'Meus relatórios'}</Link>
        <p className="small dim"><IcCadeado style={{ width: 13, verticalAlign: -2 }} /> Para trocar a senha, use “Esqueci minha senha” na tela de login{isAdmin ? '' : ' ou peça um link ao supervisor'}.</p>
        <div className="linha-campos">
          <button className="btn" onClick={() => sair()}><IcSair />Sair deste dispositivo</button>
          <button className="btn perigo" onClick={async () => { if (await confirmar({ titulo: 'Sair de todos os dispositivos?', texto: 'Você precisará entrar novamente em todos os aparelhos.', acao: 'Sair de todos', perigo: true })) sair(true) }}>Sair de todos os dispositivos</button>
        </div>
      </section>
      <p className="xs faint" style={{ textAlign: 'center' }}>Mesa KA · Performance v{__APP_VERSION__}</p>
    </div>
  )
}
