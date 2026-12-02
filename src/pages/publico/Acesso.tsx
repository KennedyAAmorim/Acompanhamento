import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase, mensagemErro, configurado } from '../../lib/supabase'
import { conviteApi, type InfoConvite } from '../../services/api'
import { useAuth } from '../../auth/AuthProvider'
import { IcAlerta, IcCadeado, IcCheck } from '../../components/Icones'
import { rotuloDataHora } from '../../lib/datas'

function Caixa({ titulo, sub, children }: { titulo: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="auth-tela">
      <div className="auth-caixa glass">
        <div className="logo">KA</div>
        <h1>{titulo}</h1>
        {sub && <p className="sub">{sub}</p>}
        {children}
      </div>
    </div>
  )
}

function Erro({ texto }: { texto: string | null }) {
  if (!texto) return null
  return (
    <div className="aviso erro small" role="alert">
      <IcAlerta />
      <span>{texto}</span>
    </div>
  )
}

const urlBase = () => `${window.location.origin}${window.location.pathname}`

function senhaProblema(s: string, c: string): string | null {
  if (s.length < 8) return 'A senha precisa ter ao menos 8 caracteres.'
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) return 'Use letras e números na senha.'
  if (s !== c) return 'As senhas não conferem.'
  return null
}

function CamposSenha({ senha, setSenha, conf, setConf }: { senha: string; setSenha: (s: string) => void; conf: string; setConf: (s: string) => void }) {
  const [ver, setVer] = useState(false)
  return (
    <>
      <label className="campo">
        <span>Nova senha</span>
        <input className="input" type={ver ? 'text' : 'password'} autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} minLength={8} required />
        <span className="ajuda">Mínimo de 8 caracteres, com letras e números.</span>
      </label>
      <label className="campo">
        <span>Confirmar senha</span>
        <input className="input" type={ver ? 'text' : 'password'} autoComplete="new-password" value={conf} onChange={(e) => setConf(e.target.value)} required />
      </label>
      <label className="check small">
        <input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar senha
      </label>
    </>
  )
}

/* ------------------------------------------------------------------ login */
export function Login() {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [modo, setModo] = useState<'login' | 'esqueci'>('login')
  const [enviado, setEnviado] = useState(false)

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    setEnviando(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: senha })
    setEnviando(false)
    if (error) setErro(mensagemErro(error))
  }

  async function recuperar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    setEnviando(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: `${urlBase()}#/redefinir-senha` })
    setEnviando(false)
    if (error && !/rate limit/i.test(error.message)) setErro(mensagemErro(error))
    else setEnviado(true) // não revela se o e-mail existe
  }

  if (!configurado)
    return (
      <Caixa titulo="Configuração pendente" sub="O app ainda não está conectado ao banco de dados.">
        <div className="aviso small">Defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY (veja docs/DEPLOY.md).</div>
      </Caixa>
    )

  if (modo === 'esqueci')
    return (
      <Caixa titulo="Recuperar senha" sub="Enviaremos um link para o seu e-mail.">
        {enviado ? (
          <div className="form">
            <div className="aviso info small"><IcCheck /><span>Se o e-mail estiver cadastrado, você receberá o link em instantes. Verifique também o spam. Se não chegar, peça ao supervisor um link de redefinição.</span></div>
            <button className="btn bloco" onClick={() => { setModo('login'); setEnviado(false) }}>Voltar ao login</button>
          </div>
        ) : (
          <form className="form" onSubmit={recuperar}>
            <label className="campo">
              <span>E-mail</span>
              <input className="input" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <Erro texto={erro} />
            <button className="btn primario bloco" disabled={enviando}>{enviando && <span className="spinner" />}Enviar link</button>
            <button type="button" className="btn fantasma bloco" onClick={() => setModo('login')}>Voltar</button>
          </form>
        )}
      </Caixa>
    )

  return (
    <Caixa titulo="Mesa KA · Performance" sub="Acompanhamento de vendas da equipe">
      <form className="form" onSubmit={entrar}>
        <label className="campo">
          <span>E-mail</span>
          <input className="input" type="email" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </label>
        <label className="campo">
          <span>Senha</span>
          <input className="input" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
        </label>
        <Erro texto={erro} />
        <button className="btn primario bloco" disabled={enviando}>{enviando && <span className="spinner" />}Entrar</button>
        <button type="button" className="btn fantasma bloco" onClick={() => setModo('esqueci')}>Esqueci minha senha</button>
        <p className="xs faint" style={{ textAlign: 'center' }}><IcCadeado style={{ width: 12, height: 12, verticalAlign: -1 }} /> Acesso somente por convite do supervisor.</p>
      </form>
    </Caixa>
  )
}

