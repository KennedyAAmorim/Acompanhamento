import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IcAlerta, IcCheck, IcFechar, IcInfo } from './Icones'
import { type Situacao, ROTULO_SITUACAO } from '../lib/metricas'
import { fmtPct } from '../lib/formato'

/* ------------------------------------------------------------------ toasts */
type TipoToast = 'ok' | 'erro' | 'info'
interface Toast { id: number; tipo: TipoToast; texto: string }
const ToastCtx = createContext<(texto: string, tipo?: TipoToast) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [itens, setItens] = useState<Toast[]>([])
  const mostrar = useCallback((texto: string, tipo: TipoToast = 'ok') => {
    const id = Date.now() + Math.random()
    setItens((l) => [...l.slice(-2), { id, tipo, texto }])
    setTimeout(() => setItens((l) => l.filter((t) => t.id !== id)), tipo === 'erro' ? 6000 : 3200)
  }, [])
  return (
    <ToastCtx.Provider value={mostrar}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {itens.map((t) => (
          <div key={t.id} className={`toast glass ${t.tipo}`}>
            {t.tipo === 'ok' ? <IcCheck /> : t.tipo === 'erro' ? <IcAlerta /> : <IcInfo />}
            <span>{t.texto}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)

/* ------------------------------------------------------------------ sheet / modal */
export function Sheet({
  aberto,
  aoFechar,
  titulo,
  children,
  rodape,
  largo,
}: {
  aberto: boolean
  aoFechar: () => void
  titulo: ReactNode
  children: ReactNode
  rodape?: ReactNode
  largo?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  // guarda o callback atual sem reexecutar o efeito (evita roubar o foco a cada renderização)
  const fecharRef = useRef(aoFechar)
  fecharRef.current = aoFechar
  useEffect(() => {
    if (!aberto) return
    const anterior = document.activeElement as HTMLElement | null
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fecharRef.current()
    document.addEventListener('keydown', esc)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const t = setTimeout(() => {
      // não rouba o foco se o usuário já tocou em algum campo do modal
      if (ref.current?.contains(document.activeElement) && document.activeElement !== ref.current) return
      const alvo = ref.current?.querySelector<HTMLElement>('[autofocus], input, select, textarea, button:not(.fechar)')
      if (alvo && window.matchMedia('(min-width: 760px)').matches) alvo.focus()
      else ref.current?.focus()
    }, 50)
    return () => {
      clearTimeout(t)
      document.removeEventListener('keydown', esc)
      document.body.style.overflow = overflow
      anterior?.focus?.()
    }
  }, [aberto])
  if (!aberto) return null
  return createPortal(
    <>
      <div className="veu" onClick={aoFechar} />
      <div className={`sheet${largo ? ' largo' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} ref={ref} tabIndex={-1}>
        <div className="alca" />
        <div className="cab">
          <h2 id={id}>{titulo}</h2>
          <button className="btn fantasma icone peq fechar" onClick={aoFechar} aria-label="Fechar">
            <IcFechar />
          </button>
        </div>
        <div className="corpo">{children}</div>
        {rodape && <div className="pe">{rodape}</div>}
      </div>
    </>,
    document.body,
  )
}

/* ------------------------------------------------------------------ confirmação */
export function useConfirmar() {
  const [estado, setEstado] = useState<null | { titulo: string; texto: ReactNode; acao: string; perigo?: boolean; resolver: (v: boolean) => void }>(null)
  const confirmar = useCallback(
    (o: { titulo: string; texto: ReactNode; acao?: string; perigo?: boolean }) =>
      new Promise<boolean>((resolver) => setEstado({ acao: 'Confirmar', ...o, resolver })),
    [],
  )
  const fechar = (v: boolean) => {
    estado?.resolver(v)
    setEstado(null)
  }
  const elemento = (
    <Sheet
      aberto={!!estado}
      aoFechar={() => fechar(false)}
      titulo={estado?.titulo}
      rodape={
        <>
          <button className="btn" onClick={() => fechar(false)}>Cancelar</button>
          <button className={`btn ${estado?.perigo ? 'perigo cheio' : 'primario'}`} onClick={() => fechar(true)}>{estado?.acao}</button>
        </>
      }
    >
      <div className="dim" style={{ paddingBottom: 6 }}>{estado?.texto}</div>
    </Sheet>
  )
  return { confirmar, elemento }
}

/* ------------------------------------------------------------------ indicadores */
export function Kpi({ rotulo, valor, detalhe, destaque, titulo }: { rotulo: ReactNode; valor: ReactNode; detalhe?: ReactNode; destaque?: boolean; titulo?: string }) {
  return (
    <div className={`card kpi${destaque ? ' destaque' : ''}`} title={titulo}>
      <span className="rot">{rotulo}</span>
      <span className="val">{valor}</span>
      {detalhe != null && <span className="det">{detalhe}</span>}
    </div>
  )
}

const CLASSE_SIT: Record<Situacao, string> = { atingida: 'ok', 'no-ritmo': 'ok', atencao: 'atencao', critica: 'critico', 'sem-meta': '' }
export const corSituacao = (s: Situacao) =>
  s === 'atingida' || s === 'no-ritmo' ? 'var(--green)' : s === 'atencao' ? 'var(--amber)' : s === 'critica' ? 'var(--red)' : 'var(--text-faint)'

export function BadgeSituacao({ s }: { s: Situacao }) {
  return (
    <span className={`badge ${CLASSE_SIT[s]}`}>
      <span className="ponto" />
      {ROTULO_SITUACAO[s]}
    </span>
  )
}

export function Anel({ valor, cor, rotulo = 'da meta', tamanho = 148 }: { valor: number | null; cor?: string; rotulo?: string; tamanho?: number }) {
  const r = 52
  const c = 2 * Math.PI * r
  const p = Math.max(0, Math.min(1, valor ?? 0))
  const [desenhado, setDesenhado] = useState(0)
  useEffect(() => {
    const t = requestAnimationFrame(() => setDesenhado(p))
    return () => cancelAnimationFrame(t)
  }, [p])
  return (
    <div className="anel" style={{ width: tamanho, height: tamanho, ['--cor' as string]: cor ?? 'var(--accent)' }} role="img" aria-label={`${fmtPct(valor)} ${rotulo}`}>
      <svg viewBox="0 0 120 120">
        <circle className="trilho" cx="60" cy="60" r={r} fill="none" strokeWidth="11" />
        <circle className="arco" cx="60" cy="60" r={r} fill="none" strokeWidth="11" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - desenhado)} />
      </svg>
      <div className="centro">
        <b>{valor == null ? '—' : `${Math.round(valor * 100)}%`}</b>
        <span>{rotulo}</span>
      </div>
    </div>
  )
}

export function Barra({ valor, ideal, cor }: { valor: number | null; ideal?: number; cor?: string }) {
  const p = Math.max(0, Math.min(1, valor ?? 0))
  return (
    <div className="barra" style={{ ['--cor' as string]: cor }}>
      <i style={{ width: `${p * 100}%` }} />
      {ideal != null && ideal > 0 && ideal < 1 && <span className="marca-ideal" style={{ left: `${ideal * 100}%` }} title="Ritmo ideal" />}
    </div>
  )
}

export function Vazio({ icone, titulo, texto, acao }: { icone?: ReactNode; titulo: string; texto?: ReactNode; acao?: ReactNode }) {
  return (
    <div className="vazio">
      {icone}
      <b>{titulo}</b>
      {texto && <span className="small">{texto}</span>}
      {acao}
    </div>
  )
}

export function Esqueleto({ altura = 16, largura = '100%', raio }: { altura?: number; largura?: number | string; raio?: number }) {
  return <div className="skeleton" style={{ height: altura, width: largura, borderRadius: raio }} />
}

export function CarregandoPagina() {
  return (
    <div className="page" aria-busy="true" aria-label="Carregando">
      <Esqueleto altura={34} largura="40%" />
      <div className="grade g-kpis">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="card kpi">
            <Esqueleto altura={12} largura="60%" />
            <Esqueleto altura={24} largura="80%" />
          </div>
        ))}
      </div>
      <div className="card"><Esqueleto altura={240} /></div>
    </div>
  )
}

export function ErroCarregar({ erro, tentar }: { erro: unknown; tentar?: () => void }) {
  return (
    <div className="aviso erro" role="alert">
      <IcAlerta />
      <div style={{ flex: 1 }}>
        <b>Não foi possível carregar os dados.</b>
        <div className="small dim">{erro instanceof Error ? erro.message : String((erro as { message?: string })?.message ?? erro)}</div>
      </div>
      {tentar && <button className="btn peq" onClick={tentar}>Tentar de novo</button>}
    </div>
  )
}

/** Menu de ações ancorado num botão. */
export function MenuAcoes({ gatilho, children, rotulo = 'Mais ações' }: { gatilho: ReactNode; children: (fechar: () => void) => ReactNode; rotulo?: string }) {
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent | TouchEvent) => !ref.current?.contains(e.target as Node) && setAberto(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false)
    document.addEventListener('mousedown', fora)
    document.addEventListener('touchstart', fora)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('touchstart', fora)
      document.removeEventListener('keydown', esc)
    }
  }, [aberto])
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="btn fantasma icone peq" aria-haspopup="menu" aria-expanded={aberto} aria-label={rotulo} onClick={(e) => { e.stopPropagation(); setAberto((v) => !v) }}>
        {gatilho}
      </button>
      {aberto && (
        <div className="menu glass" role="menu" onClick={(e) => e.stopPropagation()}>
          {children(() => setAberto(false))}
        </div>
      )}
    </div>
  )
}
