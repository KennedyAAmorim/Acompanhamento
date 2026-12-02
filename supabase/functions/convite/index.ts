// Edge Function: convite
// GET  ?token=...                 → valida o link e devolve nome/e-mail/tipo
// POST { token, senha, email? }   → aceita o convite: cria o login (acesso) ou troca a senha (redefinição)
//
// Endpoint público (o próprio token de 256 bits é a credencial). A chave de serviço
// fica apenas no ambiente da função — nunca no frontend.
import { createClient } from 'npm:@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_KEY')!
const ORIGENS = (Deno.env.get('ALLOWED_ORIGINS') ?? '*').split(',').map((s) => s.trim())

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  const permitido = ORIGENS.includes('*') ? '*' : ORIGENS.includes(origin) ? origin : ORIGENS[0]
  return {
    'Access-Control-Allow-Origin': permitido,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    Vary: 'Origin',
  }
}

function json(req: Request, status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json; charset=utf-8' } })
}

async function sha256(texto: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

const TOKEN_RE = /^[0-9a-f]{64}$/
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

function senhaFraca(s: string): string | null {
  if (typeof s !== 'string' || s.length < 8) return 'A senha precisa ter ao menos 8 caracteres.'
  if (s.length > 72) return 'A senha pode ter no máximo 72 caracteres.'
  if (!/[A-Za-z]/.test(s) || !/[0-9]/.test(s)) return 'Use letras e números na senha.'
  return null
}

async function buscarConvite(token: string) {
  const { data, error } = await admin
    .from('convites')
    .select('id, tipo, expira_em, usado_em, revogado_em, profile:profiles!convites_profile_id_fkey(id, nome, email, ativo, user_id, papel)')
    .eq('token_hash', await sha256(token))
    .maybeSingle()
  if (error) throw error
  return data as null | {
    id: string
    tipo: 'acesso' | 'redefinicao'
    expira_em: string
    usado_em: string | null
    revogado_em: string | null
    profile: { id: string; nome: string; email: string | null; ativo: boolean; user_id: string | null; papel: string }
  }
}

function motivoInvalido(c: NonNullable<Awaited<ReturnType<typeof buscarConvite>>>): string | null {
  if (c.revogado_em) return 'Este link foi substituído por um mais recente. Peça um novo link ao supervisor.'
  if (c.usado_em) return 'Este link já foi utilizado. Faça login normalmente.'
  if (new Date(c.expira_em).getTime() < Date.now()) return 'Este link expirou. Peça um novo link ao supervisor.'
  if (!c.profile?.ativo) return 'Este acesso está desativado. Fale com o supervisor.'
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) })

  try {
    if (req.method === 'GET') {
      const token = new URL(req.url).searchParams.get('token') ?? ''
      if (!TOKEN_RE.test(token)) return json(req, 400, { erro: 'Link inválido.' })
      const c = await buscarConvite(token)
      if (!c) return json(req, 404, { erro: 'Link inválido ou inexistente.' })
      const motivo = motivoInvalido(c)
      if (motivo) return json(req, 410, { erro: motivo })
      return json(req, 200, {
        tipo: c.tipo,
        nome: c.profile.nome,
        email: c.profile.email,
        precisa_email: !c.profile.email,
        expira_em: c.expira_em,
      })
    }

    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({}))
      const token = String(body.token ?? '')
      const senha = String(body.senha ?? '')
      if (!TOKEN_RE.test(token)) return json(req, 400, { erro: 'Link inválido.' })
      const fraca = senhaFraca(senha)
      if (fraca) return json(req, 422, { erro: fraca })

      const c = await buscarConvite(token)
      if (!c) return json(req, 404, { erro: 'Link inválido ou inexistente.' })
      const motivo = motivoInvalido(c)
      if (motivo) return json(req, 410, { erro: motivo })
      // e-mail vem do cadastro; só o primeiro administrador (bootstrap) informa o próprio
      const definirEmail = !c.profile.email
      const email = (c.profile.email ?? String(body.email ?? '')).trim().toLowerCase()
      if (!EMAIL_RE.test(email)) return json(req, 422, { erro: definirEmail ? 'Informe um e-mail válido.' : 'O convite está sem e-mail válido. Fale com o supervisor.' })

      // "reserva" o convite de forma atômica (evita uso duplo em paralelo)
      const { data: reservado, error: errRes } = await admin
        .from('convites')
        .update({ usado_em: new Date().toISOString() })
        .eq('id', c.id)
        .is('usado_em', null)
        .is('revogado_em', null)
        .gt('expira_em', new Date().toISOString())
        .select('id')
      if (errRes) throw errRes
      if (!reservado?.length) return json(req, 410, { erro: 'Este link não está mais disponível.' })

      const desfazer = async () => {
        await admin.from('convites').update({ usado_em: null }).eq('id', c.id)
        if (definirEmail) await admin.from('profiles').update({ email: null }).eq('id', c.profile.id)
      }
      // primeiro admin: grava o e-mail antes, pois o banco só aceita login para e-mail com convite reservado
      if (definirEmail) {
        const { error: errEmail } = await admin.from('profiles').update({ email }).eq('id', c.profile.id)
        if (errEmail) {
          await admin.from('convites').update({ usado_em: null }).eq('id', c.id)
          return json(req, 409, { erro: 'Este e-mail já está em uso. Use outro.' })
        }
      }

      if (c.tipo === 'acesso') {
        if (c.profile.user_id) {
          await desfazer()
          return json(req, 409, { erro: 'Este usuário já possui acesso. Faça login.' })
        }
        const { data: criado, error } = await admin.auth.admin.createUser({
          email,
          password: senha,
          email_confirm: true,
          app_metadata: { origem: 'convite' },
          user_metadata: { nome: c.profile.nome },
        })
        if (error || !criado.user) {
          await desfazer()
          const jaExiste = /already|registered|exists/i.test(error?.message ?? '')
          return json(req, jaExiste ? 409 : 400, {
            erro: jaExiste ? 'Já existe um login com este e-mail. Fale com o supervisor.' : 'Não foi possível criar o acesso. Tente novamente.',
          })
        }
        const { error: errVinc } = await admin.from('profiles').update({ user_id: criado.user.id }).eq('id', c.profile.id)
        if (errVinc) {
          await admin.auth.admin.deleteUser(criado.user.id)
          await desfazer()
          throw errVinc
        }
      } else {
        if (!c.profile.user_id) {
          await desfazer()
          return json(req, 409, { erro: 'Este usuário ainda não tem acesso criado.' })
        }
        const { error } = await admin.auth.admin.updateUserById(c.profile.user_id, { password: senha })
        if (error) {
          await desfazer()
          return json(req, 400, { erro: 'Não foi possível redefinir a senha. Tente novamente.' })
        }
      }

      await admin.from('auditoria').insert({
        ator_id: c.profile.id,
        ator_nome: c.profile.nome,
        tabela: 'convites',
        registro_id: c.id,
        operacao: c.tipo === 'acesso' ? 'CONVITE_ACEITO' : 'SENHA_REDEFINIDA',
      })
      return json(req, 200, { ok: true, email })
    }

    return json(req, 405, { erro: 'Método não permitido.' })
  } catch (e) {
    console.error('convite:', e)
    return json(req, 500, { erro: 'Erro interno. Tente novamente em instantes.' })
  }
})
