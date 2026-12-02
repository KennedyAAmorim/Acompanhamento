import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { api } from '../services/api'
import { limparFila } from '../services/sincronizacao'
import type { Perfil } from '../lib/tipos'

interface Ctx {
  sessao: Session | null
  perfil: Perfil | null
  carregando: boolean
  /** logado mas sem perfil ativo (desativado / não vinculado) */
  semAcesso: boolean
  isAdmin: boolean
  recarregarPerfil: () => Promise<void>
  sair: (todosDispositivos?: boolean) => Promise<void>
}

const AuthCtx = createContext<Ctx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [sessao, setSessao] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [carregando, setCarregando] = useState(true)

  const carregarPerfil = useCallback(async (s: Session | null) => {
    if (!s) {
      setPerfil(null)
      return
    }
    try {
      const p = await api.meuPerfil()
      setPerfil(p)
      if (p) api.registrarAcesso().catch(() => {})
    } catch {
      setPerfil(null)
    }
  }, [])

  useEffect(() => {
    let ativo = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!ativo) return
      setSessao(data.session)
      await carregarPerfil(data.session)
      setCarregando(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((evento, s) => {
      setSessao(s)
      if (evento === 'SIGNED_IN' || evento === 'USER_UPDATED') carregarPerfil(s)
      if (evento === 'SIGNED_OUT') {
        setPerfil(null)
        qc.clear()
      }
    })
    return () => {
      ativo = false
      sub.subscription.unsubscribe()
    }
  }, [carregarPerfil, qc])

  // se o admin desativar o usuário, o perfil some da RLS -> reavaliamos periodicamente
  useEffect(() => {
    if (!sessao) return
    const t = setInterval(() => carregarPerfil(sessao), 5 * 60_000)
    return () => clearInterval(t)
  }, [sessao, carregarPerfil])

  const valor = useMemo<Ctx>(
    () => ({
      sessao,
      perfil,
      carregando,
      semAcesso: Boolean(sessao && !carregando && !perfil),
      isAdmin: perfil?.papel === 'admin' && perfil.ativo,
      recarregarPerfil: () => carregarPerfil(sessao),
      sair: async (todos = false) => {
        limparFila()
        await supabase.auth.signOut({ scope: todos ? 'global' : 'local' })
        qc.clear()
      },
    }),
    [sessao, perfil, carregando, carregarPerfil, qc],
  )

  return <AuthCtx.Provider value={valor}>{children}</AuthCtx.Provider>
}

export function useAuth() {
  const c = useContext(AuthCtx)
  if (!c) throw new Error('useAuth fora do AuthProvider')
  return c
}
