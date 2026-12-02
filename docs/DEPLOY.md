# Deploy e configuração

O app é estático (HTML/JS/CSS) + Supabase. Endereço final no GitHub Pages:
`https://<usuario>.github.io/Acompanhamento/`

## 1. Banco de dados (Supabase)

> **Já feito neste projeto:** projeto `acompanhamento` (ref `wlwzfmrqxkvuszckakpg`, São Paulo) criado, migrações 100–500 aplicadas, Edge Function `convite` publicada e convite do primeiro administrador gerado. Os passos abaixo servem para recriar o ambiente.

Use um projeto **separado** do Mesa KA anterior (não misture os dados).

1. Crie o projeto em supabase.com (região `sa-east-1` / São Paulo).
2. Aplique as migrações de `supabase/migrations/` em ordem — pelo SQL Editor (colar cada arquivo) ou pelo CLI:
   ```bash
   npx supabase link --project-ref <REF>
   npx supabase db push
   ```
3. Publique a Edge Function de convites (com `verify_jwt = false`, já definido em `supabase/config.toml`):
   ```bash
   npx supabase functions deploy convite
   ```
   Opcional: restrinja a origem com o segredo `ALLOWED_ORIGINS=https://<usuario>.github.io`.
4. **Authentication › URL Configuration**: *Site URL* e *Redirect URLs* = endereço publicado.
5. **Authentication › Sign In / Providers**: desligue *Allow new users to sign up*.
6. (Recomendado) **Authentication › Emails › SMTP Settings**: configure SMTP próprio para o “Esqueci minha senha” funcionar para qualquer e-mail.

### Primeiro administrador

No **SQL Editor** do projeto, rode uma vez (substitua o nome):

```sql
select public.bootstrap_admin('Seu Nome');
```

O resultado é um token. Abra `https://<usuario>.github.io/Acompanhamento/#/convite/<TOKEN>`, informe seu e-mail e crie a senha. O link vale 48 h e só funciona enquanto não existir administrador.

## 2. GitHub Pages (deploy automático)

1. Repositório › **Settings › Pages › Build and deployment › Source: GitHub Actions**.
2. A URL e a chave publicável do Supabase ficam em `.env.production` (valores públicos; troque se mudar de projeto).
3. Cada push na `main` roda tipos + testes (cálculo, RLS, interface) e, se tudo passar, publica.

> GitHub Pages no plano gratuito exige repositório público. O código não contém segredos; os dados ficam protegidos no Supabase pela RLS. Se preferir repositório privado, use Vercel ou Netlify (mesmo build: `npm run build`, pasta `dist`, mesmas duas variáveis).

## 3. Rotina de uso

1. Configurações: revise categorias e equipes.
2. Usuários: cadastre cada vendedor (nome + e-mail) → copie o link de convite → envie por WhatsApp.
3. Metas e períodos: defina metas do mês, feriados e se sábado conta como dia útil.
4. Vendedores lançam pelo celular; o painel atualiza em tempo real.
5. No fim do mês, marque o período como **fechado** para travar os lançamentos.

## Variáveis de ambiente

| Variável | Onde | Pública? |
|---|---|---|
| `VITE_SUPABASE_URL` | build do frontend | sim |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | build do frontend | sim (protegida pela RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | automática na Edge Function | **não** — nunca vai para o frontend nem para o Git |
| `ALLOWED_ORIGINS` | segredo da Edge Function (opcional) | — |
