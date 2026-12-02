/**
 * Teste de integração contra um projeto Supabase REAL.
 * Pré-requisito: perfis de teste e convites criados no banco (ver docs/TESTES.md).
 *
 *   SUPA_URL=... SUPA_KEY=... TOKENS_JSON=caminho.json npx tsx tests/integracao/supabase.integracao.ts
 *
 * Usa somente a chave publicável — exatamente o que o navegador tem.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

const URL_ = process.env.SUPA_URL!
const KEY = process.env.SUPA_KEY!
const tokens = JSON.parse(readFileSync(process.env.TOKENS_JSON!, 'utf8')) as Record<'admin' | 'a' | 'b', { tok: string }>
const EMAIL = { admin: 'admin.integracao@teste.invalid', a: 'vend.a.integracao@teste.invalid', b: 'vend.b.integracao@teste.invalid' }
const SENHA = 'Integracao2026x'

let falhas = 0
let total = 0
async function caso(nome: string, fn: () => Promise<void>) {
  total++
  try {
    await fn()
    console.log(`  ✓ ${nome}`)
  } catch (e) {
    falhas++
    console.log(`  ✗ ${nome}\n      ${(e as Error).message}`)
  }
}
function ok(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg)
}
const cliente = () => createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } })

async function convite(token: string, senha: string) {
  const r = await fetch(`${URL_}/functions/v1/convite`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY }, body: JSON.stringify({ token, senha }) })
  return { status: r.status, body: await r.json() }
}
async function entrar(email: string, senha = SENHA) {
  const c = cliente()
  const { error } = await c.auth.signInWithPassword({ email, password: senha })
  if (error) throw new Error(`login ${email}: ${error.message}`)
  return c
}
const perfilId = async (c: SupabaseClient) => (await c.rpc('meu_profile_id')).data as string

async function main() {
  console.log('Convites e autenticação')
  await caso('convite: senha fraca é recusada', async () => {
    const r = await convite(tokens.a.tok, 'abc')
    ok(r.status === 422, `status ${r.status}`)
  })
  for (const k of ['admin', 'a', 'b'] as const) {
    await caso(`convite aceito (${k}) e cria login`, async () => {
      const r = await convite(tokens[k].tok, SENHA)
      ok(r.status === 200 && r.body.email === EMAIL[k], `status ${r.status} ${JSON.stringify(r.body)}`)
    })
  }
  await caso('convite não pode ser reutilizado', async () => {
    const r = await convite(tokens.a.tok, SENHA)
    ok(r.status === 410, `status ${r.status}`)
  })
  await caso('cadastro público é bloqueado', async () => {
    const { error } = await cliente().auth.signUp({ email: `intruso.${Date.now()}@teste.invalid`, password: 'Intruso2026x' })
    ok(error, 'signUp deveria falhar')
  })
  await caso('senha errada não entra', async () => {
    const { error } = await cliente().auth.signInWithPassword({ email: EMAIL.a, password: 'errada123' })
    ok(error, 'deveria falhar')
  })

  const admin = await entrar(EMAIL.admin)
  const a = await entrar(EMAIL.a)
  const b = await entrar(EMAIL.b)
  const [pAdmin, pA, pB] = await Promise.all([perfilId(admin), perfilId(a), perfilId(b)])
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date())
  const mes = `${hoje.slice(0, 7)}-01`

  console.log('Permissões (RLS pela API)')
  await caso('anônimo não lê registros nem perfis', async () => {
    const r1 = await cliente().from('registros').select('id')
    const r2 = await cliente().from('profiles').select('id')
    ok(r1.error || (r1.data ?? []).length === 0, 'anônimo leu registros')
    ok(r2.error || (r2.data ?? []).length === 0, 'anônimo leu perfis')
  })
  await caso('admin define metas; vendedor não altera a própria', async () => {
    const { error } = await admin.from('metas').insert([
      { mes, profile_id: pA, valor: 100000 },
      { mes, profile_id: pB, valor: 200000 },
    ])
    ok(!error, error?.message ?? '')
    const up = await a.from('metas').update({ valor: 1 }).eq('profile_id', pA).select('id')
    ok((up.data ?? []).length === 0, 'vendedor alterou meta')
    const ins = await a.from('metas').insert({ mes: '2030-01-01', profile_id: pA, valor: 1 })
    ok(ins.error, 'vendedor criou meta')
  })
  await caso('vendedor vê só a própria meta', async () => {
    const { data } = await a.from('metas').select('profile_id').eq('mes', mes)
    ok((data ?? []).every((m) => m.profile_id === pA || m.profile_id === null) && (data ?? []).length >= 1, JSON.stringify(data))
  })

  const idA = randomUUID()
  await caso('vendedor A lança o próprio registro (autoria forçada)', async () => {
    const { error } = await a.from('registros').insert({ id: idA, vendedor_id: pA, data: hoje, descricao: 'Teste integração', valor: 1500, created_by: pB })
    ok(!error, error?.message ?? '')
    const { data } = await a.from('registros').select('created_by').eq('id', idA).single()
    ok(data?.created_by === pA, `created_by=${data?.created_by}`)
  })
  await caso('reenvio com o mesmo id não duplica', async () => {
    const { error } = await a.from('registros').insert({ id: idA, vendedor_id: pA, data: hoje, descricao: 'dup', valor: 1 })
    ok(error?.code === '23505', `esperado 23505, veio ${error?.code}`)
  })
  await caso('A não lança em nome de B', async () => {
    const { error } = await a.from('registros').insert({ vendedor_id: pB, data: hoje, descricao: 'fraude', valor: 10 })
    ok(error, 'deveria falhar')
  })
  const idB = randomUUID()
  await caso('B não enxerga nem altera o registro de A', async () => {
    await b.from('registros').insert({ id: idB, vendedor_id: pB, data: hoje, descricao: 'Teste B', valor: 900 })
    const ver = await b.from('registros').select('id').eq('id', idA)
    ok((ver.data ?? []).length === 0, 'B viu registro de A')
    const up = await b.from('registros').update({ valor: 1 }).eq('id', idA).select('id')
    ok((up.data ?? []).length === 0, 'B alterou registro de A')
    const viewB = await b.from('v_vendas_diarias').select('vendedor_id')
    ok((viewB.data ?? []).every((r) => r.vendedor_id === pB), 'view vazou dados')
  })
  await caso('ninguém apaga fisicamente', async () => {
    const r = await a.from('registros').delete().eq('id', idA).select('id')
    ok(r.error || (r.data ?? []).length === 0, 'apagou')
  })
  await caso('vendedor não lê auditoria nem gera convites', async () => {
    const aud = await a.from('auditoria').select('id')
    ok((aud.data ?? []).length === 0, 'leu auditoria')
    const cv = await a.rpc('gerar_convite', { p_profile: pB })
    ok(cv.error, 'gerou convite')
  })
  await caso('admin vê tudo e a auditoria registra autor', async () => {
    const { data } = await admin.from('registros').select('id').in('id', [idA, idB])
    ok((data ?? []).length === 2, `admin viu ${data?.length}`)
    const aud = await admin.from('auditoria').select('ator_id, operacao').eq('tabela', 'registros').eq('registro_id', idA)
    ok((aud.data ?? []).some((x) => x.ator_id === pA && x.operacao === 'INSERT'), JSON.stringify(aud.data))
  })

  console.log('Tempo real')
  await caso('admin recebe lançamento do vendedor; B não recebe o de A', async () => {
    const recebidos: Record<string, string[]> = { admin: [], b: [] }
    const ouvir = (c: SupabaseClient, k: string) =>
      new Promise<void>((res, rej) => {
        c.channel(`t-${k}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'registros' }, (p) => recebidos[k].push((p.new as { id: string }).id))
          .subscribe((s) => (s === 'SUBSCRIBED' ? res() : s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' ? rej(new Error(`${k}: ${s}`)) : null))
      })
    await admin.realtime.setAuth()
    await b.realtime.setAuth()
    await Promise.all([ouvir(admin, 'admin'), ouvir(b, 'b')])
    await new Promise((r) => setTimeout(r, 1500))
    const novo = randomUUID()
    const t0 = Date.now()
    const { error } = await a.from('registros').insert({ id: novo, vendedor_id: pA, data: hoje, descricao: 'Tempo real', valor: 321 })
    ok(!error, error?.message ?? '')
    while (!recebidos.admin.includes(novo) && Date.now() - t0 < 10000) await new Promise((r) => setTimeout(r, 200))
    ok(recebidos.admin.includes(novo), 'admin não recebeu o evento em 10 s')
    console.log(`      evento chegou ao admin em ${Date.now() - t0} ms`)
    await new Promise((r) => setTimeout(r, 1500))
    ok(!recebidos.b.includes(novo), 'B recebeu evento de A (vazamento)')
    await admin.removeAllChannels()
    await b.removeAllChannels()
  })

  console.log('Redefinição e desativação')
  await caso('admin gera link de redefinição; vendedor troca a senha', async () => {
    const { data, error } = await admin.rpc('gerar_convite', { p_profile: pA, p_tipo: 'redefinicao', p_validade_horas: 1 })
    ok(!error, error?.message ?? '')
    const r = await convite((data as { token: string }[])[0].token, 'NovaSenha2026y')
    ok(r.status === 200, `status ${r.status}`)
    await entrar(EMAIL.a, 'NovaSenha2026y')
  })
  await caso('admin não lê o hash dos tokens', async () => {
    const r = await admin.from('convites').select('token_hash')
    ok(r.error, 'leu token_hash')
  })
  await caso('vendedor desativado perde o acesso aos dados', async () => {
    const { error } = await admin.from('profiles').update({ ativo: false }).eq('id', pB)
    ok(!error, error?.message ?? '')
    const r = await b.from('registros').select('id')
    ok((r.data ?? []).length === 0, 'desativado ainda lê dados')
    const ins = await b.from('registros').insert({ vendedor_id: pB, data: hoje, descricao: 'x', valor: 1 })
    ok(ins.error, 'desativado ainda lança')
  })
  await caso('não é possível desativar o último admin', async () => {
    const { error } = await admin.from('profiles').update({ ativo: false }).eq('id', pAdmin)
    ok(error, 'desativou o último admin')
  })

  console.log(`\n${total - falhas}/${total} casos passaram`)
  process.exit(falhas ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
