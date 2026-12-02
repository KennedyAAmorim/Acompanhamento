/**
 * Testes de segurança do banco: RLS, autoria forçada, auditoria e convites.
 * Rodam num Postgres local com o shim do Supabase (scripts/db-local.sh).
 *   npm run test:db
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'

const BASE = process.env.TEST_PG_URL ?? 'postgres://postgres@localhost:54329'
const DB = 'acomp_rls_test'
const root = join(__dirname, '..', '..')

let admin: pg.Client
const ids = {
  uAdmin: '00000000-0000-4000-8000-0000000000a1',
  uA: '00000000-0000-4000-8000-0000000000b1',
  uB: '00000000-0000-4000-8000-0000000000c1',
  uInativo: '00000000-0000-4000-8000-0000000000d1',
  pAdmin: '',
  pA: '',
  pB: '',
  pInativo: '',
  cat: '',
}

type Fn<T> = (c: pg.Client) => Promise<T>

/** Executa como um usuário autenticado (papel `authenticated` + JWT sub), sempre com rollback. */
async function como<T>(userId: string | null, fn: Fn<T>): Promise<T> {
  await admin.query('begin')
  try {
    if (userId) {
      await admin.query('set local role authenticated')
      await admin.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId])
    } else {
      await admin.query('set local role anon')
    }
    return await fn(admin)
  } finally {
    await admin.query('rollback')
  }
}

/** Espera que a operação falhe; devolve a mensagem do erro. */
async function falha(p: Promise<unknown>): Promise<string> {
  try {
    await p
  } catch (e) {
    return (e as Error).message
  }
  throw new Error('a operação deveria ter falhado')
}

const ontem = "(public.hoje_local() - 1)"

beforeAll(async () => {
  const boot = new pg.Client({ connectionString: `${BASE}/postgres` })
  await boot.connect()
  await boot.query(`drop database if exists ${DB}`)
  await boot.query(`create database ${DB}`)
  await boot.end()

  admin = new pg.Client({ connectionString: `${BASE}/${DB}` })
  await admin.connect()
  await admin.query('set client_min_messages = warning')
  await admin.query(readFileSync(join(root, 'tests/db/supabase-shim.sql'), 'utf8'))
  await admin.query('create extension if not exists pgcrypto with schema extensions')
  const dir = join(root, 'supabase/migrations')
  for (const f of readdirSync(dir).sort()) await admin.query(readFileSync(join(dir, f), 'utf8'))

  // perfis + convites reservados (como a Edge Function faz) e então os logins
  const ins = async (nome: string, email: string, papel: string) =>
    (await admin.query(`insert into public.profiles (nome, email, papel) values ($1,$2,$3) returning id`, [nome, email, papel])).rows[0].id as string
  ids.pAdmin = await ins('Supervisor Teste', 'admin@teste.invalid', 'admin')
  ids.pA = await ins('Vendedor A', 'a@teste.invalid', 'vendedor')
  ids.pB = await ins('Vendedor B', 'b@teste.invalid', 'vendedor')
  ids.pInativo = await ins('Vendedor Inativo', 'x@teste.invalid', 'vendedor')
  const pares: [string, string, string][] = [[ids.pAdmin, ids.uAdmin, 'admin@teste.invalid'], [ids.pA, ids.uA, 'a@teste.invalid'], [ids.pB, ids.uB, 'b@teste.invalid'], [ids.pInativo, ids.uInativo, 'x@teste.invalid']]
  for (const [p, u, e] of pares) {
    await admin.query(`insert into public.convites (profile_id, token_hash, expira_em, usado_em) values ($1, md5(random()::text), now() + interval '1 day', now())`, [p])
    await admin.query(`insert into auth.users (id, email) values ($1, $2)`, [u, e])
    await admin.query(`update public.profiles set user_id = $1 where id = $2`, [u, p])
  }
  await admin.query(`update public.profiles set ativo = false where id = $1`, [ids.pInativo])
  ids.cat = (await admin.query(`select id from public.categorias order by ordem limit 1`)).rows[0].id

  // dados-base: um registro de cada vendedor + metas
  await admin.query(`insert into public.registros (vendedor_id, data, descricao, valor, created_by) values ($1, ${ontem}, 'Pedido A', 1000, $1)`, [ids.pA])
  await admin.query(`insert into public.registros (vendedor_id, data, descricao, valor, created_by) values ($1, ${ontem}, 'Pedido B', 2000, $1)`, [ids.pB])
  await admin.query(`insert into public.registros (vendedor_id, data, descricao, valor, created_by) values ($1, ${ontem}, 'Lançado pelo admin', 500, $2)`, [ids.pA, ids.pAdmin])
  await admin.query(`insert into public.metas (mes, profile_id, valor) values (date_trunc('month', ${ontem})::date, $1, 10000), (date_trunc('month', ${ontem})::date, $2, 20000), (date_trunc('month', ${ontem})::date, null, 35000)`, [ids.pA, ids.pB])
}, 60_000)

