# Segurança

## Princípios

- **Autorização no banco**: toda tabela tem RLS. A interface esconde o que o usuário não pode usar, mas a regra real está no Postgres.
- **Nenhum segredo no frontend**: o navegador recebe só a URL e a chave *publicável* do Supabase (públicas por design). A chave de serviço existe apenas no ambiente da Edge Function `convite`.
- **Autoria forçada pelo servidor**: `created_by`, `updated_by`, `created_at` são definidos por trigger — o cliente não consegue falsificar.
- **Auditoria automática**: triggers registram INSERT/UPDATE/DELETE de registros, metas, usuários, períodos, categorias, equipes e convites, com antes/depois.

## Matriz de permissões (garantida por RLS)

| Recurso | Vendedor | Admin |
|---|---|---|
| Próprio perfil | lê | lê/edita |
| Perfis de outros | — | lê/edita/desativa |
| Registros próprios criados por ele | lê, cria, edita, exclui (lógico) | tudo |
| Registros próprios criados pelo admin | lê | tudo |
| Registros de outros vendedores | — | tudo |
| Metas | lê a própria e a da equipe | tudo |
| Períodos / categorias / equipes | lê | tudo |
| Convites | — | gera/revoga (token nunca é legível) |
| Auditoria | — | lê (ninguém escreve diretamente) |
| Período fechado | não cria/edita registros do mês | ajusta normalmente |
| Usuário desativado | não lê nada; sessões encerradas | — |
| Anônimo | nada | — |

Exclusão física de registros e perfis é negada para todos via API.

## Testes que provam as regras (`tests/db/rls.test.ts`, 29 casos)

Rodam num Postgres real (local e no CI) com os mesmos papéis do Supabase (`anon`, `authenticated`) e o `auth.uid()` simulado:

- vendedor só enxerga os próprios registros, inclusive filtrando pelo id de outro;
- a view agregada respeita a RLS;
- não lança em nome de outro, não edita registro de outro, não edita o que o admin criou para ele, não transfere registro;
- `created_by` enviado pelo cliente é ignorado;
- ninguém apaga fisicamente;
- id repetido não duplica;
- vendedor não altera meta, não se promove a admin, só vê o próprio perfil;
- inativo e anônimo não leem nada; cadastro público é bloqueado;
- data futura, valor zero/negativo e período fechado são rejeitados;
- auditoria registra autor, antes e depois; vendedor não lê nem grava auditoria;
- só admin gera convite; token fica só como hash; convite anterior é revogado; admin não lê o hash; `bootstrap_admin` não é acessível pela API;
- não é possível desativar o último administrador.

## Sessões

- Tokens JWT com renovação automática (Supabase Auth). Sessão persistida no dispositivo.
- Desativar um usuário encerra as sessões dele (trigger) e a RLS bloqueia qualquer leitura imediatamente.
- Admin pode “Encerrar sessões” de um usuário; cada usuário pode “Sair de todos os dispositivos”.

## Recomendações de configuração (painel do Supabase)

1. **Authentication › Sign In / Providers**: desative *Allow new users to sign up* (o trigger já bloqueia, isto é uma segunda camada).
2. **Authentication › URL Configuration**: *Site URL* = endereço publicado; adicione-o em *Redirect URLs*.
3. **Authentication › Emails › SMTP**: configure um SMTP próprio (Resend, SES, etc.) para o “Esqueci minha senha” chegar a qualquer e-mail. Sem isso, o Supabase só envia para membros da organização — use o link de redefinição gerado pelo admin.
4. Ative proteção de senhas vazadas e senha mínima de 8 caracteres.
5. Rode **Advisors › Security** após aplicar as migrações.

## Testes de integração reais (`tests/integracao`)

Rodam contra o projeto Supabase de verdade, usando só a chave publicável (o mesmo acesso do navegador): convite → criação de login → login; reuso de convite; cadastro público; RLS pela API (leitura, inserção, edição, exclusão, view); metas; auditoria; **tempo real** (o admin recebe o lançamento do vendedor em ~1,4 s e outro vendedor não recebe); redefinição de senha por link do admin; desativação; último admin. Última execução: 22/22. Os dados de teste são removidos ao final.

## Avisos do Supabase Advisor que são intencionais

`gerar_convite`, `revogar_convites`, `encerrar_sessoes`, `registrar_acesso`, `is_admin` e `meu_profile_id` são `SECURITY DEFINER` e chamáveis por usuários logados **de propósito**: as três primeiras recusam quem não é admin; `registrar_acesso` só altera o próprio último acesso; as duas últimas só devolvem informações do próprio usuário e são usadas pelas políticas de RLS.
