/**
 * Supabase SIMULADO apenas para testes de interface (Playwright).
 * Todos os nomes e valores abaixo são DADOS DE TESTE — nunca são usados pelo app real.
 * Segurança/RLS é testada separadamente no Postgres (tests/db).
 */
import type { Page, Route } from '@playwright/test'

export const MOCK_URL = 'http://mock-supabase.test'

// E2E_HOJE permite simular outro dia do mês (usado nas capturas de tela)
const hoje = process.env.E2E_HOJE ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date())
const mes = `${hoje.slice(0, 7)}-01`
const ant = (() => {
  const d = new Date(`${mes}T12:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() - 1)
  return d.toISOString().slice(0, 10)
})()

export const U = {
  admin: { uid: 'aaaaaaaa-0000-4000-8000-000000000001', pid: 'aaaaaaaa-1111-4000-8000-000000000001', nome: 'Supervisor Teste', email: 'admin@teste.invalid', papel: 'admin' },
  ana: { uid: 'bbbbbbbb-0000-4000-8000-000000000002', pid: 'bbbbbbbb-1111-4000-8000-000000000002', nome: 'Vendedora Teste Ana', email: 'ana@teste.invalid', papel: 'vendedor' },
  bruno: { uid: 'cccccccc-0000-4000-8000-000000000003', pid: 'cccccccc-1111-4000-8000-000000000003', nome: 'Vendedor Teste Bruno', email: 'bruno@teste.invalid', papel: 'vendedor' },
  carla: { uid: 'dddddddd-0000-4000-8000-000000000004', pid: 'dddddddd-1111-4000-8000-000000000004', nome: 'Vendedora Teste Carla', email: 'carla@teste.invalid', papel: 'vendedor' },
} as const

const EQUIPE = 'eeeeeeee-0000-4000-8000-000000000001'
const CATS = [
  { id: 'f0000000-0000-4000-8000-000000000001', nome: 'Categoria A', cor: null, ordem: 1, ativo: true },
  { id: 'f0000000-0000-4000-8000-000000000002', nome: 'Categoria B', cor: null, ordem: 2, ativo: true },
]

function perfil(u: (typeof U)[keyof typeof U]) {
  return { id: u.pid, user_id: u.uid, nome: u.nome, email: u.email, papel: u.papel, equipe_id: EQUIPE, ativo: true, ultimo_acesso_em: new Date().toISOString(), created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }
}

/** Gera vendas diárias determinísticas (dados de teste). */
function vendas() {
  const out: Record<string, unknown>[] = []
  const pessoas = [U.ana, U.bruno, U.carla]
  const fator = [1.15, 0.8, 0.55]
  for (const m of [ant, mes]) {
    const d = new Date(`${m}T12:00:00Z`)
    while (d.toISOString().slice(0, 7) === m.slice(0, 7)) {
      const iso = d.toISOString().slice(0, 10)
      const dow = d.getUTCDay()
      if (iso <= hoje && dow !== 0 && dow !== 6) {
        pessoas.forEach((p, i) => {
          const v = Math.round((40000 + ((d.getUTCDate() * 7919 + i * 104729) % 25000)) * fator[i])
          out.push({ vendedor_id: p.pid, data: iso, categoria_id: CATS[(d.getUTCDate() + i) % 2].id, valor_liquido: v, valor_vendas: v, valor_devolucoes: 0, qtd_registros: 2, ultima_atualizacao: `${iso}T15:00:00Z` })
        })
      }
      d.setUTCDate(d.getUTCDate() + 1)
    }
  }
  return out
}

function registros() {
  return vendas()
    .filter((v) => (v.data as string) >= mes)
    .slice(-12)
    .map((v, i) => ({
      id: `9${String(i).padStart(7, '0')}-0000-4000-8000-000000000000`,
      vendedor_id: v.vendedor_id,
      data: v.data,
      tipo: i === 3 ? 'devolucao' : 'venda',
      descricao: `Pedido de teste ${1000 + i}`,
      cliente: i % 2 ? 'Cliente Teste X' : null,
      categoria_id: v.categoria_id,
      valor: v.valor_liquido,
      observacoes: null,
      created_by: v.vendedor_id,
      updated_by: v.vendedor_id,
      created_at: `${v.data}T12:00:00Z`,
      updated_at: `${v.data}T12:00:00Z`,
      deleted_at: null,
    }))
}

const metas = [
  { id: 'm1', mes, profile_id: U.ana.pid, categoria_id: null, valor: 1000000, updated_at: '' },
  { id: 'm2', mes, profile_id: U.bruno.pid, categoria_id: null, valor: 1000000, updated_at: '' },
  { id: 'm3', mes, profile_id: U.carla.pid, categoria_id: null, valor: 1000000, updated_at: '' },
  { id: 'm4', mes: ant, profile_id: U.ana.pid, categoria_id: null, valor: 900000, updated_at: '' },
  { id: 'm5', mes: ant, profile_id: U.bruno.pid, categoria_id: null, valor: 900000, updated_at: '' },
  { id: 'm6', mes: ant, profile_id: U.carla.pid, categoria_id: null, valor: 900000, updated_at: '' },
]

export interface Captura { metodo: string; caminho: string; corpo: unknown }

/** Liga o backend simulado. `quem` define o usuário que fará login. */
export async function mockSupabase(page: Page, quem: keyof typeof U) {
  const user = U[quem]
  const isAdmin = user.papel === 'admin'
  const capturas: Captura[] = []
  const filtraVendedor = <T extends { vendedor_id?: unknown; profile_id?: unknown }>(l: T[], campo: 'vendedor_id' | 'profile_id') =>
    isAdmin ? l : l.filter((x) => x[campo] === user.pid || (campo === 'profile_id' && x[campo] === null))

  const tabelas: Record<string, () => unknown[]> = {
    profiles: () => (isAdmin ? Object.values(U).map(perfil) : [perfil(user)]),
    categorias: () => CATS,
    equipes: () => [{ id: EQUIPE, nome: 'Equipe Teste' }],
    periodos: () => [],
    metas: () => filtraVendedor(metas, 'profile_id'),
    v_vendas_diarias: () => filtraVendedor(vendas() as { vendedor_id: string }[], 'vendedor_id'),
    registros: () => filtraVendedor(registros() as { vendedor_id: string }[], 'vendedor_id'),
    convites: () => [],
    auditoria: () => [],
  }

  const sessao = {
    access_token: 'teste.token.simulado',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: 'refresh-teste',
    user: { id: user.uid, aud: 'authenticated', role: 'authenticated', email: user.email, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
  }

  await page.route(`${MOCK_URL}/**`, async (route: Route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
      route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', ...headers }, body: JSON.stringify(body) })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })

    let corpo: unknown = null
    try { corpo = req.postDataJSON() } catch { corpo = req.postData() }
    capturas.push({ metodo: req.method(), caminho: path + url.search, corpo })

    if (path === '/auth/v1/token') {
      const b = corpo as { email?: string; password?: string }
      if (url.searchParams.get('grant_type') === 'password' && b?.password !== 'senha-teste-1') return json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials' })
      return json(200, sessao)
    }
    if (path === '/auth/v1/user') return json(200, sessao.user)
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })
    if (path === '/auth/v1/recover') return json(200, {})
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/').pop()
      if (fn === 'gerar_convite') return json(200, [{ token: 'a'.repeat(64), expira_em: new Date(Date.now() + 72 * 3600e3).toISOString() }])
      return json(200, null)
    }
    if (path.startsWith('/functions/v1/convite')) {
      if (req.method() === 'GET') return json(200, { tipo: 'acesso', nome: 'Vendedor Novo Teste', email: 'novo@teste.invalid', precisa_email: false, expira_em: new Date(Date.now() + 86400e3).toISOString() })
      return json(200, { ok: true, email: 'novo@teste.invalid' })
    }
    if (path.startsWith('/rest/v1/')) {
      const tabela = path.replace('/rest/v1/', '')
      if (req.method() === 'POST' || req.method() === 'PATCH') {
        const accept = req.headers()['accept'] ?? ''
        const linha = Array.isArray(corpo) ? corpo[0] : corpo
        const resp = { id: 'novo-id-teste', created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ativo: true, user_id: null, ...(linha as object) }
        if (accept.includes('vnd.pgrst.object')) return json(201, resp)
        return json(201, req.headers()['prefer']?.includes('return=representation') ? [resp] : [])
      }
      let linhas = (tabelas[tabela]?.() ?? []) as Record<string, unknown>[]
      // filtros eq.* simples
      for (const [k, v] of url.searchParams) {
        if (v.startsWith('eq.')) linhas = linhas.filter((l) => String(l[k]) === v.slice(3))
        if (v.startsWith('gte.')) linhas = linhas.filter((l) => String(l[k]) >= v.slice(4))
        if (v.startsWith('lte.')) linhas = linhas.filter((l) => String(l[k]) <= v.slice(4))
      }
      const accept = req.headers()['accept'] ?? ''
      if (accept.includes('vnd.pgrst.object')) return linhas[0] ? json(200, linhas[0]) : json(406, { code: 'PGRST116', message: 'no rows' })
      const range = req.headers()['range']
      if (range) {
        const [a, b] = range.split('-').map(Number)
        linhas = linhas.slice(a, b + 1)
      }
      return json(200, linhas, { 'content-range': `0-${linhas.length}/*` })
    }
    return json(404, { message: 'rota não simulada' })
  })
  return capturas
}

export async function entrar(page: Page, quem: keyof typeof U) {
  await page.goto('./#/login')
  await page.getByLabel('E-mail').fill(U[quem].email)
  await page.getByLabel('Senha').fill('senha-teste-1')
  await page.getByRole('button', { name: 'Entrar' }).click()
}