afterAll(async () => {
  await admin?.end()
})

describe('isolamento entre vendedores', () => {
  it('vendedor A só enxerga os próprios registros', async () => {
    const rows = await como(ids.uA, async (c) => (await c.query('select vendedor_id from public.registros')).rows)
    expect(rows.length).toBe(2)
    expect(rows.every((r) => r.vendedor_id === ids.pA)).toBe(true)
  })

  it('consulta direta pelo id de outro vendedor não retorna nada', async () => {
    const n = await como(ids.uA, async (c) => (await c.query('select * from public.registros where vendedor_id = $1', [ids.pB])).rowCount)
    expect(n).toBe(0)
  })

  it('a view agregada também respeita a RLS', async () => {
    const rows = await como(ids.uA, async (c) => (await c.query('select vendedor_id from public.v_vendas_diarias')).rows)
    expect(rows.every((r) => r.vendedor_id === ids.pA)).toBe(true)
  })

  it('vendedor não consegue lançar em nome de outro', async () => {
    const msg = await como(ids.uA, (c) =>
      falha(c.query(`insert into public.registros (vendedor_id, data, descricao, valor) values ($1, ${ontem}, 'fraude', 10)`, [ids.pB])),
    )
    expect(msg).toMatch(/row-level security/)
  })

  it('autoria é forçada pelo servidor (created_by ignorado do cliente)', async () => {
    const row = await como(ids.uA, async (c) =>
      (await c.query(`insert into public.registros (vendedor_id, data, descricao, valor, created_by) values ($1, ${ontem}, 'ok', 10, $2) returning created_by`, [ids.pA, ids.pB])).rows[0],
    )
    expect(row.created_by).toBe(ids.pA)
  })

  it('vendedor não edita registro de outro vendedor', async () => {
    const n = await como(ids.uA, async (c) => (await c.query(`update public.registros set valor = 1 where vendedor_id = $1`, [ids.pB])).rowCount)
    expect(n).toBe(0)
  })

  it('vendedor não edita registro que o admin criou para ele', async () => {
    const n = await como(ids.uA, async (c) => (await c.query(`update public.registros set valor = 1 where descricao = 'Lançado pelo admin'`)).rowCount)
    expect(n).toBe(0)
  })

  it('vendedor edita o próprio registro', async () => {
    const row = await como(ids.uA, async (c) => (await c.query(`update public.registros set valor = 1500 where descricao = 'Pedido A' returning valor, updated_by`)).rows[0])
    expect(Number(row.valor)).toBe(1500)
    expect(row.updated_by).toBe(ids.pA)
  })

  it('vendedor não transfere o próprio registro para outro vendedor', async () => {
    const msg = await como(ids.uA, (c) => falha(c.query(`update public.registros set vendedor_id = $1 where descricao = 'Pedido A'`, [ids.pB])))
    expect(msg).toMatch(/row-level security|transferir/)
  })

  it('ninguém apaga registros fisicamente pela API', async () => {
    const msg = await como(ids.uA, (c) => falha(c.query(`delete from public.registros`)))
    expect(msg).toMatch(/permission denied/)
    const msgAdmin = await como(ids.uAdmin, (c) => falha(c.query(`delete from public.registros`)))
    expect(msgAdmin).toMatch(/permission denied/)
  })

  it('id repetido não duplica registro (idempotência)', async () => {
    const id = '11111111-1111-4111-8111-111111111111'
    const n = await como(ids.uA, async (c) => {
      const q = `insert into public.registros (id, vendedor_id, data, descricao, valor) values ($1, $2, ${ontem}, 'x', 10) on conflict (id) do nothing`
      await c.query(q, [id, ids.pA])
      await c.query(q, [id, ids.pA])
      return (await c.query('select count(*)::int n from public.registros where id = $1', [id])).rows[0].n
    })
    expect(n).toBe(1)
  })
})

