import { lazy, Suspense, type ReactNode } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './auth/AuthProvider'
import { Layout } from './components/Layout'
import { CarregandoPagina } from './components/ui'
import { AceitarConvite, Login, RedefinirSenha, SemAcesso } from './pages/publico/Acesso'
import { MeuPainel, PerformanceDetalhe, PerformanceLista } from './pages/painel/PainelIndividual'
import { PainelEquipe } from './pages/painel/PainelEquipe'
import { Registros } from './pages/registros/Registros'
import { Metas } from './pages/admin/Metas'
import { Perfil } from './pages/Perfil'

// telas administrativas carregadas sob demanda (o vendedor nunca baixa esse código)
const Ranking = lazy(() => import('./pages/admin/Ranking').then((m) => ({ default: m.Ranking })))
const Usuarios = lazy(() => import('./pages/admin/Usuarios').then((m) => ({ default: m.Usuarios })))
const Auditoria = lazy(() => import('./pages/admin/Auditoria').then((m) => ({ default: m.Auditoria })))
const Relatorios = lazy(() => import('./pages/admin/Relatorios').then((m) => ({ default: m.Relatorios })))
const Configuracoes = lazy(() => import('./pages/admin/Configuracoes').then((m) => ({ default: m.Configuracoes })))

function Protegida({ children }: { children: ReactNode }) {
  const { sessao, carregando, semAcesso } = useAuth()
  const loc = useLocation()
  if (carregando) return <div className="auth-tela"><span className="spinner" aria-label="Carregando" /></div>
  if (!sessao) return <Navigate to="/login" replace state={{ de: loc.pathname }} />
  if (semAcesso) return <SemAcesso />
  return <>{children}</>
}

/** Bloqueia rotas administrativas na interface. A proteção real está na RLS do banco. */
function SoAdmin({ children }: { children: ReactNode }) {
  const { isAdmin } = useAuth()
  return isAdmin ? <>{children}</> : <Navigate to="/" replace />
}

function Inicio() {
  const { isAdmin } = useAuth()
  return isAdmin ? <PainelEquipe /> : <MeuPainel />
}

function SomenteDeslogado({ children }: { children: ReactNode }) {
  const { sessao, carregando } = useAuth()
  if (carregando) return null
  return sessao ? <Navigate to="/" replace /> : <>{children}</>
}

export default function App() {
  return (
    <HashRouter>
      <Suspense fallback={<CarregandoPagina />}>
        <Routes>
          <Route path="/login" element={<SomenteDeslogado><Login /></SomenteDeslogado>} />
          <Route path="/convite/:token" element={<AceitarConvite />} />
          <Route path="/redefinir-senha" element={<RedefinirSenha />} />
          <Route element={<Protegida><Layout /></Protegida>}>
            <Route index element={<Inicio />} />
            <Route path="registros" element={<Registros />} />
            <Route path="metas" element={<Metas />} />
            <Route path="relatorios" element={<Relatorios />} />
            <Route path="perfil" element={<Perfil />} />
            <Route path="performance" element={<SoAdmin><PerformanceLista /></SoAdmin>} />
            <Route path="performance/:id" element={<SoAdmin><PerformanceDetalhe /></SoAdmin>} />
            <Route path="ranking" element={<SoAdmin><Ranking /></SoAdmin>} />
            <Route path="usuarios" element={<SoAdmin><Usuarios /></SoAdmin>} />
            <Route path="auditoria" element={<SoAdmin><Auditoria /></SoAdmin>} />
            <Route path="configuracoes" element={<SoAdmin><Configuracoes /></SoAdmin>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </HashRouter>
  )
}
