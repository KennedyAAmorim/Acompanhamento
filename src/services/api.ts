/**
 * Acesso a dados. Toda autorização é aplicada pelo banco (RLS);
 * aqui só montamos as consultas.
 */
import { supabase, funcoesUrl } from '../lib/supabase'
import type { Categoria, Convite, Equipe, LogAuditoria, Meta, Perfil, Periodo, Registro, VendaDiaria } from '../lib/tipos'
import type { ISODate, Mes } from '../lib/datas'

type Resp<T> = { data: T | null; error: unknown }

async function ok<T>(p: PromiseLike<Resp<T>>): Promise<T> {
  const { data, error } = await p
  if (error) throw error
  return data as T
}

/** Busca paginada (o PostgREST limita linhas por requisição). */
async function todas<T>(montar: (de: number, ate: number) => PromiseLike<Resp<T[]>>, pagina = 1000): Promise<T[]> {
  const out: T[] = []
  for (let de = 0; ; de += pagina) {
    const parte = await ok(montar(de, de + pagina - 1))
    out.push(...parte)
    if (parte.length < pagina) break
  }
  return out
}

const num = (v: unknown) => (v == null ? 0 : Number(v))

// ---------------------------------------------------------------- perfis
export const api = {
  async meuPerfil(): Promise<Perfil | null> {
    const { data: u } = await supabase.auth.getUser()
    if (!u.user) return null
    return ok(supabase.from('profiles').select('*').eq('user_id', u.user.id).maybeSingle())
  },

  registrarAcesso: () => ok(supabase.rpc('registrar_acesso')),

  perfis: () => ok<Perfil[]>(supabase.from('profiles').select('*').order('nome')),

  criarPerfil: (p: Pick<Perfil, 'nome' | 'email' | 'papel' | 'equipe_id'>) =>
    ok<Perfil>(supabase.from('profiles').insert(p).select('*').single()),

  atualizarPerfil: (id: string, p: Partial<Pick<Perfil, 'nome' | 'email' | 'papel' | 'equipe_id' | 'ativo'>>) =>
    ok<Perfil>(supabase.from('profiles').update(p).eq('id', id).select('*').single()),

  async gerarConvite(profileId: string, tipo: 'acesso' | 'redefinicao', validadeHoras: number) {
    const rows = await ok<{ token: string; expira_em: string }[]>(
      supabase.rpc('gerar_convite', { p_profile: profileId, p_tipo: tipo, p_validade_horas: validadeHoras }),
    )
    return rows[0]
  },

  revogarConvites: (profileId: string) => ok(supabase.rpc('revogar_convites', { p_profile: profileId })),
  encerrarSessoes: (profileId: string) => ok(supabase.rpc('encerrar_sessoes', { p_profile: profileId })),

  convites: () => ok<Convite[]>(supabase.from('convites').select('id, profile_id, tipo, expira_em, usado_em, revogado_em, created_at').order('created_at', { ascending: false }).limit(500)),

  // ------------------------------------------------------------ cadastros
  categorias: () => ok<Categoria[]>(supabase.from('categorias').select('*').order('ordem').order('nome')),
  salvarCategoria: (c: Partial<Categoria> & { nome: string }) =>
    ok<Categoria>(c.id ? supabase.from('categorias').update(c).eq('id', c.id).select('*').single() : supabase.from('categorias').insert(c).select('*').single()),

  equipes: () => ok<Equipe[]>(supabase.from('equipes').select('id, nome').order('nome')),
  salvarEquipe: (e: Partial<Equipe> & { nome: string }) =>
    ok<Equipe>(e.id ? supabase.from('equipes').update({ nome: e.nome }).eq('id', e.id).select('id, nome').single() : supabase.from('equipes').insert({ nome: e.nome }).select('id, nome').single()),
  excluirEquipe: (id: string) => ok(supabase.from('equipes').delete().eq('id', id)),

  // ------------------------------------------------------------ períodos e metas
  periodos: (de: Mes, ate: Mes) => ok<Periodo[]>(supabase.from('periodos').select('*').gte('mes', de).lte('mes', ate)),
  salvarPeriodo: (p: Pick<Periodo, 'mes' | 'trabalha_sabado' | 'feriados' | 'fechado'> & { observacao?: string | null }) =>
    ok<Periodo>(supabase.from('periodos').upsert(p, { onConflict: 'mes' }).select('*').single()),

  async metas(de: Mes, ate: Mes): Promise<Meta[]> {
    const rows = await todas<Meta>((a, b) => supabase.from('metas').select('*').gte('mes', de).lte('mes', ate).order('mes').range(a, b))
    return rows.map((m) => ({ ...m, valor: num(m.valor) }))
  },

  /** Grava várias metas de uma vez (upsert pela chave mês+vendedor+categoria). */
  async salvarMetas(mes: Mes, itens: { profile_id: string | null; categoria_id: string | null; valor: number | null }[], existentes: Meta[]) {
    const chave = (p: string | null, c: string | null) => `${p ?? '-'}|${c ?? '-'}`
    const mapa = new Map(existentes.filter((m) => m.mes === mes).map((m) => [chave(m.profile_id, m.categoria_id), m]))
    const upserts: { id?: string; mes: Mes; profile_id: string | null; categoria_id: string | null; valor: number }[] = []
    const remover: string[] = []
    for (const it of itens) {
      const atual = mapa.get(chave(it.profile_id, it.categoria_id))
      if (it.valor == null) {
        if (atual) remover.push(atual.id)
      } else if (!atual || num(atual.valor) !== it.valor) {
        upserts.push({ ...(atual ? { id: atual.id } : {}), mes, profile_id: it.profile_id, categoria_id: it.categoria_id, valor: it.valor })
      }
    }
    for (const u of upserts) {
      if (u.id) await ok(supabase.from('metas').update({ valor: u.valor }).eq('id', u.id))
      else await ok(supabase.from('metas').insert(u))
    }
    if (remover.length) await ok(supabase.from('metas').delete().in('id', remover))
    return { alteradas: upserts.length, removidas: remover.length }
  },

  // ------------------------------------------------------------ vendas
  async vendasDiarias(de: ISODate, ate: ISODate, vendedorId?: string): Promise<VendaDiaria[]> {
    const rows = await todas<VendaDiaria>((a, b) => {
      let q = supabase.from('v_vendas_diarias').select('*').gte('data', de).lte('data', ate)
      if (vendedorId) q = q.eq('vendedor_id', vendedorId)
      return q.order('data').order('vendedor_id').order('categoria_id').range(a, b)
    })
    return rows.map((r) => ({
      ...r,
      valor_liquido: num(r.valor_liquido),
      valor_vendas: num(r.valor_vendas),
      valor_devolucoes: num(r.valor_devolucoes),
    }))
  },

  async registros(f: { de: ISODate; ate: ISODate; vendedorId?: string; categoriaId?: string; busca?: string; limite?: number }): Promise<Registro[]> {
    const rows = await todas<Registro>((a, b) => {
      let q = supabase.from('registros').select('*').is('deleted_at', null).gte('data', f.de).lte('data', f.ate)
      if (f.vendedorId) q = q.eq('vendedor_id', f.vendedorId)
      if (f.categoriaId) q = q.eq('categoria_id', f.categoriaId)
      if (f.busca) {
        const b2 = f.busca.replace(/[%,()]/g, ' ').trim()
        if (b2) q = q.or(`descricao.ilike.%${b2}%,cliente.ilike.%${b2}%`)
      }
      return q.order('data', { ascending: false }).order('created_at', { ascending: false }).range(a, b)
    })
    return rows.slice(0, f.limite ?? rows.length).map((r) => ({ ...r, valor: num(r.valor) }))
  },

  /** Insere ou atualiza (idempotente pelo id gerado no cliente). */
  async salvarRegistro(r: Pick<Registro, 'id' | 'vendedor_id' | 'data' | 'tipo' | 'descricao' | 'cliente' | 'categoria_id' | 'valor' | 'observacoes'>, novo: boolean) {
    if (novo) {
      const { error } = await supabase.from('registros').insert(r)
      // 23505 = já existe (reenvio do mesmo formulário): tratamos como sucesso
      if (error && (error as { code?: string }).code !== '23505') throw error
      return
    }
    const { id, ...resto } = r
    const data = await ok<Registro[]>(supabase.from('registros').update(resto).eq('id', id).select('id'))
    if (!data.length) throw Object.assign(new Error('Você não tem permissão para editar este registro.'), { code: '42501' })
  },

  async excluirRegistro(id: string) {
    const data = await ok<Registro[]>(supabase.from('registros').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id'))
    if (!data.length) throw Object.assign(new Error('Você não tem permissão para excluir este registro.'), { code: '42501' })
  },

  // ------------------------------------------------------------ auditoria
  auditoria: (f: { de: string; ate: string; tabela?: string; ator?: string; limite?: number }) => {
    let q = supabase.from('auditoria').select('*').gte('ocorrido_em', f.de).lte('ocorrido_em', f.ate)
    if (f.tabela) q = q.eq('tabela', f.tabela)
    if (f.ator) q = q.eq('ator_id', f.ator)
    return ok<LogAuditoria[]>(q.order('ocorrido_em', { ascending: false }).limit(f.limite ?? 300))
  },
}

// ---------------------------------------------------------------- convite (público)
export interface InfoConvite {
  tipo: 'acesso' | 'redefinicao'
  nome: string
  email: string | null
  precisa_email: boolean
  expira_em: string
}

async function chamarConvite(init: RequestInit & { query?: string }) {
  const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string
  const res = await fetch(`${funcoesUrl}/convite${init.query ?? ''}`, {
    ...init,
    headers: { apikey: key, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.erro ?? 'Não foi possível validar o link.')
  return body
}

export const conviteApi = {
  consultar: (token: string): Promise<InfoConvite> => chamarConvite({ method: 'GET', query: `?token=${encodeURIComponent(token)}` }),
  aceitar: (token: string, senha: string, email?: string): Promise<{ ok: true; email: string }> =>
    chamarConvite({ method: 'POST', body: JSON.stringify({ token, senha, email }) }),
}