describe('metas e perfis', () => {
  it('vendedor vê apenas a própria meta e a meta da equipe', async () => {
    const rows = await como(ids.uA, async (c) => (await c.query('select profile_id from public.metas')).rows)
    expect(rows.map((r) => r.profile_id).sort()).toEqual([ids.pA, null].sort())
  })

  it('vendedor não altera a própria meta', async () => {
    const n = await como(ids.uA, async (c) => (await c.query(`update public.metas set valor = 1 where profile_id = $1`, [ids.pA])).rowCount)
    expect(n).toBe(0)
    const msg = await como(ids.uA, (c) => falha(c.query(`insert into public.metas (mes, profile_id, valor) values ('2030-01-01', $1, 1)`, [ids.pA])))
    expect(msg).toMatch(/row-level security/)
  })

  it('vendedor vê apenas o próprio perfil e não se promove a admin', async () => {
    const rows = await como(ids.uA, async (c) => (await c.query('select id from public.profiles')).rows)
    expect(rows).toEqual([{ id: ids.pA }])
    const n = await como(ids.uA, async (c) => (await c.query(`update public.profiles set papel = 'admin' where id = $1`, [ids.pA])).rowCount)
    expect(n).toBe(0)
  })

  it('admin vê todos os perfis e registros', async () => {
    const [p, r] = await como(ids.uAdmin, async (c) => [
      (await c.query('select count(*)::int n from public.profiles')).rows[0].n,
      (await c.query('select count(*)::int n from public.registros')).rows[0].n,
    ])
    expect(p).toBe(4)
    expect(r).toBe(3)
  })

  it('não é possível desativar o último administrador', async () => {
    const msg = await como(ids.uAdmin, (c) => falha(c.query(`update public.profiles set ativo = false where id = $1`, [ids.pAdmin])))
    expect(msg).toMatch(/ao menos um administrador/)
  })

  it('vínculo de login não pode ser trocado manualmente', async () => {
    const msg = await como(ids.uAdmin, (c) => falha(c.query(`update public.profiles set user_id = $1 where id = $2`, [ids.uB, ids.pA])))
    expect(msg).toMatch(/vínculo de login/)
  })
})

describe('usuários inativos e anônimos', () => {
  it('vendedor desativado não lê nada', async () => {
    const [r, p, m] = await como(ids.uInativo, async (c) => [
      (await c.query('select count(*)::int n from public.registros')).rows[0].n,
      (await c.query('select count(*)::int n from public.profiles')).rows[0].n,
      (await c.query('select count(*)::int n from public.metas')).rows[0].n,
    ])
    expect([r, p, m]).toEqual([0, 0, 0])
  })

  it('vendedor desativado não lança registros', async () => {
    const msg = await como(ids.uInativo, (c) =>
      falha(c.query(`insert into public.registros (vendedor_id, data, descricao, valor) values ($1, ${ontem}, 'x', 10)`, [ids.pInativo])),
    )
    expect(msg).toMatch(/perfil ativo|row-level security/)
  })

  it('anônimo não tem acesso a nenhuma tabela', async () => {
    for (const t of ['registros', 'profiles', 'metas', 'convites', 'auditoria']) {
      const msg = await como(null, (c) => falha(c.query(`select * from public.${t}`)))
      expect(msg).toMatch(/permission denied/)
    }
  })

  it('cadastro público é bloqueado (somente convite)', async () => {
    const msg = await falha(admin.query(`insert into auth.users (email) values ('intruso@teste.invalid')`))
    expect(msg).toMatch(/somente por convite/)
    // nem mesmo com app_metadata forjado
    const msg2 = await falha(admin.query(`insert into auth.users (email, raw_app_meta_data) values ('intruso2@teste.invalid', '{"origem":"convite"}')`))
    expect(msg2).toMatch(/somente por convite/)
  })

  it('perfil com convite ainda NÃO reservado não permite criar login', async () => {
    const p = (await admin.query(`insert into public.profiles (nome, email) values ('Pendente', 'pendente@teste.invalid') returning id`)).rows[0].id
    await admin.query(`insert into public.convites (profile_id, token_hash, expira_em) values ($1, md5(random()::text), now() + interval '1 day')`, [p])
    const msg = await falha(admin.query(`insert into auth.users (email) values ('pendente@teste.invalid')`))
    expect(msg).toMatch(/somente por convite/)
  })
})

