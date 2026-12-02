# Mesa KA · Performance

Plataforma de gestão e acompanhamento de performance comercial para supervisor e equipe de vendas.
Uma única base de código para **web, iPhone, Android, macOS e Windows** (PWA instalável; Capacitor/Tauri preparados para lojas).

- **Supervisor (admin)**: painel da equipe em tempo real, performance individual, ranking, metas e dias úteis, usuários e convites, relatórios (Excel/PDF), histórico de alterações.
- **Vendedor**: painel próprio (meta, realizado, gap, projeção, necessário/dia), registros do dia a dia (com fila offline), metas somente leitura, relatórios próprios.

> Permissões são garantidas **no banco (Row Level Security)**, não só na interface. Um vendedor não consegue ler nem alterar dados de outro, mesmo manipulando URL, requisições ou IDs — isso é coberto por testes automatizados (`tests/db`).

## Stack

| Camada | Tecnologia |
|---|---|
| Frontend | React 19 + TypeScript + Vite, React Router (hash), TanStack Query, Zod, Chart.js |
| Design | CSS próprio com tokens, claro/escuro, Liquid Glass reproduzido em CSS (`backdrop-filter`) com fallbacks |
| Backend | Supabase: PostgreSQL 17, Auth, Realtime, Edge Function (convites) |
| Segurança | RLS em todas as tabelas, triggers de autoria e auditoria, cadastro público bloqueado |
| Multiplataforma | PWA (service worker + manifest); Capacitor (iOS/Android) e Tauri (macOS/Windows) opcionais |
| CI/CD | GitHub Actions: tipos + testes (cálculo, RLS em Postgres real, UI em 5 dispositivos) → deploy no GitHub Pages |

## Estrutura

```
src/
  auth/            sessão e perfil do usuário logado
  components/      layout (sidebar/tab bar), UI (sheet, toasts, KPIs), gráficos, ícones
  hooks/           consultas e agregação do painel (montarPainel)
  lib/             cálculos comerciais, datas/fuso, formatação, plataforma/tema, cliente Supabase
  pages/           publico (login, convite, senha), painel, registros, admin (metas, usuários, ...)
  services/        API (consultas), sincronização em tempo real e fila offline
  styles/          tokens.css (tema) e app.css (componentes)
supabase/
  migrations/      esquema, RLS, triggers, RPCs, configuração inicial
  functions/       convite (aceitar convite / redefinir senha) — única peça com chave de serviço
tests/
  db/              testes de segurança (RLS) em Postgres
  e2e/             testes de interface (Playwright) com backend simulado
docs/              ARQUITETURA, SEGURANCA, DEPLOY, MULTIPLATAFORMA, CALCULOS
```

## Rodando localmente

```bash
npm install
cp .env.example .env.local   # preencha URL e chave publicável do Supabase
npm run dev
```

## Testes

```bash
npm test            # cálculos e agregações (Vitest)
npm run test:db     # RLS/segurança num Postgres local (scripts/db-local.sh)
npm run test:e2e    # interface em iPhone 15, iPhone SE, Android, iPad e desktop
```

## Publicação

Passo a passo completo em [`docs/DEPLOY.md`](docs/DEPLOY.md). Instalação por plataforma e lojas em [`docs/MULTIPLATAFORMA.md`](docs/MULTIPLATAFORMA.md).
