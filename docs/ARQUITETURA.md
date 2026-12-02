# Arquitetura

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| Base de código | **Uma só** (React + TS) | PWA atende web/iOS/Android/macOS/Windows hoje; Capacitor e Tauri empacotam o mesmo `dist/` para lojas, sem reescrever |
| Backend | **Supabase** (Postgres + Auth + Realtime) | RLS nativa no banco, tempo real por `postgres_changes`, autenticação pronta, plano gratuito suficiente para uma equipe |
| Hospedagem | **GitHub Pages** via Actions (mesmo modelo do projeto anterior) | Deploy automático a cada push na `main`, sem conta extra; Vercel/Netlify funcionam igual (build estático) |
| Roteamento | `HashRouter` | Funciona em subpasta do GitHub Pages, no Capacitor e no Tauri sem configurar servidor |
| Dados no cliente | TanStack Query + invalidação por tempo real | Cache em memória; o banco é sempre a fonte de verdade |
| Offline | Fila de saída só para **registros** | Vendedor em campo sem sinal não perde lançamento; reenvio idempotente (id gerado no cliente) |

## Modelo de dados

```
equipes (id, nome)
profiles (id, user_id → auth.users, nome, email, papel admin|vendedor, equipe_id, ativo, ultimo_acesso_em)
categorias (id, nome, cor, ordem, ativo)                  -- unidades de negócio / indicadores
periodos (mes, trabalha_sabado, feriados[], fechado)        -- calendário de dias úteis e fechamento
metas (mes, profile_id?, categoria_id?, valor)              -- profile nulo = meta da equipe; categoria nula = total
registros (id, vendedor_id, data, tipo venda|devolucao, descricao, cliente, categoria_id, valor, observacoes,
           created_by, updated_by, created_at, updated_at, deleted_at)
convites (profile_id, tipo acesso|redefinicao, token_hash, expira_em, usado_em, revogado_em)
auditoria (ocorrido_em, ator_id, ator_nome, tabela, registro_id, operacao, antes, depois)
v_vendas_diarias (view security_invoker: soma líquida por vendedor/dia/categoria)
```

- `profiles` existe antes do login: o admin cadastra o vendedor, define meta e gera o convite; o `user_id` é vinculado quando o convite é aceito.
- Registros nunca são apagados fisicamente (`deleted_at`), preservando histórico e auditoria.

## Autenticação e convites

1. Admin cadastra nome + e-mail → `profiles`.
2. RPC `gerar_convite` (somente admin) cria um token aleatório de 256 bits; **no banco fica só o hash SHA‑256**. O link (`/#/convite/<token>`) é mostrado uma vez para copiar/enviar por WhatsApp. Validade padrão: 72 h (acesso) / 24 h (redefinição). Gerar outro revoga o anterior.
3. O vendedor abre o link → Edge Function `convite` valida (existe, não usado, não revogado, não expirado, perfil ativo), cria o usuário no Auth com `app_metadata.origem = 'convite'` e vincula ao perfil. Reserva atômica impede uso duplo.
4. Login normal por e-mail e senha (Supabase Auth, PKCE).
5. Senha: “Esqueci minha senha” (e-mail do Supabase) **ou** link de redefinição gerado pelo admin (não depende de e-mail).

Cadastro público é bloqueado por um trigger em `auth.users` que só aceita usuários criados pelo fluxo de convite.

## Tempo real

`supabase.channel().on('postgres_changes')` em `registros`, `metas`, `profiles`, `periodos`, `categorias`, `equipes`. Cada evento invalida as consultas afetadas (debounce de 350 ms) e os gráficos se atualizam sem recarregar. O Realtime aplica a RLS: um vendedor só recebe eventos das próprias linhas.

Indicador no topo: **Ao vivo** (conectado), **Sincronizando** (tempo real indisponível — dados atualizam ao voltar ao app), **Offline · N na fila**, **Enviando…**.

## Interface

- Desktop (≥1024 px): sidebar fixa + topbar de vidro.
- Celular/tablet: topbar de vidro + barra inferior (cápsula flutuante no iOS; barra Material no Android) com botão central de novo registro.
- Formulários em *bottom sheet*, campos com `inputmode` correto (teclado numérico no valor), fonte ≥16 px (sem zoom no iOS), teclado virtual detectado via `visualViewport`.
- Safe areas (`env(safe-area-inset-*)`), `viewport-fit=cover`, `100dvh`.
- Tabelas viram cartões no celular.