describe('regras de negócio dos registros', () => {
  it('data no futuro é rejeitada', async () => {
    const msg = await como(ids.uA, (c) =>
      falha(c.query(`insert into public.registros (vendedor_id, data, descricao, valor) values ($1, public.hoje_local() + 5, 'x', 10)`, [ids.pA])),
    )
    expect(msg).toMatch(/futuro/)
  })

  it('valor zero ou negativo é rejeitado', async () => {
    const msg = await como(ids.uA, (c) =>
      falha(c.query(`insert into public.registros (vendedor_id, data, descricao, valor) values ($1, ${ontem}, 'x', 0)`, [ids.pA])),
    )
    expect(msg).toMatch(/check constraint/)
  })

  it('período fechado bloqueia o vendedor mas não o admin', async () => {
    await admin.query(`insert into public.periodos (mes, fechado) values (date_trunc('month', ${ontem})::date, true)`)
    try {
      const msg = await como(ids.uA, (c) =>
        falha(c.query(`insert into public.registros (vendedor_id, data, descricao, valor) values ($1, ${ontem}, 'x', 10)`, [ids.pA])),
      )
      expect(msg).toMatch(/fechado/)
      const ok = await como(ids.uAdmin, async (c) =>
        (await c.query(`insert into public.registros (vendedor_id, data, descricao, valor) values ($1, ${ontem}, 'ajuste', 10) returning id`, [ids.pA])).rowCount,
      )
      expect(ok).toBe(1)
    } finally {
      await admin.query(`delete from public.periodos where mes = date_trunc('month', ${ontem})::date`)
    }
  })
})

describe('auditoria', () => {
  it('alteração gera log com autor, antes e depois', async () => {
    const log = await como(ids.uA, async (c) => {
      await c.query(`update public.registros set valor = 1234 where descricao = 'Pedido A'`)
      await c.query('reset role')
      return (await c.query(`select * from public.auditoria where tabela = 'registros' and operacao = 'UPDATE' order by id desc limit 1`)).rows[0]
    })
    expect(log.ator_id).toBe(ids.pA)
    expect(log.ator_nome).toBe('Vendedor A')
    expect(Number(log.depois.valor)).toBe(1234)
    expect(log.antes.valor).not.toBe(log.depois.valor)
  })

  it('vendedor não lê nem grava auditoria', async () => {
    const n = await como(ids.uA, async (c) => (await c.query('select * from public.auditoria')).rowCount)
    expect(n).toBe(0)
    const msg = await como(ids.uA, (c) => falha(c.query(`insert into public.auditoria (tabela, operacao) values ('x','y')`)))
    expect(msg).toMatch(/permission denied/)
  })
})

describe('convites', () => {
  it('somente admin gera convite; token não fica salvo em claro', async () => {
    const msg = await como(ids.uA, (c) => falha(c.query(`select * from public.gerar_convite($1)`, [ids.pB])))
    expect(msg).toMatch(/Somente o administrador/)

    const novo = (await admin.query(`insert into public.profiles (nome, email) values ('Novo Vendedor', 'novo@teste.invalid') returning id`)).rows[0].id
    const { token, hashOk, abertos } = await como(ids.uAdmin, async (c) => {
      const t1 = (await c.query(`select * from public.gerar_convite($1)`, [novo])).rows[0]
      const t2 = (await c.query(`select * from public.gerar_convite($1, 'acesso', 24)`, [novo])).rows[0]
      await c.query('reset role')
      const h = (await c.query(`select count(*)::int n from public.convites where token_hash = encode(extensions.digest($1, 'sha256'), 'hex')`, [t2.token])).rows[0].n
      const a = (await c.query(`select count(*)::int n from public.convites where profile_id = $1 and revogado_em is null and usado_em is null`, [novo])).rows[0].n
      expect(t1.token).not.toBe(t2.token)
      return { token: t2.token as string, hashOk: h, abertos: a }
    })
    expect(token).toMatch(/^[0-9a-f]{64}$/)
    expect(hashOk).toBe(1)
    expect(abertos).toBe(1) // o convite anterior foi revogado
  })

  it('admin não consegue ler o hash do token pela API', async () => {
    const msg = await como(ids.uAdmin, (c) => falha(c.query('select token_hash from public.convites')))
    expect(msg).toMatch(/permission denied/)
  })

  it('bootstrap_admin não pode ser chamado por usuários do app', async () => {
    const msg = await como(ids.uAdmin, (c) => falha(c.query(`select public.bootstrap_admin('x', 'x@x.com')`)))
    expect(msg).toMatch(/permission denied/)
  })
})