/* ------------------------------------------------------------------ convite / redefinição pelo link do supervisor */
export function AceitarConvite() {
  const { token = '' } = useParams()
  const nav = useNavigate()
  const { sessao, sair } = useAuth()
  const [info, setInfo] = useState<InfoConvite | null>(null)
  const [erroLink, setErroLink] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [conf, setConf] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    conviteApi.consultar(token).then(setInfo).catch((e) => setErroLink(e.message))
  }, [token])

  async function aceitar(e: FormEvent) {
    e.preventDefault()
    const p = senhaProblema(senha, conf)
    if (p) return setErro(p)
    if (info?.precisa_email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setErro('Informe um e-mail válido.')
    setErro(null)
    setEnviando(true)
    try {
      if (sessao) await sair()
      const r = await conviteApi.aceitar(token, senha, info?.precisa_email ? email.trim() : undefined)
      const { error } = await supabase.auth.signInWithPassword({ email: r.email, password: senha })
      if (error) throw error
      nav('/', { replace: true })
    } catch (e2) {
      setErro(mensagemErro(e2))
    } finally {
      setEnviando(false)
    }
  }

  if (erroLink)
    return (
      <Caixa titulo="Link indisponível">
        <div className="form">
          <Erro texto={erroLink} />
          <Link className="btn bloco" to="/login">Ir para o login</Link>
        </div>
      </Caixa>
    )
  if (!info)
    return (
      <Caixa titulo="Validando convite…">
        <div style={{ display: 'grid', placeItems: 'center', padding: 20 }}><span className="spinner" /></div>
      </Caixa>
    )

  const acesso = info.tipo === 'acesso'
  return (
    <Caixa
      titulo={acesso ? `Olá, ${info.nome.split(' ')[0]}!` : 'Redefinir senha'}
      sub={acesso ? 'Crie sua senha para acessar o app da equipe.' : `Defina uma nova senha para ${info.nome}.`}
    >
      <form className="form" onSubmit={aceitar} noValidate>
        {info.precisa_email ? (
          <label className="campo">
            <span>Seu e-mail de acesso</span>
            <input className="input" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
        ) : (
          <label className="campo">
            <span>E-mail de acesso</span>
            <input className="input" value={info.email ?? ''} readOnly autoComplete="username" />
          </label>
        )}
        <CamposSenha senha={senha} setSenha={setSenha} conf={conf} setConf={setConf} />
        <Erro texto={erro} />
        <button className="btn primario bloco" disabled={enviando}>{enviando && <span className="spinner" />}{acesso ? 'Criar senha e entrar' : 'Salvar nova senha'}</button>
        <p className="xs faint" style={{ textAlign: 'center' }}>Link válido até {rotuloDataHora(info.expira_em)}. Uso único.</p>
      </form>
    </Caixa>
  )
}

/* ------------------------------------------------------------------ redefinição pelo e-mail (Supabase Auth) */
export function RedefinirSenha() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const [pronto, setPronto] = useState(false)
  const [erroLink, setErroLink] = useState<string | null>(null)
  const [senha, setSenha] = useState('')
  const [conf, setConf] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    // PKCE: o código pode vir na query do hash (#/redefinir-senha?code=) ou na query real
    const code = params.get('code') ?? new URLSearchParams(window.location.search).get('code')
    ;(async () => {
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code)
        if (error) return setErroLink('Link inválido ou expirado. Solicite um novo.')
      }
      const { data } = await supabase.auth.getSession()
      if (!data.session) return setErroLink('Link inválido ou expirado. Solicite um novo.')
      setPronto(true)
    })()
  }, [params])

  async function salvar(e: FormEvent) {
    e.preventDefault()
    const p = senhaProblema(senha, conf)
    if (p) return setErro(p)
    setEnviando(true)
    const { error } = await supabase.auth.updateUser({ password: senha })
    setEnviando(false)
    if (error) return setErro(mensagemErro(error))
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname + window.location.hash.split('?')[0])
    nav('/', { replace: true })
  }

  if (erroLink)
    return (
      <Caixa titulo="Link indisponível">
        <div className="form">
          <Erro texto={erroLink} />
          <Link className="btn bloco" to="/login">Ir para o login</Link>
        </div>
      </Caixa>
    )
  return (
    <Caixa titulo="Nova senha" sub="Escolha uma nova senha de acesso.">
      {pronto ? (
        <form className="form" onSubmit={salvar} noValidate>
          <CamposSenha senha={senha} setSenha={setSenha} conf={conf} setConf={setConf} />
          <Erro texto={erro} />
          <button className="btn primario bloco" disabled={enviando}>{enviando && <span className="spinner" />}Salvar nova senha</button>
        </form>
      ) : (
        <div style={{ display: 'grid', placeItems: 'center', padding: 20 }}><span className="spinner" /></div>
      )}
    </Caixa>
  )
}

export function SemAcesso() {
  const { sair } = useAuth()
  return (
    <Caixa titulo="Acesso indisponível" sub="Seu usuário está desativado ou ainda não foi vinculado a um perfil.">
      <div className="form">
        <div className="aviso small">Fale com o supervisor para liberar o acesso.</div>
        <button className="btn bloco" onClick={() => sair()}>Sair</button>
      </div>
    </Caixa>
  )
}
