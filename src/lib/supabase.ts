import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Somente a URL e a chave PUBLICÁVEL do Supabase vão para o navegador.
 * Elas são públicas por design: quem protege os dados é a RLS no banco.
 * Chaves de serviço NUNCA entram aqui (ficam só nas Edge Functions).
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined

export const configurado = Boolean(url && key)

export const supabase: SupabaseClient = createClient(url ?? 'http://localhost:54321', key ?? 'chave-ausente', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false, // tratamos o ?code= manualmente (HashRouter)
    flowType: 'pkce',
    storageKey: 'mka-perf-auth',
  },
  realtime: { params: { eventsPerSecond: 10 } },
})

export const funcoesUrl = `${url ?? ''}/functions/v1`

/** Converte erros do Supabase/Postgres em mensagens legíveis. */
export function mensagemErro(e: unknown): string {
  if (!e) return 'Erro desconhecido.'
  const err = e as { message?: string; code?: string; status?: number }
  const msg = err.message ?? String(e)
  if (!navigator.onLine) return 'Sem conexão com a internet.'
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Falha de conexão com o servidor. Tente novamente.'
  if (err.code === '42501' || /row-level security|permission denied/i.test(msg)) {
    // mensagens de regra de negócio levantadas no banco já vêm em português
    if (/[áéíóúãõç]/i.test(msg) && !/row-level|permission denied/i.test(msg)) return msg
    return 'Você não tem permissão para esta operação.'
  }
  if (err.code === '23505') return 'Já existe um cadastro com estes dados.'
  if (err.code === '23514') return 'Algum valor está fora do permitido.'
  if (/Invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.'
  if (/Email not confirmed/i.test(msg)) return 'E-mail ainda não confirmado.'
  if (/JWT expired|refresh_token/i.test(msg)) return 'Sua sessão expirou. Entre novamente.'
  return msg
}
