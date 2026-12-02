/**
 * Estado de sincronização (online/offline, tempo real, fila pendente)
 * + fila local de envio para registros feitos sem conexão.
 *
 * A fila é apenas um "caixa de saída" temporário: o banco de dados continua
 * sendo a única fonte de verdade. Cada item tem id gerado no cliente, então
 * reenviar não duplica.
 */
import { useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase, mensagemErro } from '../lib/supabase'
import { api } from './api'
import type { Registro } from '../lib/tipos'

export type StatusTempoReal = 'conectando' | 'conectado' | 'erro' | 'desligado'

export interface EstadoSync {
  online: boolean
  tempoReal: StatusTempoReal
  pendentes: number
  enviando: boolean
  ultimoEvento: string | null
  ultimoErro: string | null
}

type ItemFila = { registro: Parameters<typeof api.salvarRegistro>[0]; novo: boolean; tentativas: number; criadoEm: string }

const CHAVE_FILA = 'mka-perf-fila-v1'
let estado: EstadoSync = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  tempoReal: 'desligado',
  pendentes: lerFila().length,
  enviando: false,
  ultimoEvento: null,
  ultimoErro: null,
}
const ouvintes = new Set<() => void>()

function set(p: Partial<EstadoSync>) {
  estado = { ...estado, ...p }
  ouvintes.forEach((f) => f())
}

export function useSync(): EstadoSync {
  return useSyncExternalStore(
    (f) => (ouvintes.add(f), () => ouvintes.delete(f)),
    () => estado,
  )
}

function lerFila(): ItemFila[] {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_FILA) ?? '[]')
  } catch {
    return []
  }
}
function gravarFila(f: ItemFila[]) {
  localStorage.setItem(CHAVE_FILA, JSON.stringify(f))
  set({ pendentes: f.length })
}

export function itensPendentes(): Pick<Registro, 'id' | 'vendedor_id' | 'data' | 'tipo' | 'descricao' | 'valor' | 'cliente' | 'categoria_id' | 'observacoes'>[] {
  return lerFila().map((i) => i.registro)
}

/** Erros que não adianta repetir (permissão, validação). */
function definitivo(e: unknown) {
  const code = (e as { code?: string })?.code ?? ''
  return code === '42501' || code === '23514' || code === '22023' || code.startsWith('22') || code === '23503'
}

/**
 * Salva um registro. Online: envia direto. Offline ou falha de rede: guarda na fila.
 * Retorna 'enviado' ou 'na-fila'. Lança erro em falhas definitivas (ex.: permissão).
 */
export async function salvarRegistroComFila(registro: ItemFila['registro'], novo: boolean): Promise<'enviado' | 'na-fila'> {
  if (navigator.onLine) {
    try {
      await api.salvarRegistro(registro, novo)
      return 'enviado'
    } catch (e) {
      const falhaDeRede = /fetch|network|load failed|timeout/i.test(String((e as Error)?.message))
      if (definitivo(e) || !falhaDeRede) throw e
    }
  }
  const fila = lerFila().filter((i) => i.registro.id !== registro.id)
  // edição de algo que ainda está na fila continua sendo "novo"
  const anterior = lerFila().find((i) => i.registro.id === registro.id)
  fila.push({ registro, novo: anterior ? anterior.novo : novo, tentativas: 0, criadoEm: new Date().toISOString() })
  gravarFila(fila)
  return 'na-fila'
}

let qc: QueryClient | null = null
let enviando: Promise<void> | null = null

export async function enviarFila(): Promise<void> {
  if (enviando) return enviando
  if (!navigator.onLine) return
  enviando = (async () => {
    let fila = lerFila()
    if (!fila.length) return
    set({ enviando: true })
    for (const item of [...fila]) {
      try {
        await api.salvarRegistro(item.registro, item.novo)
        fila = fila.filter((i) => i.registro.id !== item.registro.id)
      } catch (e) {
        if (definitivo(e)) {
          fila = fila.filter((i) => i.registro.id !== item.registro.id)
          set({ ultimoErro: `Um registro offline foi recusado: ${mensagemErro(e)}` })
        } else {
          item.tentativas++
          break // rede caiu de novo: para e tenta depois
        }
      }
      gravarFila(fila)
    }
    gravarFila(fila)
    set({ enviando: false })
    qc?.invalidateQueries({ queryKey: ['registros'] })
    qc?.invalidateQueries({ queryKey: ['vendas'] })
  })().finally(() => {
    enviando = null
    set({ enviando: false })
  })
  return enviando
}

let canal: RealtimeChannel | null = null
let timer: ReturnType<typeof setTimeout> | null = null
const tabelasSujas = new Set<string>()

const CHAVES_POR_TABELA: Record<string, string[][]> = {
  registros: [['registros'], ['vendas']],
  metas: [['metas']],
  profiles: [['perfis'], ['perfil']],
  periodos: [['periodos']],
  categorias: [['categorias']],
  equipes: [['equipes']],
}

/** Liga o tempo real: cada mudança no banco invalida as consultas afetadas. */
export function iniciarSincronizacao(queryClient: QueryClient) {
  qc = queryClient
  const onOnline = () => {
    set({ online: true })
    enviarFila()
    queryClient.invalidateQueries()
  }
  const onOffline = () => set({ online: false })
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  const onVisivel = () => {
    if (document.visibilityState === 'visible') {
      enviarFila()
      // ao voltar do background (celular), garante dados frescos
      if (estado.tempoReal !== 'conectado') queryClient.invalidateQueries()
    }
  }
  document.addEventListener('visibilitychange', onVisivel)

  set({ tempoReal: 'conectando' })
  canal = supabase.channel('mka-perf-db')
  for (const tabela of Object.keys(CHAVES_POR_TABELA)) {
    canal.on('postgres_changes', { event: '*', schema: 'public', table: tabela }, () => {
      tabelasSujas.add(tabela)
      set({ ultimoEvento: new Date().toISOString() })
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        for (const t of tabelasSujas) for (const k of CHAVES_POR_TABELA[t]) queryClient.invalidateQueries({ queryKey: k })
        tabelasSujas.clear()
      }, 350)
    })
  }
  canal.subscribe((status) => {
    if (status === 'SUBSCRIBED') set({ tempoReal: 'conectado' })
    else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') set({ tempoReal: 'erro' })
    else if (status === 'CLOSED') set({ tempoReal: 'desligado' })
  })

  enviarFila()
  const intervalo = setInterval(enviarFila, 30_000)

  return () => {
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
    document.removeEventListener('visibilitychange', onVisivel)
    clearInterval(intervalo)
    if (canal) supabase.removeChannel(canal)
    canal = null
    set({ tempoReal: 'desligado' })
  }
}

export function limparErroSync() {
  set({ ultimoErro: null })
}

/** Ao sair da conta, descarta a fila (ela pertence ao usuário logado). */
export function limparFila() {
  gravarFila([])
}
